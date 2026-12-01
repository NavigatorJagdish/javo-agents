"""One text conversation service for desktop chat, voice chat and paired Telegram."""

import asyncio
from uuid import uuid4

import psutil
from fastapi import HTTPException
from app.core.ai_router import CloudActivationRequired, get_ai_router
from app.core.usage_ledger import BudgetDenied
from app.core.resource_manager import get_resource_manager, WorkAdmissionRefused
from app.services import local_model_policy, model_inventory, model_readiness, provider_settings

LANGUAGES = {
    "en": "English", "en-IN": "English", "en-US": "English", "hi": "Hindi", "hi-IN": "Hindi",
    "hinglish": "conversational Hinglish using the Latin alphabet unless the user asks for Devanagari",
}


def local_model_supported(model):
    _, assets, _ = local_model_policy.select(psutil.virtual_memory().total, psutil.cpu_count() or 1)
    return any(asset.model == "qwen2.5" and asset.name == model for asset in assets)


def selected_provider(provider=None):
    if provider is not None:
        return provider
    settings = provider_settings.effective()
    name = settings["settings"]["default_ai_provider"]
    if name == "ollama":
        # The cloud-first UI never silently falls back to local inference.
        name = next(
            (
                p
                for p in ("openai", "gemini")
                if settings["providers"][p]["enabled"] and settings["providers"][p]["api_key"]
            ),
            "openai",
        )
    return name


async def reply(text, history, provider=None, language="hinglish", *, model=None, spoken=False):
    name = selected_provider(provider)
    document = provider_settings.effective()
    config = document["providers"].get(name, {})
    local = name == "ollama"
    if local and not config.get("enabled"):
        raise HTTPException(503, "Enable Local Ollama in Settings and choose an installed Javo chat model.")
    if not local and (not config.get("enabled") or not config.get("api_key")):
        raise HTTPException(
            503, "Connect an API key using API setup on the Dashboard, or Settings."
        )
    if local and len(text) > 3500:
        raise HTTPException(422, "Local chat accepts up to 3,500 characters per message.")
    turns = [{"role": turn["role"], "content": turn["text"][:(700 if local else 4000)]}
             for turn in (history[-4:] if local else history)]
    system = (
        "You are Javo, a helpful conversational assistant. Answer the user directly in "
        + LANGUAGES.get(language, "the language used by the user")
        + ". For follow-ups, carry forward the relevant details and update the requested part. "
        "Start with the answer or draft. Ask one specific question only when a missing detail changes the result. "
        "You have no action tools in this conversation. "
        "Never claim to have posted, approved, inspected private files, or executed commands. "
        "Audio is optional and controlled separately by the user. If an action is unavailable, explain honestly."
    )
    if spoken:
        system += " Write for speech in one or two short sentences. Use plain language without Markdown."
    invoked = False

    async def generate():
        nonlocal invoked
        invoked = True
        if local:
            chosen = config["model"]
            if not local_model_supported(chosen) or model not in (None, chosen):
                raise HTTPException(409, "Choose an installed Javo Qwen chat model supported by this PC in Settings.")
            readiness = await model_readiness.check_local_model(start_managed=True)
            if readiness["status"] != "available" or readiness["selected_model"] != chosen:
                raise HTTPException(503, "Start the local Ollama service and check the saved model in Settings.")
        else:
            available = await model_inventory.inventory(name, document=document)
            chosen = model or available["recommended"]
            if chosen is None or not any(row["id"] == chosen and row["selectable"] for row in available["models"]):
                raise HTTPException(
                    409, "The selected chat model is unavailable. Review the updated model choices and send again.",
                    headers={"X-Javo-Recovery": "refresh-chat-models"},
                )
        return await get_ai_router().generate(
            text, system_prompt=system, provider=name, model=chosen, fallback_to_local=False,
            expected_api_key=config["api_key"],
            history=turns, compact_local_chat=local,
            max_tokens=(96 if spoken else 256) if local else None,
        )

    try:
        response = await get_resource_manager().run_interactive(
            "chat-" + str(uuid4()),
            generate, local_inference=local, wait_for_headroom=local and spoken,
        )
    except WorkAdmissionRefused:
        if invoked:
            raise HTTPException(
                503,
                "API chat failed after starting. No completed response or safe automatic retry is certified.",
            ) from None
        raise HTTPException(
            503,
            "Local chat is stopped or needs more free CPU or RAM. Your draft is retained."
            if local else "Chat is stopped or busy. Your message is retained; no automatic resend.",
            headers={"X-Javo-Admission": "not-started"},
        ) from None
    except asyncio.CancelledError:
        if asyncio.current_task().cancelling():
            raise
        raise HTTPException(409, "Chat was stopped. No automatic resend was made.") from None
    except CloudActivationRequired as error:
        raise HTTPException(503, str(error)) from None
    except BudgetDenied as error:
        raise HTTPException(429, str(error)) from None
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            503,
            "Local chat could not complete. Check that Ollama is running and the saved model is installed."
            if local else "Chat could not complete. Check the saved API key, selected model, cloud activation and remaining budget. No local fallback or automatic retry was made.",
        ) from None
    if not response.content.strip():
        raise HTTPException(
            502, "The model returned no visible text. Try a model/output limit suitable for chat."
        )
    return {
        "intent": "assistant_text",
        "response_text": response.content,
        "action_taken": None,
        "requires_confirmation": False,
        "data": {"provider": response.provider, "model": response.model, "actions_executed": False},
    }
