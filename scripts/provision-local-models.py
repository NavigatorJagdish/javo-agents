"""Plan and optionally verify/install the local model set without starting inference."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import shutil
import sys
import tempfile
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, build_opener

import psutil

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "services/local-runtime"))
from app.services.local_model_policy import plan, select  # noqa: E402

REGISTRY = "registry.ollama.ai"
GIB = 1024 ** 3
MANIFEST_LIMIT = 16384


class ModelRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        target = urlsplit(newurl)
        if (target.scheme != "https" or target.username or target.password
                or not (target.hostname == REGISTRY or (target.hostname or "").endswith(".r2.cloudflarestorage.com"))):
            raise ValueError("Unreviewed Ollama registry download destination")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def location(root, *parts):
    path = root.joinpath(*parts)
    if path.resolve() != path or not path.is_relative_to(root):
        raise ValueError("Model cache entries must stay in the selected directory")
    return path


def digest(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def manifest(asset, root, opener, fetch):
    path = location(root, "manifests-v2", "ollama.com", "library", asset.model, asset.tag)
    base = f"https://{REGISTRY}/v2/library/{asset.model}"
    if path.is_file():
        with path.open("rb") as file:
            raw = file.read(MANIFEST_LIMIT + 1)
    elif fetch:
        with opener.open(f"{base}/manifests/{asset.tag}", timeout=30) as response:
            raw = response.read(MANIFEST_LIMIT + 1)
    else:
        return None
    if len(raw) > MANIFEST_LIMIT or hashlib.sha256(raw).hexdigest() != asset.manifest_sha256:
        raise ValueError(f"Manifest pin mismatch for {asset.name}. Existing model files were kept.")
    data = json.loads(raw)
    blobs = [data["config"], *data["layers"]]
    if (data.get("schemaVersion") != 2 or sum(row["size"] for row in blobs) != asset.bytes
            or any(not re.fullmatch(r"sha256:[a-f0-9]{64}", row["digest"])
                   or type(row["size"]) is not int or row["size"] <= 0 for row in blobs)):
        raise ValueError("Invalid pinned model manifest")
    return path, base, raw, blobs


def install(root, asset, opener):
    path, base, raw, blobs = manifest(asset, root, opener, fetch=True)
    for blob in blobs:
        sha = blob["digest"][7:]
        destination = location(root, "blobs", "sha256-" + sha)
        if destination.exists():
            if destination.stat().st_size != blob["size"] or digest(destination) != sha:
                raise ValueError(f"Cached blob integrity check failed for {asset.name}. Cache was kept.")
            continue
        if shutil.disk_usage(root).free < blob["size"] + 2 * GIB:
            raise ValueError("Insufficient disk space to keep the 2 GiB free-space reserve")
        destination.parent.mkdir(parents=True, exist_ok=True)
        handle, name = tempfile.mkstemp(prefix="javo-model-", suffix=".part", dir=destination.parent)
        temporary = Path(name)
        try:
            checksum, size = hashlib.sha256(), 0
            with (os.fdopen(handle, "wb") as output,
                  opener.open(f'{base}/blobs/{blob["digest"]}', timeout=60) as response):
                while chunk := response.read(1024 * 1024):
                    size += len(chunk)
                    if size > blob["size"]:
                        raise ValueError("Model download exceeded the pinned size")
                    checksum.update(chunk)
                    output.write(chunk)
            if size != blob["size"] or checksum.hexdigest() != sha:
                raise ValueError("Model download checksum mismatch")
            os.link(temporary, destination)
        finally:
            temporary.unlink(missing_ok=True)
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        handle, name = tempfile.mkstemp(prefix="javo-manifest-", suffix=".part", dir=path.parent)
        temporary = Path(name)
        try:
            with os.fdopen(handle, "wb") as output:
                output.write(raw)
            os.link(temporary, path)
        finally:
            temporary.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-root", type=Path, required=True)
    parser.add_argument("--apply", action="store_true", help="Install or verify the recommended assets")
    parser.add_argument("--essentials", action="store_true", help="Choose only the essential compatible set")
    args = parser.parse_args()
    root = args.model_root.resolve()
    if root.is_relative_to(ROOT) or ROOT.is_relative_to(root):
        raise ValueError("Choose a dedicated model directory outside the Git repository")
    ram, threads = psutil.virtual_memory().total, psutil.cpu_count() or 1
    _, local_assets, speech = select(ram, threads, essentials_only=args.essentials)
    report = plan(ram, threads, essentials_only=args.essentials)
    report.update({"detected_ram_gib": round(ram / GIB, 2), "cpu_threads": threads,
                   "model_root": str(root), "inference_started": False})
    print(json.dumps(report, indent=2), flush=True)
    if not args.apply or not local_assets:
        return
    root.mkdir(parents=True, exist_ok=True)
    opener = build_opener(ProxyHandler({}), ModelRedirect())
    speech_installer = runpy.run_path(str(ROOT / "scripts/install-speech-models.py"))
    speech_root = location(root, "speech")
    missing = 0
    for asset in local_assets:
        saved = manifest(asset, root, opener, fetch=False)
        if saved:
            missing += sum(item["size"] for item in saved[3] if not
                           location(root, "blobs", item["digest"].replace(":", "-")).is_file())
        else:
            missing += asset.bytes
    if speech:
        missing += sum(item["size"] * 3 for item in speech_installer["ASSETS"]
                       if not (speech_root / item["name"]).exists())
    if shutil.disk_usage(root).free < missing + 2 * GIB:
        raise ValueError("The selected set cannot fit with the disk reserve. Use --essentials for the smaller set.")
    for asset in local_assets:
        install(root, asset, opener)
        print(f"Verified {asset.name}", flush=True)
    if speech:
        speech_root.mkdir(exist_ok=True)
        for asset in speech_installer["ASSETS"]:
            speech_installer["install"](speech_root, asset)
            print(f"Verified {asset['name']}", flush=True)
    print("LOCAL_MODELS_READY. No inference service was started.", flush=True)


if __name__ == "__main__":
    main()
