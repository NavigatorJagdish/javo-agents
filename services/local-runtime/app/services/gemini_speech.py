"""Bounded Gemini speech for the existing Dashboard conversation."""

import asyncio
import base64
from datetime import date
import io
from pathlib import Path
from typing import Literal
from uuid import uuid4
import wave

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.config import get_settings
from app.core.privacy_firewall import DataClassification, get_privacy_firewall
from app.core.resource_manager import WorkAdmissionRefused, get_resource_manager
from app.core.usage_ledger import BudgetDenied, LedgerUnavailable, UsageLedger
from app.services import provider_settings
from app.services.cloud_pricing import VALID_UNTIL
from app.services.official_http import official_json


MODEL = "gemini-2.5-flash-preview-tts"
TONE = {
    "calm": "calm, precise and reassuring, with an even pace",
    "warm": "warm, clear and conversational",
    "curious": "curious and attentive, with a light lift on questions",
    "upbeat": "bright and upbeat, with natural pauses",
    "playful": "lightly playful and friendly, with a restrained smile in the voice",
    "firm": "firm and composed, with clear emphasis",
}
SAMPLE_RATE = 24000
OUTPUT_LIMIT = 640


class SpeechRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    text: str = Field(min_length=1, max_length=800)
    tone: Literal["calm", "warm", "curious", "upbeat", "playful", "firm"] = "calm"
    billing_mode: Literal["free-test", "paid"]
    cloud_consent: Literal[True]

    @field_validator("cloud_consent", mode="before")
    @classmethod
    def explicit_consent(cls, value):
        if value is not True:
            raise ValueError("Confirm sending reply text to Gemini for speech")
        return value


def _wave_response(data):
    try:
        candidate = data["candidates"][0]
        if candidate.get("finishReason") not in (None, "STOP"):
            raise ValueError
        audio = [part["inlineData"] for part in candidate["content"]["parts"] if "inlineData" in part]
        if len(audio) != 1:
            raise ValueError
        mime = audio[0]["mimeType"].lower().replace(" ", "")
        if mime not in {"audio/l16", "audio/l16;codec=pcm;rate=24000", "audio/l16;rate=24000"}:
            raise ValueError
        pcm = base64.b64decode(audio[0]["data"], validate=True)
        if not pcm or len(pcm) % 2 or len(pcm) > 28 * SAMPLE_RATE * 2:
            raise ValueError
    except (KeyError, IndexError, TypeError, ValueError, AttributeError):
        raise HTTPException(502, "Gemini did not return complete playable speech. Try a shorter reply.") from None
    output = io.BytesIO()
    with wave.open(output, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(SAMPLE_RATE)
        wav.writeframes(pcm)
    return output.getvalue()


async def synthesize(body: SpeechRequest):
    request_id = str(uuid4())

    async def generate():
        document = provider_settings.effective()
        gemini = document["providers"]["gemini"]
        if not gemini["enabled"] or not gemini["api_key"]:
            raise HTTPException(409, "Connect a Gemini key in Dashboard API setup first.")
        free_test = provider_settings.gemini_test_enabled(document)
        if body.billing_mode != ("free-test" if free_test else "paid"):
            raise HTTPException(409, "Gemini billing mode changed. Review the voice settings before sending again.")
        settings = document["settings"]
        if not free_test and (
            date.today() > VALID_UNTIL or
            provider_settings.vault().read()["settings"].get("cloud_execution_authorized") is not True
        ):
            raise HTTPException(409, "Enable API requests and current usage limits before using paid Gemini voice.")
        firewall = get_privacy_firewall()
        decision = firewall.evaluate_egress(body.text, "gemini", DataClassification.INTERNAL)
        if not decision.allowed:
            raise HTTPException(403, "Privacy settings blocked sending this reply to Gemini.")
        text = firewall.redact_pii(body.text) if decision.should_redact else body.text
        spoken_text = f"Read only the reply below. Use an original voice that is {TONE[body.tone]}. Keep the reply's language.\n\n{text}"
        limit = min(OUTPUT_LIMIT, settings["max_tokens_per_request"])
        local_settings = get_settings()
        ledger = UsageLedger(local_settings.usage_ledger_path or
            Path(local_settings.provider_config_path).with_name("usage-ledger.sqlite"))
        # Official standard rates, $0.50 per million text input and $10 per million audio output.
        maximum = (len(spoken_text.encode("utf-8")) + 2049) // 2 + 10 * limit
        if not ledger.reserve(
            request_id, "gemini", MODEL, estimate_microusd=maximum,
            daily_budget_microusd=int(settings["ai_daily_budget"] * 1_000_000),
            monthly_budget_microusd=int(settings["ai_monthly_budget"] * 1_000_000),
            price_verified=True,
            gemini_test_limit=provider_settings.GEMINI_TEST_DAILY_REQUESTS if free_test else 0,
        ):
            raise HTTPException(409, "The speech request has already been dispatched.")
        try:
            data = await official_json(
                "POST", f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent",
                headers={"x-goog-api-key": gemini["api_key"]}, timeout=45, ai_errors=True,
                json={"contents": [{"parts": [{"text": spoken_text}]}], "generationConfig": {
                    "responseModalities": ["AUDIO"], "maxOutputTokens": limit, "candidateCount": 1,
                    "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": "Charon"}}},
                }},
            )
            audio = _wave_response(data)
        except (Exception, asyncio.CancelledError):
            ledger.fail(request_id)
            raise
        meta = data.get("usageMetadata")
        prompt = meta.get("promptTokenCount") if isinstance(meta, dict) else None
        completion = meta.get("candidatesTokenCount") if isinstance(meta, dict) else None
        reported = type(prompt) is int and 0 <= prompt <= 8192 and type(completion) is int and 0 <= completion <= 16384
        ledger.settle(
            request_id, prompt_tokens=prompt if reported else None, completion_tokens=completion if reported else None,
            cost_microusd=(prompt + 1) // 2 + 10 * completion if reported else maximum,
        )
        return audio

    try:
        return await get_resource_manager().run_interactive("gemini-speech-" + request_id, generate)
    except WorkAdmissionRefused:
        raise HTTPException(503, "Gemini voice is stopped or busy. The text reply is still available.") from None
    except BudgetDenied as error:
        raise HTTPException(429, str(error)) from None
    except LedgerUnavailable:
        raise HTTPException(503, "Gemini voice requires an available usage ledger.") from None
    except asyncio.CancelledError:
        if asyncio.current_task().cancelling():
            raise
        raise HTTPException(409, "Gemini speech was stopped.") from None
    except RuntimeError:
        raise HTTPException(503, "Gemini speech could not complete. Check runtime controls and keep the text reply.") from None
