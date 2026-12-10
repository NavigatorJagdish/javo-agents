"""Application configuration using Pydantic Settings."""

from __future__ import annotations

from typing import Optional, Literal
import secrets

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """Central configuration loaded from environment variables."""

    # Application
    app_name: str = "Javo Agents"
    app_version: str = "0.1.0"
    debug: bool = False
    log_level: str = "INFO"
    host: str = "127.0.0.1"
    port: int = 8000
    secret_key: str = Field(default_factory=lambda: secrets.token_urlsafe(32))
    owner_access_token: Optional[SecretStr] = None
    allowed_origins: list[str] = Field(
        default=["http://localhost:3000", "http://localhost:5173", "http://localhost:8080"]
    )

    # Database
    database_url: str = Field(default="sqlite+aiosqlite:///./javo_agents.db")
    database_echo: bool = False

    # Content paths
    content_root: str = Field(default="./content")
    upload_dir: str = Field(default="./uploads")
    backup_dir: str = Field(default="./backups")
    thumbnail_dir: str = Field(default="./thumbnails")
    n8n_install_dir: str | None = None
    n8n_node_executable: str | None = None

    # AI Providers
    ollama_base_url: str = "http://localhost:11434"
    ollama_default_model: str = "llama3.2"
    local_ai_root: str | None = None

    gemini_api_key: Optional[str] = None
    gemini_model: str = "gemini-2.5-flash-lite"

    openai_api_key: Optional[str] = None
    openai_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-6-luna"

    default_ai_provider: str = "openai"  # Cloud-first; legacy local use is opt-in.

    # AI Budget (Zero-Cost Default per Budget Guardian)
    ai_daily_budget: float = 0.0  # USD
    ai_monthly_budget: float = 0.0
    usage_ledger_path: Optional[str] = None  # Defaults beside the encrypted provider configuration.
    max_tokens_per_request: int = 4096

    # Official platform writes are off until the operator clears the release checklist.
    live_social_platforms: list[Literal["youtube", "facebook", "instagram"]] = Field(default_factory=list)

    # Scheduler
    scheduler_db_url: str = Field(default="sqlite:///./scheduler_jobs.db")
    scheduler_check_interval: int = 30  # seconds

    # Telegram
    telegram_bot_token: Optional[str] = None
    telegram_webhook_url: Optional[str] = None
    telegram_allowed_users: list[str] = Field(default=[])

    # Security
    encryption_key: Optional[str] = None
    provider_config_path: str = "./provider-config.enc"
    account_credentials_dir: Optional[str] = None  # Defaults beside provider configuration.
    token_expiry_hours: int = 24
    max_sessions_per_user: int = 5
    require_device_approval: bool = True

    control_state_path: str = "./runtime-control.json"

    # Resource limits
    # Zero selects a hardware-derived concurrency limit; explicit overrides remain bounded.
    max_concurrent_agents: int = Field(default=0, ge=0, le=256)
    max_queue_size: int = Field(default=100, ge=1, le=10000)
    resource_profile: Literal["auto", "low", "balanced", "performance"] = "auto"
    memory_headroom_mb: int = Field(default=1536, ge=512)
    cpu_limit_percent: float = 80.0
    memory_limit_percent: float = 80.0

    # FFmpeg
    ffmpeg_path: str = "ffmpeg"

    model_config = {
        "env_prefix": "JAVO_",
        "env_file": ".env",
        "env_file_encoding": "utf-8",
        "extra": "ignore",
    }


_settings: Optional[Settings] = None


def get_settings() -> Settings:
    """Get cached settings singleton."""
    global _settings
    if _settings is None:
        _settings = Settings()
    return _settings
