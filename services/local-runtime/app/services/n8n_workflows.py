"""Run a Javo-built literal-data graph in a separate local n8n CLI profile."""

from __future__ import annotations

import asyncio
import hashlib
import json
import os
from pathlib import Path
import secrets
import socket
import sys
import tempfile
from uuid import uuid4

from app.config import get_settings
from app.core.local_process import stop_local_process
from app.models.workflow import NodeType
from app.services.workflow_graphs import n8n_fields

N8N_VERSION = "2.49.7"
TYPES = {
    NodeType.TRIGGER: ("manualTrigger", 1),
    NodeType.N8N_FIELDS: ("set", 3.4),
    NodeType.CONDITION: ("if", 2.2),
    NodeType.DELAY: ("wait", 1.1),
    NodeType.END: ("noOp", 1),
}
MAX_OUTPUT_BYTES = 2 * 1024 * 1024
COMMAND_TIMEOUT = 135
RUN_TIMEOUT = 2 * COMMAND_TIMEOUT + 10
BOOTSTRAP_LIMIT = 16 * 1024 * 1024
BOOTSTRAP_NAME = "javo-runner-bootstrap"


class CliFailure(RuntimeError):
    """A sanitized failure for a fixed n8n subprocess operation."""


def reviewed_cli():
    settings = get_settings()
    if not settings.n8n_install_dir or not settings.n8n_node_executable:
        return None
    try:
        prefix = Path(settings.n8n_install_dir)
        node = Path(settings.n8n_node_executable)
        package = prefix / "node_modules/n8n"
        cli = package / "bin/n8n"
        if not (node.is_absolute() and prefix.is_absolute() and node.is_file() and cli.is_file()):
            return None
        manifest = json.loads((package / "package.json").read_text(encoding="utf-8"))
        audit = json.loads((prefix / "dependency-audit.json").read_text(encoding="utf-8"))
        counts = audit["metadata"]["vulnerabilities"]
        if (manifest.get("name") == "n8n" and manifest.get("version") == N8N_VERSION
                and type(counts["critical"]) is int and counts["critical"] == 0
                and (prefix / "native-provenance.json").is_file()):
            return str(node.resolve()), str(cli.resolve())
    except (OSError, KeyError, ValueError, AttributeError, TypeError):
        return None
    return None


def assignments(fields):
    field_types = {str: "string", bool: "boolean", int: "number", float: "number"}
    return {
        "assignments": {"assignments": [
            {"id": str(uuid4()), "name": key, "value": value, "type": field_types[type(value)]}
            for key, value in fields.items()
        ]},
        "includeOtherFields": True,
        "options": {},
    }


def document(definition, plan, supplied):
    n8n_fields(supplied, allow_empty=True)
    names = {node.id: f"Step {index}" for index, node in enumerate(plan, 1)}
    translations = []
    connections = {}
    edges = {node.id: [] for node in plan}
    for edge in definition["edges"]:
        edges[edge["source_node_id"]].append(edge)
    for node in plan:
        kind, version = TYPES[node.node_type]
        config = node.config or {}
        parameters = {}
        if node.node_type == NodeType.N8N_FIELDS:
            parameters = assignments(config["fields"])
        elif node.node_type == NodeType.DELAY:
            parameters = {"resume": "timeInterval", "amount": config["seconds"], "unit": "seconds"}
        elif node.node_type == NodeType.CONDITION:
            comparison = "===" if config["operator"] == "equals" else "!=="
            field = json.dumps(config["field"])
            expected = json.dumps(config["value"])
            parameters = {"conditions": {
                "options": {"caseSensitive": True, "typeValidation": "strict", "version": 2},
                "combinator": "and",
                "conditions": [{
                    "id": str(uuid4()), "leftValue": "={{ $json[" + field + "] " + comparison + " " + expected + " }}",
                    "rightValue": "", "operator": {"type": "boolean", "operation": "true", "singleValue": True},
                }],
            }, "options": {}}
        name = names[node.id]
        translations.append({
            "id": str(uuid4()), "name": name, "type": "n8n-nodes-base." + kind, "typeVersion": version,
            "position": [node.position_x, node.position_y], "parameters": parameters,
        })
        if edges[node.id]:
            targets = sorted(edges[node.id], key=lambda edge: edge.get("condition") == "false")
            connections[name] = {"main": [
                [{"node": names[edge["target_node_id"]], "type": "main", "index": 0}] for edge in targets
            ]}
    if supplied:
        source = names[plan[0].id]
        seed = "Javo trigger input"
        translations.append({
            "id": str(uuid4()), "name": seed, "type": "n8n-nodes-base.set", "typeVersion": 3.4,
            "position": [0, 0], "parameters": assignments(supplied),
        })
        connections[seed] = connections[source]
        connections[source] = {"main": [[{"node": seed, "type": "main", "index": 0}]]}
    return {
        "id": secrets.token_hex(8), "versionId": str(uuid4()), "name": "Javo reviewed data workflow",
        "active": False, "settings": {"executionOrder": "v1"}, "nodes": translations, "connections": connections,
    }, names


