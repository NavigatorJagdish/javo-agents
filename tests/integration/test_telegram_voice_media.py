"""Integration tests for Telegram authorization/commands, Voice Hinglish confirmation, and FFmpeg."""

from __future__ import annotations

from pathlib import Path
import subprocess

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.services.media_processor import MediaProcessor


@pytest.fixture()
def client(owner_runtime):
    factory, _ = owner_runtime
    with factory() as value:
        yield value


def test_telegram_webhook_and_arbitrary_send_cannot_bypass_pairing(client):
    assert (
        client.post(
            "/telegram/webhook", json={"message": {"from": {"id": 99999}, "text": "/resume"}}
        ).status_code
        == 410
    )
    assert (
        client.post("/telegram/send", json={"chat_id": "99999", "text": "unpaired"}).status_code
        == 410
    )
    assert client.get("/telegram/config").json()["configured"] is False


def test_voice_hinglish_controls_and_no_fake_scheduling(client: TestClient):
    from app.core.resource_manager import get_resource_manager

    manager = get_resource_manager()
    pending = client.post(
        "/voice/command",
        json={
            "transcript": "chalu karo",
            "language": "hi-IN",
            "confirmed": False,
        },
    )
    assert pending.status_code == 200
    assert pending.json()["requires_confirmation"] is True
    assert manager._paused is True
    confirmed = client.post(
        "/voice/command",
        json={
            "transcript": "chalu karo",
            "language": "hi-IN",
            "confirmed": True,
        },
    )
    assert confirmed.status_code == 200
    assert confirmed.json()["action_taken"] == "resumed"
    assert manager._paused is False
    for confirmation in (False, True):
        unsupported = client.post(
            "/voice/command",
            json={
                "transcript": "schedule my Facebook posts",
                "language": "hi-IN",
                "confirmed": confirmation,
            },
        )
        assert unsupported.status_code == 200
        assert unsupported.json()["action_taken"] is None
        assert unsupported.json()["intent"] == "unsupported_action"


def test_dashboard_static_mount_served_locally(tmp_path: Path, monkeypatch):
    from fastapi.routing import Mount

    app = create_app()
    has_built_mount = any(isinstance(r, Mount) and r.path == "/dashboard" for r in app.routes)
    if has_built_mount:
        with TestClient(app) as live_client:
            res = live_client.get("/dashboard/")
            assert res.status_code == 200
            assert "Javo Agents" in res.text
        return

    # Backend-only CI checkouts omit built frontend dist/; verify static mount with a staged bundle.
    db_path = tmp_path / "dash_mount.db"
    sched_path = tmp_path / "dash_sched.db"
    monkeypatch.setenv("JAVO_DATABASE_URL", f"sqlite+aiosqlite:///{db_path}")
    monkeypatch.setenv("JAVO_SCHEDULER_DB_URL", f"sqlite:///{sched_path}")
    import app.config as cfg

    cfg._settings = None
    staged_dist = tmp_path / "dashboard_dist"
    staged_dist.mkdir(parents=True, exist_ok=True)
    (staged_dist / "index.html").write_text(
        "<!doctype html><html><title>Javo Agents</title><body>Javo Agents Dashboard</body></html>",
        encoding="utf-8",
    )
    monkeypatch.setenv("JAVO_DASHBOARD_DIST", str(staged_dist))
    try:
        with TestClient(create_app()) as staged_client:
            staged_res = staged_client.get("/dashboard/")
            assert staged_res.status_code == 200
            assert "Javo Agents" in staged_res.text
    finally:
        cfg._settings = None


def test_media_processor_with_local_ffmpeg(tmp_path: Path):
    proc = MediaProcessor()
    if not proc.is_ffmpeg_available():
        pytest.skip("FFmpeg binary not on PATH")

    sample_mp4 = tmp_path / "sample.mp4"
    subprocess.run(
        [
            proc.ffmpeg_path,
            "-y",
            "-f",
            "lavfi",
            "-i",
            "color=c=0x0B1026:s=320x240:d=1",
            "-pix_fmt",
            "yuv420p",
            str(sample_mp4),
        ],
        check=True,
        capture_output=True,
        timeout=20,
    )
    info = proc.probe_media(sample_mp4)
    assert info.valid is True
    assert info.width == 320
    assert info.height == 240

    thumb = proc.generate_thumbnail(
        sample_mp4, output_path=tmp_path / "thumb.jpg", timestamp_sec=0.2
    )
    assert thumb is not None
    assert Path(thumb).exists() and Path(thumb).stat().st_size > 0
