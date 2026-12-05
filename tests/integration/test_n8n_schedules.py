from datetime import datetime, timedelta, timezone
import sqlite3
import time
from uuid import uuid4

import pytest

from app.services import n8n_schedules, n8n_workflows
from app.services.workflow_jobs import workflow_worker


def graph(client):
    start, end = str(uuid4()), str(uuid4())
    body = {
        "name": "Scheduled local workflow", "trigger_config": {"engine": "n8n"},
        "nodes": [
            {"id": start, "node_type": "trigger", "label": "Start", "is_entry_point": True},
            {"id": end, "node_type": "end", "label": "End"},
        ],
        "edges": [{"source_node_id": start, "target_node_id": end}],
    }
    result = client.post("/api/workflows/", json=body)
    assert result.status_code == 201
    return result.json(), body


def plan(saved, **changes):
    return {
        "revision": saved["revision"], "fingerprint": saved["fingerprint"],
        "due_at": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat(),
        "inputs": {"content": "reviewed example"}, **changes,
    }


def make_due(db, key, before_seconds=0):
    instant = datetime.now(timezone.utc) - timedelta(seconds=before_seconds)
    with sqlite3.connect(db) as connection:
        connection.execute("UPDATE n8n_schedules SET due_at=? WHERE workflow_id=?",
                           (instant.replace(tzinfo=None).strftime("%Y-%m-%d %H:%M:%S.%f"), key))


@pytest.fixture
def configured(monkeypatch):
    def ready():
        return ("test-node", "test-n8n")

    async def sample(definition, nodes, inputs):
        assert definition["trigger_config"]["engine"] == "n8n"
        assert inputs == {"content": "reviewed example"}
        return {nodes[-1].id: {"text": "Fixture n8n output"}}

    monkeypatch.setattr(n8n_schedules, "reviewed_cli", ready)
    monkeypatch.setattr(n8n_workflows, "reviewed_cli", ready)
    monkeypatch.setattr(n8n_workflows, "run", sample)


def test_schedule_is_owner_reviewed_and_fires_only_one_occurrence(owner_runtime, configured):
    create, db = owner_runtime
    with create() as client:
        saved, _ = graph(client)
        key = saved["id"]
        url = f"/api/workflows/{key}/n8n-schedule"
        assert client.put(url, json=plan(saved), headers={"Authorization": "Bearer no"}).status_code == 401
        assert client.put(url, json=plan(saved, fingerprint="0" * 64)).status_code == 409
        assert client.put(url, json=plan(saved, inputs={"content": {"bad": True}})).status_code == 422
        receipt = client.put(url, json=plan(saved, cadence="daily")).json()
        assert receipt["state"] == "armed"
        assert client.put(url, json=plan(saved)).status_code == 409
        make_due(db, key)
        client.portal.call(n8n_schedules.dispatch_due)
        assert client.get(f"/api/workflows/{key}/executions").json() == []
        assert client.post("/api/security/resume", json={}).status_code == 200
        client.portal.call(n8n_schedules.dispatch_due)
        client.portal.call(n8n_schedules.dispatch_due)
        for _ in range(80):
            runs = client.get(f"/api/workflows/{key}/executions").json()
            if runs and runs[0]["status"] == "completed":
                break
            time.sleep(0.05)
        assert len(runs) == 1 and runs[0]["status"] == "completed"
        assert runs[0]["trigger"] == "schedule"
        row, = client.get("/api/workflows/n8n-schedules").json()
        assert row["last_execution_id"] == runs[0]["id"] and row["last_execution_status"] == "completed"
        assert row["state"] == "armed" and datetime.fromisoformat(row["due_at"]) > datetime.now(timezone.utc)
        assert client.post(url + "/disarm", params={"generation": "wrong"}).status_code == 409
        assert client.post(url + "/disarm", params={"generation": row["generation"]}).json()["state"] == "disarmed"


def test_stale_or_missed_schedule_is_held(owner_runtime, configured):
    create, db = owner_runtime
    with create() as client:
        saved, body = graph(client)
        key = saved["id"]
        url = f"/api/workflows/{key}/n8n-schedule"
        old = client.put(url, json=plan(saved)).json()
        updated = client.put(f"/api/workflows/{key}", json={**body, "expected_revision": 1, "name": "New revision"}).json()
        row, = client.get("/api/workflows/n8n-schedules").json()
        assert row["state"] == "held" and "changed" in row["reason"]
        assert client.put(url, json=plan(saved, expected_generation=old["generation"])).status_code == 409
        assert client.put(url, json=plan(updated, expected_generation=row["generation"])).status_code == 200
        make_due(db, key, before_seconds=180)
        client.post("/api/security/resume", json={})
        client.portal.call(n8n_schedules.dispatch_due)
        row, = client.get("/api/workflows/n8n-schedules").json()
        assert row["state"] == "held" and "missed" in row["reason"]
        assert client.get(f"/api/workflows/{key}/executions").json() == []


def test_expired_queue_receipt_closes_without_resource_admission(owner_runtime, configured, monkeypatch):
    create, db = owner_runtime
    with create() as client:
        manager = n8n_schedules.get_resource_manager()
        monkeypatch.setattr(manager, "can_accept_work", lambda: (False, "Fixture memory pressure"))
        saved, _ = graph(client)
        base = f"/api/workflows/{saved['id']}"
        assert client.put(base + "/n8n-schedule", json=plan(saved)).status_code == 200
        make_due(db, saved["id"])
        assert client.post("/api/security/resume", json={}).status_code == 200
        client.portal.call(n8n_schedules.dispatch_due)
        run, = client.get(base + "/executions").json()
        assert run["status"] == "queued"
        past = (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat()
        with sqlite3.connect(db) as connection:
            connection.execute("UPDATE workflow_executions SET trigger_data=json_set(trigger_data, '$.deadline', ?) "
                               "WHERE id=?", (past, run["id"]))

        async def maintain_queue():
            assert await workflow_worker._claim(admit=False) is None

        client.portal.call(maintain_queue)
        run, = client.get(base + "/executions").json()
        assert run["status"] == "failed" and "expired" in run["error"]
        assert run["execution_log"] == []
