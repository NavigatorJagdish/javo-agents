"""Run one real reviewed n8n schedule with normal host limits and disposable data."""

import argparse
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import time
from uuid import uuid4

import psutil

from verification_runtime import isolated_runtime


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--n8n-root", required=True, type=Path)
    parser.add_argument("--node", required=True, type=Path)
    args = parser.parse_args()
    process = psutil.Process()
    peak = 0
    with isolated_runtime(n8n_install=args.n8n_root.resolve(), n8n_node=args.node.resolve()) as (_, request):
        runner = request("/api/workflows/n8n-runner")
        assert runner["ready"]
        start, fields, end = (str(uuid4()) for _ in range(3))
        saved = request("/api/workflows/", {
            "name": "Actual scheduled n8n acceptance", "trigger_config": {"engine": "n8n"},
            "nodes": [
                {"id": start, "node_type": "trigger", "label": "Manual start", "is_entry_point": True},
                {"id": fields, "node_type": "n8n_fields", "label": "Edit fields",
                 "config": {"fields": {"stage": "Ready for review"}}},
                {"id": end, "node_type": "end", "label": "End"},
            ],
            "edges": [{"source_node_id": source, "target_node_id": target}
                      for source, target in [(start, fields), (fields, end)]],
        })
        base = "/api/workflows/" + saved["id"]
        request("/api/security/resume", {})
        due = datetime.now(timezone.utc) + timedelta(seconds=8)
        armed = request(base + "/n8n-schedule", {
            "revision": saved["revision"], "fingerprint": saved["fingerprint"],
            "due_at": due.isoformat(), "inputs": {"title": "Local schedule evidence"},
        }, method="PUT")
        assert armed["state"] == "armed"
        print(f"Armed real local n8n schedule using {runner['resource_profile']} profile", flush=True)
        status = None
        expires = time.monotonic() + 325
        while time.monotonic() < expires:
            children_rss = 0
            for child in process.children(recursive=True):
                try:
                    if child.name().casefold() in {"node", "node.exe"}:
                        children_rss += child.memory_info().rss
                except (psutil.NoSuchProcess, psutil.AccessDenied):
                    continue
            peak = max(peak, children_rss)
            rows = request(base + "/executions")
            if rows:
                assert len(rows) == 1
                run = rows[0]
                if run["status"] != status:
                    status = run["status"]
                    print(f"Scheduled n8n run {status}", flush=True)
                if status in {"completed", "failed", "cancelled"}:
                    break
            time.sleep(1)
        if status != "completed":
            health = request("/api/workflows/n8n-runner")
            raise AssertionError(f"Scheduled n8n acceptance ended with status {status!r}. "
                                 f"Error: {run['error'] if status else 'No receipt'}. Runner: {health}")
        assert run["engine"] == "n8n" and run["trigger"] == "schedule"
        assert run["started_at"] and datetime.fromisoformat(run["started_at"]) >= due
        assert run["execution_verified"]
        assert json.loads(run["execution_log"][-1]["output"]["text"]) == {
            "title": "Local schedule evidence", "stage": "Ready for review",
        }
        row, = request("/api/workflows/n8n-schedules")
        assert row["state"] == "dispatched" and row["last_execution_id"] == run["id"]
        duration = datetime.fromisoformat(run["completed_at"]) - datetime.fromisoformat(run["started_at"])
        print(json.dumps({"result": "REAL_LOCAL_N8N_SCHEDULE_PASS", "runtime_seconds": round(duration.total_seconds(), 2),
                          "sampled_peak_node_rss_mib": round(peak / 1024**2, 1), "profile": runner["resource_profile"]}))


if __name__ == "__main__":
    main()
