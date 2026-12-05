"""Queue reviewed, data-only n8n occurrences from the local scheduler."""

from datetime import datetime, timedelta, timezone
from typing import Literal
from uuid import uuid4

from fastapi import HTTPException
from pydantic import AwareDatetime, Field, ValidationError
from sqlalchemy import select, text

from app import database as db
from app.core.resource_manager import get_resource_manager
from app.models.workflow import N8nSchedule, Workflow, WorkflowExecution, WorkflowStatus
from app.services.n8n_workflows import reviewed_cli
from app.services.workflow_graphs import (
    Input, execution_plan, fingerprint, n8n_fields, owned_workflow, revision_number, snapshot, workflow_engine,
)

INTERVAL_SECONDS = 15
LATE_WINDOW = timedelta(minutes=2)
REPEAT = {"daily": timedelta(days=1), "weekly": timedelta(days=7)}
CHANGED = "Saved workflow changed. Review the new revision and arm the schedule again."


class Arm(Input):
    expected_generation: str | None = Field(default=None, max_length=36)
    revision: int = Field(ge=1, strict=True)
    fingerprint: str = Field(pattern=r"^[a-f0-9]{64}$")
    due_at: AwareDatetime
    cadence: Literal["once", "daily", "weekly"] = "once"
    inputs: dict = Field(default_factory=dict)


def utc(value):
    return value.astimezone(timezone.utc) if value.tzinfo else value.replace(tzinfo=timezone.utc)


def response(row, workflow_name=None, last_status=None):
    return {
        "workflow_id": row.workflow_id, "name": workflow_name,
        "generation": row.generation, "revision": row.revision,
        "due_at": utc(row.due_at).isoformat(), "cadence": row.cadence,
        "state": row.state, "reason": row.reason,
        "last_execution_id": row.last_execution_id, "last_execution_status": last_status,
    }


async def arm(session, workflow_id, body):
    await session.execute(text("BEGIN IMMEDIATE"))
    graph = await owned_workflow(session, workflow_id)
    definition = snapshot(graph)
    if workflow_engine(definition) != "n8n":
        raise HTTPException(422, "Choose a saved local n8n workflow")
    if body.revision != await revision_number(session, workflow_id) or body.fingerprint != fingerprint(definition):
        raise HTTPException(409, CHANGED)
    try:
        execution_plan(definition)
        n8n_fields(body.inputs, allow_empty=True)
    except (ValueError, ValidationError):
        raise HTTPException(422, "Review the graph and use flat literal n8n inputs") from None
    now = datetime.now(timezone.utc)
    due = utc(body.due_at)
    if not now < due <= now + timedelta(days=366):
        raise HTTPException(422, "Choose a future time within one year")
    if not reviewed_cli():
        raise HTTPException(409, "Configure the reviewed local n8n runner before arming")
    row = await session.get(N8nSchedule, workflow_id)
    if body.expected_generation != (row.generation if row else None):
        raise HTTPException(409, "This schedule changed. Refresh before arming it again.")
    if not row:
        row = N8nSchedule(workflow_id=workflow_id)
        session.add(row)
    row.generation = str(uuid4())
    row.due_at, row.cadence, row.inputs = due, body.cadence, body.inputs
    row.revision, row.fingerprint = body.revision, body.fingerprint
    row.state, row.reason = "armed", None
    return row


async def disarm(session, workflow_id, generation):
    await session.execute(text("BEGIN IMMEDIATE"))
    await owned_workflow(session, workflow_id)
    row = await session.get(N8nSchedule, workflow_id)
    if not row or row.generation != generation:
        raise HTTPException(409, "This schedule changed. Refresh before disarming it.")
    row.state, row.reason, row.generation = "disarmed", None, str(uuid4())
    return row


async def hold_changed(session, workflow_id):
    row = await session.get(N8nSchedule, workflow_id)
    if row and row.state in {"armed", "dispatched"}:
        row.state, row.reason = "held", CHANGED


async def due_workflow(session, row, now):
    # The same transaction stamps a unique occurrence and inserts its queue receipt.
    from app.services.workflow_jobs import enqueue

    due = utc(row.due_at)
    if now - due > LATE_WINDOW:
        row.state, row.reason = "held", "Scheduled time was missed. Review and set a new time."
        return
    try:
        workflow = await owned_workflow(session, row.workflow_id)
        definition = snapshot(workflow)
        if (workflow_engine(definition) != "n8n"
                or row.revision != await revision_number(session, row.workflow_id)
                or row.fingerprint != fingerprint(definition)):
            raise HTTPException(409, CHANGED)
        execution_plan(definition)
        run = await enqueue(
            session, workflow, definition, row.revision, row.inputs, commit=False,
            occurrence={"generation": row.generation, "due_at": due.isoformat()},
        )
    except HTTPException as error:
        row.state, row.reason = "held", str(error.detail)[:240]
        return
    except (ValueError, ValidationError):
        row.state, row.reason = "held", "Saved n8n graph is unavailable. Review it before arming again."
        return
    row.last_execution_id, row.reason = run.id, None
    if row.cadence in REPEAT:
        row.due_at = due + REPEAT[row.cadence]
    else:
        row.state = "dispatched"


async def dispatch_due():
    manager = get_resource_manager()
    if manager._paused or manager._emergency_stopped:
        return
    now = datetime.now(timezone.utc)
    async with db.async_session_factory() as session:
        pending = (
            select(N8nSchedule).where(N8nSchedule.state == "armed", N8nSchedule.due_at <= now)
            .order_by(N8nSchedule.due_at, N8nSchedule.workflow_id).limit(10)
        )
        if not await session.scalar(pending):
            return
        await session.rollback()
        await session.execute(text("BEGIN IMMEDIATE"))
        now = datetime.now(timezone.utc)
        for row in (await session.scalars(pending)).all():
            if manager._paused or manager._emergency_stopped:
                break
            await due_workflow(session, row, now)
        await session.commit()


async def valid_occurrence(session, run, value):
    occurrence = value.get("schedule")
    if not occurrence:
        return True
    row = await session.get(N8nSchedule, run.workflow_id)
    workflow = await session.get(Workflow, run.workflow_id)
    return bool(
        row and workflow and workflow.status == WorkflowStatus.DRAFT
        and row.state in {"armed", "dispatched"} and row.last_execution_id == run.id
        and row.generation == occurrence.get("generation")
        and row.revision == value["revision"] and row.fingerprint == value["fingerprint"]
    )


async def list_rows(session, owners):
    return (await session.execute(
        select(N8nSchedule, Workflow.name, WorkflowExecution.status)
        .join(Workflow, Workflow.id == N8nSchedule.workflow_id)
        .outerjoin(WorkflowExecution, WorkflowExecution.id == N8nSchedule.last_execution_id)
        .where(Workflow.user_id.in_(owners))
        .order_by(N8nSchedule.due_at, N8nSchedule.workflow_id)
        .limit(100)
    )).all()
