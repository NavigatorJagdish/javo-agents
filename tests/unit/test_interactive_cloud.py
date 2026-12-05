"""Cancellation and conservative billing contracts; no network or real spend."""

import asyncio
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app.config import Settings
from app.core.ai_router import AIRouter, AIResponse
from app.core.control_state import ControlStateStore
from app.core.resource_manager import ResourceManager, WorkAdmissionRefused
from app.core.usage_ledger import BudgetDenied
from app.services import chat, provider_settings


@pytest.mark.asyncio
@pytest.mark.parametrize("stage", ["inventory", "generation"])
async def test_emergency_cancels_chat_without_cancelling_telegram_parent(tmp_path, monkeypatch, stage):
    manager = ResourceManager(ControlStateStore(str(tmp_path / "control.json")))
    monkeypatch.setattr(manager, "get_metrics", lambda: SimpleNamespace(memory_available_mb=1024))
    monkeypatch.setattr(chat, "get_resource_manager", lambda: manager)
    monkeypatch.setattr(chat, "selected_provider", lambda provider: "openai")
    monkeypatch.setattr(
        chat.provider_settings,
        "effective",
        lambda: {
            "providers": {"openai": {"enabled": True, "api_key": "synthetic-key"}},
        },
    )
    started = asyncio.Event()

    async def inventory(provider, **kwargs):
        assert provider == "openai"
        if stage == "inventory":
            started.set()
            await asyncio.Event().wait()
        return {
            "recommended": "gpt-6-luna",
            "models": [{"id": "gpt-6-luna", "selectable": True}],
        }

    monkeypatch.setattr(chat.model_inventory, "inventory", inventory)

    async def generate(*args, **kwargs):
        started.set()
        await asyncio.Event().wait()

    monkeypatch.setattr(chat, "get_ai_router", lambda: SimpleNamespace(generate=generate))

    async def parent():
        try:
            await chat.reply("hello", [])
        except HTTPException as error:
            assert error.status_code == 409
        return "listener survived"

    task = asyncio.create_task(parent())
    await asyncio.wait_for(started.wait(), 2)
    manager.trigger_emergency_stop()
    assert await asyncio.wait_for(task, 2) == "listener survived"
    assert not manager._executions and not manager._interactive_pending
    with pytest.raises(WorkAdmissionRefused):
        await manager.run_interactive("blocked", generate)


@pytest.mark.asyncio
async def test_parent_cancel_cleans_registered_cloud_request(tmp_path, monkeypatch):
    manager = ResourceManager(ControlStateStore(str(tmp_path / "control.json")))
    monkeypatch.setattr(manager, "get_metrics", lambda: SimpleNamespace(memory_available_mb=1024))
    started = asyncio.Event()
    cancelled = asyncio.Event()

    async def generate():
        started.set()
        try:
            await asyncio.Event().wait()
        finally:
            cancelled.set()

    task = asyncio.create_task(manager.run_interactive("cancel", generate))
    await asyncio.wait_for(started.wait(), 2)
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert cancelled.is_set() and not manager._executions and not manager._active_tasks


@pytest.mark.asyncio
async def test_local_interaction_reserves_worker_capacity_and_respects_headroom(tmp_path, monkeypatch):
    manager = ResourceManager(ControlStateStore(str(tmp_path / "control.json")))
    metrics = SimpleNamespace(memory_available_mb=manager.profile.memory_headroom_mb, memory_percent=10, cpu_percent=0)
    monkeypatch.setattr(manager, "get_metrics", lambda: metrics)
    manager.resume()

    async def generate():
        assert not manager.can_accept_work()[0]
        return "local response"

    assert await manager.run_interactive("local", generate, local_inference=True) == "local response"
    assert manager.can_accept_work()[0]
    metrics.memory_available_mb = manager.profile.memory_headroom_mb - 1
    with pytest.raises(WorkAdmissionRefused, match="CPU or RAM"):
        await manager.run_interactive("blocked-local", generate, local_inference=True)


@pytest.mark.asyncio
@pytest.mark.parametrize("recover", [True, False])
async def test_local_voice_wait_rechecks_headroom_before_launching_model(tmp_path, monkeypatch, recover):
    manager = ResourceManager(ControlStateStore(str(tmp_path / "control.json")))
    headroom = manager.profile.memory_headroom_mb
    checks = invocations = 0

    def metrics():
        nonlocal checks
        checks += 1
        return SimpleNamespace(
            memory_available_mb=headroom if recover and checks >= 2 else headroom - 1,
            memory_percent=10, cpu_percent=0,
        )

    async def generate():
        nonlocal invocations
        invocations += 1
        return "spoken response"

    monkeypatch.setattr(manager, "get_metrics", metrics)
    work = manager.run_interactive("voice-after-whisper", generate, local_inference=True, wait_for_headroom=True)
    if recover:
        assert await work == "spoken response"
        assert checks == 2 and invocations == 1
    else:
        with pytest.raises(WorkAdmissionRefused, match="CPU or RAM"):
            await work
        assert checks == 5 and invocations == 0
    assert not manager._interactive_pending


@pytest.mark.asyncio
@pytest.mark.parametrize("outcome", ["unknown_usage", "failure"])
async def test_cloud_unknown_usage_or_outcome_never_records_fake_zero(
    tmp_path, monkeypatch, outcome
):
    settings = Settings(
        provider_config_path=str(tmp_path / "providers.enc"),
        usage_ledger_path=str(tmp_path / "usage.sqlite"),
        encryption_key="synthetic-cloud-hold-" * 3,
    )
    monkeypatch.setattr(provider_settings, "get_settings", lambda: settings)
    provider_settings.update_provider(
        "openai", {"enabled": True, "api_key": "synthetic-key", "model": "gpt-6-luna"}
    )
    provider_settings.update_ai_settings(
        {"cloud_execution_authorized": True, "ai_daily_budget": 1, "ai_monthly_budget": 1}
    )
    router = AIRouter()

    async def generate(*args):
        if outcome == "failure":
            raise OSError("synthetic uncertain network outcome")
        return AIResponse(
            content="fixture", provider="openai", model="gpt-6-luna", usage_reported=False
        )

    monkeypatch.setattr(router, "_call_openai", generate)
    if outcome == "failure":
        with pytest.raises(OSError):
            await router.generate("hello", provider="openai")
    else:
        await router.generate("hello", provider="openai")
    summary = router.get_provider_status()["usage"]
    if outcome == "failure":
        assert summary["unresolved_reserved_usd"] > 0
    else:
        assert summary["daily_spend_usd"] > 0 and summary["requests_with_unknown_token_usage"] == 1
    provider_settings.update_ai_settings({"ai_daily_budget": 0})
    with pytest.raises((RuntimeError, BudgetDenied)):
        await router.generate("again", provider="openai")


@pytest.mark.parametrize(
    "value",
    ["https://example.com:bad/x", "https://[::1/x", "http://127.0.0.1/x", "https://192.168.1.1/x"],
)
def test_invalid_or_private_media_urls_are_clear_client_errors(value):
    from app.services.social_publishing import public_media_url

    with pytest.raises(HTTPException) as error:
        public_media_url(value)
    assert error.value.status_code == 422
