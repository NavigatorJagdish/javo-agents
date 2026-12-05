"""Reviewed live publication; no fallback, unconfirmed results never replay."""

import asyncio
import hashlib
import ipaddress
import mimetypes
import re
import tempfile
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import HTTPException

from app.config import get_settings
from app.core.provider_store import ProviderVault
from app.services.official_http import official_json
from app.services.social_connections import GRAPH


def public_media_url(value):
    if not isinstance(value, str) or len(value) > 2048:
        raise HTTPException(422, "Enter a public HTTPS media URL for Instagram")
    try:
        uri = urlsplit(value)
        port = uri.port
        host = uri.hostname or ""
    except ValueError:
        raise HTTPException(422, "Media URL must be a valid public HTTPS URL") from None
    if (
        uri.scheme != "https"
        or uri.username
        or uri.password
        or uri.fragment
        or port not in (None, 443)
        or not host
        or host == "localhost"
        or host.endswith((".localhost", ".local", ".internal"))
    ):
        raise HTTPException(422, "Media URL must be public HTTPS, without credentials or fragment")
    try:
        if not ipaddress.ip_address(host).is_global:
            raise HTTPException(422, "Media URL cannot point to a private address")
    except ValueError:
        pass
    return value


def preflight(snapshot):
    platform = snapshot["platform"]
    kind = snapshot["media_type"]
    options = snapshot["options"]
    if not isinstance(options, dict) or (
        "madeForKids" in options and type(options["madeForKids"]) is not bool
    ):
        raise HTTPException(422, "Invalid publication options")
    if platform == "youtube":
        if kind not in {"video", "reel"} or not snapshot.get("file_path"):
            raise HTTPException(422, "YouTube posting needs an imported local video file")
        if options.get("privacyStatus", "private") not in {"private", "unlisted", "public"}:
            raise HTTPException(422, "Choose valid YouTube visibility")
    elif platform == "instagram":
        if kind not in {"image", "video", "reel"}:
            raise HTTPException(422, "Instagram posting needs an image or video")
        public_media_url(options.get("public_media_url") or snapshot.get("file_url"))
    elif platform == "facebook":
        if kind not in {"text", "image", "video", "reel"}:
            raise HTTPException(422, "This Facebook path supports text, image and video")
        if kind != "text" and not snapshot.get("file_path"):
            public_media_url(options.get("public_media_url") or snapshot.get("file_url"))
    else:
        raise HTTPException(
            422, "Live publishing supports Facebook Pages, Instagram Professional and YouTube"
        )


@contextmanager
def frozen_media(snapshot):
    source = snapshot.get("file_path")
    if not source or snapshot["platform"] == "instagram" or snapshot["media_type"] == "text":
        yield None
        return
    with tempfile.SpooledTemporaryFile(max_size=1024 * 1024, mode="w+b") as stable:
        digest = hashlib.sha256()
        total = 0
        with Path(source).open("rb") as original:
            while chunk := original.read(1024 * 1024):
                total += len(chunk)
                if total > 128 * 1024 * 1024:
                    raise HTTPException(
                        413, "Current reviewed upload path supports files up to128MiB"
                    )
                stable.write(chunk)
                digest.update(chunk)
        if not total or digest.hexdigest() != snapshot.get("file_sha256"):
            raise HTTPException(409, "Source changed; review the actual media again")
        stable.seek(0)
        yield stable


def provider_state(attempt_id, changes):
    settings = get_settings()
    storage = ProviderVault(
        Path(settings.provider_config_path).with_name("publication-provider-state.enc"),
        settings.encryption_key,
        key_domain=b"javo-publication-state-v1\0",
    )

    def save(doc):
        rows = doc["settings"]
        if attempt_id not in rows and len(rows) >= 256:
            raise HTTPException(
                409, "Review retained provider receipts before submitting more live publications"
            )
        rows.setdefault(attempt_id, {}).update(changes)

    storage.update(save)