def cli_result(output, names, end_ids, condition_ids):
    output = output.decode("utf-8")
    decoder = json.JSONDecoder()
    # The pinned CLI sends a JSON document through its logger after startup messages.
    for line_start in (0, *(index + 1 for index, char in enumerate(output) if char == "\n" and output[index+1:index+2] == "{")):
        try:
            result, _ = decoder.raw_decode(output[line_start:])
        except ValueError:
            continue
        if isinstance(result, dict) and isinstance(result.get("data"), dict) and "resultData" in result["data"]:
            break
    else:
        raise ValueError("No verified n8n result")
    receipt = result["data"]["resultData"]
    if result.get("finished") is not True or result.get("status") != "success" or receipt.get("error"):
        raise ValueError("n8n did not complete")
    end = receipt["lastNodeExecuted"]
    runs = receipt["runData"]
    if end not in runs or end not in {names[node_id] for node_id in end_ids}:
        raise ValueError("n8n did not reach End")
    node_ids = {name: node_id for node_id, name in names.items()}
    stages = {}
    for name, records in runs.items():
        node_id = node_ids.get(name)
        if node_id is None:
            continue
        stage, = records
        if stage.get("executionStatus") != "success":
            raise ValueError("An n8n step failed")
        if name == end:
            output_item, = stage["data"]["main"][0]
            fields = output_item["json"]
            n8n_fields(fields, allow_empty=True, max_fields=252)
            stages[node_id] = {"text": json.dumps(fields, indent=2, ensure_ascii=False), "engine": "n8n"}
        else:
            step = {"status": "completed", "engine": "n8n"}
            if node_id in condition_ids:
                yes, no = stage["data"]["main"]
                if bool(yes) == bool(no):
                    raise ValueError("n8n did not select one condition branch")
                step["matched"] = bool(yes)
            stages[node_id] = step
    return stages


async def execute_cli(command, env, folder, *, timeout=COMMAND_TIMEOUT):
    process = await asyncio.create_subprocess_exec(
        *command, cwd=folder, env=env, stdin=asyncio.subprocess.DEVNULL,
        stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT,
        **({"creationflags": 0x08000000} if sys.platform == "win32" else {"start_new_session": True}),
    )
    try:
        output = bytearray()
        async with asyncio.timeout(timeout):
            while chunk := await process.stdout.read(65536):
                output.extend(chunk)
                if len(output) > MAX_OUTPUT_BYTES:
                    raise RuntimeError("n8n output limit exceeded")
            if await process.wait():
                raise CliFailure(f"Local n8n {command[2]} exited with an error")
        return output
    except TimeoutError:
        raise CliFailure(f"Local n8n {command[2]} timed out") from None
    finally:
        await asyncio.shield(asyncio.create_task(stop_local_process(process)))


