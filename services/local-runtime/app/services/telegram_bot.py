"""Opt-in long polling, private owner pairing, durable at-most-once receipts."""

import asyncio
import hashlib
import re
import secrets
import time
from pathlib import Path

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, SecretStr
from sqlalchemy import select

from app.config import get_settings
from app.core.provider_store import ProviderVault
from app.core.local_identity import OWNER_IDS
from app.services.official_http import official_json
from app.services import chat


class BotConfiguration(BaseModel):
    model_config = ConfigDict(extra="forbid")
    bot_token: SecretStr | None = Field(default=None, max_length=256)
    enabled: bool = False
    allow_controls: bool = False
    allowed_users: list[str] = Field(default_factory=list, max_length=10)


def vault():
    settings = get_settings()
    return ProviderVault(
        Path(settings.provider_config_path).with_name("telegram.enc"),
        settings.encryption_key,
        key_domain=b"javo-telegram-v1\0",
    )


def config():
    return vault().read()["settings"]


def status():
    c = config()
    return {
        "configured": bool(c.get("bot_token")),
        "enabled": c.get("enabled", False),
        "allow_controls": c.get("allow_controls", False),
        "allowed_users": c.get("allowed_users", []),
        "bot_username": c.get("bot_username"),
        "transport": "long_polling",
        "last_status": c.get("last_status", "Not connected"),
        "last_update_id": c.get("cursor"),
        "webhook_url": None,
        "running": worker.running,
    }


async def bot_call(token, method, body):
    if not re.fullmatch(r"[0-9]{4,20}:[A-Za-z0-9_-]{20,200}", token):
        raise HTTPException(422, "Bot token format is invalid")
    if method not in {"getMe", "getWebhookInfo", "getUpdates", "sendMessage"}:
        raise ValueError("Unsupported bot operation")
    result = await official_json(
        "POST",
        f"https://api.telegram.org/bot{token}/{method}",
        json=body,
        timeout=35 if method == "getUpdates" else 12,
    )
    if result.get("ok") is not True:
        raise HTTPException(
            502, "Telegram did not confirm the operation. Check token and bot permissions."
        )
    return result.get("result")


async def configure(body: BotConfiguration):
    old = config()
    token = body.bot_token.get_secret_value() if body.bot_token else old.get("bot_token")
    if any(not re.fullmatch(r"[1-9][0-9]{0,18}", value) for value in body.allowed_users):
        raise HTTPException(422, "Allowed users must be Telegram numeric user IDs")
    if not token:
        raise HTTPException(422, "Enter a bot token first")
    # A test is a real read-only Telegram call; it neither starts polling nor sends a message.
    identity = await bot_call(token, "getMe", {})
    webhook = await bot_call(token, "getWebhookInfo", {})
    if not isinstance(identity, dict) or identity.get("is_bot") is not True:
        raise HTTPException(502, "Telegram bot identity was not confirmed")
    if body.enabled and isinstance(webhook, dict) and webhook.get("url"):
        raise HTTPException(
            409,
            "This bot already uses a webhook. Remove or migrate that integration deliberately before enabling local long polling.",
        )

    def save(doc):
        current = doc["settings"]
        if current.get("bot_token") != token:
            current.clear()
            current.update(generation=secrets.token_hex(16), enabled_at=time.time(), cursor=0)
        current.update(
            bot_token=token,
            bot_username=str(identity.get("username", "")),
            enabled=body.enabled,
            allow_controls=body.allow_controls,
            allowed_users=list(dict.fromkeys(body.allowed_users)),
            last_status="Bot token verified; polling enabled"
            if body.enabled
            else "Bot token verified; polling disabled",
        )
        current["generation"] = secrets.token_hex(16)
        current.pop("pending_confirmations", None)

    vault().update(save)
    await worker.restart()
    return status()


