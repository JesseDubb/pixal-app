"""The add-on routes: one service object, handlers built from it.

server.create_app constructs `ExtensionService` with explicit paths and
registers `handlers(service)`; nothing here reads server state. Every disk
scan, subprocess call and licence request runs off the event loop.
"""
from __future__ import annotations

import asyncio
import ipaddress
import os
import subprocess
import sys
from collections.abc import Callable, Mapping
from pathlib import Path

from aiohttp import web

from pixal.extensions import enabled as addons_enabled
from pixal.extensions.licence import LemonSqueezy, LicenceError, LicenceProvider, LicenceStore
from pixal.extensions.manifest import Extension, FieldError, check_fields, check_target, discover
from pixal.extensions.runs import RunBusy, RunManager, RunMissing
from pixal.extensions.secret_store import SecretError, SecretStore

Handler = Callable[[web.Request], object]


def _instance_name() -> str:
    # The seller sees this label on the activation. A PC's network name often
    # carries its owner's name, so nothing about this machine goes out.
    return "Pixal"


def open_folder(path: Path) -> None:
    if sys.platform == "win32":
        os.startfile(str(path))  # noqa: S606 - a run folder Pixal created
    else:
        subprocess.Popen(["open" if sys.platform == "darwin" else "xdg-open", str(path)],
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


class ExtensionService:
    def __init__(self, data_root: Path, *, python: str, pixal_url: str,
                 environ: Mapping[str, str],
                 providers: Mapping[str, LicenceProvider] | None = None,
                 opener: Callable[[Path], None] = open_folder):
        # The add-on switch (pixal/extensions/__init__.py): off, every route
        # below answers as if nothing were installed.
        self.enabled = addons_enabled(environ)
        self.extensions_root = data_root / "extensions"
        self.licences = LicenceStore(data_root / "licences.json",
                                     providers=providers if providers is not None
                                     else {"lemonsqueezy": LemonSqueezy()},
                                     environ=environ, instance_name=_instance_name)
        self.secrets = SecretStore(data_root / "extension-secrets.json")
        self.runs = RunManager(data_root / "kits", python=python, pixal_url=pixal_url,
                               environ=environ)
        self.open_folder = opener
        self._revalidating: set[str] = set()
        self._tasks: set[asyncio.Task] = set()

    def discover(self) -> list[Extension]:
        return discover(self.extensions_root)

    def find(self, ext_id: str) -> Extension | None:
        return next((e for e in self.discover() if e.id == ext_id), None)

    def public(self, ext: Extension) -> dict:
        out = {"id": ext.id, "name": ext.name, "version": ext.version,
               "productions": [p.public() for p in ext.productions],
               "targets": [dict(t) for t in ext.targets],
               "licence": self.licences.state(ext),
               "secrets": {} if ext.error else self.secrets.public(ext)}
        if ext.error:
            out["error"] = ext.error
        return out

    def schedule_revalidation(self, extensions: list[Extension]) -> None:
        """Daily licence checks ride a listing, in the background."""
        for ext in extensions:
            if ext.id in self._revalidating or not self.licences.due(ext):
                continue
            self._revalidating.add(ext.id)

            async def check(ext=ext):
                try:
                    await asyncio.to_thread(self.licences.revalidate, ext)
                except Exception:
                    pass
                finally:
                    self._revalidating.discard(ext.id)

            task = asyncio.get_running_loop().create_task(check())
            self._tasks.add(task)
            task.add_done_callback(self._tasks.discard)

    async def shutdown(self, _app=None) -> None:
        await asyncio.to_thread(self.runs.shutdown)
        for task in list(self._tasks):
            task.cancel()


def _error(message: str, status: int, **extra) -> web.Response:
    return web.json_response({"ok": False, "error": message, **extra}, status=status)


async def _body(request: web.Request) -> dict:
    try:
        body = await request.json()
    except Exception:
        raise web.HTTPBadRequest(text='{"ok": false, "error": "send a JSON object"}',
                                 content_type="application/json")
    if not isinstance(body, dict):
        raise web.HTTPBadRequest(text='{"ok": false, "error": "send a JSON object"}',
                                 content_type="application/json")
    return body


def _local(request: web.Request) -> bool:
    try:
        return ipaddress.ip_address((request.remote or "").split("%")[0]).is_loopback
    except ValueError:
        return False


def handlers(service: ExtensionService) -> dict[str, Handler]:
    async def find(request: web.Request) -> Extension:
        ext = await asyncio.to_thread(service.find, request.match_info["id"])
        if ext is None:
            raise web.HTTPNotFound(text='{"ok": false, "error": "no such add-on"}',
                                   content_type="application/json")
        return ext

    async def extensions_get(_request: web.Request) -> web.Response:
        if not service.enabled:
            # No disk scan and no licence check: the app reads `enabled` and
            # hides every add-on surface.
            return web.json_response({"ok": True, "enabled": False, "extensions": [], "dev": False})
        found = await asyncio.to_thread(service.discover)
        service.schedule_revalidation(found)
        listed = await asyncio.to_thread(lambda: [service.public(e) for e in found])
        return web.json_response({"ok": True, "enabled": True, "extensions": listed,
                                  "dev": service.licences.dev_mode()})

    async def licence_post(request: web.Request) -> web.Response:
        ext = await find(request)
        body = await _body(request)
        try:
            state = await asyncio.to_thread(service.licences.activate, ext, body.get("key"))
        except LicenceError as exc:
            return _error(str(exc), exc.status,
                          licence=await asyncio.to_thread(service.licences.state, ext))
        return web.json_response({"ok": True, "licence": state})

    async def licence_delete(request: web.Request) -> web.Response:
        ext = await find(request)
        try:
            state = await asyncio.to_thread(service.licences.deactivate, ext)
        except LicenceError as exc:
            return _error(str(exc), exc.status)
        return web.json_response({"ok": True, "licence": state})

    async def run_post(request: web.Request) -> web.Response:
        ext = await find(request)
        if ext.error:
            return _error(ext.error, 400)
        body = await _body(request)
        production = ext.production(str(body.get("production") or ""))
        if production is None:
            return _error("production: not one this add-on offers", 400)
        if not await asyncio.to_thread(service.licences.unlocked, ext):
            return _error("Unlock this add-on to run it", 402,
                          licence=await asyncio.to_thread(service.licences.state, ext))
        try:
            fields = check_fields(production, body.get("fields"))
            target = check_target(ext, production, body.get("target"))
        except FieldError as exc:
            return _error(str(exc), 400)
        missing = await asyncio.to_thread(service.secrets.missing, ext, production)
        if missing:
            return _error(f"fields.{missing[0]['id']}: save {missing[0]['label']} first", 400,
                          field=missing[0]["id"])
        secrets = await asyncio.to_thread(service.secrets.values, ext, production)
        try:
            record = await asyncio.to_thread(service.runs.start, ext, production, fields, target,
                                             secrets)
        except RunBusy as exc:
            return _error("A production is already running", 409, run_id=str(exc))
        except OSError as exc:
            return _error(f"Could not prepare the run folder: {exc}", 500)
        if record["state"] == "error":
            return _error(record["error"], 500, run_id=record["run_id"])
        return web.json_response({"ok": True, "run_id": record["run_id"], "run": record})

    async def secrets_post(request: web.Request) -> web.Response:
        ext = await find(request)
        if ext.error:
            return _error(ext.error, 400)
        body = await _body(request)
        try:
            saved = await asyncio.to_thread(service.secrets.save, ext, body.get("field"),
                                            body.get("value"))
        except SecretError as exc:
            return _error(str(exc), 400)
        except OSError as exc:
            return _error(f"Could not save the key: {exc.strerror or exc}", 500)
        return web.json_response({"ok": True, "secrets": saved})

    async def secrets_delete(request: web.Request) -> web.Response:
        ext = await find(request)
        if ext.error:
            return _error(ext.error, 400)
        try:
            saved = await asyncio.to_thread(service.secrets.remove, ext,
                                            request.match_info["field"])
        except SecretError as exc:
            return _error(str(exc), 400)
        except OSError as exc:
            return _error(f"Could not remove the key: {exc.strerror or exc}", 500)
        return web.json_response({"ok": True, "secrets": saved})

    async def runs_get(_request: web.Request) -> web.Response:
        if not service.enabled:
            return web.json_response({"ok": True, "runs": [], "running": None})
        runs = await asyncio.to_thread(service.runs.list)
        return web.json_response({"ok": True, "runs": runs,
                                  "running": next((r["run_id"] for r in runs
                                                   if r["state"] == "running"), None)})

    async def run_get(request: web.Request) -> web.Response:
        try:
            record = await asyncio.to_thread(service.runs.get, request.match_info["run_id"])
        except RunMissing:
            return _error("no such run", 404)
        return web.json_response({"ok": True, **record})

    async def run_stop(request: web.Request) -> web.Response:
        try:
            record = await asyncio.to_thread(service.runs.stop, request.match_info["run_id"])
        except RunMissing:
            return _error("no such run", 404)
        return web.json_response({"ok": True, **record})

    async def run_file(request: web.Request) -> web.StreamResponse:
        try:
            path = await asyncio.to_thread(
                service.runs.resolve_file, request.match_info["run_id"],
                request.match_info.get("path") or request.rel_url.query.get("path", ""))
        except RunMissing:
            return _error("no such run", 404)
        if path is None:
            return _error("no such file in this run", 404)
        headers = {"Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff"}
        if path.suffix.lower() in (".html", ".htm"):
            # A pack's page plays in its own opaque origin: scripts and audio
            # run, Pixal's API and storage stay out of reach.
            headers["Content-Security-Policy"] = "sandbox allow-scripts allow-popups"
        elif "path" in request.match_info:
            # That opaque origin sends `Origin: null`; without this its fetch()
            # of the kit's own audio (Web Audio needs the bytes) is refused.
            headers["Access-Control-Allow-Origin"] = "null"
        return web.FileResponse(path, headers=headers)

    async def run_open(request: web.Request) -> web.Response:
        if not _local(request):
            return _error("Open the folder on the PC running Pixal", 403)
        try:
            folder = await asyncio.to_thread(service.runs.out_dir, request.match_info["run_id"])
        except RunMissing:
            return _error("no such run", 404)
        try:
            await asyncio.to_thread(service.open_folder, folder)
        except OSError as exc:
            return _error(f"Could not open the folder: {exc}", 500)
        return web.json_response({"ok": True})

    def gated(handler: Handler) -> Handler:
        """Switched off, an add-on route is a plain 404: nothing to unlock, run or open."""
        async def run(request: web.Request) -> web.StreamResponse:
            if not service.enabled:
                return _error("Add-ons are switched off in this build", 404)
            return await handler(request)
        return run

    return {
        "extensions_get": extensions_get,
        "extension_licence_post": gated(licence_post),
        "extension_licence_delete": gated(licence_delete),
        "extension_secret_post": gated(secrets_post),
        "extension_secret_delete": gated(secrets_delete),
        "extension_run_post": gated(run_post),
        "extension_runs_get": runs_get,
        "extension_run_get": gated(run_get),
        "extension_run_stop": gated(run_stop),
        "extension_run_file": gated(run_file),
        "extension_run_open": gated(run_open),
    }
