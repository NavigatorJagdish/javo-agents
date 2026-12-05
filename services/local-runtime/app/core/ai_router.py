"""Multi-provider AI routing with budget enforcement and usage tracking."""

from __future__ import annotations

import asyncio
import logging
import time
from dataclasses import dataclass, field
from pathlib import Path
from uuid import uuid4
from enum import Enum
from typing import Any, Optional

import httpx

from app.config import get_settings
from app.core.usage_ledger import UsageLedger
from app.services import provider_settings
from app.core.privacy_firewall import DataClassification, get_privacy_firewall

logger = logging.getLogger(__name__)


class AIProvider(str, Enum):
    OLLAMA = "ollama"
    GEMINI = "gemini"
    OPENAI = "openai"


@dataclass
class AIResponse:
    content: str
    provider: str
    model: str
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0
    cost_usd: float | None = None
    usage_reported: bool = False
    latency_ms: float = 0.0
    raw: dict[str, Any] = field(default_factory=dict)


class CloudActivationRequired(RuntimeError):
    """The saved local cloud activation or limits cannot admit generation."""


def text_messages(prompt, system_prompt, history):
    messages = [{"role": "system", "content": system_prompt}] if system_prompt else []
    return [*messages, *(history or []), {"role": "user", "content": prompt}]


