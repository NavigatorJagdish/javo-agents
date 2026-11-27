"""Bounded official-host transport. Never expose credential-bearing URLs/errors."""

import asyncio
import json
import logging
from urllib.parse import urlsplit

import httpx
from fastapi import HTTPException

# Telegram and OAuth providers have protocols with credentials in URL parameters.
# Their raw request URLs must never enter ordinary HTTP client INFO logs.
logging.getLogger("httpx").setLevel(logging.WARNING)
HOSTS = {
    "api.openai.com",
    "generativelanguage.googleapis.com",
    "api.telegram.org",
    "accounts.google.com",
    "oauth2.googleapis.com",
    "www.googleapis.com",
    "graph.facebook.com",
    "graph.instagram.com",
}


OPENAI_QUOTA_MESSAGES = {
    "credit_balance_exhausted": "OpenAI API credits are exhausted. Check Billing for the organization that owns this key.",
    "project_spend_limit_exceeded": "OpenAI reached this project's API spend limit. Check the project's limits.",
    "organization_spend_limit_exceeded": "OpenAI reached this organization's API spend limit. Check the organization's limits.",
    "organization_usage_limit_exceeded": "OpenAI reached this organization's approved API usage limit. Review the organization's limits.",
    "insufficient_quota": "OpenAI API quota is unavailable. Check the API credit balance and project or organization limits.",
    "rate_limit_exceeded": "OpenAI's request or token rate limit was reached. Wait before retrying the message.",
}


async def _openai_quota_message(response):
    # Inspect only a bounded error code. Provider text can contain private data.
    body = bytearray()
    try:
        async for chunk in response.aiter_bytes():
            if len(body) + len(chunk) > 16384:
                return None
            body.extend(chunk)
        envelope = json.loads(body)
    except (ValueError, httpx.HTTPError):
        return None
    error = envelope.get("error") if isinstance(envelope, dict) else None
    if not isinstance(error, dict):
        return None
    code = error.get("code")
    if isinstance(code, str) and code in OPENAI_QUOTA_MESSAGES:
        return OPENAI_QUOTA_MESSAGES[code]
    kind = error.get("type")
    return OPENAI_QUOTA_MESSAGES.get(kind) if isinstance(kind, str) else None


async def official_json(
    method, url, *, timeout=20, include_headers=False, ai_errors=False, social_errors=False, **kwargs
):
    parsed = urlsplit(url)
    if (
        parsed.scheme != "https"
        or parsed.hostname not in HOSTS
        or parsed.port not in (None, 443)
        or parsed.username
        or parsed.password
        or parsed.fragment
    ):
        raise ValueError("Unsupported official API target")
    try:
        async with asyncio.timeout(timeout):
            async with httpx.AsyncClient(
                timeout=timeout, trust_env=False, follow_redirects=False
            ) as client:
                async with client.stream(method, url, **kwargs) as response:
                    if ai_errors and response.status_code in {400, 401, 403, 404, 429}:
                        status = response.status_code
                        message = {
                            400: "Provider rejected the request or API key. Check the selected model and key.",
                            401: "Provider rejected the API key. Replace it in Settings.",
                            403: "This project cannot use the model. Check provider permissions and billing tier.",
                            404: "This model is unavailable for this project. Check the selected model.",
                            429: "Provider quota or rate limit reached. Check project usage before trying again.",
                        }[status]
                        if status == 429 and parsed.hostname == "api.openai.com":
                            message = await _openai_quota_message(response) or message
                        raise HTTPException(status, message)
                    if social_errors and response.status_code in {400, 401, 403, 429}:
                        status = response.status_code
                        message = {
                            400: "The platform rejected the authorization request. Check the developer app, callback and token.",
                            401: "The platform rejected this access token. Reconnect the account.",
                            403: "The platform refused access. Check app approval, granted permissions and destination access.",
                            429: "The platform rate limit was reached. Wait before running another connection check.",
                        }[status]
                        raise HTTPException(status, message)
                    response.raise_for_status()
                    content = bytearray()
                    async for chunk in response.aiter_bytes():
                        content.extend(chunk)
                        if len(content) > 2 * 1024 * 1024:
                            raise ValueError("Response too large")
                    result = json.loads(content) if content else {}
                    if not isinstance(result, dict):
                        raise ValueError("Invalid response")
                    return (
                        {"body": result, "headers": dict(response.headers)}
                        if include_headers
                        else result
                    )
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            502,
            "Official service request failed. Check permissions, credentials and network. No automatic resend was made.",
        ) from None
