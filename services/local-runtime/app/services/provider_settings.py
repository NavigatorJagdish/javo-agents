"""Durable provider configuration shared by the owner API and AI router."""

from __future__ import annotations

import hashlib
import re
from urllib.parse import urlsplit

from app.config import get_settings
from app.core.provider_store import ProviderVault, VaultUnavailable
from app.services import managed_ollama

PROVIDERS = {"ollama", "gemini", "openai"}
AI_FIELDS = {
    "default_ai_provider",
    "ai_daily_budget",
    "ai_monthly_budget",
    "max_tokens_per_request",
    "cloud_execution_authorized",
}


def vault() -> ProviderVault:
    settings = get_settings()
    return ProviderVault(settings.provider_config_path, settings.encryption_key)


def effective(saved: dict | None = None) -> dict:
    s = get_settings()
    if saved is None:
        saved = vault().read()
    managed = bool(managed_ollama.installed_engine())
    providers = {
        "ollama": {
            "enabled": managed,
            "model": managed_ollama.MODEL if managed else s.ollama_default_model,
            "base_url": managed_ollama.ENDPOINT if managed else s.ollama_base_url,
            "api_key": None,
        },
        "gemini": {
            "enabled": bool(s.gemini_api_key),
            "model": s.gemini_model,
            "base_url": None,
            "api_key": s.gemini_api_key,
        },
        "openai": {
            "enabled": bool(s.openai_api_key),
            "model": s.openai_model,
            "base_url": s.openai_base_url,
            "api_key": s.openai_api_key,
        },
    }
    for name in PROVIDERS:
        providers[name].update(saved["providers"].get(name, {}))
    settings = {name: getattr(s, name, False) for name in AI_FIELDS}
    settings.update(saved["settings"])
    return {"providers": providers, "settings": settings}


def metadata() -> list[dict]:
    result = [
        {
            "name": name,
            "enabled": cfg["enabled"],
            "model": cfg["model"],
            "base_url": cfg["base_url"],
            "has_api_key": bool(cfg["api_key"]),
        }
        for name, cfg in effective()["providers"].items()
    ]
    for item in result:
        try:
            _validate_url(item["name"], item["base_url"])
        except ValueError:
            # Legacy environment endpoints may contain credentials or query secrets.
            item["base_url"] = None
    return result


def _validate_url(name: str, value: str | None) -> None:
    if name == "gemini":
        if value is not None:
            raise ValueError("Gemini uses its official endpoint; custom base URL is unsupported")
        return
    try:
        url = urlsplit(value or "")
        port = url.port
    except ValueError:
        raise ValueError("Invalid provider endpoint") from None
    if (
        not url.hostname
        or url.username
        or url.password
        or url.query
        or url.fragment
        or (port is not None and not 1 <= port <= 65535)
    ):
        raise ValueError("Provider endpoint must not contain credentials, query or fragment")
    local = url.hostname.lower() in {"localhost", "127.0.0.1", "::1"}
    if name == "ollama" and not local:
        raise ValueError("Local Ollama must use a loopback endpoint")
    if url.scheme != "https" and not (url.scheme == "http" and local):
        raise ValueError("Remote provider endpoints require HTTPS")


def update_provider(name: str, patch: dict) -> list[dict]:
    if name not in PROVIDERS:
        raise KeyError("Unknown AI provider")
    if set(patch) - {"enabled", "model", "base_url", "api_key"}:
        raise ValueError("Unknown provider fields")
    if "model" in patch and (
        not isinstance(patch["model"], str)
        or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}", patch["model"])
    ):
        raise ValueError("Model must be a nonempty supported identifier")
    if "api_key" in patch:
        key = patch["api_key"]
        if key is not None and (not isinstance(key, str) or not 1 <= len(key) <= 4096):
            raise ValueError("Provider key must be a nonempty string or null to remove it")
        if name == "ollama" and key:
            raise ValueError("Local Ollama does not accept a cloud API key")
        if key is None and "enabled" not in patch and name != "ollama":
            patch = {**patch, "enabled": False}
    if "enabled" in patch and not isinstance(patch["enabled"], bool):
        raise ValueError("Enabled must be boolean")
    if "base_url" in patch:
        _validate_url(name, patch["base_url"])

    def mutate(document):
        current = document["providers"].get(name, {})
        document["providers"][name] = {**current, **patch}
        if name == "gemini" and any(
            field in patch and patch[field] != current.get(field)
            for field in ("api_key", "enabled", "model")
        ):
            document["settings"].pop("gemini_test_key_hash", None)

    vault().update(mutate)
    return metadata()


