"""Synthetic official HTTP responses for tests only. Never imported by product code."""

import asyncio
import base64
import json
import time
from collections import deque

import httpx


class OfficialServices:
    def __init__(self):
        self.calls = []
        self.updates = deque()
        self.sent = []
        self.bad_scope = False
        self.social_error = None
        self.bad_audience = False
        self.fail_publish = False
        self.openai_generation_error = None
        self.openai_empty_response = False
        self.openai_models = ['gpt-6-luna']
        self.chat_messages = {}
        self.reject_openai_list = False
        self.gemini_models = [["gemini-2.5-flash-lite"]]
        self.missing_gemini_models = set()
        self.youtube_channels = ["UC_SYNTHETIC"]
        self.youtube_requested_visibility = None
        self.youtube_readback_visibility = "private"
        self.gemini_generation = []
        self.gemini_speech = []
        self.uploaded = b""
        self.real_client = httpx.AsyncClient

    def client(self, **kwargs):
        kwargs.pop("transport", None)
        return self.real_client(transport=httpx.MockTransport(self.handle), **kwargs)

    async def handle(self, request):
        path = request.url.path
        host = request.url.host
        self.calls.append((request.method, host, path))

        def result(value, headers=None):
            return httpx.Response(200, json=value, headers=headers)

        if host == "api.openai.com":
            if path == "/v1/models":
                if self.reject_openai_list:
                    return httpx.Response(401, json={"message": "fixture-private-provider-message"})
                return result({"data": [{"id": model} for model in self.openai_models]})
            if path == "/v1/chat/completions":
                if self.openai_generation_error:
                    return httpx.Response(429, json={"error": {
                        "code": self.openai_generation_error,
                        "type": "insufficient_quota",
                        "message": "synthetic-private-response-must-be-redacted",
                    }})
                if self.openai_empty_response:
                    return result({"choices": [{"message": {"content": None}}], "usage": None})
                value = json.loads(request.content)
                messages = value["messages"]
                if messages[0]["role"] == "system" and "For follow-ups, carry forward" in messages[0]["content"]:
                    self.chat_messages["openai"] = messages[1:]
                    data = {"user_message": messages[-1]["content"], "previous_turns": messages[1:-1]}
                else:
                    data = json.loads(messages[-1]["content"])
                assert value.get("store") is False
                instruction = data.get("instruction", "")
                if instruction.startswith("From the supplied campaign brief,"):
                    text = "Demo image brief: amber tea in a ceramic cup, window light, close-up."
                elif instruction.startswith("Review the previous image prompt"):
                    assert data["previous_output"].startswith("Demo image brief:")
                    text = "Demo video brief: track slowly toward the same amber tea as steam rises."
                elif instruction:
                    text = "Synthetic saved workflow draft."
                elif "brief" in data:
                    role = value["messages"][0]["content"].split(" Treat the supplied data", 1)[0]
                    text = f"Demo report for {data['brief']}\nRole instruction: {role}"
                else:
                    text = "Fixture Javo reply: " + data.get("user_message", "")
                    text += "; prior turns: " + str(len(data.get("previous_turns", [])))
                return result(
                    {
                        "choices": [{"message": {"content": text}}],
                        "usage": {"prompt_tokens": 20, "completion_tokens": 15},
                    }
                )
        if host == "generativelanguage.googleapis.com":
            assert request.headers.get("x-goog-api-key") and "key" not in request.url.params
            if path.endswith("/models"):
                page = int(request.url.params.get("pageToken", 0))
                return result({
                    "models": [
                        {"name": f"models/{name}", "supportedGenerationMethods": ["generateContent"]}
                        for name in self.gemini_models[page]
                    ],
                    **({"nextPageToken": str(page + 1)} if page + 1 < len(self.gemini_models) else {}),
                })
            if path.endswith(":generateContent"):
                model = path.rsplit("/", 1)[-1].split(":")[0]
                value = json.loads(request.content)
                self.gemini_generation.append((model, value["generationConfig"]))
                if model in self.missing_gemini_models:
                    return httpx.Response(404, json={"error": {"status": "NOT_FOUND"}})
                if model == "gemini-2.5-flash-preview-tts":
                    self.gemini_speech.append(value)
                    if "demo speech refusal" in value["contents"][0]["parts"][0]["text"]:
                        return httpx.Response(429, json={"error": {"status": "RESOURCE_EXHAUSTED"}})
                    return result({
                        "candidates": [{
                            "finishReason": "STOP",
                            "content": {"parts": [{"inlineData": {
                                "mimeType": "audio/L16;codec=pcm;rate=24000",
                                "data": base64.b64encode(b"\x00\x00" * 4800).decode(),
                            }}]},
                        }],
                        "usageMetadata": {"promptTokenCount": 20, "candidatesTokenCount": 5},
                    })
                contents = value["contents"]
                latest = contents[-1]["parts"][0]["text"]
                system = value.get("systemInstruction", {}).get("parts", [{}])[0].get("text", "")
                if "For follow-ups, carry forward" in system:
                    self.chat_messages["gemini"] = contents
                    data = {"user_message": latest}
                else:
                    data = json.loads(latest)
                return result(
                    {
                        "candidates": [
                            {
                                "content": {
                                    "parts": [
                                        {
                                            "text": "Fixture Gemini reply: "
                                            + data.get(
                                                "user_message",
                                                data.get("brief", data.get("instruction", "")),
                                            )
                                        }
                                    ]
                                }
                            }
                        ],
                        "usageMetadata": {"promptTokenCount": 20, "candidatesTokenCount": 15},
                    }
                )
        if host == "api.telegram.org":
            operation = path.rsplit("/", 1)[-1]
            body = json.loads(request.content)
            if operation == "getMe":
                return result(
                    {
                        "ok": True,
                        "result": {"id": 123456, "is_bot": True, "username": "synthetic_javo_bot"},
                    }
                )
            if operation == "getWebhookInfo":
                return result({"ok": True, "result": {"url": ""}})
            if operation == "getUpdates":
                await asyncio.sleep(0.1)
                updates = []
                while self.updates and len(updates) < 20:
                    updates.append(self.updates.popleft())
                return result({"ok": True, "result": updates})
            if operation == "sendMessage":
                self.sent.append(body)
                return result({"ok": True, "result": {"message_id": len(self.sent)}})
        if host == "oauth2.googleapis.com":
            if path == "/token":
                return result(
                    {
                        "access_token": "synthetic-google-token",
                        "refresh_token": "synthetic-refresh-token",
                        "expires_in": 3600,
                    }
                )
            if path == "/tokeninfo":
                from app.services.social_connections import SCOPES

                return result(
                    {
                        "aud": "wrong-app" if self.bad_audience else "synthetic-google-client",
                        "scope": "" if self.bad_scope else " ".join(SCOPES["youtube"]),
                        "expires_in": 3600,
                    }
                )
        if host == "www.googleapis.com":
            if path == "/youtube/v3/channels":
                return result(
                    {"items": [{"id": channel, "snippet": {"title": "Synthetic channel"}} for channel in self.youtube_channels]}
                )
            if path == "/upload/youtube/v3/videos":
                if request.method == "POST":
                    payload = json.loads(await request.aread())
                    self.youtube_requested_visibility = payload["status"].get("privacyStatus")
                    return result(
                        {},
                        headers={
                            "Location": "https://www.googleapis.com/upload/youtube/v3/videos?upload_id=synthetic"
                        },
                    )
                self.uploaded = await request.aread()
                return result({"id": "synthetic_video"})
            if path == "/youtube/v3/videos":
                return result(
                    {
                        "items": [
                            {
                                "id": "synthetic_video",
                                "snippet": {"channelId": "UC_SYNTHETIC"},
                                "status": {
                                    "uploadStatus": "processed",
                                    **(
                                        {"privacyStatus": self.youtube_readback_visibility}
                                        if self.youtube_readback_visibility is not None
                                        else {}
                                    ),
                                },
                            }
                        ]
                    }
                )
        if host == "graph.facebook.com":
            if path.endswith("/debug_token"):
                if self.social_error:
                    return httpx.Response(self.social_error, json={"message": "synthetic-provider-private-diagnostic"})
                from app.services.social_connections import SCOPES

                token = request.url.params.get("input_token", "")
                return result(
                    {
                        "data": {
                            "is_valid": True,
                            "app_id": "wrong-app" if self.bad_audience else "12345",
                            "type": "PAGE" if token == "synthetic-page-token" else "USER",
                            "expires_at": int(time.time() + 3600),
                            "scopes": []
                            if self.bad_scope
                            else list(set(SCOPES["facebook"] + SCOPES["instagram"])),
                        }
                    }
                )
            if path.endswith("/me/accounts"):
                return result(
                    {
                        "data": [
                            {
                                "id": "12345",
                                "name": "Synthetic Page",
                                "tasks": ["CREATE_CONTENT"],
                                "access_token": "synthetic-page-token",
                                "instagram_business_account": {
                                    "id": "9988",
                                    "username": "synthetic_ig",
                                },
                            }
                        ]
                    }
                )
            if path.endswith("/me"):
                return result(
                    {
                        "id": "12345",
                        "name": "Synthetic Page",
                        "instagram_business_account": {"id": "9988", "username": "synthetic_ig"},
                    }
                )
            if path.endswith(("/feed", "/photos", "/videos")):
                if self.fail_publish:
                    return httpx.Response(503, json={"error": {"message": "synthetic failure"}})
                return result({"id": "12345_777"})
            if path.endswith("/9988/media"):
                return result({"id": "8888"})
            if path.endswith("/8888"):
                return result({"id": "8888", "status_code": "FINISHED"})
            if path.endswith("/9988/media_publish"):
                return result({"id": "9999"})
            if path.endswith("/9999"):
                return result({"id": "9999", "permalink": "https://www.instagram.com/p/synthetic/"})
            if path.endswith("/12345_777"):
                return result({"id": "12345_777"})
            if path.endswith("/12345"):
                return result({"id": "12345", "name": "Synthetic Page"})
            if path.endswith("/9988"):
                return result({"id": "9988", "username": "synthetic_ig"})
        raise AssertionError(
            "Unexpected synthetic HTTP operation: " + request.method + " " + host + " " + path
        )

    def update(self, identifier, text, user=12345, kind="private"):
        self.updates.append(
            {
                "update_id": identifier,
                "message": {
                    "date": int(time.time()),
                    "from": {"id": user},
                    "chat": {"id": user, "type": kind},
                    "text": text,
                },
            }
        )
