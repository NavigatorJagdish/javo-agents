"""Official OAuth/token verification and protected account-bound grants."""

import base64
import hashlib
import json
import secrets
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode, urlsplit

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, SecretStr

from app.config import get_settings
from app.core.account_credentials import credential_store, CredentialRecord
from app.core.provider_store import ProviderVault, VaultUnavailable
from app.models.account import AccountStatus
from app.services.social_credentials import owned_account
from app.services.official_http import official_json as _official_json

PLATFORMS = {"facebook", "instagram", "youtube"}
GRAPH = "https://graph.facebook.com/v27.0"
SCOPES = {
    "youtube": [
        "https://www.googleapis.com/auth/youtube.readonly",
        "https://www.googleapis.com/auth/youtube.upload",
    ],
    "facebook": ["pages_show_list", "pages_read_engagement", "pages_manage_posts"],
    "instagram": [
        "pages_show_list",
        "pages_read_engagement",
        "instagram_basic",
        "instagram_content_publish",
    ],
}


async def official_json(method, url, **kwargs):
    return await _official_json(method, url, social_errors=True, **kwargs)


class AppConfiguration(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    client_id: str = Field(min_length=1, max_length=256, pattern=r"^[A-Za-z0-9._-]+$")
    client_secret: SecretStr | None = Field(default=None, max_length=4096)
    redirect_uri: str | None = Field(default=None, max_length=2048)


class TokenConnection(BaseModel):
    model_config = ConfigDict(extra="forbid")
    access_token: SecretStr = Field(min_length=10, max_length=16384)
    refresh_token: SecretStr | None = Field(default=None, max_length=16384)
    remote_id: str = Field(default="", max_length=128, pattern=r"^[A-Za-z0-9_@.\-]*$")


def vault():
    cfg = get_settings()
    return ProviderVault(
        Path(cfg.provider_config_path).with_name("social-apps.enc"),
        cfg.encryption_key,
        key_domain=b"javo-social-apps-v1\0",
    )


def _platform(platform):
    if platform not in PLATFORMS:
        raise HTTPException(
            422, "This connection supports Facebook Pages, Instagram Professional and YouTube"
        )


def apps():
    saved = vault().read()["providers"]
    return [
        {
            "platform": p,
            "configured": bool(saved.get(p, {}).get("client_id")),
            "client_id": saved.get(p, {}).get("client_id", ""),
            "has_client_secret": bool(saved.get(p, {}).get("client_secret")),
            "redirect_uri": saved.get(p, {}).get("redirect_uri"),
        }
        for p in sorted(PLATFORMS)
    ]


def save_app(platform, body):
    _platform(platform)
    if body.redirect_uri:
        validate_redirect(body.redirect_uri)

    def save(doc):
        value = doc["providers"].setdefault(platform, {})
        old_id = value.get("client_id")
        value.update(client_id=body.client_id, redirect_uri=body.redirect_uri)
        if body.client_secret:
            value["client_secret"] = body.client_secret.get_secret_value()
        elif old_id != body.client_id:
            value.pop("client_secret", None)

    vault().update(save)
    return apps()


def app_config(platform):
    _platform(platform)
    value = vault().read()["providers"].get(platform, {})
    if not value.get("client_id"):
        raise HTTPException(409, "Save the official developer app client ID first")
    if platform != "youtube" and not value.get("client_secret"):
        raise HTTPException(409, "Save the Meta app secret first")
    return value


def app_fingerprint(cfg):
    return hashlib.sha256(json.dumps(cfg, sort_keys=True).encode()).hexdigest()


def validate_redirect(value):
    try:
        url = urlsplit(value)
        port = url.port
    except ValueError:
        raise HTTPException(422, "Invalid callback URL") from None
    local = url.hostname in {"127.0.0.1", "localhost", "::1"}
    if url.scheme != "https" and not (url.scheme == "http" and local):
        raise HTTPException(
            422, "Use a registered HTTPS callback or local desktop loopback callback"
        )
    if (
        not url.hostname
        or (port is not None and not 1 <= port <= 65535)
        or url.username
        or url.password
        or url.query
        or url.fragment
        or url.path != "/oauth/return"
    ):
        raise HTTPException(
            422, "Callback must end in /oauth/return without credentials, query or fragment"
        )


def initiate(account, base_url, remote_id=""):
    platform = account.platform.value
    cfg = app_config(platform)
    if remote_id.startswith("@") and platform != "instagram":
        raise HTTPException(422, "Use the Page or YouTube channel ID for this platform.")
    redirect = cfg.get("redirect_uri")
    runtime = urlsplit(base_url)
    if platform != "youtube" and not redirect:
        raise HTTPException(409, "Save the callback registered with your Meta developer app, or connect using an official access token.")
    if not redirect:
        if runtime.scheme != "http" or runtime.hostname not in {"127.0.0.1", "localhost", "::1"}:
            raise HTTPException(409, "Open Javo locally or save the registered Google callback.")
        address = "[::1]" if runtime.hostname == "::1" else "127.0.0.1"
        redirect = f"http://{address}:{runtime.port or 80}/oauth/return"
    validate_redirect(redirect)
    callback = urlsplit(redirect)
    local_hosts = {"127.0.0.1", "localhost", "::1"}
    if (
        runtime.hostname in local_hosts and callback.hostname in local_hosts
        and (runtime.port or (443 if runtime.scheme == "https" else 80))
        != (callback.port or (443 if callback.scheme == "https" else 80))
    ):
        raise HTTPException(409, "The saved callback uses a different port than this Javo runtime. Update the registered callback, or clear it for a Google Desktop client.")
    state = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(64)
    challenge = (
        base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    )

    def save(doc):
        states = doc["settings"].setdefault("states", {})
        for key in list(states):
            if states[key]["expires"] < time.time():
                states.pop(key)
        if len(states) >= 20:
            raise HTTPException(429, "Too many pending connection attempts; wait for expiry")
        states[hashlib.sha256(state.encode()).hexdigest()] = {
            "account_id": account.id,
            "platform": platform,
            "remote_id": remote_id,
            "verifier": verifier,
            "redirect": redirect,
            "expires": time.time() + 600,
            "app_fingerprint": app_fingerprint(cfg),
        }

    vault().update(save)
    params = {
        "client_id": cfg["client_id"],
        "redirect_uri": redirect,
        "state": state,
        "response_type": "code",
        "scope": " ".join(SCOPES[platform]),
    }
    if platform == "youtube":
        params.update(
            code_challenge=challenge,
            code_challenge_method="S256",
            access_type="offline",
            prompt="consent",
        )
        endpoint = "https://accounts.google.com/o/oauth2/v2/auth"
    else:
        params["scope"] = ",".join(SCOPES[platform])
        endpoint = "https://www.facebook.com/v27.0/dialog/oauth"
    return {
        "authorization_url": endpoint + "?" + urlencode(params),
        "redirect_uri": redirect,
        "expires_in_seconds": 600,
    }


async def _destinations(url, headers, params, *, meta=False):
    entries = {}
    cursor = None
    for _ in range(4):
        query = dict(params)
        if cursor:
            query["after" if meta else "pageToken"] = cursor
        result = await official_json("GET", url, headers=headers, params=query)
        rows = result.get("data" if meta else "items", [])
        if not isinstance(rows, list):
            raise HTTPException(502, "Platform returned an invalid destination list")
        for row in rows[:100]:
            if isinstance(row, dict) and isinstance(row.get("id"), str):
                entries[row["id"]] = row
        if meta:
            paging = result.get("paging") or {}
            if not paging.get("next"):
                return list(entries.values())
            cursor = (paging.get("cursors") or {}).get("after")
        else:
            cursor = result.get("nextPageToken")
            if not cursor:
                return list(entries.values())
        if not isinstance(cursor, str) or not 0 < len(cursor) <= 2048:
            break
    raise HTTPException(409, "Platform destination list could not be verified completely. Narrow the app grant and reconnect.")


async def identity(platform, token, cfg, remote_id=""):
    """Never trust caller-supplied identity, granted scopes or connected flags."""
    remote_id = remote_id.strip()
    if remote_id.startswith("@") and platform != "instagram":
        raise HTTPException(422, "Use the Page or YouTube channel ID for this platform.")
    if platform == "youtube":
        info = await official_json(
            "GET", "https://oauth2.googleapis.com/tokeninfo", params={"access_token": token}
        )
        if info.get("aud") != cfg["client_id"] or not set(SCOPES[platform]).issubset(
            set(info.get("scope", "").split())
        ):
            raise HTTPException(
                403, "Google token app identity or granted YouTube permissions do not match"
            )
        items = await _destinations(
            "https://www.googleapis.com/youtube/v3/channels",
            {"Authorization": "Bearer " + token},
            {"part": "id,snippet", "mine": "true", "maxResults": 50},
        )
        matches = [item for item in items if not remote_id or item.get("id") == remote_id]
        if len(matches) > 1:
            raise HTTPException(409, "Select the exact YouTube channel ID before connecting.")
        item = matches[0] if matches else None
        if not item:
            raise HTTPException(403, "No matching authorized YouTube channel found")
        seconds = int(info.get("expires_in", 0))
        if seconds <= 0:
            raise HTTPException(403, "YouTube token is expired")
        return {
            "id": item["id"],
            "name": item.get("snippet", {}).get("title", item["id"]),
            "access_token": token,
            "expires": time.time() + seconds,
            "scopes": info["scope"].split(),
        }
    debug = await official_json(
        "GET",
        GRAPH + "/debug_token",
        params={
            "input_token": token,
            "access_token": cfg["client_id"] + "|" + cfg["client_secret"],
        },
    )
    info = debug.get("data", {})
    if info.get("is_valid") is not True or str(info.get("app_id")) != cfg["client_id"]:
        raise HTTPException(403, "Meta token app identity is invalid")
    required = set(SCOPES[platform])
    scopes = set(info.get("scopes", []))
    if not required.issubset(scopes):
        raise HTTPException(403, "Meta token is missing required account/publishing permissions")
    expires = min((value for value in (int(info.get("expires_at", 0)),
                  int(info.get("data_access_expires_at", 0))) if value > 0), default=0)
    if expires and expires <= time.time():
        raise HTTPException(403, "Meta token is expired")
    headers = {"Authorization": "Bearer " + token}
    if info.get("type") == "PAGE":
        pages = [
            await official_json(
                "GET",
                GRAPH + "/me",
                headers=headers,
                params={
                    "fields": "id,name,instagram_business_account{id,username}"
                    if platform == "instagram"
                    else "id,name"
                },
            )
        ]
    else:
        pages = await _destinations(GRAPH + "/me/accounts", headers, {
            "fields": "id,name,access_token,tasks,instagram_business_account{id,username}"
            if platform == "instagram"
            else "id,name,access_token,tasks",
            "limit": 100,
        }, meta=True)
    choices = []
    for page in pages:
        target = page if platform == "facebook" else page.get("instagram_business_account")
        if not isinstance(target, dict):
            continue
        matches_handle = platform == "instagram" and (
            str(target.get("username", "")).casefold() == remote_id.lstrip("@").casefold()
        )
        if remote_id and target.get("id") != remote_id and not matches_handle:
            continue
        if page.get("tasks") is not None and not {"CREATE_CONTENT", "MANAGE"}.intersection(
            page["tasks"]
        ):
            continue
        choices.append((page, target))
    if len(choices) != 1:
        raise HTTPException(
            409,
            "No unique eligible destination matched. Check Page access, the linked Instagram Professional account and the ID or Instagram handle.",
        )
    page, target = choices[0]
    access = page.get("access_token") or token
    check = await official_json(
        "GET",
        GRAPH + "/" + str(target["id"]),
        headers={"Authorization": "Bearer " + access},
        params={"fields": "id,name" if platform == "facebook" else "id,username"},
    )
    if check.get("id") != target["id"]:
        raise HTTPException(403, "Remote account identity mismatch")
    return {
        "id": target["id"],
        "name": check.get("name") or check.get("username") or target["id"],
        "access_token": access,
        "expires": expires or None,
        "scopes": sorted(scopes),
    }


async def save_connection(account, token, refresh, remote_id, session):
    platform = account.platform.value
    cfg = app_config(platform)
    verified = await identity(platform, token, cfg, remote_id)
    if app_fingerprint(app_config(platform)) != app_fingerprint(cfg):
        raise HTTPException(409, "Developer app settings changed during verification; reconnect")
    await session.refresh(account)
    if account.platform.value != platform:
        raise HTTPException(409, "Account platform changed during verification; reconnect")
    connection = {
        "platform": platform,
        "remote_id": verified["id"],
        "scopes": verified["scopes"],
        "verified_at": datetime.now(timezone.utc).isoformat(),
        "app_fingerprint": app_fingerprint(cfg),
        "version": secrets.token_hex(16),
    }
    expiry = (
        datetime.fromtimestamp(verified["expires"], timezone.utc) if verified["expires"] else None
    )
    record = CredentialRecord(
        access_token=verified["access_token"],
        refresh_token=refresh,
        expires_at=expiry,
        source="official_verified",
        connection=connection,
    )
    credential_store().save_verified(account.id, record)
    account.platform_user_id = verified["id"]
    account.display_name = verified["name"]
    account.status = AccountStatus.CONNECTED
    account.token_expires_at = expiry
    await session.commit()
    await session.refresh(account)
    return connection


def connection_state(account):
    try:
        record = credential_store().read(account.id)
    except VaultUnavailable:
        record = None
    good = bool(
        record
        and record.source == "official_verified"
        and account.status == AccountStatus.CONNECTED
        and record.connection.get("remote_id") == account.platform_user_id
        and record.connection.get("platform") == account.platform.value
    )
    if good:
        try:
            good = record.connection.get("app_fingerprint") == app_fingerprint(
                app_config(account.platform.value)
            )
        except (HTTPException, VaultUnavailable):
            good = False
    return {
        "connection_verified": good,
        "status": "connected" if good else "disconnected",
        "verified_at": record.connection.get("verified_at") if good else None,
        "authorization_version": record.connection.get("version") if good else None,
        "publishing_supported": good and account.platform.value in PLATFORMS,
    }


async def verified_token(account, session, *, remember_check=False):
    store = credential_store()
    account_id = account.id
    platform = account.platform.value
    remote_id = account.platform_user_id
    record = store.read(account_id)
    if (
        not connection_state(account)["connection_verified"]
        or not record
        or not record.access_token
    ):
        raise HTTPException(
            409, "Connect and verify this destination through its official API first"
        )
    token = record.access_token.get_secret_value()
    refresh = record.refresh_token.get_secret_value() if record.refresh_token else None
    cfg = app_config(platform)
    refreshed = bool(record.expires_at and record.expires_at <= datetime.now(timezone.utc) + timedelta(seconds=60))
    if refreshed:
        if platform != "youtube" or not refresh:
            raise HTTPException(409, "Reconnect the expired platform token")
        result = await official_json(
            "POST",
            "https://oauth2.googleapis.com/token",
            data={
                "client_id": cfg["client_id"],
                "client_secret": cfg.get("client_secret", ""),
                "refresh_token": refresh,
                "grant_type": "refresh_token",
            },
        )
        token = result.get("access_token")
        if not token:
            raise HTTPException(409, "Google refresh did not provide a token; reconnect")
    verified = await identity(platform, token, cfg, remote_id)
    await session.refresh(account)
    if (
        store.read(account_id) != record
        or account.platform.value != platform
        or account.platform_user_id != remote_id
        or verified["id"] != remote_id
        or not connection_state(account)["connection_verified"]
    ):
        raise HTTPException(409, "Platform authorization changed during verification; reconnect")
    if refreshed or remember_check:
        updated = CredentialRecord(
            access_token=verified["access_token"],
            refresh_token=refresh,
            expires_at=(
                datetime.fromtimestamp(verified["expires"], timezone.utc)
                if verified["expires"] else None
            ),
            source="official_verified",
            connection={**record.connection, "verified_at": datetime.now(timezone.utc).isoformat()},
        )
        if not store.save_verified(account_id, updated, expected=record):
            raise HTTPException(409, "Platform authorization changed during refresh; reconnect")
    return verified["access_token"]


async def recheck_grant(account, session):
    await verified_token(account, session, remember_check=True)
    return connection_state(account)


async def finish(state, code, session):
    pending = None

    def consume(doc):
        nonlocal pending
        pending = (
            doc["settings"]
            .setdefault("states", {})
            .pop(hashlib.sha256(state.encode()).hexdigest(), None)
        )

    vault().update(consume)
    if not pending or pending["expires"] < time.time():
        raise HTTPException(400, "Connection state is invalid, expired or already used")
    account = await owned_account(pending["account_id"], session)
    platform = pending["platform"]
    cfg = app_config(platform)
    if account.platform.value != platform or app_fingerprint(cfg) != pending["app_fingerprint"]:
        raise HTTPException(409, "Account or developer configuration changed; reconnect")
    if not code:
        raise HTTPException(400, "Platform sign-in was declined or did not return a code")
    params = {
        "client_id": cfg["client_id"],
        "client_secret": cfg.get("client_secret", ""),
        "code": code,
        "redirect_uri": pending["redirect"],
    }
    if platform == "youtube":
        params.update(grant_type="authorization_code", code_verifier=pending["verifier"])
        result = await official_json("POST", "https://oauth2.googleapis.com/token", data=params)
    else:
        result = await official_json("GET", GRAPH + "/oauth/access_token", params=params)
    token = result.get("access_token")
    if not isinstance(token, str):
        raise HTTPException(502, "Platform did not return an access token")
    await save_connection(
        account,
        token,
        result.get("refresh_token"),
        pending.get("remote_id") or account.platform_user_id or "",
        session,
    )
    return {"connected": True, "platform": platform, "account_id": account.id}
