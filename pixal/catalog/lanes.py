"""Model lanes from the installer catalog: what an in-app Get button can fetch.

Pure data work - no `server` import, no disk, no HTTP. The sidecar hands in the
parsed install/catalog.json, a file map in the installer's shape
({lowercase models-relative path: absolute path}) and ComfyUI's custom_nodes
directory; the answers feed GET /api/lanes and POST /api/lanes/download.
"""
import re
from pathlib import Path

# A lane file is only ever offered for download when the sidecar can verify it:
# where it comes from, where it lands, and the exact bytes it must be.
DOWNLOAD_KEYS = ("repo", "path", "dest", "bytes", "sha256")


def load_lanes(catalog):
    """The catalog lanes whose every file is downloadable and verifiable.

    The `manual` list is Civitai-by-hand and is never a lane; a lane with one
    unreviewed file (no repo/sha256 pair) drops out whole rather than offer a
    Get button that stops halfway."""
    out = []
    for lane in (catalog or {}).get("lanes", ()):
        files = lane.get("files") or ()
        if files and all(all(key in f for key in DOWNLOAD_KEYS) for f in files):
            out.append(lane)
    return out


def satisfied(rule, files):
    """Is this catalog entry already installed somewhere Pixal will look?

    A statement-for-statement port of install/pixal_install.py::_satisfied -
    the parity test in tests/test_lanes.py pins the two together, so any
    installer change to matching semantics breaks here, not in production."""
    for want in (rule or {}).get("paths", ()):
        if want.lower() in files:
            return files[want.lower()], want.lower()
    pattern = (rule or {}).get("any_path")
    if pattern:
        rx = re.compile(pattern, re.I)
        for rel, full in files.items():
            if rx.match(rel):
                return full, rel
    return None, ""


def lane_state(lane, files, custom_nodes):
    """One lane's install state: per file, per node pack, and the byte totals.

    A file counts installed when its satisfied_by rule matches a scanned model
    (a Civitai Krea build under Krea 2\\ satisfies the reviewed Krea file)
    or when its own dest already sits in a model root. A pack counts installed
    when custom_nodes/<name> is a directory - installing packs is 11.6b, never
    this route's job."""
    rows, missing = [], 0
    for f in lane.get("files", ()):
        full, _at = satisfied(f.get("satisfied_by"), files)
        installed = full is not None or f["dest"].replace("\\", "/").lower() in files
        size = f.get("bytes", 0)
        if not installed:
            missing += size
        rows.append({"dest": f["dest"], "bytes": size, "installed": installed})
    custom_nodes = Path(custom_nodes)
    packs = [{"name": name, "installed": (custom_nodes / name).is_dir()}
             for name in lane.get("packs", ())]
    return {"id": lane.get("id"), "name": lane.get("name"),
            "tagline": lane.get("tagline"), "license": lane.get("license"),
            "recommended": bool(lane.get("recommended")),
            "installed": bool(rows) and all(row["installed"] for row in rows),
            "bytes_total": sum(row["bytes"] for row in rows),
            "bytes_missing": missing, "files": rows, "packs": packs}
