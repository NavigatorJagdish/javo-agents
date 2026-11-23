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


async def official_json(method, url, *, timeout=20, include_headers=False, **kwargs):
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
    except Exception:
        raise HTTPException(
            502,
            "Official service request failed. Check permissions, credentials and network. No automatic resend was made.",
        ) from None
