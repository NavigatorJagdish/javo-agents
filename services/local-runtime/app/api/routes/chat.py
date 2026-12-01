"""Desktop text chat with an explicitly selected local or cloud provider."""

from typing import Literal
from fastapi import APIRouter, HTTPException, Request
from pydantic import Field
from app.api.routes.voice import VoiceCommandRequest, _await_connected
from app.core.provider_store import VaultUnavailable
from app.services import chat, managed_ollama, model_readiness, provider_settings
from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import get_session
from app.api.routes.voice import dispatch_voice_command

router = APIRouter(prefix="/chat", tags=["chat"])


class ChatRequest(VoiceCommandRequest):
    provider: Literal["openai", "gemini", "ollama"] | None = None
    confirmed: bool = Field(default=False, exclude=True)


@router.get("/local-status")
async def local_chat_status():
    state = await model_readiness.check_local_model()
    config = provider_settings.effective()["providers"]["ollama"]
    state["can_use_installation"] = bool(managed_ollama.installed_engine()) and (
        not state["can_prepare"] or config["base_url"] != managed_ollama.ENDPOINT
        or not chat.local_model_supported(state["selected_model"])
    )
    if state["can_prepare"] and not chat.local_model_supported(state["selected_model"]):
        return {**state, "status": "unsupported", "can_prepare": False,
                "message": "Choose an installed Qwen model supported by this PC in Settings."}
    return state


@router.post("/use-installed-local")
async def use_installed_local():
    if not managed_ollama.installed_engine():
        raise HTTPException(409, "Install the Javo Windows local models first.")
    try:
        provider_settings.update_provider("ollama", {
            "enabled": True, "model": managed_ollama.MODEL, "base_url": managed_ollama.ENDPOINT,
        })
    except VaultUnavailable:
        raise HTTPException(503, "Local provider settings could not be saved. Recover encrypted storage first.") from None
    return await model_readiness.check_local_model(start_managed=True)


@router.post("/message")
async def message(body: ChatRequest, request: Request):
    return await _await_connected(
        request,
        chat.reply(
            body.transcript,
            [turn.model_dump() for turn in body.history],
            body.provider,
            body.language,
            model=body.model,
            spoken=body.spoken_reply,
        ),
    )


@router.post("/command")
async def command(
    body: ChatRequest, request: Request, session: AsyncSession = Depends(get_session)
):
    value = body.model_dump(exclude={"confirmed"})
    value["confirmed"] = body.confirmed
    value["provider"] = chat.selected_provider(body.provider)
    return await dispatch_voice_command(VoiceCommandRequest(**value), request, session, workspace_chat=True)
