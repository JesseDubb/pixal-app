"""The rail's MCP chip: which assistant is driving Pixal right now, and how to connect one.

Two facts, both reported by the MCP server itself, so nothing here names a product:

- It sends `X-Pixal-MCP: <server name>` on every call to the sidecar. A call inside the
  last ACTIVE_FOR seconds lights the chip green. In memory only: a restart forgets it,
  which is the truth (nothing has called since).
- It registers its launch command once (`POST /api/mcp/register`), so the chip can show
  a filled-in `claude mcp add` line and the JSON block other clients take. Kept in
  `<data>/mcp-servers.json`; the chip stays hidden until something has registered.
"""
from __future__ import annotations

import json
import os
import re
import time
from pathlib import Path

HEADER = "X-Pixal-MCP"
ACTIVE_FOR = 90.0
FILE = "mcp-servers.json"

_NAME = re.compile(r"^[a-z0-9][a-z0-9_-]{0,39}$")
_seen: dict[str, float] = {}


def touch(name: str | None, now: float | None = None) -> None:
    """Record a call from the MCP server `name` (the header's value)."""
    name = (name or "").strip().lower()
    if _NAME.match(name):
        _seen[name] = time.time() if now is None else now


def activity(now: float | None = None) -> dict:
    """The newest caller: {active, client, idle_s}; client is None before any call."""
    now = time.time() if now is None else now
    if not _seen:
        return {"active": False, "client": None, "idle_s": None}
    client, at = max(_seen.items(), key=lambda kv: kv[1])
    idle = max(0.0, now - at)
    return {"active": idle <= ACTIVE_FOR, "client": client, "idle_s": round(idle)}


def _clean(body: object) -> dict:
    if not isinstance(body, dict):
        raise ValueError("send {name, command, args}")
    name = str(body.get("name") or "").strip().lower()
    if not _NAME.match(name):
        raise ValueError("name: lowercase letters, digits, - or _, up to 40")
    command = body.get("command")
    if not isinstance(command, str) or len(command) > 400 or not Path(command).is_absolute() \
            or not Path(command).is_file():
        raise ValueError("command: the absolute path of an existing program")
    args = body.get("args") or []
    if not isinstance(args, list) or len(args) > 8 or not all(
            isinstance(a, str) and len(a) <= 400 and "\n" not in a and '"' not in a for a in args):
        raise ValueError("args: up to 8 single-line strings")
    return {"name": name, "command": command, "args": args}


def servers(data_dir: Path) -> list[dict]:
    try:
        rows = json.loads((Path(data_dir) / FILE).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    out = []
    for row in rows if isinstance(rows, list) else []:
        try:
            out.append(_clean(row))
        except ValueError:
            continue                    # a hand-edited row that no longer holds is skipped
    return out


def register(data_dir: Path, body: object) -> dict:
    """Add or replace one server by name; returns the stored row. Raises ValueError."""
    row = _clean(body)
    rows = [r for r in servers(data_dir) if r["name"] != row["name"]] + [row]
    path = Path(data_dir) / FILE
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(rows, indent=2), encoding="utf-8")
    os.replace(tmp, path)
    return row


def connect(row: dict) -> dict:
    """The two pasteable forms: Claude Code's command line and the mcpServers JSON block."""
    quoted = " ".join(f'"{part}"' for part in [row["command"], *row["args"]])
    block = {"mcpServers": {row["name"]: {"command": row["command"], "args": row["args"]}}}
    return {**row, "claude_code": f"claude mcp add {row['name']} -- {quoted}",
            "json": json.dumps(block, indent=2)}


def report(data_dir: Path, now: float | None = None) -> dict:
    return {"ok": True, **activity(now), "servers": [connect(r) for r in servers(data_dir)]}
