"""Add-on secrets: an API key a production needs, entered once, reused per run.

Values live in DATA_DIR/extension-secrets.json, keyed by extension id then
field id, beside licences.json and outside the pack's own folder (a pack
update replaces that folder; it must not take the user's keys with it).
Writes are atomic. Nothing here ever returns a value except `values`, which
only the run manager calls, to hand them to the child on stdin.
Every method touches the disk: callers run them off the event loop.
"""
from __future__ import annotations

import json
import os
import threading
from pathlib import Path

from pixal.extensions.manifest import SECRET_LIMIT, Extension

TAIL_MIN_LENGTH = 12      # a short secret shows no tail: four of eight is half of it


class SecretError(ValueError):
    """A save or removal the extension's manifest does not allow (HTTP 400)."""


def tail(value: str) -> str:
    return value[-4:] if len(value) >= TAIL_MIN_LENGTH else ""


class SecretStore:
    def __init__(self, path: Path):
        self.path = path
        self._lock = threading.RLock()

    def _read(self) -> dict:
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}
        return data if isinstance(data, dict) else {}

    def _write(self, data: dict) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        temp = self.path.with_name(self.path.name + ".tmp")
        temp.write_text(json.dumps(data, indent=2), encoding="utf-8")
        os.replace(temp, self.path)

    def _saved(self, ext_id: str) -> dict:
        saved = self._read().get(ext_id)
        return {k: v for k, v in saved.items() if isinstance(v, str) and v} if isinstance(saved, dict) else {}

    @staticmethod
    def _field(ext: Extension, field_id: object) -> dict:
        declared = ext.secret_fields()
        if not isinstance(field_id, str) or field_id not in declared:
            raise SecretError(f"field: {ext.name} has no secret field '{field_id}'")
        return declared[field_id]

    def public(self, ext: Extension) -> dict:
        """{field_id: {set, tail}} for every declared secret field. Never a value."""
        saved = self._saved(ext.id)
        return {fid: {"set": fid in saved, "tail": tail(saved[fid]) if fid in saved else ""}
                for fid in ext.secret_fields()}

    def save(self, ext: Extension, field_id: object, value: object) -> dict:
        self._field(ext, field_id)
        if not isinstance(value, str) or not value.strip():
            raise SecretError("value: enter the key to save")
        value = value.strip()
        if len(value) > SECRET_LIMIT or any(ord(c) < 32 for c in value):
            raise SecretError("value: not a key Pixal can store")
        with self._lock:
            data = self._read()
            entry = data.get(ext.id) if isinstance(data.get(ext.id), dict) else {}
            entry[field_id] = value
            data[ext.id] = entry
            self._write(data)
        return self.public(ext)

    def remove(self, ext: Extension, field_id: object) -> dict:
        self._field(ext, field_id)
        with self._lock:
            data = self._read()
            entry = data.get(ext.id) if isinstance(data.get(ext.id), dict) else {}
            if field_id in entry:
                del entry[field_id]
                if entry:
                    data[ext.id] = entry
                else:
                    data.pop(ext.id, None)
                self._write(data)
        return self.public(ext)

    def missing(self, ext: Extension, production) -> list[dict]:
        """The required secret fields of this production with nothing saved."""
        saved = self._saved(ext.id)
        return [spec for spec in production.fields
                if spec["type"] == "secret" and spec.get("required") and spec["id"] not in saved]

    def values(self, ext: Extension, production) -> dict:
        """The saved values this production declares - for the child's stdin only."""
        saved = self._saved(ext.id)
        return {spec["id"]: saved[spec["id"]] for spec in production.fields
                if spec["type"] == "secret" and spec["id"] in saved}