def pairing_code():
    if not config().get("bot_token"):
        raise HTTPException(409, "Save a verified bot token first")
    code = secrets.token_urlsafe(18)
    vault().update(
        lambda d: d["settings"].update(
            pair_hash=hashlib.sha256(code.encode()).hexdigest(), pair_expires=time.time() + 600
        )
    )
    return {
        "command": "/pair " + code,
        "expires_in_seconds": 600,
        "message": "Send this once in your private bot chat. It links that numeric Telegram user ID.",
    }


def remove():
    vault().update(lambda d: d["settings"].clear())


def _claim(update_id, generation):
    claimed = False

    def save(doc):
        nonlocal claimed
        c = doc["settings"]
        if (
            c.get("enabled")
            and c.get("generation") == generation
            and update_id >= c.get("cursor", 0)
        ):
            c["cursor"] = update_id + 1
            c["last_status"] = "Update claimed; outcome pending"
            claimed = True

    vault().update(save)
    return claimed


def _authorized(c, sender, generation):
    return (
        c.get("enabled")
        and c.get("generation") == generation
        and sender in c.get("allowed_users", [])
    )


async def handle(update, generation):
    from app import database as db
    from app.api.routes import security
    from app.models.task import Goal
    from app.models.workflow import Workflow

    message = update.get("message")
    if not isinstance(message, dict):
        return
    sender = str(message.get("from", {}).get("id", ""))
    destination = message.get("chat", {})
    if destination.get("type") != "private" or str(destination.get("id")) != sender:
        return
    text = message.get("text")
    if not isinstance(text, str) or not 0 < len(text) <= 8000:
        return
    c = config()
    if c.get("generation") != generation or not c.get("enabled"):
        return
    if isinstance(message.get("date"), int) and message["date"] < c.get("enabled_at", 0) - 60:
        return
    if text.startswith("/pair "):
        success = False

        def pair(doc):
            nonlocal success
            cfg = doc["settings"]
            digest = hashlib.sha256(text[6:].strip().encode()).hexdigest()
            if (
                cfg.get("generation") == generation
                and cfg.get("pair_expires", 0) > time.time()
                and secrets.compare_digest(digest, cfg.get("pair_hash", ""))
                and len(cfg.get("allowed_users", [])) < 10
            ):
                cfg["allowed_users"] = list(dict.fromkeys([*cfg.get("allowed_users", []), sender]))
                cfg.pop("pair_hash", None)
                cfg.pop("pair_expires", None)
                success = True

        vault().update(pair)
        if not success:
            return
        answer = "Paired with Javo. Send /help. Only your private chat is authorized."
    else:
        if not _authorized(c, sender, generation):
            return
        command = text.split(maxsplit=1)[0].lower()
        if command in {"/start", "/help"}:
            answer = "/status /goals /workflows /pause /stop /resume. Ordinary messages chat with your configured OpenAI/Gemini model. Publishing and workflow approvals must use their exact review screens."
        elif command == "/status":
            state = await security.autopilot_status()
            answer = state.message
        elif command in {"/goals", "/workflows"}:
            model = Goal if command == "/goals" else Workflow
            async with db.async_session_factory() as session:
                rows = (
                    (
                        await session.execute(
                            select(model).where(model.user_id.in_(OWNER_IDS)).limit(10)
                        )
                    )
                    .scalars()
                    .all()
                )
                answer = (
                    "\n".join(
                        f"{row.id}: {getattr(row, 'title', getattr(row, 'name', 'Saved work'))}"
                        for row in rows
                    )
                    or "No saved records."
                )
        elif command in {"/pause", "/stop", "/resume", "/confirm"}:
            if not c.get("allow_controls"):
                answer = "Runtime commands are disabled. Enable them deliberately in Javo Telegram settings."
            else:
                async with db.async_session_factory() as session:
                    if command == "/pause":
                        answer = (await security.pause_autopilot(session)).message
                    elif command == "/stop":
                        answer = (await security.emergency_stop(session=session)).message
                    elif command == "/resume":
                        nonce = secrets.token_urlsafe(12)
                        vault().update(
                            lambda d: (
                                d["settings"]
                                .setdefault("pending_confirmations", {})
                                .update(
                                    {
                                        sender: {
                                            "nonce": nonce,
                                            "expires": time.time() + 60,
                                            "generation": generation,
                                        }
                                    }
                                )
                            )
                        )
                        answer = (
                            "Resume releases eligible saved work and clears emergency stop. Confirm within60seconds: /confirm "
                            + nonce
                        )
                    else:
                        approved = False

                        def consume(doc):
                            nonlocal approved
                            cfg = doc["settings"]
                            pending = cfg.setdefault("pending_confirmations", {}).pop(sender, None)
                            approved = bool(
                                _authorized(cfg, sender, generation)
                                and cfg.get("allow_controls")
                                and pending
                                and pending["expires"] > time.time()
                                and secrets.compare_digest(
                                    text.removeprefix("/confirm ").strip(), pending["nonce"]
                                )
                            )

                        vault().update(consume)
                        answer = (
                            (await security.resume_autopilot(session)).message
                            if approved
                            else "Confirmation invalid, expired or revoked. Request /resume again."
                        )
        elif text.startswith("/"):
            answer = "Unsupported command. Send /help. No action was executed."
        else:
            turns = c.get("conversations", {}).get(sender, [])[-4:]
            try:
                response = await chat.reply(text, turns)
                answer = response["response_text"]
            except HTTPException:
                answer = "Javo chat is unavailable. Check API key, selected model, activation/budget and emergency-stop status in the desktop app."

            def remember(doc):
                cfg = doc["settings"]
                if _authorized(cfg, sender, generation):
                    cfg.setdefault("conversations", {})[sender] = [
                        *turns,
                        {"role": "user", "text": text[:4000]},
                        {"role": "assistant", "text": answer[:4000]},
                    ][-4:]

            vault().update(remember)
    current = config()
    if not _authorized(current, sender, generation):
        return
    # One bounded delivery; ambiguous failures never cause an automatic resend.
    result = await bot_call(
        current["bot_token"],
        "sendMessage",
        {"chat_id": sender, "text": answer[:4000], "link_preview_options": {"is_disabled": True}},
    )
    if not isinstance(result, dict) or not isinstance(result.get("message_id"), int):
        raise HTTPException(502, "Telegram delivery is unconfirmed")
    vault().update(lambda d: d["settings"].update(last_status="Reply confirmed by Telegram"))


