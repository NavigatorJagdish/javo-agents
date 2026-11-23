"""Owner-authenticated Telegram configuration; outbound long polling needs no public port."""

from fastapi import APIRouter, HTTPException
from app.core.provider_store import VaultUnavailable
from app.services import telegram_bot as bot

router = APIRouter(prefix="/telegram", tags=["telegram"])


@router.get("/config")
async def get_telegram_config():
    try:
        return bot.status()
    except VaultUnavailable:
        raise HTTPException(
            503, "Telegram storage is locked; recover the original profile."
        ) from None


@router.put("/config")
async def update_telegram_config(body: bot.BotConfiguration):
    try:
        return await bot.configure(body)
    except VaultUnavailable:
        raise HTTPException(
            503, "Telegram configuration could not be saved; existing settings retained."
        ) from None


@router.post("/pairing-code")
async def pair():
    return bot.pairing_code()


@router.delete("/config")
async def disconnect():
    await bot.worker.stop()
    bot.remove()
    return {
        "disconnected": True,
        "message": "Local token, pairing and chat context removed. Revoke the bot token with Telegram separately if needed.",
    }


@router.post("/webhook")
async def webhook():
    raise HTTPException(
        410,
        "This local build uses authenticated owner setup and outbound long polling, not a public webhook.",
    )


@router.post("/send")
async def send():
    raise HTTPException(
        410,
        "Chat in the paired private bot conversation. Arbitrary outbound chat destinations are not supported.",
    )
