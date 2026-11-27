"""Local sharing discovery and narrowly scoped Tailscale Serve controls."""
from __future__ import annotations

import ipaddress
import json
import os
from pathlib import Path
import re
import socket
import subprocess
from urllib.parse import urlencode, urlsplit

DOWNLOAD_URL = "https://tailscale.com/download"
SETUP_URL = "https://tailscale.com/docs/features/tailscale-serve"
HTTPS_PORT = 443


class NetworkError(ValueError):
    def __init__(self, message, setup_url=None):
        super().__init__(message)
        self.setup_url = setup_url


def tailscale_executable():
    # Prefer the vendor installation over PATH (and Windows' current directory).
    candidates = [Path(os.environ.get("ProgramFiles", "C:/Program Files")) /
                  "Tailscale/tailscale.exe", Path("/usr/local/bin/tailscale"),
                  Path("/Applications/Tailscale.app/Contents/MacOS/Tailscale")]
    installed = next((str(path) for path in candidates if path.is_file()), None)
    if installed:
        return installed
    # Explicit absolute PATH entries avoid cwd search and executable side-loading.
    for folder in os.get_exec_path():
        directory = Path(folder)
        if not directory.is_absolute() or directory.resolve() == Path.cwd().resolve():
            continue
        candidate = directory / ("tailscale.exe" if os.name == "nt" else "tailscale")
        if candidate.is_file() and (os.name == "nt" or os.access(candidate, os.X_OK)):
            return str(candidate)
    return None


def _setup_link(text):
    # Only turn Tailscale's own HTTPS setup URLs into actionable links.
    for candidate in re.findall(r'https://[^\s<>"\']+', text):
        candidate = candidate.rstrip(".,)")
        try:
            parsed = urlsplit(candidate)
            if (parsed.hostname == "login.tailscale.com" and parsed.username is None
                    and parsed.password is None and parsed.port in {None, 443}):
                return candidate
        except ValueError:
            continue
    return None


def _run(executable, *args):
    try:
        result = subprocess.run(
            [executable, *args], capture_output=True, text=True, encoding="utf-8",
            errors="replace", stdin=subprocess.DEVNULL, timeout=20,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0)
    except subprocess.TimeoutExpired as exc:
        output = b"\n".join(part if isinstance(part, bytes) else str(part).encode()
                            for part in (exc.stdout, exc.stderr) if part).decode(errors="replace")
        raise NetworkError("Tailscale is waiting for setup or did not respond. "
                           "Finish setup, then refresh and try again.", _setup_link(output)) from exc
    except OSError as exc:
        raise NetworkError("Could not reach Tailscale. Open the Tailscale app and try again.") from exc
    if result.returncode:
        output = result.stderr + "\n" + result.stdout
        raise NetworkError(output.strip()[:800] or "Tailscale could not complete the request.",
                           _setup_link(output))
    return result.stdout


def _json(executable, *args):
    try:
        value = json.loads(_run(executable, *args))
        if not isinstance(value, dict):
            raise ValueError()
        return value
    except (ValueError, TypeError) as exc:
        if isinstance(exc, NetworkError):
            raise
        raise NetworkError("Tailscale returned an unreadable status. Update Tailscale and retry.") from exc


def _mapping(value):
    if value is None:
        return {}
    if not isinstance(value, dict):
        raise NetworkError("Tailscale returned an unfamiliar configuration. Update Tailscale and retry.")
    return value


def _dns_name(state):
    name = _mapping(state.get("Self")).get("DNSName") or ""
    if not isinstance(name, str):
        raise NetworkError("Tailscale returned an invalid device name.")
    name = name.rstrip(".").lower()
    if name and (len(name) > 253 or not re.fullmatch(
            r"[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?", name)):
        raise NetworkError("Tailscale returned an invalid device name.")
    return name


def _port_names(mapping):
    if any(not isinstance(name, str) for name in mapping):
        raise NetworkError("Tailscale returned invalid port names.")
    return [name for name in mapping if name.endswith(f":{HTTPS_PORT}")]