class AIRouter:
    """Routes AI requests across Ollama, Gemini, and OpenAI-compatible providers."""

    def __init__(self):
        pass  # Accounting is shared through the durable profile ledger.

    def configure_provider(self, provider: str, config: dict[str, Any]) -> None:
        """Persist configuration using the same policy as the owner API."""
        provider_settings.update_provider(provider, config)

    def _ledger(self) -> UsageLedger:
        settings = provider_settings.get_settings()
        path = settings.usage_ledger_path or str(
            Path(settings.provider_config_path).with_name("usage-ledger.sqlite")
        )
        return UsageLedger(path)

    def get_provider_status(self) -> dict[str, Any]:
        configuration = provider_settings.effective()
        settings = configuration["settings"]
        providers = {
            item["name"]: {**item, "local": item["name"] == "ollama"}
            for item in provider_settings.metadata()
        }
        usage = self._ledger().summary()
        usage["cloud_execution_enabled"] = settings.get("cloud_execution_authorized", False)
        usage["gemini_test_enabled"] = provider_settings.gemini_test_enabled(configuration)
        usage["cost_basis"] = (
            "Estimated equivalent API cost, including Gemini test traffic. Check the provider for actual charges."
        )
        usage.update(
            daily_budget_usd=settings["ai_daily_budget"],
            monthly_budget_usd=settings["ai_monthly_budget"],
        )
        return {
            "default_provider": settings["default_ai_provider"],
            "providers": providers,
            "usage": usage,
        }

    def _check_budget(self, provider: str) -> None:
        if provider == AIProvider.OLLAMA.value:
            return
        if provider == "gemini" and provider_settings.gemini_test_enabled(
            provider_settings.effective()
        ):
            return
        if (
            provider_settings.vault().read()["settings"].get("cloud_execution_authorized")
            is not True
        ):
            raise CloudActivationRequired(
                "The key can be saved now. To send a message, explicitly enable API requests and save daily and monthly limits in Dashboard → API setup or Settings."
            )

        limits = provider_settings.effective()["settings"]
        if limits["ai_daily_budget"] <= 0 or limits["ai_monthly_budget"] <= 0:
            raise CloudActivationRequired("Save daily and monthly API limits above zero before sending a message.")

    def _estimate_cost(
        self, model: str, prompt_tokens: int, completion_tokens: int, provider: str
    ) -> float | None:
        if provider == AIProvider.OLLAMA.value:
            return 0.0
        from app.services.cloud_pricing import cost

        test_estimate = provider == "gemini" and provider_settings.gemini_test_enabled(
            provider_settings.effective()
        )
        return (
            cost(provider, model, prompt_tokens, completion_tokens, test_estimate=test_estimate)
            / 1_000_000
        )

    async def generate(
        self,
        prompt: str,
        system_prompt: Optional[str] = None,
        provider: Optional[str] = None,
        model: Optional[str] = None,
        temperature: float = 0.7,
        max_tokens: Optional[int] = None,
        classification: DataClassification = DataClassification.INTERNAL,
        fallback_to_local: bool = False,
        expected_api_key: str | None = None,
        history: list[dict[str, str]] | None = None,
        compact_local_chat: bool = False,
    ) -> AIResponse:
        """Route a text generation request with privacy firewall and budget checks."""
        configuration = provider_settings.effective()
        settings = configuration["settings"]
        chosen_provider = provider or settings["default_ai_provider"]
        if chosen_provider not in provider_settings.PROVIDERS:
            raise ValueError("Unsupported AI provider")
        chosen_model = model
        if max_tokens is not None and (
            isinstance(max_tokens, bool) or not isinstance(max_tokens, int) or max_tokens < 1
        ):
            raise ValueError("Requested max tokens must be a positive integer")
        max_tok = min(
            max_tokens or settings["max_tokens_per_request"], settings["max_tokens_per_request"]
        )

        # Enforce privacy firewall before egress
        firewall = get_privacy_firewall()
        previous = history or []
        decision = firewall.evaluate_egress(
            data="\n".join([system_prompt or "", *(turn["content"] for turn in previous), prompt]),
            provider=chosen_provider,
            classification=classification,
        )
        if not decision.allowed:
            if fallback_to_local and chosen_provider != AIProvider.OLLAMA.value:
                logger.warning(
                    "Privacy firewall blocked %s (%s); falling back to local ollama",
                    chosen_provider,
                    decision.reason,
                )
                chosen_provider = AIProvider.OLLAMA.value
                chosen_model = None
            else:
                raise PermissionError(f"Privacy firewall blocked AI egress: {decision.reason}")

        sanitized_prompt = firewall.redact_pii(prompt) if decision.should_redact else prompt
        sanitized_system = (
            firewall.redact_pii(system_prompt)
            if system_prompt and decision.should_redact
            else system_prompt
        )
        sanitized_history = [
            {"role": turn["role"], "content": firewall.redact_pii(turn["content"]) if decision.should_redact else turn["content"]}
            for turn in previous
        ]
        history_options = {"history": sanitized_history} if sanitized_history else {}

        # Enforce budget
        try:
            self._check_budget(chosen_provider)
        except RuntimeError:
            if fallback_to_local and chosen_provider != AIProvider.OLLAMA.value:
                logger.warning(
                    "Budget exceeded for %s; falling back to local ollama", chosen_provider
                )
                chosen_provider = AIProvider.OLLAMA.value
                chosen_model = None
            else:
                raise

        if expected_api_key is not None and configuration["providers"][chosen_provider]["api_key"] != expected_api_key:
            from fastapi import HTTPException

            raise HTTPException(409, "The provider key changed while checking models. Review the selected provider before sending again.")
        config = self._provider_config(chosen_provider)
        if expected_api_key is not None and config["api_key"] != expected_api_key:
            from fastapi import HTTPException

            raise HTTPException(409, "The provider key changed while checking models. Review the selected provider before sending again.")
        if chosen_provider != "ollama" and not config["api_key"]:
            from fastapi import HTTPException

            raise HTTPException(409, "Save an API key for the selected provider.")
        gemini_test = chosen_provider == "gemini" and provider_settings.gemini_test_enabled(
            configuration
        )
        if (
            chosen_provider == "openai"
            and config["base_url"].rstrip("/") != "https://api.openai.com/v1"
        ):
            raise ValueError("Reviewed cloud pricing applies only to the official OpenAI endpoint")
        request_id = str(uuid4())
        ledger = self._ledger()
        # Persist intent before any provider call. A storage failure prevents
        # inference; no process-local counter can replace the durable record.
        reservation = {}
        selected_model = chosen_model or config["model"]
        if gemini_test:
            if selected_model not in provider_settings.GEMINI_FREE_MODELS:
                from fastapi import HTTPException

                raise HTTPException(
                    409, "This model is unavailable in Gemini Free Tier test mode."
                )
            max_tok = min(max_tok, 1024)
        if chosen_provider != "ollama":
            from app.services.cloud_pricing import cost

            # A UTF-8 byte bound plus envelope overhead is deliberately conservative.
            # Output budget includes reasoning tokens; no tools/cache writes enabled.
            maximum = cost(
                chosen_provider,
                selected_model,
                sum(len(turn["content"].encode("utf-8")) for turn in sanitized_history)
                + len((sanitized_prompt + (sanitized_system or "")).encode("utf-8")) + 2048,
                max_tok,
                test_estimate=gemini_test,
            )
            reservation = dict(
                estimate_microusd=maximum,
                daily_budget_microusd=int(settings["ai_daily_budget"] * 1_000_000),
                monthly_budget_microusd=int(settings["ai_monthly_budget"] * 1_000_000),
                price_verified=True,
                gemini_test_limit=provider_settings.GEMINI_TEST_DAILY_REQUESTS
                if gemini_test
                else 0,
            )
        if not ledger.reserve(request_id, chosen_provider, selected_model, **reservation):
            raise RuntimeError("Duplicate dispatch blocked")
        start = time.perf_counter()
        try:
            if chosen_provider == AIProvider.OLLAMA.value:
                resp = await self._call_ollama(
                    sanitized_prompt, sanitized_system, chosen_model, temperature, max_tok,
                    **history_options, **({"compact_chat": True} if compact_local_chat else {}),
                )
            elif chosen_provider == AIProvider.GEMINI.value:
                resp = await self._call_gemini(
                    sanitized_prompt, sanitized_system, selected_model, temperature, max_tok, config, **history_options,
                )
            elif chosen_provider == AIProvider.OPENAI.value:
                resp = await self._call_openai(
                    sanitized_prompt, sanitized_system, selected_model, temperature, max_tok, config, **history_options,
                )
            else:
                raise ValueError("Unsupported AI provider")
        except (Exception, asyncio.CancelledError) as error:
            from fastapi import HTTPException as ProviderError
            if chosen_provider != "ollama" and isinstance(error, ProviderError) and error.status_code == 404:
                from app.services.model_inventory import mark_unavailable

                mark_unavailable(chosen_provider, config["api_key"], selected_model)
            ledger.fail(request_id)
            raise
        resp.latency_ms = round((time.perf_counter() - start) * 1000, 2)
        # Missing usage retains the conservative reservation, never a fabricated zero.
        ledger.settle(
            request_id,
            prompt_tokens=resp.prompt_tokens if resp.usage_reported else None,
            completion_tokens=resp.completion_tokens if resp.usage_reported else None,
            cost_microusd=round(resp.cost_usd * 1_000_000)
            if resp.cost_usd is not None and resp.usage_reported
            else reservation.get("estimate_microusd", 0),
        )
        return resp

    def _provider_config(self, provider: str) -> dict:
        config = provider_settings.effective()["providers"][provider]
        if not config["enabled"]:
            raise RuntimeError("Selected AI provider is disabled")
        provider_settings._validate_url(provider, config["base_url"])
        return config

    async def _call_ollama(
        self,
        prompt: str,
        system_prompt: Optional[str],
        model: Optional[str],
        temperature: float,
        max_tokens: int,
        *,
        history: list[dict[str, str]] | None = None,
        compact_chat: bool = False,
    ) -> AIResponse:
        settings = get_settings()
        override = self._provider_config("ollama")
        base_url = override.get("base_url", settings.ollama_base_url).rstrip("/")
        chosen_model = model or override.get("model", settings.ollama_default_model)

        payload = {
            "model": chosen_model,
            "messages": text_messages(prompt, system_prompt, history),
            "stream": False,
            "options": {
                "temperature": temperature,
                "num_predict": max_tokens,
            },
        }

        if compact_chat:
            payload["options"]["num_ctx"] = 4096
            payload["keep_alive"] = 0
        async with httpx.AsyncClient(
            timeout=60.0, trust_env=False, follow_redirects=False
        ) as client:
            res = await client.post(f"{base_url}/api/chat", json=payload)
            res.raise_for_status()
            data = res.json()

        content = data.get("message", {}).get("content", "")
        usage_reported = all(
            isinstance(data.get(key), int)
            and not isinstance(data[key], bool)
            and 0 <= data[key] <= 10**15
            for key in ("prompt_eval_count", "eval_count")
        )
        prompt_tokens = data["prompt_eval_count"] if usage_reported else 0
        completion_tokens = data["eval_count"] if usage_reported else 0
        return AIResponse(
            content=content,
            provider=AIProvider.OLLAMA.value,
            model=chosen_model,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            total_tokens=prompt_tokens + completion_tokens,
            cost_usd=0.0,
            usage_reported=usage_reported,
            raw=data,
        )

    async def _call_gemini(
        self,
        prompt: str,
        system_prompt: Optional[str],
        model: Optional[str],
        temperature: float,
        max_tokens: int,
        config: dict | None = None,
        *,
        history: list[dict[str, str]] | None = None,
    ) -> AIResponse:
        settings = get_settings()
        self._check_budget("gemini")
        override = config if config is not None else self._provider_config("gemini")
        api_key = override.get("api_key")
        if not api_key:
            raise RuntimeError("Gemini API key is not configured")
        chosen_model = model or override.get("model", settings.gemini_model)

        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{chosen_model}:generateContent"
        )
        body: dict[str, Any] = {
            "contents": [
                {"role": "model" if turn["role"] == "assistant" else "user", "parts": [{"text": turn["content"]}]}
                for turn in text_messages(prompt, None, history)
            ],
            "generationConfig": {
                "temperature": temperature,
                "maxOutputTokens": max_tokens,
                "thinkingConfig": ({"thinkingLevel": "minimal"} if chosen_model.startswith("gemini-3.") else {"thinkingBudget": 0}),
            },
        }
        if system_prompt:
            body["systemInstruction"] = {"parts": [{"text": system_prompt}]}

        from app.services.official_http import official_json

        data = await official_json(
            "POST", url, json=body, headers={"x-goog-api-key": api_key}, timeout=60, ai_errors=True
        )

        candidates = data.get("candidates", [])
        parts = candidates[0].get("content", {}).get("parts", []) if candidates else []
        content = "".join(p.get("text", "") for p in parts if not p.get("thought"))
        usage_meta = data.get("usageMetadata", {})
        prompt_tokens = int(usage_meta.get("promptTokenCount", 0))
        completion_tokens = int(usage_meta.get("candidatesTokenCount", 0)) + int(usage_meta.get("thoughtsTokenCount", 0))
        reported = all(
            type(usage_meta.get(k)) is int and usage_meta[k] >= 0
            for k in ("promptTokenCount", "candidatesTokenCount")
        )
        cost = (
            self._estimate_cost(
                chosen_model, prompt_tokens, completion_tokens, AIProvider.GEMINI.value
            )
            if reported
            else None
        )

        return AIResponse(
            content=content,
            provider=AIProvider.GEMINI.value,
            model=chosen_model,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            total_tokens=prompt_tokens + completion_tokens,
            cost_usd=cost,
            usage_reported=reported,
            raw=data,
        )

    async def _call_openai(
        self,
        prompt: str,
        system_prompt: Optional[str],
        model: Optional[str],
        temperature: float,
        max_tokens: int,
        config: dict | None = None,
        *,
        history: list[dict[str, str]] | None = None,
    ) -> AIResponse:
        settings = get_settings()
        self._check_budget("openai")
        override = config if config is not None else self._provider_config("openai")
        api_key = override.get("api_key")
        if not api_key:
            raise RuntimeError("OpenAI API key is not configured")
        base_url = override.get("base_url", settings.openai_base_url).rstrip("/")
        chosen_model = model or override.get("model", settings.openai_model)

        headers = {"Authorization": f"Bearer {api_key}"}
        payload = {
            "model": chosen_model,
            "messages": text_messages(prompt, system_prompt, history),
            "max_completion_tokens": max_tokens,
            "store": False,
            "service_tier": "default",
        }

        from app.services.official_http import official_json

        data = await official_json(
            "POST",
            f"{base_url}/chat/completions",
            headers=headers,
            json=payload,
            timeout=60,
            ai_errors=True,
        )

        choices = data.get("choices", [])
        message = choices[0].get("message") if isinstance(choices, list) and choices and isinstance(choices[0], dict) else None
        text = message.get("content") if isinstance(message, dict) else None
        content = text if isinstance(text, str) else ""
        usage_data = data.get("usage")
        usage = usage_data if isinstance(usage_data, dict) else {}
        prompt_tokens = int(usage.get("prompt_tokens", 0))
        completion_tokens = int(usage.get("completion_tokens", 0))
        reported = all(
            type(usage.get(k)) is int and usage[k] >= 0
            for k in ("prompt_tokens", "completion_tokens")
        )
        cost = (
            self._estimate_cost(
                chosen_model, prompt_tokens, completion_tokens, AIProvider.OPENAI.value
            )
            if reported
            else None
        )

        return AIResponse(
            content=content,
            provider=AIProvider.OPENAI.value,
            model=chosen_model,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            total_tokens=prompt_tokens + completion_tokens,
            cost_usd=cost,
            usage_reported=reported,
            raw=data,
        )


_ai_router: Optional[AIRouter] = None


def get_ai_router() -> AIRouter:
    """Get or create the AIRouter singleton."""
    global _ai_router
    if _ai_router is None:
        _ai_router = AIRouter()
    return _ai_router
