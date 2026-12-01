"""Fault injection for cleanup ordering, not a real service startup test."""

from types import SimpleNamespace
import pytest
from app import main


def complete(coro):
    try:
        coro.send(None)
    except StopIteration as result:
        return result.value
    finally:
        coro.close()
    raise AssertionError("Unexpected asynchronous IO in lifecycle fault injection")


@pytest.mark.parametrize(
    "failure,expected",
    [
        ("db_start", ["db_close"]),
        ("tables", ["db_close"]),
        ("credential_migration", ["db_close"]),
        ("worker_start", ["worker_stop", "db_close"]),
        ("scheduler_start", ["scheduler_stop", "worker_stop", "db_close"]),
        ("watcher_start", ["watcher_stop", "scheduler_stop", "worker_stop", "db_close"]),
        (
            "timer_start",
            ["timer_stop", "watcher_stop", "scheduler_stop", "worker_stop", "db_close"],
        ),
        (
            "agent_start",
            [
                "agent_stop",
                "timer_stop",
                "watcher_stop",
                "scheduler_stop",
                "worker_stop",
                "db_close",
            ],
        ),
        (
            "agent_stop",
            [
                "agent_stop",
                "timer_stop",
                "watcher_stop",
                "scheduler_stop",
                "worker_stop",
                "db_close",
            ],
        ),
        (
            "timer_stop",
            [
                "agent_stop",
                "timer_stop",
                "watcher_stop",
                "scheduler_stop",
                "worker_stop",
                "db_close",
            ],
        ),
        (
            "watcher_stop",
            [
                "agent_stop",
                "timer_stop",
                "watcher_stop",
                "scheduler_stop",
                "worker_stop",
                "db_close",
            ],
        ),
        (
            "workflow_start",
            [
                "agent_stop",
                "timer_stop",
                "watcher_stop",
                "scheduler_stop",
                "worker_stop",
                "db_close",
            ],
        ),
        (
            "schedule_register",
            [
                "agent_stop",
                "timer_stop",
                "watcher_stop",
                "scheduler_stop",
                "worker_stop",
                "db_close",
            ],
        ),
        (
            "workflow_stop",
            [
                "agent_stop",
                "timer_stop",
                "watcher_stop",
                "scheduler_stop",
                "worker_stop",
                "db_close",
            ],
        ),
        (
            None,
            [
                "agent_stop",
                "timer_stop",
                "watcher_stop",
                "scheduler_stop",
                "worker_stop",
                "db_close",
            ],
        ),
    ],
)
def test_partial_start_and_cleanup_failures_release_resources(monkeypatch, failure, expected):
    events = []

    def sync(name):
        def call(*args, **kwargs):
            events.append(name)
            if name == failure:
                raise RuntimeError(name)

        return call

    def asynchronous(name):
        async def call(*args, **kwargs):
            events.append(name)
            if name == failure:
                raise RuntimeError(name)

        return call

    monkeypatch.setattr(main, "_ensure_directories", lambda: None)
    monkeypatch.setattr(main, "init_engine", sync("db_start"))
    monkeypatch.setattr(main, "create_tables", asynchronous("tables"))
    monkeypatch.setattr(main, "migrate_legacy_credentials", asynchronous("credential_migration"))
    monkeypatch.setattr(main, "_seed_agents", asynchronous("seed"))
    monkeypatch.setattr(main, "close_db", asynchronous("db_close"))
    monkeypatch.setattr(
        main,
        "get_resource_manager",
        lambda: SimpleNamespace(
            _paused=True,
            _emergency_stopped=False,
            start_worker=sync("worker_start"),
            stop_worker=asynchronous("worker_stop"),
        ),
    )
    monkeypatch.setattr(
        main,
        "scheduler",
        SimpleNamespace(
            start=sync("scheduler_start"), shutdown=sync("scheduler_stop"),
            add_interval_job=sync("schedule_register"),
        ),
    )
    monkeypatch.setattr(
        main,
        "get_content_watcher",
        lambda: SimpleNamespace(start_watching=sync("watcher_start"), stop=sync("watcher_stop")),
    )
    monkeypatch.setattr(
        main,
        "timed_worker",
        SimpleNamespace(start=asynchronous("timer_start"), stop=asynchronous("timer_stop")),
    )
    monkeypatch.setattr(
        main,
        "agent_worker",
        SimpleNamespace(start=asynchronous("agent_start"), stop=asynchronous("agent_stop")),
    )
    monkeypatch.setattr(
        main,
        "workflow_worker",
        SimpleNamespace(start=asynchronous("workflow_start"), stop=asynchronous("workflow_stop")),
    )
    if failure in {
        None,
        "agent_stop",
        "timer_stop",
        "watcher_stop",
        "workflow_start",
        "schedule_register",
        "workflow_stop",
    }:
        expected = ["workflow_stop", *expected]
    import app.services.telegram_bot as telegram

    monkeypatch.setattr(
        telegram,
        "worker",
        SimpleNamespace(start=asynchronous("telegram_start"), stop=asynchronous("telegram_stop")),
    )
    if failure in {None, "agent_stop", "timer_stop", "watcher_stop", "workflow_stop"}:
        expected = ["telegram_stop", *expected]
    context = main.lifespan(None)
    if failure and failure not in {"watcher_stop", "timer_stop", "agent_stop", "workflow_stop"}:
        with pytest.raises(RuntimeError, match=failure):
            complete(context.__aenter__())
    else:
        complete(context.__aenter__())
        if failure:
            with pytest.raises(RuntimeError, match=failure):
                complete(context.__aexit__(None, None, None))
        else:
            complete(context.__aexit__(None, None, None))
    assert [event for event in events if event.endswith(("stop", "close"))] == expected