def _remote_id(value):
    if not isinstance(value, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", value):
        raise HTTPException(502, "Platform receipt did not contain a valid ID")
    return value


async def publish(snapshot, token, attempt_id, media, guard=None):
    async def send(method, url, **kwargs):
        if method in {"POST", "PUT"} and guard:
            await guard()
        return await official_json(method, url, **kwargs)

    platform = snapshot["platform"]
    target = _remote_id(snapshot["destination"])
    kind = snapshot["media_type"]
    caption = snapshot["caption"] + (
        "\n\n" + " ".join("#" + str(t).lstrip("#") for t in snapshot["hashtags"])
        if snapshot["hashtags"]
        else ""
    )
    options = snapshot["options"]
    headers = {"Authorization": "Bearer " + token}
    provider_state(attempt_id, {"platform": platform, "destination": target, "stage": "prepared"})
    if platform == "facebook":
        if kind == "text":
            result = await send(
                "POST", GRAPH + "/" + target + "/feed", headers=headers, data={"message": caption}
            )
        else:
            photo = kind == "image"
            data = {"caption" if photo else "description": caption, "published": "true"}
            if media:
                result = await send(
                    "POST",
                    GRAPH + "/" + target + ("/photos" if photo else "/videos"),
                    headers=headers,
                    data=data,
                    files={
                        "source": (
                            "reviewed-media" + Path(snapshot["file_path"]).suffix,
                            media,
                            mimetypes.guess_type(snapshot["file_path"])[0]
                            or "application/octet-stream",
                        )
                    },
                    timeout=120,
                )
            else:
                data["url" if photo else "file_url"] = public_media_url(
                    options.get("public_media_url") or snapshot.get("file_url")
                )
                result = await send(
                    "POST",
                    GRAPH + "/" + target + ("/photos" if photo else "/videos"),
                    headers=headers,
                    data=data,
                    timeout=120,
                )
        identifier = _remote_id(result.get("post_id") or result.get("id"))
        provider_state(attempt_id, {"stage": "submitted", "remote_id": identifier})
        verified = await send(
            "GET", GRAPH + "/" + identifier, headers=headers, params={"fields": "id"}
        )
        if verified.get("id") != identifier:
            raise HTTPException(502, "Facebook receipt could not be independently read back")
        return {
            "id": identifier,
            "status": "submitted" if kind in {"video", "reel"} else "published",
        }
    if platform == "instagram":
        data = {"caption": caption}
        url = public_media_url(options.get("public_media_url") or snapshot.get("file_url"))
        if kind == "image":
            data["image_url"] = url
        else:
            data.update(media_type="REELS", video_url=url)
        container = await send("POST", GRAPH + "/" + target + "/media", headers=headers, data=data)
        identifier = _remote_id(container.get("id"))
        provider_state(attempt_id, {"stage": "container_created", "container_id": identifier})
        for _ in range(12):
            status = await send(
                "GET", GRAPH + "/" + identifier, headers=headers, params={"fields": "status_code"}
            )
            if status.get("status_code") == "FINISHED":
                break
            if status.get("status_code") in {"ERROR", "EXPIRED"}:
                raise HTTPException(
                    502, "Instagram media preparation failed; inspect the retained receipt"
                )
            await asyncio.sleep(2)
        else:
            raise HTTPException(
                504,
                "Instagram is still processing; no new container or publish was automatically retried",
            )
        result = await send(
            "POST",
            GRAPH + "/" + target + "/media_publish",
            headers=headers,
            data={"creation_id": identifier},
        )
        identifier = _remote_id(result.get("id"))
        provider_state(attempt_id, {"stage": "submitted", "remote_id": identifier})
        verified = await send(
            "GET", GRAPH + "/" + identifier, headers=headers, params={"fields": "id,permalink"}
        )
        if verified.get("id") != identifier:
            raise HTTPException(502, "Instagram receipt could not be independently read back")
        return {"id": identifier, "status": "published"}
    if platform == "youtube":
        if media is None:
            raise HTTPException(422, "A reviewed video is required")
        media.seek(0, 2)
        size = media.tell()
        media.seek(0)
        mime = mimetypes.guess_type(snapshot["file_path"])[0] or "video/mp4"
        expected_visibility = options.get("privacyStatus", "private")
        started = await send(
            "POST",
            "https://www.googleapis.com/upload/youtube/v3/videos",
            include_headers=True,
            params={"uploadType": "resumable", "part": "snippet,status"},
            headers={
                **headers,
                "X-Upload-Content-Length": str(size),
                "X-Upload-Content-Type": mime,
            },
            json={
                "snippet": {
                    "title": (snapshot.get("title") or "Javo reviewed video")[:100],
                    "description": caption[:5000],
                },
                "status": {
                    "privacyStatus": expected_visibility,
                    "selfDeclaredMadeForKids": bool(options.get("madeForKids", False)),
                },
            },
        )
        location = started["headers"].get("location", "")
        uri = urlsplit(location)
        if (
            uri.scheme != "https"
            or uri.hostname != "www.googleapis.com"
            or uri.port not in (None, 443)
            or uri.username
            or uri.password
            or uri.fragment
            or not uri.path.startswith("/upload/youtube/v3/")
        ):
            raise HTTPException(502, "YouTube upload session target is not an allowed official URL")
        provider_state(attempt_id, {"stage": "upload_session_created", "session_url": location})

        async def chunks():
            while chunk := await asyncio.to_thread(media.read, 65536):
                yield chunk

        result = await send(
            "PUT",
            location,
            headers={**headers, "Content-Type": mime, "Content-Length": str(size)},
            content=chunks(),
            timeout=120,
        )
        identifier = _remote_id(result.get("id"))
        provider_state(attempt_id, {"stage": "submitted", "remote_id": identifier})
        verified = await send(
            "GET",
            "https://www.googleapis.com/youtube/v3/videos",
            headers=headers,
            params={"part": "id,snippet,status", "id": identifier},
        )
        items = verified.get("items", [])
        if (
            not items
            or items[0].get("id") != identifier
            or items[0].get("snippet", {}).get("channelId") != target
        ):
            raise HTTPException(502, "YouTube upload ownership could not be independently verified")
        video_status = items[0].get("status")
        if (
            not isinstance(video_status, dict)
            or video_status.get("privacyStatus") != expected_visibility
        ):
            raise HTTPException(502, "YouTube upload visibility could not be independently verified")
        return {
            "id": identifier,
            "status": "published" if video_status.get("uploadStatus") == "processed" else "submitted",
        }
    raise HTTPException(422, "Unsupported publishing destination")