class ProviderChanged(VaultUnavailable):
    """The saved credentials changed while an external inventory was read."""


def _require_snapshot(document, saved, name, *, make_default=False):
    compare = {"gemini_test_key_hash"} if name == "gemini" else set()
    if make_default:
        compare.add("default_ai_provider")
    if document["providers"].get(name) != saved["providers"].get(name) or any(
        document["settings"].get(field) != saved["settings"].get(field) for field in compare
    ):
        raise ProviderChanged("Provider settings changed while checking the key. Review the saved settings and retry.")


def save_discovered(name, *, saved, key, model, enabled, make_default):
    def save(document):
        _require_snapshot(document, saved, name, make_default=make_default)
        current = effective(document)
        keep_free_test = name == "gemini" and gemini_test_enabled(current) and (
            current["providers"][name]["api_key"] == key and enabled
        )
        document["providers"][name] = {
            "api_key": key, "model": model, "enabled": enabled,
            "base_url": "https://api.openai.com/v1" if name == "openai" else None,
        }
        if name == "gemini" and not keep_free_test:
            document["settings"].pop("gemini_test_key_hash", None)
        if make_default:
            document["settings"]["default_ai_provider"] = name

    vault().update(save)
    return next(item for item in metadata() if item["name"] == name)


def update_ai_settings(patch: dict) -> dict:
    if set(patch) - AI_FIELDS:
        raise ValueError("Only AI defaults and budgets can be edited here")
    if "default_ai_provider" in patch and patch["default_ai_provider"] not in PROVIDERS:
        raise ValueError("Unknown default AI provider")
    if "max_tokens_per_request" in patch and not 1 <= patch["max_tokens_per_request"] <= 32768:
        raise ValueError("Max tokens must be between 1 and 32768")
    for name in ("ai_daily_budget", "ai_monthly_budget"):
        if name in patch and (
            isinstance(patch[name], bool)
            or not isinstance(patch[name], (int, float))
            or not 0 <= patch[name] <= 10000
        ):
            raise ValueError("Budget must be finite and between zero and10000USD")
    if (
        "cloud_execution_authorized" in patch
        and type(patch["cloud_execution_authorized"]) is not bool
    ):
        raise ValueError("Cloud activation requires an explicit boolean choice")

    def save(document):
        document["settings"].update(patch)
        if patch.get("cloud_execution_authorized") is True:
            document["settings"].pop("gemini_test_key_hash", None)

    vault().update(save)
    return effective()["settings"]


def remove_credentials(name: str) -> list[dict]:
    return update_provider(name, {"api_key": None, "enabled": False})


GEMINI_TEST_MODEL = "gemini-2.5-flash-lite"
GEMINI_TEST_DAILY_REQUESTS = 10
GEMINI_FREE_MODELS = ("gemini-3.5-flash-lite", "gemini-3.1-flash-lite", GEMINI_TEST_MODEL)


def gemini_test_enabled(document):
    provider = document["providers"]["gemini"]
    key = provider["api_key"]
    return bool(
        provider["enabled"]
        and key
        and provider["model"] in GEMINI_FREE_MODELS
        and document["settings"].get("gemini_test_key_hash")
        == hashlib.sha256(key.encode()).hexdigest()
    )


def enable_gemini_test(key=None, *, model=GEMINI_TEST_MODEL, saved=None):
    """Bind consent to the exact project key and the reviewed text model."""
    if model not in GEMINI_FREE_MODELS:
        raise ValueError("Choose a supported Gemini Free Tier model")
    existing = effective()["providers"]["gemini"]["api_key"]
    key = key or existing
    if not key or not re.fullmatch(r"[A-Za-z0-9_-]{20,256}", key):
        raise ValueError("Enter a valid Gemini API key")

    def save(document):
        if saved is not None:
            _require_snapshot(document, saved, "gemini", make_default=True)
            if document["settings"].get("cloud_execution_authorized") != saved["settings"].get("cloud_execution_authorized"):
                raise ProviderChanged("API activation changed while checking the key. Review the saved settings and retry.")
        document["providers"]["gemini"] = {
            "api_key": key,
            "enabled": True,
            "model": model,
        }
        document["settings"].update(
            default_ai_provider="gemini",
            gemini_test_key_hash=hashlib.sha256(key.encode()).hexdigest(),
            cloud_execution_authorized=False,
        )

    vault().update(save)


def disable_gemini_test():
    vault().update(lambda document: document["settings"].pop("gemini_test_key_hash", None))
