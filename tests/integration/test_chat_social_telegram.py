"""Real authenticated routes/SQL/vaults/workers with synthetic official HTTP APIs."""

import io
import time
import wave
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest


@pytest.fixture
def official(monkeypatch):
    import importlib.util
    from pathlib import Path

    spec = importlib.util.spec_from_file_location(
        "official_fixture", Path(__file__).parents[1] / "support" / "official_services.py"
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    service = module.OfficialServices()
    monkeypatch.setenv('JAVO_LIVE_SOCIAL_PLATFORMS', '["youtube", "facebook", "instagram"]')
    monkeypatch.setattr(httpx, "AsyncClient", service.client)
    return service


def activate(client, provider="openai"):
    assert (
        client.put(
            "/api/settings/ai-providers/" + provider,
            json={
                "enabled": True,
                "api_key": "synthetic-official-api-key",
                "model": "gpt-6-luna" if provider == "openai" else "gemini-2.5-flash-lite",
            },
        ).status_code
        == 200
    )
    assert (
        client.put(
            "/api/settings/",
            json={
                "default_ai_provider": provider,
                "cloud_execution_authorized": True,
                "ai_daily_budget": 1,
                "ai_monthly_budget": 10,
            },
        ).status_code
        == 200
    )


@pytest.mark.parametrize("provider", ["openai", "gemini"])
def test_plain_chat_works_while_automation_paused_and_never_speaks(
    owner_runtime, official, provider
):
    factory, _ = owner_runtime
    with factory() as client:
        activate(client, provider)
        assert client.get("/api/security/autopilot-status").json()["paused"] is True
        first = client.post(
            "/api/chat/message",
            json={"transcript": "Hello, explain this idea", "provider": provider},
        )
        assert first.status_code == 200, first.text
        assert first.json()["intent"] == "assistant_text"
        assert first.json()["action_taken"] is None
        assert all("/audio" not in path and "/tts" not in path for _, _, path in official.calls)
        second = client.post(
            "/api/chat/message",
            json={
                "transcript": "resume autopilot",
                "history": [
                    {"role": "user", "text": "Hello"},
                    {"role": "assistant", "text": first.json()["response_text"]},
                ],
                "provider": provider,
            },
        )
        assert second.status_code == 200
        messages = official.chat_messages[provider]
        texts = [row["content"] if provider == "openai" else row["parts"][0]["text"] for row in messages]
        assert texts == ["Hello", first.json()["response_text"], "resume autopilot"]
        assert [row["role"] for row in messages] == ["user", "assistant" if provider == "openai" else "model", "user"]
        assert client.get("/api/security/autopilot-status").json()["paused"] is True
        assert client.get("/api/settings/ai-usage").json()["total_requests"] == 2


def test_cloud_requires_explicit_activation_budget_and_redacts_keys(owner_runtime, official):
    factory, path = owner_runtime
    with factory() as client:
        activate(client)
        assert client.post("/api/settings/ai-providers/openai/check").status_code == 200
        before = len([x for x in official.calls if x[2].endswith("/chat/completions")])
        assert (
            client.put("/api/settings/", json={"cloud_execution_authorized": False}).status_code
            == 200
        )
        assert client.post("/api/chat/message", json={"transcript": "hello"}).status_code == 503
        assert len([x for x in official.calls if x[2].endswith("/chat/completions")]) == before
        assert "synthetic-official-api-key" not in client.get("/api/settings/ai-providers").text
        assert b"synthetic-official-api-key" not in (path.parent / "providers.enc").read_bytes()
        assert (
            client.put(
                "/api/settings/", json={"cloud_execution_authorized": True, "ai_daily_budget": 0}
            ).status_code
            == 200
        )
        assert client.post("/api/chat/message", json={"transcript": "hello"}).status_code == 503
        assert len([x for x in official.calls if x[2].endswith("/chat/completions")]) == before


def app_and_account(client, platform):
    body = {
        "client_id": "synthetic-google-client" if platform == "youtube" else "12345",
        "client_secret": "synthetic-app-secret",
        "redirect_uri": "http://127.0.0.1:8000/oauth/return",
    }
    assert client.put("/api/accounts/connection-apps/" + platform, json=body).status_code == 200
    response = client.post(
        "/api/accounts/", json={"platform": platform, "username": "synthetic-" + platform}
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


def connect(client, account, platform):
    body = {
        "access_token": "synthetic-google-token"
        if platform == "youtube"
        else "synthetic-user-token",
        "remote_id": {"youtube": "UC_SYNTHETIC", "facebook": "12345", "instagram": "9988"}[
            platform
        ],
    }
    if platform == "youtube":
        body["refresh_token"] = "synthetic-refresh-token"
    return client.post("/api/accounts/" + account + "/connect-token", json=body)


@pytest.mark.parametrize("platform", ["facebook", "instagram", "youtube"])
def test_official_connection_verifies_identity_scope_and_removal(owner_runtime, official, platform):
    factory, path = owner_runtime
    with factory() as client:
        account = app_and_account(client, platform)
        response = connect(client, account, platform)
        assert response.status_code == 200, response.text
        assert response.json()["connection_verified"] is True
        assert response.json()["status"] == "connected"
        assert (
            "synthetic-user-token" not in response.text
            and "synthetic-page-token" not in response.text
        )
        assert client.post("/api/accounts/" + account + "/connection/check").status_code == 200
        assert client.delete("/api/accounts/" + account + "/credentials").status_code == 200
        assert (
            client.get("/api/accounts/" + account + "/connection").json()["connection_verified"]
            is False
        )
        assert b"synthetic-app-secret" not in (path.parent / "social-apps.enc").read_bytes()


@pytest.mark.parametrize("bad", ["bad_scope", "bad_audience"])
@pytest.mark.parametrize("platform", ["facebook", "instagram", "youtube"])
def test_scope_or_app_mismatch_never_connects(owner_runtime, official, bad, platform):
    factory, _ = owner_runtime
    with factory() as client:
        account = app_and_account(client, platform)
        setattr(official, bad, True)
        assert connect(client, account, platform).status_code == 403
        assert (
            client.get("/api/accounts/" + account + "/connection").json()["connection_verified"]
            is False
        )


def test_google_oauth_callback_is_state_bound_pkce_single_use_and_owner_setup_required(
    owner_runtime, official
):
    factory, _ = owner_runtime
    with factory() as client:
        account = app_and_account(client, "youtube")
        started = client.post("/api/accounts/" + account + "/oauth/initiate", json={})
        assert started.status_code == 200, started.text
        params = parse_qs(urlsplit(started.json()["authorization_url"]).query)
        assert params["code_challenge_method"] == ["S256"]
        state = params["state"][0]
        result = client.get(
            "/oauth/return",
            params={"state": state, "code": "synthetic-code"},
            headers={"Authorization": ""},
        )
        assert result.status_code == 200, result.text
        assert "synthetic-code" not in result.text and state not in result.text
        assert (
            client.get(
                "/oauth/return",
                params={"state": state, "code": "synthetic-code"},
                headers={"Authorization": ""},
            ).status_code
            == 400
        )
        assert (
            client.get(
                "/oauth/return",
                params={"state": "invalid", "code": "synthetic-code"},
                headers={"Authorization": ""},
            ).status_code
            == 400
        )
        assert client.get("/api/accounts/", headers={"Authorization": ""}).status_code == 401
        assert (
            client.get("/api/accounts/" + account + "/connection").json()["connection_verified"]
            is True
        )


def schedule(client, account, platform):
    name = (
        "clip.mp4"
        if platform == "youtube"
        else "photo.jpg"
        if platform == "instagram"
        else "note.txt"
    )
    uploaded = client.post(
        "/api/content/upload", files={"file": (name, b"synthetic reviewed media bytes")}
    )
    assert uploaded.status_code == 201, uploaded.text
    result = client.post(
        "/api/content/schedule",
        json={
            "asset_id": uploaded.json()["id"],
            "account_id": account,
            "caption": "Synthetic reviewed caption",
            "scheduled_at": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat(),
            "platform_options": {
                "public_media_url": "https://example.com/synthetic-image.jpg",
                "privacyStatus": "private",
                "madeForKids": False,
            },
        },
    )
    assert result.status_code == 201, result.text
    identifier = result.json()["id"]
    return identifier, client.get("/api/content/schedule/" + identifier + "/preview").json()[
        "fingerprint"
    ]


@pytest.mark.parametrize("platform", ["facebook", "instagram", "youtube"])
def test_live_platform_hold_blocks_new_approvals_and_existing_dispatch(owner_runtime, official, monkeypatch, platform):
    from app.config import get_settings

    factory, _ = owner_runtime
    monkeypatch.delenv("JAVO_LIVE_SOCIAL_PLATFORMS", raising=False)
    with factory() as client:
        account = app_and_account(client, platform)
        assert connect(client, account, platform).status_code == 200
        client.post("/api/security/resume")
        identifier, fp = schedule(client, account, platform)
        prefix = "/api/content/schedule/" + identifier
        live = {"mode": "live", "fingerprint": fp}
        assert client.get(prefix + "/preview").json()["live_platform_enabled"] is False
        review_calls = len(official.calls)
        blocked = client.post(prefix + "/approve", json=live)
        assert blocked.status_code == 409 and "disabled" in blocked.json()["detail"]
        assert len(official.calls) == review_calls, "Gate must run before contacting the provider"

        # An earlier approval must not run after a platform is disabled.
        get_settings().live_social_platforms = [platform]
        assert client.post(prefix + "/approve", json=live).status_code == 200
        get_settings().live_social_platforms = []
        dispatch_calls = len(official.calls)
        assert client.post(prefix + "/timer", json=live).status_code == 409
        blocked = client.post(prefix + "/publish", json=live)
        assert blocked.status_code == 409 and "disabled" in blocked.json()["detail"]
        assert len(official.calls) == dispatch_calls

        mock = {"mode": "mock", "fingerprint": fp}
        assert client.post(prefix + "/approve", json=mock).status_code == 200
        assert client.post(prefix + "/publish", json=mock).json()["status"] == "simulated"


@pytest.mark.parametrize("platform", ["facebook", "instagram", "youtube"])
def test_reviewed_api_publication_and_mode_binding_no_replay(owner_runtime, official, platform):
    factory, _ = owner_runtime
    with factory() as client:
        account = app_and_account(client, platform)
        assert connect(client, account, platform).status_code == 200
        client.post("/api/security/resume")
        identifier, fp = schedule(client, account, platform)
        prefix = "/api/content/schedule/" + identifier
        assert (
            client.post(prefix + "/approve", json={"mode": "live", "fingerprint": fp}).status_code
            == 200
        )
        assert client.post(prefix + "/publish").status_code == 409, (
            "Legacy simulation request must never execute a live grant"
        )
        response = client.post(prefix + "/publish", json={"mode": "live", "fingerprint": fp})
        assert response.status_code == 200, response.text
        assert response.json()["status"] == "published"
        calls = len(official.calls)
        assert client.get(prefix + "/receipt").json()["status"] == "published"
        client.post(prefix + "/publish", json={"mode": "live", "fingerprint": fp})
        assert not any(
            method == "POST" and path.endswith(("/feed", "/media_publish", "/videos"))
            for method, _, path in official.calls[calls:]
        )
        if platform == "youtube":
            assert official.uploaded == b"synthetic reviewed media bytes"
            assert official.youtube_requested_visibility == "private"


@pytest.mark.parametrize("readback", ["public", "unlisted", None])
def test_youtube_private_upload_requires_matching_visibility_readback(
    owner_runtime, official, readback
):
    factory, _ = owner_runtime
    with factory() as client:
        account = app_and_account(client, "youtube")
        assert connect(client, account, "youtube").status_code == 200
        client.post("/api/security/resume")
        identifier, fp = schedule(client, account, "youtube")
        prefix = "/api/content/schedule/" + identifier
        payload = {"mode": "live", "fingerprint": fp}
        assert client.post(prefix + "/approve", json=payload).status_code == 200

        official.youtube_readback_visibility = readback
        assert client.post(prefix + "/publish", json=payload).status_code == 502
        assert official.youtube_requested_visibility == "private"
        assert client.get(prefix + "/receipt").json()["status"] == "unknown"
        calls = len(official.calls)
        assert client.post(prefix + "/publish", json=payload).status_code == 409
        assert not any(
            method in {"POST", "PUT"} and path == "/upload/youtube/v3/videos"
            for method, _, path in official.calls[calls:]
        )


def test_unconfirmed_publication_is_durable_and_not_resent(owner_runtime, official):
    factory, _ = owner_runtime
    with factory() as client:
        account = app_and_account(client, "facebook")
        assert connect(client, account, "facebook").status_code == 200
        client.post("/api/security/resume")
        identifier, fp = schedule(client, account, "facebook")
        prefix = "/api/content/schedule/" + identifier
        assert (
            client.post(prefix + "/approve", json={"mode": "live", "fingerprint": fp}).status_code
            == 200
        )
        official.fail_publish = True
        assert (
            client.post(prefix + "/publish", json={"mode": "live", "fingerprint": fp}).status_code
            == 502
        )
        assert client.get(prefix + "/receipt").json()["status"] == "unknown"
        calls = len(official.calls)
        assert (
            client.post(prefix + "/publish", json={"mode": "live", "fingerprint": fp}).status_code
            == 409
        )
        assert not any(path.endswith("/feed") for _, _, path in official.calls[calls:])


def wait_until(predicate):
    deadline = time.monotonic() + 5
    while time.monotonic() < deadline:
        if predicate():
            return
        time.sleep(0.05)
    raise AssertionError("Synthetic bot operation did not reach its expected state")


def test_actual_bot_poll_pair_chat_control_and_replay_guards(owner_runtime, official):
    factory, path = owner_runtime
    with factory() as client:
        activate(client)
        token = "123456:" + ("a" * 32)
        result = client.put(
            "/api/telegram/config",
            json={"bot_token": token, "enabled": True, "allow_controls": True},
        )
        assert result.status_code == 200, result.text
        command = client.post("/api/telegram/pairing-code").json()["command"]
        official.update(1, command)
        wait_until(lambda: len(official.sent) == 1)
        assert client.get("/api/telegram/config").json()["allowed_users"] == ["12345"]
        official.update(2, "hello from Telegram")
        wait_until(lambda: len(official.sent) == 2)
        assert "Fixture Javo reply" in official.sent[-1]["text"]
        official.update(2, "duplicate must not run")
        official.update(3, "/status", user=99999)
        official.update(4, "/resume", kind="group")
        time.sleep(0.35)
        assert len(official.sent) == 2
        official.update(5, "/resume")
        wait_until(lambda: len(official.sent) == 3)
        assert client.get("/api/security/autopilot-status").json()["paused"] is True
        confirmation = official.sent[-1]["text"].split("/confirm ")[-1]
        official.update(6, "/confirm " + confirmation)
        wait_until(lambda: len(official.sent) == 4)
        assert client.get("/api/security/autopilot-status").json()["paused"] is False
        official.update(7, "/confirm " + confirmation)
        wait_until(lambda: len(official.sent) == 5)
        assert "invalid" in official.sent[-1]["text"].lower()
        assert token not in client.get("/api/telegram/config").text
        assert token.encode() not in (path.parent / "telegram.enc").read_bytes()
        assert client.delete("/api/telegram/config").status_code == 200
        assert client.get("/api/telegram/config").json()["configured"] is False
        assert (
            client.post("/api/telegram/webhook", json={"message": {"text": "/resume"}}).status_code
            == 410
        )


@pytest.mark.parametrize("change", ["revoke", "app_change", "media_change"])
def test_live_review_cannot_survive_revocation_app_or_media_change(owner_runtime, official, change):
    factory, path = owner_runtime
    with factory() as client:
        account = app_and_account(client, "facebook")
        assert connect(client, account, "facebook").status_code == 200
        client.post("/api/security/resume")
        identifier, fp = schedule(client, account, "facebook")
        prefix = "/api/content/schedule/" + identifier
        assert (
            client.post(prefix + "/approve", json={"mode": "live", "fingerprint": fp}).status_code
            == 200
        )
        if change == "revoke":
            assert client.delete("/api/accounts/" + account + "/credentials").status_code == 200
        elif change == "app_change":
            assert (
                client.put(
                    "/api/accounts/connection-apps/facebook",
                    json={
                        "client_id": "different-app",
                        "client_secret": "synthetic-changed-secret",
                    },
                ).status_code
                == 200
            )
        else:
            import sqlite3

            with sqlite3.connect(path) as db:
                file_path = db.execute("SELECT file_path FROM content_assets LIMIT 1").fetchone()[0]
            from pathlib import Path

            Path(file_path).write_bytes(b"changed after owner review")
        before = len(official.calls)
        assert (
            client.post(prefix + "/publish", json={"mode": "live", "fingerprint": fp}).status_code
            == 409
        )
        assert not any(
            method == "POST" and endpoint.endswith("/feed")
            for method, _, endpoint in official.calls[before:]
        )


@pytest.mark.parametrize(
    "platform,extension", [("facebook", "jpg"), ("facebook", "mp4"), ("instagram", "mp4")]
)
def test_reviewed_photo_video_paths_use_actual_adapter_contracts(
    owner_runtime, official, platform, extension
):
    factory, _ = owner_runtime
    with factory() as client:
        account = app_and_account(client, platform)
        assert connect(client, account, platform).status_code == 200
        client.post("/api/security/resume")
        uploaded = client.post(
            "/api/content/upload",
            files={"file": ("synthetic." + extension, b"synthetic reviewed file")},
        )
        assert uploaded.status_code == 201, uploaded.text
        saved = client.post(
            "/api/content/schedule",
            json={
                "asset_id": uploaded.json()["id"],
                "account_id": account,
                "caption": "Synthetic media caption",
                "scheduled_at": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat(),
                "platform_options": {"public_media_url": "https://example.com/synthetic.mp4"},
            },
        )
        assert saved.status_code == 201, saved.text
        prefix = "/api/content/schedule/" + saved.json()["id"]
        fp = client.get(prefix + "/preview").json()["fingerprint"]
        assert (
            client.post(prefix + "/approve", json={"mode": "live", "fingerprint": fp}).status_code
            == 200
        )
        sent = client.post(prefix + "/publish", json={"mode": "live", "fingerprint": fp})
        assert sent.status_code == 200, sent.text
        assert sent.json()["status"] == (
            "submitted" if platform == "facebook" and extension == "mp4" else "published"
        )


def test_gemini_test_key_is_bound_and_zero_paid_budget_is_supported(owner_runtime, official):
    factory, path = owner_runtime
    key = "synthetic-gemini-free-project-key"
    with factory() as client:
        setup = "/api/settings/gemini-test"
        assert (
            client.put(setup, json={"api_key": key, "confirmed_free_project": False}).status_code
            == 422
        )
        saved = client.put(setup, json={"api_key": key, "confirmed_free_project": True})
        assert saved.status_code == 200 and saved.json()["enabled"]
        assert (
            key not in saved.text
            and key.encode() not in (path.parent / "providers.enc").read_bytes()
        )
        settings = client.get("/api/settings/").json()
        assert settings["ai_daily_budget"] == 0 and not settings["cloud_execution_authorized"]
        for _ in range(saved.json()["daily_requests"]):
            reply = client.post("/api/chat/message", json={"transcript": "test free tier"})
            assert reply.status_code == 200, reply.text
        stopped = client.post("/api/chat/message", json={"transcript": "one more"})
        assert stopped.status_code == 429
        assert sum(url.endswith(":generateContent") for _, _, url in official.calls) == 10
        assert (
            client.put(
                "/api/settings/ai-providers/gemini", json={"api_key": "synthetic-other-project-key"}
            ).status_code
            == 200
        )
        assert client.get(setup).json()["enabled"] is False
        assert (
            client.post("/api/chat/message", json={"transcript": "must not fall back"}).status_code
            == 503
        )
        assert sum(url.endswith(":generateContent") for _, _, url in official.calls) == 10


def test_gemini_voice_uses_saved_free_mode_and_privacy(owner_runtime, official):
    factory, _ = owner_runtime
    route = "/api/voice/gemini-speech"
    payload = {"text": "Reply to demo@example.com.", "tone": "calm", "cloud_consent": True, "billing_mode": "free-test"}
    with factory() as client:
        assert client.post(route, json=payload).status_code == 409
        assert client.put("/api/settings/gemini-test", json={
            "api_key": "synthetic-speech-free-project-key", "confirmed_free_project": True,
        }).status_code == 200
        assert client.post(route, json={**payload, "cloud_consent": 1}).status_code == 422
        assert client.post(route, json={**payload, "billing_mode": "paid"}).status_code == 409
        assert client.post(route, json={**payload, "text": "token=synthetic-blocked-secret"}).status_code == 403
        assert not official.gemini_speech
        reply = client.post(route, json=payload)
        assert reply.status_code == 200, reply.text
        assert reply.headers["cache-control"] == "no-store"
        with wave.open(io.BytesIO(reply.content)) as audio:
            assert (audio.getframerate(), audio.getnchannels(), audio.getnframes()) == (24000, 1, 4800)
        sent = official.gemini_speech[0]
        assert "demo@example.com" not in str(sent) and "[REDACTED_EMAIL]" in str(sent)
        assert sent["generationConfig"]["responseModalities"] == ["AUDIO"]
        for _ in range(9):
            assert client.post("/api/chat/message", json={"transcript": "free tier ledger check"}).status_code == 200
        assert client.post(route, json=payload).status_code == 429
        assert len(official.gemini_speech) == 1


def test_gemini_voice_paid_activation_and_budget_gate(owner_runtime, official):
    factory, _ = owner_runtime
    route = "/api/voice/gemini-speech"
    payload = {"text": "A short answer.", "billing_mode": "paid", "cloud_consent": True}
    with factory() as client:
        activate(client, "gemini")
        assert client.put("/api/settings/", json={"ai_daily_budget": 0.001}).status_code == 200
        assert client.post(route, json=payload).status_code == 429
        assert not official.gemini_speech
        assert client.put("/api/settings/", json={"ai_daily_budget": 1}).status_code == 200
        assert client.post(route, json=payload).status_code == 200
        assert client.post("/api/security/emergency-stop", json={"reason": "Test stop"}).status_code == 200
        assert client.post(route, json=payload).status_code == 503
        assert len(official.gemini_speech) == 1


def test_gemini_specialist_and_reviewed_workflow_node_return_real_drafts(owner_runtime, official):
    factory, _ = owner_runtime
    with factory() as client:
        assert (
            client.put(
                "/api/settings/gemini-test",
                json={
                    "api_key": "synthetic-gemini-free-project-key",
                    "confirmed_free_project": True,
                },
            ).status_code
            == 200
        )
        assert client.post("/api/security/resume").status_code == 200
        agent = "/api/agents/content_factory"
        draft = client.post(
            agent + "/run",
            json={
                "task_data": {
                    "action": "draft",
                    "brief": "Draft a caption for a keyboard tutorial.",
                }
            },
        )
        assert draft.status_code == 202, draft.text
        wait_until(
            lambda: any(
                row["status"] == "completed" for row in client.get(agent + "/executions").json()
            )
        )
        receipt = client.get(agent + "/executions").json()[0]["outputs"]
        assert receipt["text"] == "Fixture Gemini reply: Draft a caption for a keyboard tutorial."
        assert receipt["actions_executed"] is False
        graph = client.post(
            "/api/workflows/",
            json={
                "name": "Specialist draft",
                "nodes": [
                    {
                        "id": "start",
                        "node_type": "trigger",
                        "label": "Start",
                        "is_entry_point": True,
                    },
                    {
                        "id": "draft",
                        "node_type": "ai_prompt",
                        "label": "Caption",
                        "config": {
                            "prompt": "Write a caption about piano.",
                            "provider": "workspace",
                            "specialist": "content_factory",
                        },
                    },
                    {"id": "end", "node_type": "end", "label": "End"},
                ],
                "edges": [
                    {"source_node_id": "start", "target_node_id": "draft"},
                    {"source_node_id": "draft", "target_node_id": "end"},
                ],
            },
        ).json()
        url = "/api/workflows/" + graph["id"] + "/execute"
        body = {"expected_revision": graph["revision"], "fingerprint": graph["fingerprint"]}
        queued = client.post(url, json=body)
        assert queued.status_code == 202, queued.text
        run = "/api/workflows/executions/" + queued.json()["id"]
        wait_until(lambda: client.get(run).json()["status"] == "completed")
        value = next(
            event["output"]
            for event in client.get(run).json()["execution_log"]
            if event["node_type"] == "ai_prompt" and event["event"] == "completed"
        )
        assert value["text"] == "Fixture Gemini reply: Write a caption about piano."
        assert value["specialist"] == "content_factory" and value["provider"] == "gemini"
        assert client.post(agent + "/disable").status_code == 200
        assert client.post(url, json=body).status_code == 409


def test_gemini_auto_inventory_recovers_without_replaying_message(owner_runtime, official):
    factory, _ = owner_runtime
    with factory() as client:
        official.gemini_models = [["gemini-3.5-flash-lite"], ["gemini-3.1-flash-lite", "future-model"]]
        official.missing_gemini_models = {"gemini-3.5-flash-lite"}
        save = client.put("/api/settings/gemini-test", json={
            "api_key": "synthetic-discovery-only-key", "confirmed_free_project": True,
        })
        assert save.status_code == 200, save.text
        url = "/api/settings/ai-providers/gemini/models"
        models = client.get(url).json()
        assert models["recommended"] == "gemini-3.5-flash-lite"
        assert {r["id"] for r in models["models"] if r["selectable"]} == {
            "gemini-3.5-flash-lite", "gemini-3.1-flash-lite",
        }
        body = {"transcript": "Hola", "provider": "gemini"}
        failed = client.post("/api/chat/message", json=body)
        assert failed.status_code == 404, failed.text
        assert len(official.gemini_generation) == 1
        assert client.get(url).json()["recommended"] == "gemini-3.1-flash-lite"
        rejected = client.post("/api/chat/message", json={**body, "model": "future-model"})
        assert rejected.status_code == 409 and len(official.gemini_generation) == 1
        assert rejected.headers['X-Javo-Recovery'] == 'refresh-chat-models'
        reply = client.post("/api/chat/message", json=body)
        assert reply.status_code == 200, reply.text
        assert reply.json()["data"]["model"] == "gemini-3.1-flash-lite"
        assert official.gemini_generation[-1][1]["thinkingConfig"] == {"thinkingLevel": "minimal"}
        assert "synthetic-discovery-only-key" not in str(models)


def test_official_handle_resolution_and_ambiguous_channel(owner_runtime, official):
    factory, _ = owner_runtime
    with factory() as client:
        ig = app_and_account(client, "instagram")
        result = client.post(f"/api/accounts/{ig}/connect-token", json={
            "access_token": "synthetic-user-token", "remote_id": "@SYNTHETIC_IG",
        })
        assert result.status_code == 200, result.text
        assert result.json()["platform_user_id"] == "9988"
        youtube = app_and_account(client, "youtube")
        official.youtube_channels.append("UC_OTHER_SYNTHETIC")
        result = client.post(f"/api/accounts/{youtube}/connect-token", json={
            "access_token": "synthetic-google-token",
        })
        assert result.status_code == 409, result.text
        assert connect(client, youtube, "youtube").status_code == 200


def test_disconnect_wins_against_an_inflight_recheck(owner_runtime, official, monkeypatch):
    import asyncio
    from app.services import social_connections

    factory, _ = owner_runtime
    with factory() as client:
        account = app_and_account(client, "facebook")
        assert connect(client, account, "facebook").status_code == 200
        identity = social_connections.identity
        disconnect = f"/api/accounts/{account}/credentials"

        async def identity_with_disconnect(*args, **kwargs):
            result = await identity(*args, **kwargs)
            removed = await asyncio.to_thread(client.delete, disconnect)
            assert removed.status_code == 200, removed.text
            return result

        monkeypatch.setattr(social_connections, "identity", identity_with_disconnect)
        response = client.post(f"/api/accounts/{account}/connection/check")
        assert response.status_code == 409, response.text
        assert not client.get(f"/api/accounts/{account}/connection").json()["connection_verified"]


@pytest.mark.parametrize("outcome", ["published", "revoked", "paused", "unknown"])
def test_live_timer_uses_one_current_owner_approval(owner_runtime, official, outcome):
    from app import database
    from app.services import timed_dispatch

    factory, _ = owner_runtime
    with factory() as client:
        account = app_and_account(client, "facebook")
        assert connect(client, account, "facebook").status_code == 200
        assert client.post("/api/security/resume").status_code == 200
        identifier, fp = schedule(client, account, "facebook")
        path = "/api/content/schedule/" + identifier
        approval = {"mode": "live", "fingerprint": fp}
        assert client.post(path + "/timer", json=approval).status_code == 409
        assert client.post(path + "/approve", json=approval).status_code == 200
        assert client.post(path + "/timer", json={"fingerprint": fp}).status_code == 409
        armed = client.post(path + "/timer", json=approval)
        assert armed.status_code == 200, armed.text
        assert not armed.json()["simulation_only"]
        due = datetime.fromisoformat(armed.json()["due_at"])

        async def check(at):
            async with database.async_session_factory() as session:
                await timed_dispatch.run_due(session, now=at)

        assert client.portal is not None
        client.portal.call(check, due - timedelta(seconds=1))
        assert not any(method == "POST" and target.endswith("/feed") for method, _, target in official.calls)
        if outcome == "revoked":
            assert client.delete(f"/api/accounts/{account}/credentials").status_code == 200
        elif outcome == "paused":
            assert client.post("/api/security/pause").status_code == 200
        elif outcome == "unknown":
            official.fail_publish = True
        client.portal.call(check, due)
        client.portal.call(check, due + timedelta(seconds=5))
        result = client.get("/api/content/timers").json()[0]
        assert result["state"] == ("published" if outcome == "published" else "held")
        receipt = client.get(path + "/receipt")
        if outcome in {"published", "unknown"}:
            assert receipt.json()["status"] == outcome
        else:
            assert receipt.status_code == 404
        calls = [path for method, _, path in official.calls if method == "POST" and path.endswith("/feed")]
        assert len(calls) == int(outcome in {"published", "unknown"})


def test_slot_planner_and_connected_node_share_calendar_without_writes(owner_runtime, official):
    factory, _ = owner_runtime
    with factory() as client:
        account = app_and_account(client, "facebook")
        assert connect(client, account, "facebook").status_code == 200
        source = client.post("/api/content/upload", files={"file": ("slot.txt", b"Planning fixture")})
        assert source.status_code == 201, source.text
        body = {"asset_id": source.json()["id"], "account_id": account}
        suggest = "/api/content/schedule/suggest"
        first = client.post(suggest, json=body).json()
        assert first["actions_executed"] is False and first["connection_verified"] is True
        saved = client.post("/api/content/schedule", json={**body, "scheduled_at": first["scheduled_at"]})
        assert saved.status_code == 201, saved.text
        next_ = client.post(suggest, json=body).json()
        assert datetime.fromisoformat(next_["scheduled_at"]) - datetime.fromisoformat(first["scheduled_at"]) == timedelta(days=1)
        assert client.post("/api/security/resume").status_code == 200
        graph = client.post("/api/workflows/", json={
            "name": "Slot fixture",
            "nodes": [
                {"id": "start", "node_type": "trigger", "label": "Start", "is_entry_point": True},
                {"id": "slot", "node_type": "content_analyzer", "label": "Find slot", "config": {"operation": "suggest_slot"}},
                {"id": "end", "node_type": "end", "label": "End"},
            ],
            "edges": [
                {"source_node_id": "start", "target_node_id": "slot"},
                {"source_node_id": "slot", "target_node_id": "end"},
            ],
        })
        assert graph.status_code == 201, graph.text
        value = graph.json()
        queued = client.post(f"/api/workflows/{value['id']}/execute", json={
            "expected_revision": value["revision"], "fingerprint": value["fingerprint"], "trigger_data": body,
        })
        assert queued.status_code == 202, queued.text
        run = "/api/workflows/executions/" + queued.json()["id"]
        wait_until(lambda: client.get(run).json()["status"] == "completed")
        events = client.get(run).json()["execution_log"]
        output = next(e["output"] for e in events if e["node_id"] == "slot" and e["event"] == "completed")
        assert output["suggestion"] == next_
        assert len(client.get("/api/content/schedule").json()) == 1
        assert client.get("/api/content/timers").json() == []


def test_profile_migration_keeps_existing_armed_timer_in_simulation(owner_runtime):
    import sqlite3

    factory, path = owner_runtime
    with sqlite3.connect(path) as session:
        session.execute("""
            CREATE TABLE publication_timers (
                schedule_id VARCHAR(36) PRIMARY KEY, fingerprint VARCHAR(64) NOT NULL,
                due_at DATETIME NOT NULL, state VARCHAR(24) NOT NULL, reason VARCHAR(256)
            )
        """)
        due = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(sep=" ")
        session.execute("INSERT INTO publication_timers VALUES (?, ?, ?, ?, ?)",
                        ("old-timer", "a" * 64, due, "armed", None))
    with factory() as client:
        result = client.get("/api/content/timers")
        assert result.status_code == 200, result.text
        row = result.json()[0]
        assert row["schedule_id"] == "old-timer" and row["state"] == "armed"
        assert row["mode"] == "mock" and row["simulation_only"]


def test_gateway_checks_current_google_port_and_missing_meta_callback(owner_runtime, official):
    factory, _ = owner_runtime
    with factory() as client:
        youtube = app_and_account(client, "youtube")
        link = f"/api/accounts/{youtube}/oauth/initiate"
        headers = {"Host": "127.0.0.1:8127"}
        result = client.post(link, json={}, headers=headers)
        assert result.status_code == 409 and "different port" in result.json()["detail"]
        saved = client.put("/api/accounts/connection-apps/youtube", json={
            "client_id": "synthetic-google-client", "redirect_uri": None,
        })
        assert saved.status_code == 200
        result = client.post(link, json={}, headers=headers)
        assert result.status_code == 200, result.text
        params = parse_qs(urlsplit(result.json()["authorization_url"]).query)
        assert params["redirect_uri"] == ["http://127.0.0.1:8127/oauth/return"]
        assert params["code_challenge_method"] == ["S256"]
        facebook = app_and_account(client, "facebook")
        assert client.put("/api/accounts/connection-apps/facebook", json={
            "client_id": "12345", "redirect_uri": None,
        }).status_code == 200
        result = client.post(f"/api/accounts/{facebook}/oauth/initiate", json={}, headers=headers)
        assert result.status_code == 409 and "registered with your Meta" in result.json()["detail"]
        assert connect(client, facebook, "facebook").status_code == 200


def test_social_api_node_runs_gateway_and_never_emits_provider_error_body(owner_runtime, official):
    factory, _ = owner_runtime
    with factory() as client:
        account = app_and_account(client, "facebook")
        assert connect(client, account, "facebook").status_code == 200
        assert client.post("/api/security/resume").status_code == 200
        graph = client.post("/api/workflows/", json={
            "name": "Current grant check",
            "nodes": [
                {"id": "start", "node_type": "trigger", "label": "Start", "is_entry_point": True},
                {"id": "check", "node_type": "social_connection", "label": "Check social connection"},
                {"id": "end", "node_type": "end", "label": "End"},
            ],
            "edges": [
                {"source_node_id": "start", "target_node_id": "check"},
                {"source_node_id": "check", "target_node_id": "end"},
            ],
        })
        assert graph.status_code == 201, graph.text
        saved = graph.json()
        def run(expecting):
            queued = client.post(f"/api/workflows/{saved['id']}/execute", json={
                "expected_revision": saved["revision"], "fingerprint": saved["fingerprint"],
                "trigger_data": {"account_id": account},
            })
            assert queued.status_code == 202, queued.text
            url = "/api/workflows/executions/" + queued.json()["id"]
            wait_until(lambda: client.get(url).json()["status"] == expecting)
            response = client.get(url)
            assert "synthetic-provider-private-diagnostic" not in response.text
            assert "synthetic-page-token" not in response.text
            return response.json()
        check = run("completed")
        output = next(event["output"] for event in check["execution_log"]
                      if event["node_id"] == "check" and event["event"] == "completed")
        assert output["connection_verified"] is True and output["actions_executed"] is False
        official.social_error = 403
        blocked = run("failed")
        assert "refused access" in blocked["error"]
        assert not any(method == "POST" and path.endswith("/feed") for method, _, path in official.calls)


@pytest.mark.parametrize("provider, model", [
    ("openai", "gpt-4o-mini"), ("gemini", "gemini-3.1-flash-lite"),
])
def test_auto_save_discovers_and_persists_compatible_default_without_generation(owner_runtime, official, provider, model):
    factory, path = owner_runtime
    key = "synthetic-new-project-key-for-discovery"
    if provider == "openai":
        official.openai_models = ["unreviewed-model", "tts-only", model]
    else:
        official.gemini_models = [["unreviewed-model"], [model]]
    with factory() as client:
        route = f"/api/settings/ai-providers/{provider}/auto"
        assert client.put(route, json={"api_key": key}, headers={"Authorization": ""}).status_code == 401
        saved = client.put(route, json={"api_key": key, "make_default": True})
        assert saved.status_code == 200, saved.text
        assert saved.json()["model"] == model and saved.json()["enabled"]
        assert key not in saved.text
        assert key.encode() not in (path.parent / "providers.enc").read_bytes()
        assert all(method == "GET" for method, _, _ in official.calls)
        assert client.get("/api/settings/").json()["default_ai_provider"] == provider
        assert not client.get("/api/settings/").json()["cloud_execution_authorized"]
    with factory() as client:
        providers = client.get("/api/settings/ai-providers").json()
        assert next(item for item in providers if item["name"] == provider)["model"] == model


def test_failed_openai_auto_rotation_does_not_replace_saved_key_or_default(owner_runtime, official):
    factory, _ = owner_runtime
    with factory() as client:
        path = "/api/settings/ai-providers/openai/auto"
        assert client.put(path, json={"api_key":"synthetic-initial-project-key"}).status_code == 200
        official.openai_models = ["unreviewed-model"]
        missing = client.put(path, json={"api_key":"synthetic-different-project-key"})
        assert missing.status_code == 409 and "Existing settings were kept" in missing.json()["detail"]
        official.reject_openai_list = True
        rejected = client.put(path, json={"api_key":"synthetic-invalid-project-key"})
        assert rejected.status_code == 401
        assert "fixture-private-provider-message" not in rejected.text
        from app.services import provider_settings
        saved = provider_settings.effective()["providers"]["openai"]
        assert saved["api_key"] == "synthetic-initial-project-key" and saved["model"] == "gpt-6-luna"


def test_auto_save_does_not_restore_a_key_removed_during_discovery(owner_runtime, official, monkeypatch):
    from app.services import model_inventory, provider_settings

    factory, _ = owner_runtime
    with factory() as client:
        route = "/api/settings/ai-providers/openai/auto"
        assert client.put(route, json={"api_key":"synthetic-old-discovery-key"}).status_code == 200
        discover = model_inventory.discover

        async def concurrent_remove(*args, **kwargs):
            models = await discover(*args, **kwargs)
            provider_settings.remove_credentials("openai")
            return models

        monkeypatch.setattr(model_inventory, "discover", concurrent_remove)
        result = client.put(route, json={})
        assert result.status_code == 409
        state = provider_settings.effective()["providers"]["openai"]
        assert not state["enabled"] and state["api_key"] is None


def test_gemini_auto_refresh_preserves_free_mode_for_the_same_key(owner_runtime, official):
    factory, _ = owner_runtime
    with factory() as client:
        saved = client.put("/api/settings/gemini-test", json={
            "api_key":"synthetic-free-project-discovery-key", "confirmed_free_project":True,
        })
        assert saved.status_code == 200 and saved.json()["enabled"]
        official.gemini_models = [["gemini-3.1-flash-lite"]]
        result = client.put("/api/settings/ai-providers/gemini/auto", json={})
        assert result.status_code == 200 and result.json()["model"] == "gemini-3.1-flash-lite"
        assert client.get("/api/settings/gemini-test").json()["enabled"]
        assert not client.get("/api/settings/").json()["cloud_execution_authorized"]


@pytest.mark.parametrize("code, phrase", [
    ("credit_balance_exhausted", "API credits are exhausted"),
    ("project_spend_limit_exceeded", "project's API spend limit"),
    ("rate_limit_exceeded", "request or token rate limit"),
])
def test_openai_rejections_explain_next_step_without_replaying_or_exposing_response(owner_runtime, official, code, phrase):
    factory, _ = owner_runtime
    with factory() as client:
        activate(client)
        official.openai_generation_error = code
        reply = client.post("/api/chat/message", json={"transcript": "local diagnostic", "provider": "openai"})
        assert reply.status_code == 429 and phrase in reply.json()["detail"]
        assert "synthetic-private-response" not in reply.text
        assert sum(path.endswith("/chat/completions") for _, _, path in official.calls) == 1


def test_openai_null_output_produces_an_actionable_error(owner_runtime, official):
    factory, _ = owner_runtime
    with factory() as client:
        activate(client)
        official.openai_empty_response = True
        reply = client.post("/api/chat/message", json={"transcript": "local diagnostic", "provider": "openai"})
        assert reply.status_code == 502 and "no visible text" in reply.json()["detail"]


def test_chat_does_not_send_old_model_selection_to_a_replacement_project(owner_runtime, official, monkeypatch):
    from app.services import model_inventory, provider_settings

    factory, _ = owner_runtime
    with factory() as client:
        activate(client)
        original = model_inventory.inventory

        async def rotated(*args, **kwargs):
            models = await original(*args, **kwargs)
            provider_settings.update_provider("openai", {"api_key": "synthetic-replacement-project"})
            return models

        monkeypatch.setattr(model_inventory, "inventory", rotated)
        reply = client.post("/api/chat/message", json={"transcript": "local diagnostic", "provider": "openai"})
        assert reply.status_code == 409 and "key changed" in reply.json()["detail"]
        assert not any(path.endswith("/chat/completions") for _, _, path in official.calls)