def worker_environment(command, folder):
    allowed = {"SYSTEMROOT", "WINDIR", "TEMP", "TMP", "LANG", "USERPROFILE", "LOCALAPPDATA", "APPDATA"}
    env = {key: val for key, val in os.environ.items() if key.upper() in allowed}
    with socket.socket() as port_probe:
        port_probe.bind(("127.0.0.1", 0))
        broker_port = str(port_probe.getsockname()[1])
    env.update({
            "PATH": str(Path(command[0]).parent), "N8N_USER_FOLDER": folder,
            "N8N_ENCRYPTION_KEY": secrets.token_urlsafe(48),
            "N8N_LISTEN_ADDRESS": "127.0.0.1", "N8N_HOST": "127.0.0.1",
            "N8N_RUNNERS_BROKER_LISTEN_ADDRESS": "127.0.0.1", "N8N_RUNNERS_BROKER_PORT": broker_port,
            "N8N_RUNNERS_MODE": "internal", "N8N_RUNNERS_MAX_CONCURRENCY": "1",
            "N8N_DIAGNOSTICS_ENABLED": "false", "N8N_PERSONALIZATION_ENABLED": "false",
            "N8N_VERSION_NOTIFICATIONS_ENABLED": "false", "N8N_TEMPLATES_ENABLED": "false",
            "N8N_COMMUNITY_PACKAGES_ENABLED": "false", "N8N_UNVERIFIED_PACKAGES_ENABLED": "false",
            "N8N_PUBLIC_API_DISABLED": "true", "N8N_BLOCK_ENV_ACCESS_IN_NODE": "true",
            "N8N_SSRF_PROTECTION_ENABLED": "true", "N8N_LICENSE_AUTO_RENEW_ENABLED": "false",
            "N8N_LICENSE_SERVER_URL": "http://127.0.0.1:1", "N8N_LOG_LEVEL": "info",
            "EXECUTIONS_TIMEOUT": "120", "NODES_INCLUDE": json.dumps([
                "n8n-nodes-base." + kind for kind, _ in TYPES.values()
            ]),
    })
    return env


def bootstrap_paths(command):
    prefix = Path(command[1]).parents[3]
    return prefix / (BOOTSTRAP_NAME + ".sqlite"), prefix / (BOOTSTRAP_NAME + ".json")


def copy_empty_bootstrap(command, folder):
    seed, metadata = bootstrap_paths(command)
    if not seed.is_file() and not metadata.is_file():
        return
    try:
        if seed.is_symlink() or metadata.is_symlink() or metadata.stat().st_size > 4096:
            raise ValueError("Invalid bootstrap paths")
        stamp = json.loads(metadata.read_bytes())
        with seed.open("rb") as source:
            data = source.read(BOOTSTRAP_LIMIT + 1)
        if (stamp.get("version") != N8N_VERSION or len(data) > BOOTSTRAP_LIMIT
                or hashlib.sha256(data).hexdigest() != stamp.get("sha256")):
            raise ValueError("Invalid bootstrap digest")
        target = Path(folder) / ".n8n"
        target.mkdir()
        (target / "database.sqlite").write_bytes(data)
    except (OSError, ValueError, AttributeError):
        raise CliFailure("Local n8n bootstrap failed integrity verification") from None


async def run(definition, plan, inputs):
    command = reviewed_cli()
    if not command:
        raise RuntimeError("Reviewed n8n installation is unavailable")
    workflow, names = document(definition, plan, inputs)
    with tempfile.TemporaryDirectory(prefix="javo-n8n-run-") as folder:
        file = Path(folder) / "workflow.json"
        file.write_text(json.dumps(workflow, allow_nan=False), encoding="utf-8")
        env = worker_environment(command, folder)
        copy_empty_bootstrap(command, folder)
        await execute_cli([*command, "import:workflow", "--input=" + str(file)], env, folder)
        output = await execute_cli([*command, "execute", "--id=" + workflow["id"], "--rawOutput"], env, folder)
        return cli_result(
            output, names,
            {node.id for node in plan if node.node_type == NodeType.END},
            {node.id for node in plan if node.node_type == NodeType.CONDITION},
        )
