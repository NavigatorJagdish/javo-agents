"""Prepare an empty n8n CLI database for faster local runs. No owner profile."""

import argparse
import asyncio
from contextlib import closing
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "services/local-runtime"))
from app.services import n8n_workflows  # noqa: E402


async def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--n8n-root", required=True, type=Path)
    parser.add_argument("--node", required=True, type=Path)
    args = parser.parse_args()
    prefix = args.n8n_root.resolve()
    if prefix.is_relative_to(ROOT) or ROOT.is_relative_to(prefix):
        raise ValueError("Use the separately installed n8n tools directory")
    os.environ["JAVO_N8N_INSTALL_DIR"] = str(prefix)
    os.environ["JAVO_N8N_NODE_EXECUTABLE"] = str(args.node.resolve())
    command = n8n_workflows.reviewed_cli()
    if command is None:
        raise ValueError("Prepare and audit the reviewed external n8n installation first")
    seed, stamp = n8n_workflows.bootstrap_paths(command)
    if seed.parent != prefix:
        raise ValueError("Bootstrap destination does not match the audited n8n directory")
    with tempfile.TemporaryDirectory(prefix="javo-n8n-bootstrap-", dir=prefix) as folder:
        if seed.exists() or stamp.exists():
            n8n_workflows.copy_empty_bootstrap(command, folder)
        else:
            env = n8n_workflows.worker_environment(command, folder)
            await n8n_workflows.execute_cli([*command, "list:workflow"], env, folder, timeout=240)
            original = Path(folder) / ".n8n/database.sqlite"
            copy = Path(folder) / "bootstrap.sqlite"
            with (closing(sqlite3.connect(original.as_uri() + "?mode=ro", uri=True)) as source,
                  closing(sqlite3.connect(copy)) as target):
                for table in ("workflow_entity", "credentials_entity", "execution_entity"):
                    if source.execute(f"SELECT count(*) FROM {table}").fetchone() != (0,):
                        raise ValueError("Bootstrap must contain no workflows, credentials or executions")
                if source.execute('SELECT count(*) FROM "user" WHERE password IS NOT NULL AND password != \'\'').fetchone() != (0,):
                    raise ValueError("Bootstrap must contain no configured users")
                source.backup(target)
            if copy.stat().st_size > n8n_workflows.BOOTSTRAP_LIMIT:
                raise ValueError("Bootstrap exceeds its size limit")
            with copy.open("rb") as source:
                digest = hashlib.file_digest(source, "sha256").hexdigest()
            proof = Path(folder) / "bootstrap.json"
            proof.write_text(json.dumps({"version": n8n_workflows.N8N_VERSION, "sha256": digest}), encoding="utf-8")
            os.link(copy, seed)
            os.link(proof, stamp)
    print("EMPTY_N8N_BOOTSTRAP_READY")


if __name__ == "__main__":
    asyncio.run(main())
