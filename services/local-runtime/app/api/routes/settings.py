"""Application settings, AI provider configuration, and backup/restore routes."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, SecretStr, ConfigDict
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_session
from app.services.backup_service import BackupService
from app.core.provider_store import VaultUnavailable
from app.core.usage_ledger import LedgerUnavailable
from app.services import provider_settings

router = APIRouter(prefix="/settings", tags=["settings"])

# Runtime mutable overrides layered on top of Settings


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------
class SettingsResponse(BaseModel):
    cloud_execution_authorized: bool = False
    app_name: str
    app_version: str
    debug: bool
    log_level: str
    default_ai_provider: str
    ai_daily_budget: float
    ai_monthly_budget: float
    max_tokens_per_request: int
    max_concurrent_agents: int
    cpu_limit_percent: float
    memory_limit_percent: float
    require_device_approval: bool
    content_root: str
    upload_dir: str
    backup_dir: str


class SettingsUpdate(BaseModel):
    cloud_execution_authorized: Optional[bool] = Field(default=None, strict=True)
    model_config = ConfigDict(extra="forbid")
    log_level: Optional[str] = None
    default_ai_provider: Optional[str] = None
    ai_daily_budget: Optional[float] = Field(default=None, ge=0.0)
    ai_monthly_budget: Optional[float] = Field(default=None, ge=0.0)
    max_tokens_per_request: Optional[int] = Field(default=None, ge=1)
    max_concurrent_agents: Optional[int] = Field(default=None, ge=1)
    cpu_limit_percent: Optional[float] = Field(default=None, ge=10.0, le=100.0)
    memory_limit_percent: Optional[float] = Field(default=None, ge=10.0, le=100.0)
    require_device_approval: Optional[bool] = None


class AIProviderInfo(BaseModel):
    name: str
    enabled: bool
    model: str
    base_url: Optional[str] = None
    has_api_key: bool = False


class AIProviderUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    enabled: Optional[bool] = None
    model: Optional[str] = None
    base_url: Optional[str] = None
    api_key: Optional[SecretStr] = None


class BackupInfo(BaseModel):
    filename: str
    path: str
    size_bytes: int
    created_at: str
    encrypted: bool = False


class RestoreRequest(BaseModel):
    filename: str


class RestoreResponse(BaseModel):
    restored_from: str
    status: str
    message: str


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def _effective_settings() -> SettingsResponse:
    s = get_settings()
    data = {
        "app_name": s.app_name,
        "app_version": s.app_version,
        "debug": s.debug,
        "log_level": s.log_level,
        "default_ai_provider": s.default_ai_provider,
        "ai_daily_budget": s.ai_daily_budget,
        "ai_monthly_budget": s.ai_monthly_budget,
        "max_tokens_per_request": s.max_tokens_per_request,
        "max_concurrent_agents": s.max_concurrent_agents,
        "cpu_limit_percent": s.cpu_limit_percent,
        "memory_limit_percent": s.memory_limit_percent,
        "require_device_approval": s.require_device_approval,
        "content_root": s.content_root,
        "upload_dir": s.upload_dir,
        "backup_dir": s.backup_dir,
    }
    data.update(provider_settings.effective()["settings"])
    return SettingsResponse(**data)


def _init_providers() -> dict[str, dict[str, Any]]:
    return {cfg["name"]: cfg for cfg in provider_settings.metadata()}


def _resolve_sqlite_path() -> Optional[Path]:
    url = get_settings().database_url
    prefix = "sqlite+aiosqlite:///"
    if url.startswith(prefix):
        return Path(url[len(prefix) :]).resolve()
    return None


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
@router.get("/", response_model=SettingsResponse)
async def get_all_settings() -> SettingsResponse:
    """Return effective application settings (sensitive keys excluded)."""
    try:
        return _effective_settings()
    except VaultUnavailable as error:
        raise HTTPException(503, str(error)) from None


@router.get("/cloud-models")
def cloud_models():
    from app.services.cloud_pricing import catalog

    return catalog()


@router.put("/", response_model=SettingsResponse)
def update_settings(body: SettingsUpdate) -> SettingsResponse:
    try:
        provider_settings.update_ai_settings(body.model_dump(exclude_unset=True, exclude_none=True))
        return _effective_settings()
    except VaultUnavailable as error:
        raise HTTPException(503, str(error)) from None
    except ValueError as error:
        raise HTTPException(422, str(error)) from None


@router.get("/ai-providers", response_model=list[AIProviderInfo])
async def list_ai_providers() -> list[AIProviderInfo]:
    """List configured AI providers and their active models."""
    try:
        return [AIProviderInfo(**cfg) for cfg in provider_settings.metadata()]
    except VaultUnavailable as error:
        raise HTTPException(503, str(error)) from None


@router.get("/ai-usage")
def ai_usage_summary() -> dict:
    """Persisted counters only; reading this endpoint makes no provider calls."""
    from app.core.ai_router import get_ai_router

    try:
        return get_ai_router().get_provider_status()["usage"]
    except (VaultUnavailable, LedgerUnavailable):
        raise HTTPException(
            503, "AI usage accounting is unavailable; no zero-usage result can be confirmed"
        ) from None


@router.put("/ai-providers/{name}", response_model=AIProviderInfo)
def update_ai_provider(name: str, body: AIProviderUpdate) -> AIProviderInfo:
    """Update configuration for an AI provider (ollama, gemini, openai)."""
    key = name.lower()
    if key not in provider_settings.PROVIDERS:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=f"AI provider '{name}' not found"
        )

    patch = body.model_dump(exclude_unset=True)
    if body.api_key is not None:
        patch["api_key"] = body.api_key.get_secret_value()
    try:
        providers = provider_settings.update_provider(key, patch)
        return AIProviderInfo(**next(cfg for cfg in providers if cfg["name"] == key))
    except VaultUnavailable as error:
        raise HTTPException(503, str(error)) from None
    except ValueError as error:
        raise HTTPException(422, str(error)) from None


@router.delete("/ai-providers/{name}/credentials", response_model=AIProviderInfo)
def remove_provider_credentials(name: str) -> AIProviderInfo:
    if name not in provider_settings.PROVIDERS:
        raise HTTPException(404, "AI provider not found")
    try:
        providers = provider_settings.remove_credentials(name)
        return AIProviderInfo(**next(cfg for cfg in providers if cfg["name"] == name))
    except VaultUnavailable as error:
        raise HTTPException(503, str(error)) from None


@router.post("/ai-providers/ollama/check")
async def check_local_provider() -> dict:
    from app.services.model_readiness import check_local_model

    return await check_local_model()


@router.post("/ai-providers/{name}/check")
async def check_cloud_provider(name: str):
    import httpx
    import json

    if name not in {"openai", "gemini"}:
        raise HTTPException(404, "Cloud provider not found")
    cfg = provider_settings.effective()["providers"][name]
    if not cfg["enabled"] or not cfg["api_key"]:
        raise HTTPException(409, "Save and enable this API provider first")
    if name == "openai" and cfg["base_url"].rstrip("/") != "https://api.openai.com/v1":
        raise HTTPException(422, "Use the official OpenAI endpoint for this connection test")
    url = (
        "https://api.openai.com/v1/models"
        if name == "openai"
        else "https://generativelanguage.googleapis.com/v1beta/models"
    )
    headers = (
        {"Authorization": "Bearer " + cfg["api_key"]}
        if name == "openai"
        else {"x-goog-api-key": cfg["api_key"]}
    )
    try:
        async with httpx.AsyncClient(timeout=8, trust_env=False, follow_redirects=False) as client:
            async with client.stream("GET", url, headers=headers) as response:
                response.raise_for_status()
                payload = bytearray()
                async for chunk in response.aiter_bytes():
                    payload.extend(chunk)
                    if len(payload) > 1024 * 1024:
                        raise ValueError("Inventory too large")
                data = json.loads(payload)
        names = [
            str(m.get("id") or m.get("name", "")).removeprefix("models/")
            for m in data.get("data", data.get("models", []))[:1000]
        ]
        present = cfg["model"] in names
        return {
            "reachable": True,
            "model_listed": present,
            "message": "API key accepted; selected model is listed. Generation is a separate chat test."
            if present
            else "API key accepted. Selected model was not in this inventory; choose an available reviewed model.",
        }
    except Exception:
        raise HTTPException(
            503,
            "API connection could not be confirmed. Check the saved key, endpoint and network; no generation was requested.",
        ) from None


@router.get("/provider-storage")
def provider_storage_status() -> dict:
    storage = provider_settings.vault()
    try:
        storage.read()
        return {"available": storage.protection != "unavailable", "protection": storage.protection}
    except VaultUnavailable:
        return {"available": False, "protection": "locked"}


@router.post("/backup", response_model=BackupInfo, status_code=status.HTTP_201_CREATED)
def create_backup(session: AsyncSession = Depends(get_session)) -> BackupInfo:
    """Create an encrypted online SQLite snapshot with a configured persistent key."""
    del session  # ensures DB initialization before backup
    settings = get_settings()
    if not settings.encryption_key or len(settings.encryption_key) < 32:
        raise HTTPException(
            503, "Configure and securely retain a persistent backup encryption key first"
        )
    db_path = _resolve_sqlite_path()
    if db_path is None or not db_path.is_file():
        raise HTTPException(409, "Local SQLite database is unavailable; no backup created")
    service = BackupService(backup_dir=settings.backup_dir, encryption_key=settings.encryption_key)
    try:
        result = service.create_sqlite_backup(db_path)
    except Exception:
        raise HTTPException(503, "Database snapshot failed; no verified backup available") from None
    return BackupInfo(
        filename=result["backup_file"],
        path=result["path"],
        size_bytes=result["size_bytes"],
        created_at=result["created_at"],
        encrypted=True,
    )


@router.post("/restore", response_model=RestoreResponse)
async def restore_backup(body: RestoreRequest) -> RestoreResponse:
    """Never overwrite a database while runtime services hold active connections."""
    raise HTTPException(
        409,
        "Live restore is disabled. Stop runtime, verify/decrypt into empty staging, then perform an offline restore.",
    )


@router.get("/backups", response_model=list[BackupInfo])
async def list_backups() -> list[BackupInfo]:
    """List available backup files."""
    backup_dir = Path(get_settings().backup_dir).resolve()
    if not backup_dir.exists():
        return []

    backups: list[BackupInfo] = []
    entries = list(backup_dir.glob("*.db")) + list(backup_dir.glob("*.jbackup"))
    for entry in sorted(entries, key=lambda p: p.stat().st_mtime, reverse=True):
        stat = entry.stat()
        backups.append(
            BackupInfo(
                filename=entry.name,
                path=str(entry),
                size_bytes=stat.st_size,
                created_at=datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat(),
                encrypted=entry.suffix == ".jbackup",
            )
        )
    return backups


class GeminiTestSetup(BaseModel):
    model_config = ConfigDict(extra="forbid")
    api_key: SecretStr | None = Field(default=None, max_length=256)
    confirmed_free_project: bool = Field(strict=True)


@router.get("/gemini-test")
def get_gemini_test():
    return {
        "enabled": provider_settings.gemini_test_enabled(provider_settings.effective()),
        "model": provider_settings.effective()["providers"]["gemini"]["model"],
        "daily_requests": provider_settings.GEMINI_TEST_DAILY_REQUESTS,
    }


@router.put("/gemini-test")
async def save_gemini_test(body: GeminiTestSetup):
    if not body.confirmed_free_project:
        raise HTTPException(
            422, "Confirm your Gemini project is on the Free tier without active billing."
        )
    try:
        from app.services.model_inventory import discover

        key = body.api_key.get_secret_value().strip() if body.api_key else (
            provider_settings.effective()["providers"]["gemini"]["api_key"]
        )
        if not key:
            raise ValueError("Enter a Gemini API key")
        rows = await discover("gemini", key, refresh=True)
        chosen = next((model for model in provider_settings.GEMINI_FREE_MODELS if model in rows), None)
        if not chosen:
            raise HTTPException(409, "Google did not list a compatible Free Tier text model for this project.")
        provider_settings.enable_gemini_test(key, model=chosen)
    except ValueError as error:
        raise HTTPException(422, str(error)) from None
    except VaultUnavailable:
        raise HTTPException(503, "Encrypted provider storage is unavailable.") from None
    return get_gemini_test()


@router.delete("/gemini-test")
def stop_gemini_test():
    provider_settings.disable_gemini_test()
    return get_gemini_test()


@router.get("/ai-providers/{name}/models")
async def list_provider_models(name: str, refresh: bool = False):
    from app.services.model_inventory import inventory
    return await inventory(name, refresh=refresh)
