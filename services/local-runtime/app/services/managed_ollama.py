"""Lifecycle for the optional, independently installed Windows Ollama service."""

import asyncio
import hashlib
import os
from pathlib import Path
import socket
import sys

import httpx

from app.config import get_settings
from app.core.local_process import stop_local_process
from app.core.runtime_lease import RuntimeLease

VERSION = "0.40.16"
EXECUTABLE_SHA = "4ccefcbfecc50fb6526471adabbc20869dd614e29e351120b15083cb174b0b8a"
MODEL = "qwen2.5:0.5b"
PORT = 11435
ENDPOINT = f"http://127.0.0.1:{PORT}"


def model_root():
    configured = get_settings().local_ai_root
    if not configured and sys.platform == "win32" and os.environ.get("LOCALAPPDATA"):
        configured = str(Path(os.environ["LOCALAPPDATA"]) / "JavoAgents" / "models")
    root = Path(configured) if configured else None
    return root if root and root.is_absolute() and not str(root).startswith(("\\\\", "//")) else None


def executable_at(root):
    return root / ".runtime" / ("ollama-" + VERSION) / "ollama.exe"


def installed_engine():
    root = model_root()
    if not root or sys.platform != "win32":
        return None
    executable = executable_at(root)
    manifest = root / "manifests-v2/ollama.com/library/qwen2.5/0.5b"
    if executable.is_file() and not executable.is_symlink() and manifest.is_file():
        return executable
    return None


class OllamaService:
    def __init__(self):
        self.process = self.lease = None
        self.lock = asyncio.Lock()

    def running(self):
        return self.process is not None and self.process.returncode is None

    async def start(self):
        async with self.lock:
            if self.running():
                return
            executable = installed_engine()
            root = model_root()
            if not executable or not root:
                raise RuntimeError("The local Ollama installation is incomplete")
            with executable.open("rb") as file:
                if hashlib.file_digest(file, "sha256").hexdigest() != EXECUTABLE_SHA:
                    raise RuntimeError("The local Ollama executable failed its checksum")
            if self.lease:
                self.lease.release()
                self.lease = None
            lease = RuntimeLease(str(root / ".runtime" / "ollama-service.lock"))
            lease.acquire()
            self.lease = lease
            try:
                with socket.socket() as probe:
                    probe.bind(("127.0.0.1", PORT))
                allowed = {"SYSTEMROOT", "WINDIR", "TEMP", "TMP", "USERPROFILE", "LOCALAPPDATA"}
                env = {key: value for key, value in os.environ.items() if key.upper() in allowed}
                env.update(OLLAMA_HOST=f"127.0.0.1:{PORT}", OLLAMA_MODELS=str(root), OLLAMA_NO_CLOUD="1",
                           OLLAMA_NUM_PARALLEL="1", OLLAMA_MAX_LOADED_MODELS="1", PATH=str(executable.parent))
                self.process = await asyncio.create_subprocess_exec(
                    str(executable), "serve", cwd=executable.parent, env=env, creationflags=0x08000000,
                    stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL,
                )
                async with httpx.AsyncClient(timeout=0.75, trust_env=False, follow_redirects=False) as client:
                    for _ in range(48):
                        if not self.running():
                            break
                        try:
                            version = (await client.get(ENDPOINT + "/api/version")).json()
                        except (ValueError, httpx.HTTPError):
                            version = None
                        if isinstance(version, dict) and version.get("version") == VERSION and self.running():
                            return
                        await asyncio.sleep(0.25)
                raise RuntimeError("Local Ollama did not start on its loopback port")
            except BaseException:
                await self._stop()
                raise

    async def _stop(self):
        try:
            if self.running():
                await stop_local_process(self.process)
        finally:
            self.process = None
            if self.lease:
                self.lease.release()
                self.lease = None

    async def stop(self):
        if self.process is not None or self.lease:
            async with self.lock:
                await self._stop()


service = OllamaService()
