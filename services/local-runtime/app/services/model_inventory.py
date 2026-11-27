"""Discover project-visible model IDs through fixed official API origins."""

from datetime import date
from hashlib import sha256
import re
from time import monotonic

from fastapi import HTTPException

from app.services import provider_settings
from app.services.cloud_pricing import RATES, VALID_UNTIL
from app.services.official_http import official_json

MODEL_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,127}")
_cache = {}
_rejected = {}


def _scope(provider, key):
    return provider, sha256(key.encode()).digest()


async def discover(provider, key, *, refresh=False):
    if provider not in RATES:
        raise HTTPException(404, "Choose OpenAI or Gemini")
    scope = _scope(provider, key)
    if not refresh and scope in _cache:
        expires, rows = _cache[scope]
        if expires > monotonic():
            return rows
    models = {}
    if provider == "openai":
        response = await official_json(
            "GET", "https://api.openai.com/v1/models",
            headers={"Authorization": "Bearer " + key}, timeout=8, ai_errors=True,
        )
        rows = response.get("data")
        if not isinstance(rows, list):
            raise HTTPException(502, "OpenAI returned an invalid model inventory")
        for row in rows[:2000]:
            if not isinstance(row, dict):
                continue
            identifier = row.get("id", "")
            if isinstance(identifier, str) and MODEL_ID.fullmatch(identifier):
                models[identifier] = identifier
    else:
        page = None
        for _ in range(4):
            response = await official_json(
                "GET", "https://generativelanguage.googleapis.com/v1beta/models",
                params={"pageSize": 500, **({"pageToken": page} if page else {})},
                headers={"x-goog-api-key": key}, timeout=8, ai_errors=True,
            )
            rows = response.get("models", [])
            if not isinstance(rows, list):
                raise HTTPException(502, "Gemini returned an invalid model inventory")
            for row in rows[:500]:
                if not isinstance(row, dict):
                    continue
                name = row.get("name")
                if not isinstance(name, str) or not name.startswith("models/"):
                    continue
                identifier = name.removeprefix("models/")
                methods = row.get("supportedGenerationMethods") or []
                if MODEL_ID.fullmatch(identifier) and isinstance(methods, list) and "generateContent" in methods:
                    models[identifier] = str(row.get("displayName") or identifier)[:128]
            page = response.get("nextPageToken")
            if not isinstance(page, str) or not 0 < len(page) <= 2048:
                break
    if len(_cache) >= 16:
        _cache.pop(next(iter(_cache)))
    _cache[scope] = monotonic() + 120, models
    return models


def mark_unavailable(provider, key, model):
    if len(_rejected) >= 128:
        _rejected.pop(next(iter(_rejected)))
    _rejected[(*_scope(provider, key), model)] = monotonic() + 900


def model_allowed(provider, key, identifier, free_test):
    if _rejected.get((*_scope(provider, key), identifier), 0) > monotonic():
        return False
    if free_test:
        return provider == "gemini" and identifier in provider_settings.GEMINI_FREE_MODELS
    return date.today() <= VALID_UNTIL and identifier in RATES[provider]


def recommend(provider, key, choices, *, free_test=False, preferred=None):
    available = {name for name in choices if model_allowed(provider, key, name, free_test)}
    if preferred in available:
        return preferred
    if free_test:
        return next((model for model in provider_settings.GEMINI_FREE_MODELS if model in available), None)
    # Prefer a lower-cost reviewed model if the previous default is unavailable.
    return min(available, default=None, key=lambda model: (sum(RATES[provider][model]), model))


async def configure(provider, replacement_key, *, enabled=True, make_default=False):
    if provider not in RATES:
        raise HTTPException(404, "Choose OpenAI or Gemini")
    saved = provider_settings.vault().read()
    document = provider_settings.effective(saved)
    cfg = document["providers"][provider]
    key = replacement_key if replacement_key is not None else cfg["api_key"]
    if not key or not re.fullmatch(r"[A-Za-z0-9_-]{1,4096}", key):
        raise HTTPException(422, "Enter a valid provider API key or use the saved key.")
    if not replacement_key and provider == "openai" and (cfg["base_url"] or "").rstrip("/") != "https://api.openai.com/v1":
        raise HTTPException(422, "Enter an OpenAI project key to switch to the official API endpoint.")
    free_test = provider == "gemini" and key == cfg["api_key"] and provider_settings.gemini_test_enabled(document)
    rows = await discover(provider, key, refresh=True)
    model = recommend(provider, key, rows, free_test=free_test, preferred=cfg["model"])
    if not model:
        raise HTTPException(
            409, "The API key could list models, but no compatible chat model with current reviewed rates was available. Existing settings were kept."
        )
    return provider_settings.save_discovered(
        provider, saved=saved, key=key, model=model, enabled=enabled, make_default=make_default
    )


async def inventory(provider, *, refresh=False, document=None):
    if provider not in RATES:
        raise HTTPException(404, "Choose OpenAI or Gemini")
    if document is None:
        document = provider_settings.effective()
    cfg = document["providers"][provider]
    key = cfg["api_key"]
    if not key or not cfg["enabled"]:
        raise HTTPException(409, "Save and enable this API provider first")
    if provider == "openai" and (cfg["base_url"] or "").rstrip("/") != "https://api.openai.com/v1":
        raise HTTPException(422, "Use the official OpenAI API endpoint")
    free_test = provider == "gemini" and provider_settings.gemini_test_enabled(document)
    rows = await discover(provider, key, refresh=refresh)
    choices = [
        {"id": identifier, "name": label, "selectable": model_allowed(provider, key, identifier, free_test)}
        for identifier, label in sorted(rows.items())
    ]
    recommended = recommend(provider, key, rows, free_test=free_test, preferred=cfg["model"])
    return {"configured_model": cfg["model"], "recommended": recommended, "models": choices}
