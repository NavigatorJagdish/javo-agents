"""Install the hardware-fit models and the pinned Windows Ollama CPU runtime."""

import argparse
import hashlib
import os
from pathlib import Path, PurePosixPath
import platform
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from urllib.request import ProxyHandler, build_opener
import zipfile

import psutil

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "services/local-runtime"))
from app.services.local_model_policy import select  # noqa: E402
from app.services.managed_ollama import EXECUTABLE_SHA, VERSION, executable_at  # noqa: E402

ARCHIVE_SHA = "50fcf5ad54277f2fa5d173ebfc93bcb017adbc0c9ef2314daabc96ca9e6aa64e"
ARCHIVE_SIZE = 1618244995
ARCHIVE_URL = f"https://github.com/ollama/ollama/releases/download/v{VERSION}/ollama-windows-amd64.zip"


def sha256(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def download(path):
    if shutil.disk_usage(path.parent).free < ARCHIVE_SIZE + 2 * 1024**3:
        raise ValueError("The Ollama installer requires room for its temporary download and disk reserve")
    opener = build_opener(ProxyHandler({}))
    with opener.open(ARCHIVE_URL, timeout=60) as response, path.open("xb") as output:
        written = 0
        while chunk := response.read(1024 * 1024):
            written += len(chunk)
            if written > ARCHIVE_SIZE:
                raise ValueError("Ollama archive exceeded the pinned size")
            output.write(chunk)


def install_engine(root, archive):
    destination = executable_at(root)
    if destination.parent.exists():
        if (destination.is_file() and not destination.is_symlink() and sha256(destination) == EXECUTABLE_SHA
                and (destination.parent / "lib/ollama/ggml-base.dll").is_file()):
            return
        raise ValueError("The existing local Ollama installation is incomplete or modified")
    destination.parent.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix="javo-ollama-setup-", dir=destination.parent.parent) as folder:
        temporary = Path(folder)
        if archive is None:
            archive = temporary / "ollama.zip"
            download(archive)
        if archive.stat().st_size != ARCHIVE_SIZE or sha256(archive) != ARCHIVE_SHA:
            raise ValueError("Ollama release archive does not match the official SHA-256 and size")
        staging = temporary / "engine"
        with zipfile.ZipFile(archive) as bundle:
            for member in bundle.infolist():
                entry = PurePosixPath(member.filename)
                if member.is_dir() or not (entry == PurePosixPath("ollama.exe") or entry.parent == PurePosixPath("lib/ollama")):
                    continue
                if not all(part.isascii() and part.replace("-", "").replace("_", "").replace(".", "").replace("+", "").isalnum()
                           for part in entry.parts):
                    raise ValueError("Unexpected path in the reviewed Ollama archive")
                target = staging.joinpath(*entry.parts)
                target.parent.mkdir(parents=True, exist_ok=True)
                with bundle.open(member) as source, target.open("xb") as output:
                    shutil.copyfileobj(source, output)
        if sha256(staging / "ollama.exe") != EXECUTABLE_SHA:
            raise ValueError("Extracted Ollama did not match the reviewed release")
        os.rename(staging, destination.parent)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-root", type=Path, required=True)
    parser.add_argument("--archive", type=Path, help="An existing copy of the official pinned release archive")
    args = parser.parse_args()
    if sys.platform != "win32" or platform.machine().lower() not in {"amd64", "x86_64"}:
        raise ValueError("This portable CPU runtime installer supports Windows x64")
    root = args.model_root.resolve()
    _, assets, _ = select(psutil.virtual_memory().total, psutil.cpu_count() or 1)
    if not assets:
        print("This PC uses the cloud profile. No local runtime is required.")
        return
    subprocess.run([sys.executable, str(ROOT / "scripts/provision-local-models.py"), "--model-root", str(root), "--apply"], check=True)
    install_engine(root, args.archive.resolve() if args.archive else None)
    print(f"WINDOWS_LOCAL_AI_READY: {executable_at(root)}", flush=True)


if __name__ == "__main__":
    main()
