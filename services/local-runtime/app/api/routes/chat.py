"""Desktop text chat with an explicitly selected local or cloud provider."""

from typing import Literal
from fastapi import APIRouter, Request
from pydantic import Field
from app.api.routes.voice import VoiceCommandRequest, _await_connected
from app.services import chat
from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import get_session
from app.api.routes.voice import dispatch_voice_command

router = APIRouter(prefix="/chat", tags=["chat"])


class ChatRequest(VoiceCommandRequest):
    provider: Literal["openai", "gemini", "ollama"] | None = None
    confirmed: bool = Field(default=False, exclude=True)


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
