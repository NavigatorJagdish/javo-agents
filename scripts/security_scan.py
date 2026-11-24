"""Repository secret and static security hygiene scanner for Javo Agents."""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

PRIVATE_SUFFIXES = {
    ".db", ".sqlite", ".sqlite3", ".enc", ".dpapi",
    ".jbackup", ".pem", ".key", ".p12", ".pfx", ".keystore",
}
PRIVATE_ROOTS = {".javo-local", "local-models", "checkpoints"}
ENV_TEMPLATES = {".env.example", ".env.sample"}

SCAN_EXTS = {".py", ".ts", ".tsx", ".js", ".jsx", ".kt", ".kts", ".json", ".yml", ".yaml", ".md", ".ps1", ".env"}

SECRET_REGEXES = [
    ("OpenAI-style key", re.compile(r"\bsk-[A-Za-z0-9]{24,}\b")),
    ("Google/Gemini API key", re.compile(r"\bAIza[0-9A-Za-z\-_]{35}\b")),
    ("GitHub PAT", re.compile(r"\bgh[pousr]_[A-Za-z0-9]{30,}\b")),
    ("AWS Access Key", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("PEM Private Key", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----")),
]

# Known synthetic test strings intentionally used in unit tests/firewall definitions
ALLOWLIST_SUBSTRINGS = {
    "AIzaSyDummyKey123456789012345678901234567",
    "AIzaSyDummyTestKey1234567890123456789012345",
    "sk-test-",
}


def is_private_file(path: Path) -> bool:
    name = path.name.lower()
    if name.startswith(".env.") and name not in ENV_TEMPLATES:
        return True
    if name in {".env", ".git-credentials", ".pypirc", "javo_project_memory.md"}:
        return True
    if ".javo-local" in path.parts or path.parts[0] in PRIVATE_ROOTS:
        return True
    if path.suffix.lower() in PRIVATE_SUFFIXES:
        return True
    return name.endswith((
        ".enc.lock", ".dpapi.lock",
        ".db-journal", ".db-wal", ".db-shm",
        ".sqlite-journal", ".sqlite-wal", ".sqlite-shm",
        ".sqlite3-journal", ".sqlite3-wal", ".sqlite3-shm",
    ))


def scan_repo() -> int:
    findings: list[str] = []
    files_scanned = 0

    # Git defines the sharing boundary. Check tracked paths, including ones
    # force-added despite .gitignore, without opening ignored user data.
    tracked = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT)
    for name in filter(None, tracked.decode("utf-8").split("\0")):
        relative = Path(name)
        if is_private_file(relative):
            findings.append(f"TRACKED_PRIVATE_FILE: {relative}")
            continue
        path = ROOT / relative
        if not path.is_file():
            continue
        if path.suffix.lower() not in SCAN_EXTS and path.name not in ENV_TEMPLATES:
            continue
        if path.resolve() == Path(__file__).resolve():
            continue

        files_scanned += 1
        try:
            text = path.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue

        for lineno, line in enumerate(text.splitlines(), start=1):
            if any(marker in line for marker in ALLOWLIST_SUBSTRINGS):
                continue
            for label, pattern in SECRET_REGEXES:
                if pattern.search(line):
                    findings.append(f"{label} at {path.relative_to(ROOT)}:{lineno}")

    print(f"Scanned {files_scanned} files across {ROOT}")
    if findings:
        for item in findings:
            print(f"FINDING: {item}", file=sys.stderr)
        return 1
    print("SECURITY_SCAN_OK: No recognized secrets or private files in tracked paths.")
    return 0


if __name__ == "__main__":
    raise SystemExit(scan_repo())