def _serve_state(config, dns_name, port):
    endpoint = f"{dns_name}:{HTTPS_PORT}"
    web = _mapping(config.get("Web"))
    handlers = _mapping(_mapping(web.get(endpoint)).get("Handlers"))
    target = f"http://127.0.0.1:{port}"
    owned = handlers.get("/") == {"Proxy": target}
    tcp = _mapping(config.get("TCP")).get(str(HTTPS_PORT))
    funnels = _mapping(config.get("AllowFunnel"))
    public = any(funnels[name] for name in _port_names(funnels))
    other_web = any(name != endpoint for name in _port_names(web))
    foreground = False
    for value in _mapping(config.get("Foreground")).values():
        value = _mapping(value)
        # Foreground configs own their port for the lifetime of another CLI.
        foreground |= bool(str(HTTPS_PORT) in _mapping(value.get("TCP"))
                           or _port_names(_mapping(value.get("Web")))
                           or _port_names(_mapping(value.get("AllowFunnel")))
                           or value.get("Foreground"))
    conflict = public or foreground or other_web or bool(handlers and not owned) or bool(tcp and tcp != {"HTTPS": True})
    return owned and tcp == {"HTTPS": True}, conflict


def tailscale_status(port):
    executable = tailscale_executable()
    result = {"installed": bool(executable), "connected": False, "enabled": False,
              "conflict": False, "url": None, "download_url": DOWNLOAD_URL,
              "setup_url": SETUP_URL, "state": "Not installed"}
    if not executable:
        return result
    try:
        state = _json(executable, "status", "--json")
        name = _dns_name(state)
        result["state"] = state.get("BackendState") or "Unknown"
        result["connected"] = result["state"] == "Running" and bool(name)
        if not result["connected"]:
            result["message"] = "Open Tailscale on this PC and connect to your account, then refresh."
            if not name:
                result["enabled"] = None
                return result
        config = _json(executable, "serve", "status", "--json")
        result["enabled"], result["conflict"] = _serve_state(config, name, port)
        if result["enabled"] and result["connected"] and not result["conflict"]:
            result["url"] = f"https://{name}/"
        if result["conflict"]:
            result["message"] = "Tailscale HTTPS port 443 is already used by another service or Funnel. " \
                                "Resolve that in Tailscale before sharing Pixal."
    except NetworkError as exc:
        result["enabled"] = None
        result["error"] = str(exc)
        result["setup_url"] = exc.setup_url or SETUP_URL
    return result


def set_tailscale(enabled, port):
    if type(enabled) is not bool or type(port) is not int or not 1 <= port <= 65535:
        raise NetworkError("Invalid sharing option.")
    executable = tailscale_executable()
    if not executable:
        raise NetworkError("Install Tailscale first.")
    state = _json(executable, "status", "--json")
    name = _dns_name(state)
    if (enabled and state.get("BackendState") != "Running") or not name:
        raise NetworkError("Open Tailscale on this PC and connect to your account first.")
    config = _json(executable, "serve", "status", "--json")
    owned, conflict = _serve_state(config, name, port)
    if conflict:
        raise NetworkError("Port 443 is already used by another Tailscale service or Funnel. "
                           "Pixal has left that configuration unchanged.")
    if enabled == owned:
        return
    args = ["serve", "--bg", "--https=443", "--set-path=/",
            f"http://127.0.0.1:{port}"]
    if not enabled:
        args.append("off")
    _run(executable, *args)
    current = tailscale_status(port)
    if current.get("error") or current["enabled"] != enabled:
        raise NetworkError(current.get("error") or "Tailscale has not applied sharing yet. Refresh and retry.",
                           current.get("setup_url"))


def lan_addresses():
    try:
        addresses = {item[4][0] for item in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET)}
    except OSError:
        return []
    return sorted(address for address in addresses
                  if (ip := ipaddress.ip_address(address)).is_private
                  and not ip.is_loopback and not ip.is_link_local and not ip.is_unspecified)


def access_url(base, key):
    return base + "?" + urlencode({"key": key}) if key else None
