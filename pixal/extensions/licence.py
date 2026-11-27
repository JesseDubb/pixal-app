"""Add-on licences: a provider seam, the Lemon Squeezy adapter and the store.

Keys live in DATA_DIR/licences.json only - never config.json, never a
settings response, never any HTTP answer beyond `key_tail`. Activation needs
the network once; after that an offline machine stays active. A daily
revalidation while online catches refunds, disables and expiry.
Every method here blocks (urllib, file I/O): callers run them off the loop.
"""
from __future__ import annotations

import json
import os
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol

from pixal.extensions.manifest import Extension

REVALIDATE_SECONDS = 24 * 3600
OFFLINE_RETRY_SECONDS = 3600
BAD_STATUSES = ("refunded", "disabled", "expired")
DEV_VARIABLE = "PIXAL_EXTENSION_DEV"


@dataclass(frozen=True)
class ProviderResult:
    ok: bool                       # the provider accepted the call
    offline: bool = False          # the provider could not be reached at all
    status: str = ""               # the key's own status: active, disabled, ...
    instance_id: str | None = None
    product_id: str | None = None
    error: str = ""


class LicenceProvider(Protocol):
    def activate(self, key: str, instance_name: str) -> ProviderResult: ...
    def validate(self, key: str, instance_id: str | None) -> ProviderResult: ...
    def deactivate(self, key: str, instance_id: str | None) -> ProviderResult: ...


Opener = Callable[..., Any]


class LemonSqueezy:
    """https://docs.lemonsqueezy.com/api/license-api - form-encoded POSTs."""

    BASE = "https://api.lemonsqueezy.com/v1/licenses/"

    def __init__(self, opener: Opener = urllib.request.urlopen, timeout: float = 15.0):
        self._open = opener
        self._timeout = timeout

    def _post(self, action: str, form: dict) -> tuple[dict | None, bool]:
        """(body, offline). An HTTP error still carries the API's JSON reason."""
        request = urllib.request.Request(
            self.BASE + action, data=urllib.parse.urlencode(form).encode(), method="POST",
            headers={"Accept": "application/json",
                     "Content-Type": "application/x-www-form-urlencoded"})
        try:
            with self._open(request, timeout=self._timeout) as response:
                raw = response.read()
        except urllib.error.HTTPError as exc:
            try:
                raw = exc.read()
            except OSError:
                raw = b""
            if exc.code >= 500 or not raw:
                return None, True
        except (urllib.error.URLError, OSError, TimeoutError):
            return None, True
        try:
            body = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            return None, True
        return (body if isinstance(body, dict) else None), not isinstance(body, dict)

    @staticmethod
    def _result(body: dict, accepted: bool) -> ProviderResult:
        key = body.get("license_key") if isinstance(body.get("license_key"), dict) else {}
        instance = body.get("instance") if isinstance(body.get("instance"), dict) else {}
        meta = body.get("meta") if isinstance(body.get("meta"), dict) else {}
        product = meta.get("product_id")
        return ProviderResult(
            ok=accepted, status=str(key.get("status") or ""),
            instance_id=str(instance["id"]) if instance.get("id") is not None else None,
            product_id=None if product is None else str(product),
            error=str(body.get("error") or ""))

    def activate(self, key: str, instance_name: str) -> ProviderResult:
        body, offline = self._post("activate", {"license_key": key, "instance_name": instance_name})
        if offline:
            return ProviderResult(ok=False, offline=True)
        return self._result(body, bool(body.get("activated")))

    def validate(self, key: str, instance_id: str | None) -> ProviderResult:
        form = {"license_key": key}
        if instance_id:
            form["instance_id"] = instance_id
        body, offline = self._post("validate", form)
        if offline:
            return ProviderResult(ok=False, offline=True)
        return self._result(body, bool(body.get("valid")))

    def deactivate(self, key: str, instance_id: str | None) -> ProviderResult:
        body, offline = self._post("deactivate", {"license_key": key,
                                                  "instance_id": instance_id or ""})
        if offline:
            return ProviderResult(ok=False, offline=True)
        return self._result(body, bool(body.get("deactivated")))


class LicenceError(Exception):
    def __init__(self, message: str, status: int):
        super().__init__(message)
        self.status = status


def _tail(key: str) -> str:
    return key[-4:] if len(key) > 4 else ""


