"""One production at a time: spawn the pack, read its events, persist run.json.

The pack runs as `<python> -m <module> --spec <spec.json>` with cwd and
PYTHONPATH set to its own folder, in a new process group with no window, so
Stop can take down the whole tree. stdout carries JSON-line events; anything
else on stdout or stderr is log.

Secrets never touch the run folder: spec.json is written without them, and
the complete spec - `secrets` included - goes to the child as one JSON
document on stdin, which is then closed. Not an environment variable: the
environment is inherited by everything the pack starts and is readable by
other processes of the same user; a pipe is read once, by the child alone.
Any secret value the pack echoes into an event or the log is replaced with
[secret] before Pixal records it. Reader threads own the pipes; every public
method returns a detached snapshot and none of them blocks for long, except
`stop` (taskkill), which callers run off the event loop.
"""
from __future__ import annotations

import copy
import datetime as _dt
import json
import os
import re
import secrets
import signal
import subprocess
import sys
import threading
import time
from collections import deque
from collections.abc import Callable, Mapping
from pathlib import Path
from typing import Any

from pixal.extensions.manifest import Extension, Production

RUN_FILE = "run.json"
SPEC_FILE = "spec.json"
LOG_FILE = "run.log"
LOG_TAIL = 40
LINE_LIMIT = 65536
FILE_KINDS = ("image", "audio", "video", "page", "folder")
RUN_ID = re.compile(r"^[0-9]{4}-[0-9]{2}-[0-9]{2}-[a-z0-9-]{0,48}-[0-9a-f]{6}$")
FINAL = ("done", "error", "stopped")
SCRUBBED = "[secret]"
SCRUB_MIN_LENGTH = 4


class RunBusy(Exception):
    """A production is already running (HTTP 409)."""


class RunMissing(Exception):
    """No run by that id (HTTP 404)."""


def slugify(text: str, limit: int = 32) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", str(text or "").lower()).strip("-")
    return slug[:limit].strip("-") or "run"


def valid_run_id(run_id: Any) -> bool:
    return isinstance(run_id, str) and bool(RUN_ID.match(run_id))


def _atomic_json(path: Path, data: dict) -> None:
    temp = path.with_name(path.name + ".tmp")
    temp.write_text(json.dumps(data, indent=2), encoding="utf-8")
    os.replace(temp, path)


def _inside(root: Path, candidate: Path) -> Path | None:
    try:
        resolved = candidate.resolve()
        resolved.relative_to(root.resolve())
    except (OSError, ValueError, RuntimeError):
        return None
    return resolved


def kill_tree(pid: int, *, timeout: float = 10.0) -> None:
    """Terminate a process and everything it started."""
    if sys.platform == "win32":
        subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                       creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                       timeout=timeout, check=False)
        return
    try:
        group = os.getpgid(pid)
    except OSError:
        return
    for sig in (signal.SIGTERM, signal.SIGKILL):
        try:
            os.killpg(group, sig)
        except OSError:
            return
        deadline = time.monotonic() + timeout / 2
        while time.monotonic() < deadline:
            try:
                os.killpg(group, 0)
            except OSError:
                return
            time.sleep(0.05)


class _Active:
    def __init__(self, record: dict, out_dir: Path, process: subprocess.Popen, log):
        self.record = record
        self.out_dir = out_dir
        self.process = process
        self.log = log
        self.tail: deque[str] = deque(maxlen=LOG_TAIL)
        self.saw_done = False
        self.stopping = False
        self.last_saved = 0.0
        self.hidden: tuple[str, ...] = ()

    def scrub(self, text: str) -> str:
        for value in self.hidden:
            text = text.replace(value, SCRUBBED)
        return text