class TelegramWorker:
    task = None

    @property
    def running(self):
        return self.task is not None and not self.task.done()

    async def start(self):
        if not self.running:
            self.task = asyncio.create_task(self.loop())

    async def stop(self):
        if self.task:
            self.task.cancel()
            await asyncio.gather(self.task, return_exceptions=True)
            self.task = None

    async def restart(self):
        await self.stop()
        await self.start()

    async def loop(self):
        while True:
            try:
                c = config()
                if not c.get("enabled") or not c.get("bot_token"):
                    await asyncio.sleep(3)
                    continue
                updates = await bot_call(
                    c["bot_token"],
                    "getUpdates",
                    {
                        "offset": c.get("cursor", 0),
                        "timeout": 20,
                        "limit": 20,
                        "allowed_updates": ["message"],
                    },
                )
                if not isinstance(updates, list):
                    raise ValueError("Invalid updates")
                if not updates:
                    await asyncio.sleep(0.25)
                for update in updates:
                    update_id = update.get("update_id")
                    if type(update_id) is not int or update_id < 0:
                        continue
                    if _claim(update_id, c["generation"]):
                        try:
                            await handle(update, c["generation"])
                        except Exception:
                            vault().update(
                                lambda d: d["settings"].update(
                                    last_status="Update failed or delivery unknown; not automatically replayed"
                                )
                            )
            except asyncio.CancelledError:
                raise
            except Exception:
                try:
                    vault().update(
                        lambda d: d["settings"].update(
                            last_status="Connection unavailable; check bot token, network or another active bot listener"
                        )
                    )
                except Exception:
                    pass
                await asyncio.sleep(5)


worker = TelegramWorker()