class LicenceStore:
    """DATA_DIR/licences.json, one record per extension id."""

    def __init__(self, path: Path, *, providers: Mapping[str, LicenceProvider],
                 environ: Mapping[str, str], instance_name: Callable[[], str],
                 clock: Callable[[], float] = time.time):
        self.path = path
        self._providers = providers
        self._environ = environ
        self._instance_name = instance_name
        self._clock = clock
        self._lock = threading.RLock()

    # -- storage ---------------------------------------------------------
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

    def _record(self, ext_id: str) -> dict | None:
        record = self._read().get(ext_id)
        return record if isinstance(record, dict) and record.get("key") else None

    def _save(self, ext_id: str, record: dict | None) -> None:
        with self._lock:
            data = self._read()
            if record is None:
                data.pop(ext_id, None)
            else:
                data[ext_id] = record
            self._write(data)

    # -- answers ---------------------------------------------------------
    def dev_mode(self) -> bool:
        return self._environ.get(DEV_VARIABLE, "").strip() not in ("", "0")

    def state(self, ext: Extension) -> dict:
        """The public projection: state, key_tail, buy_url, price, message. Never the key."""
        base = {"buy_url": ext.licence.buy_url, "price": ext.licence.price,
                "key_tail": None, "message": ""}
        if ext.error:
            return {**base, "state": "invalid", "message": "This add-on could not be read"}
        if not ext.licence.provider:
            return {**base, "state": "free"}
        if self.dev_mode():
            return {**base, "state": "free", "message": "Developer mode"}
        record = self._record(ext.id)
        if not record:
            return {**base, "state": "none"}
        state = record.get("state") if record.get("state") in ("active", "invalid") else "invalid"
        return {**base, "state": state, "key_tail": _tail(record["key"]),
                "message": str(record.get("message") or "")}

    def unlocked(self, ext: Extension) -> bool:
        return self.state(ext)["state"] in ("active", "free")

    def _provider(self, ext: Extension) -> LicenceProvider:
        provider = self._providers.get(ext.licence.provider or "")
        if provider is None:
            raise LicenceError("This add-on has no licence provider", 400)
        return provider

    def _judge(self, ext: Extension, result: ProviderResult) -> tuple[str, str]:
        if result.status in BAD_STATUSES:
            return "invalid", f"This key is {result.status}"
        if not result.ok:
            return "invalid", result.error or "The store did not accept this key"
        if ext.licence.product_id and result.product_id and result.product_id != ext.licence.product_id:
            return "invalid", "This key is for a different product"
        if ext.licence.product_id and not result.product_id:
            return "invalid", "The store did not name this key's product"
        if not result.ok:
            return "invalid", result.error or "The store did not accept this key"
        return "active", ""

    def activate(self, ext: Extension, key: Any) -> dict:
        if ext.error:
            raise LicenceError(ext.error, 400)
        if not isinstance(key, str) or not key.strip() or len(key) > 200:
            raise LicenceError("Enter a licence key", 400)
        key = key.strip()
        if not ext.licence.provider:
            return self.state(ext)
        provider = self._provider(ext)
        result = provider.activate(key, self._instance_name())
        if result.offline:
            raise LicenceError("Could not reach the licence server. Check the connection.", 503)
        state, message = self._judge(ext, result)
        if state != "active":
            if result.ok and result.instance_id:
                # Accepted by the store but wrong for this pack: give the seat back.
                provider.deactivate(key, result.instance_id)
            raise LicenceError(message, 400)
        previous = self._record(ext.id)
        now = self._clock()
        self._save(ext.id, {"provider": ext.licence.provider, "key": key,
                            "instance_id": result.instance_id, "state": "active",
                            "status": result.status, "product_id": result.product_id,
                            "activated_at": now, "validated_at": now, "attempted_at": now,
                            "message": ""})
        if previous and previous.get("key") != key and previous.get("instance_id"):
            provider.deactivate(previous["key"], previous["instance_id"])
        return self.state(ext)

    def deactivate(self, ext: Extension) -> dict:
        record = self._record(ext.id)
        if not record:
            return self.state(ext)
        provider = self._providers.get(record.get("provider") or ext.licence.provider or "")
        if provider is not None and record.get("state") == "active":
            result = provider.deactivate(record["key"], record.get("instance_id"))
            if result.offline:
                raise LicenceError("Could not reach the licence server to free this seat. "
                                   "Try again online.", 503)
        self._save(ext.id, None)
        return self.state(ext)

    def due(self, ext: Extension) -> bool:
        """True when an active key has not been checked for a day (or an hour, offline)."""
        if ext.error or not ext.licence.provider or self.dev_mode():
            return False
        record = self._record(ext.id)
        if not record or record.get("state") != "active":
            return False
        now = self._clock()
        if now - float(record.get("attempted_at") or 0) < OFFLINE_RETRY_SECONDS:
            return False
        return now - float(record.get("validated_at") or 0) >= REVALIDATE_SECONDS

    def revalidate(self, ext: Extension) -> dict:
        """One validate call. Offline keeps the key active; a refund ends it."""
        record = self._record(ext.id)
        if not record or not ext.licence.provider:
            return self.state(ext)
        provider = self._provider(ext)
        now = self._clock()
        result = provider.validate(record["key"], record.get("instance_id"))
        with self._lock:
            record = self._record(ext.id) or record
            record["attempted_at"] = now
            if not result.offline:
                state, message = self._judge(ext, result)
                record.update(state=state, message=message, status=result.status,
                              validated_at=now)
            self._save(ext.id, record)
        return self.state(ext)