class RunManager:
    def __init__(self, kits_root: Path, *, python: str, pixal_url: str,
                 environ: Mapping[str, str], clock: Callable[[], float] = time.time,
                 on_change: Callable[[dict], None] | None = None):
        self.kits_root = kits_root
        self._python = python
        self._pixal_url = pixal_url
        self._environ = environ
        self._clock = clock
        self._on_change = on_change
        self._lock = threading.RLock()
        self._active: _Active | None = None
        self._finished = threading.Event()
        self._finished.set()

    # -- reading ---------------------------------------------------------
    def running(self) -> dict | None:
        with self._lock:
            if self._active and self._active.record["state"] == "running":
                return self._snapshot(self._active)
        return None

    def _snapshot(self, active: _Active) -> dict:
        record = copy.deepcopy(active.record)
        record["log_tail"] = list(active.tail)
        return record

    def _load(self, folder: Path) -> dict | None:
        try:
            record = json.loads((folder / RUN_FILE).read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None
        if not isinstance(record, dict) or record.get("run_id") != folder.name:
            return None
        record["out_dir"] = str(folder)
        if record.get("state") not in FINAL:
            # Persisted as running, but not ours: Pixal restarted under it.
            record["state"] = "stopped"
            record["error"] = record.get("error") or "Pixal restarted during this run"
            record["ended"] = record.get("ended") or record.get("updated")
        return record

    def get(self, run_id: str) -> dict:
        if not valid_run_id(run_id):
            raise RunMissing(run_id)
        with self._lock:
            if self._active and self._active.record["run_id"] == run_id:
                return self._snapshot(self._active)
        record = self._load(self.kits_root / run_id)
        if record is None:
            raise RunMissing(run_id)
        return record

    def list(self, limit: int = 50) -> list[dict]:
        try:
            folders = [p for p in self.kits_root.iterdir() if p.is_dir() and valid_run_id(p.name)]
        except OSError:
            folders = []
        records = []
        with self._lock:
            active_id = self._active.record["run_id"] if self._active else None
        for folder in folders:
            if folder.name == active_id:
                try:
                    records.append(self.get(active_id))
                except RunMissing:
                    pass
                continue
            record = self._load(folder)
            if record is not None:
                record.pop("log_tail", None)
                records.append(record)
        records.sort(key=lambda r: r.get("started") or 0, reverse=True)
        return records[:limit]

    def out_dir(self, run_id: str) -> Path:
        record = self.get(run_id)
        return Path(record["out_dir"])

    def resolve_file(self, run_id: str, path: str) -> Path | None:
        """A file under that run's out_dir, or None. Relative or absolute input."""
        if not isinstance(path, str) or not path or "\x00" in path:
            return None
        root = self.out_dir(run_id)
        candidate = Path(path)
        if not candidate.is_absolute():
            candidate = root / candidate
        resolved = _inside(root, candidate)
        return resolved if resolved is not None and resolved.is_file() else None

    # -- running ---------------------------------------------------------
    def start(self, ext: Extension, production: Production, fields: dict,
              target: str | None, secret_values: dict | None = None) -> dict:
        with self._lock:
            if self._active is not None and not self._finished.is_set():
                raise RunBusy(self._active.record["run_id"])
            now = self._clock()
            date = _dt.datetime.fromtimestamp(now).strftime("%Y-%m-%d")
            label = next((fields.get(k) for k in ("title", "name", "pitch")
                          if isinstance(fields.get(k), str) and fields.get(k).strip()),
                         production.label)
            run_id = f"{date}-{slugify(label)}-{secrets.token_hex(3)}"
            out_dir = self.kits_root / run_id
            out_dir.mkdir(parents=True, exist_ok=False)
            spec = {"production": production.id, "fields": fields, "target": target,
                    "out_dir": str(out_dir), "pixal_url": self._pixal_url, "run_id": run_id}
            spec_path = out_dir / SPEC_FILE
            spec_path.write_text(json.dumps(spec, indent=2), encoding="utf-8")
            handed = json.dumps({**spec, "secrets": dict(secret_values or {})}) + "\n"
            record = {"run_id": run_id, "extension": ext.id, "extension_name": ext.name,
                      "production": production.id, "production_label": production.label,
                      "target": target, "fields": fields, "state": "running",
                      "stage": None, "progress": 0.0, "message": "", "files": [],
                      "gates": [], "receipt": None, "preview": None, "error": None,
                      "log_tail": [], "started": now, "ended": None, "updated": now,
                      "out_dir": str(out_dir)}
            env = dict(self._environ)
            env.update(PYTHONPATH=str(ext.folder), PYTHONUNBUFFERED="1",
                       PYTHONIOENCODING="utf-8", PIXAL_URL=self._pixal_url)
            log = open(out_dir / LOG_FILE, "a", encoding="utf-8", errors="replace")
            options: dict[str, Any] = {}
            if sys.platform == "win32":
                options["creationflags"] = (getattr(subprocess, "CREATE_NO_WINDOW", 0)
                                            | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0))
            else:
                options["start_new_session"] = True
            try:
                process = subprocess.Popen(
                    [self._python, "-m", production.module, "--spec", str(spec_path)],
                    cwd=str(ext.folder), env=env, stdin=subprocess.PIPE,
                    stdout=subprocess.PIPE, stderr=subprocess.PIPE, **options)
            except OSError as exc:
                log.close()
                record.update(state="error", error=f"Could not start the add-on: {exc}",
                              ended=now)
                _atomic_json(out_dir / RUN_FILE, record)
                return record
            active = _Active(record, out_dir, process, log)
            active.hidden = tuple(sorted({v for v in (secret_values or {}).values()
                                          if isinstance(v, str) and len(v) >= SCRUB_MIN_LENGTH},
                                         key=len, reverse=True))
            self._active = active
            # A thread, so a pack that never reads stdin cannot stall the start.
            threading.Thread(target=self._hand_spec, args=(process, handed), daemon=True,
                             name=f"extension-stdin-{run_id}").start()
            self._finished.clear()
            self._persist(active, force=True)
            readers = [threading.Thread(target=self._read_events, args=(active,), daemon=True,
                                        name=f"extension-stdout-{run_id}"),
                       threading.Thread(target=self._read_log, args=(active,), daemon=True,
                                        name=f"extension-stderr-{run_id}")]
            for reader in readers:
                reader.start()
            threading.Thread(target=self._wait, args=(active, readers), daemon=True,
                             name=f"extension-wait-{run_id}").start()
            return self._snapshot(active)

    def stop(self, run_id: str) -> dict:
        with self._lock:
            active = self._active
            if active is None or active.record["run_id"] != run_id:
                record = self.get(run_id)       # 404 when unknown
                return record
            if active.record["state"] != "running":
                return self._snapshot(active)
            active.stopping = True
            pid = active.process.pid
        kill_tree(pid)
        self._finished.wait(timeout=15)
        return self.get(run_id)

    def shutdown(self) -> None:
        """Pixal is closing: a production must not outlive the app that owns it."""
        with self._lock:
            active = self._active
            running = active is not None and active.record["state"] == "running"
            if running:
                active.stopping = True
        if running:
            kill_tree(active.process.pid)
            self._finished.wait(timeout=15)

    def wait(self, timeout: float | None = None) -> bool:
        return self._finished.wait(timeout)

    # -- the threads -----------------------------------------------------
    @staticmethod
    def _hand_spec(process: subprocess.Popen, payload: str) -> None:
        try:
            process.stdin.write(payload.encode("utf-8"))
            process.stdin.flush()
        except (OSError, ValueError):
            pass                         # the pack exited before reading: its loss
        finally:
            try:
                process.stdin.close()
            except (OSError, ValueError):
                pass

    def _log(self, active: _Active, line: str) -> None:
        line = active.scrub(line.rstrip("\r\n"))
        if not line:
            return
        with self._lock:
            active.tail.append(line[:500])
            try:
                active.log.write(line + "\n")
                active.log.flush()
            except (OSError, ValueError):
                pass

    def _read_log(self, active: _Active) -> None:
        for raw in iter(lambda: active.process.stderr.readline(LINE_LIMIT), b""):
            self._log(active, raw.decode("utf-8", errors="replace"))

    def _read_events(self, active: _Active) -> None:
        for raw in iter(lambda: active.process.stdout.readline(LINE_LIMIT), b""):
            line = raw.decode("utf-8", errors="replace").strip()
            event = None
            if line.startswith("{"):
                try:
                    event = json.loads(line)
                except ValueError:
                    event = None
            if not isinstance(event, dict) or not isinstance(event.get("event"), str):
                self._log(active, line)
                continue
            self._apply(active, event)

    def _relative(self, active: _Active, value: Any) -> str | None:
        if not isinstance(value, str) or not value:
            return None
        candidate = Path(value)
        if not candidate.is_absolute():
            candidate = active.out_dir / candidate
        resolved = _inside(active.out_dir, candidate)
        if resolved is None:
            return None
        return resolved.relative_to(active.out_dir.resolve()).as_posix()

    def _apply(self, active: _Active, event: dict) -> None:
        if active.hidden:
            event = {k: active.scrub(v) if isinstance(v, str) else v for k, v in event.items()}
        kind = event["event"]
        force = True
        with self._lock:
            record = active.record
            if record["state"] != "running":
                return
            if kind == "stage":
                index, of = event.get("index"), event.get("of")
                record["stage"] = {
                    "id": str(event.get("id") or ""), "label": str(event.get("label") or "")[:120],
                    "index": index if isinstance(index, int) and not isinstance(index, bool) else None,
                    "of": of if isinstance(of, int) and not isinstance(of, bool) else None}
                record["progress"] = 0.0
                record["message"] = ""
            elif kind == "progress":
                value = event.get("value")
                if isinstance(value, (int, float)) and not isinstance(value, bool):
                    record["progress"] = min(1.0, max(0.0, float(value)))
                record["message"] = str(event.get("message") or "")[:200]
                force = False
            elif kind == "file":
                rel = self._relative(active, event.get("path"))
                if rel is None:
                    self._log(active, f"[pixal] ignored a file outside the run folder: {event.get('path')}")
                    return
                entry = {"path": rel,
                         "kind": event.get("kind") if event.get("kind") in FILE_KINDS else "file",
                         "label": str(event.get("label") or Path(rel).name)[:120]}
                record["files"] = [f for f in record["files"] if f["path"] != rel] + [entry]
            elif kind == "gate":
                gate = {"id": str(event.get("id") or ""), "ok": bool(event.get("ok")),
                        "message": str(event.get("message") or "")[:300]}
                record["gates"] = [g for g in record["gates"] if g["id"] != gate["id"]] + [gate]
            elif kind == "done":
                active.saw_done = True
                record["receipt"] = self._relative(active, event.get("receipt"))
                record["preview"] = self._relative(active, event.get("preview"))
            elif kind == "error":
                record["error"] = str(event.get("message") or "The add-on reported an error")[:500]
            else:
                self._log(active, json.dumps(event))
                return
            record["updated"] = self._clock()
        self._persist(active, force=force)

    def _persist(self, active: _Active, *, force: bool) -> None:
        with self._lock:
            now = time.monotonic()
            if not force and now - active.last_saved < 1.0:
                snapshot = None
            else:
                active.last_saved = now
                snapshot = self._snapshot(active)
                try:
                    _atomic_json(active.out_dir / RUN_FILE, snapshot)
                except OSError:
                    pass
        if snapshot is not None and self._on_change is not None:
            try:
                self._on_change(snapshot)
            except Exception:
                pass

    def _wait(self, active: _Active, readers: list[threading.Thread]) -> None:
        code = active.process.wait()
        for reader in readers:
            reader.join(timeout=5)
        with self._lock:
            record = active.record
            if active.stopping:
                record["state"] = "stopped"
            elif code == 0 and active.saw_done:
                record["state"] = "done"
                record["error"] = None
            else:
                record["state"] = "error"
                if not record.get("error"):
                    last = active.tail[-1] if active.tail else ""
                    record["error"] = (f"The add-on stopped (exit code {code})"
                                       + (f": {last}" if last else ""))[:500]
            record["ended"] = record["updated"] = self._clock()
            try:
                active.log.close()
            except OSError:
                pass
        self._persist(active, force=True)
        self._finished.set()
