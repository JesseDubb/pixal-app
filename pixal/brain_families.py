"""The chat brain family table: install/brain_families.json, beside the
render-family table (install/families.json) the model and LoRA classifiers
read - one folder of family facts.

One row per family; the first row whose `match` hits the lowercased .gguf
filename wins. server.py reads it for the picker label, the vision projector
gate and the inline-tools shim; pixal_brain_server.py reads it to pick the
llama_cpp chat handler at spawn. Adding a brain family is a row in the file,
not a branch in either script - the two used to carry their own ladders, and
they drifted.

The launcher runs under the brain runtime's interpreter (the embeddable
build: isolated, safe-path, its own directory NOT on sys.path), so this
module imports only the standard library and the launcher puts its directory
on sys.path before importing it.

Filename sniffing on purpose: the GGUF metadata names the BASE model, so an
abliterated or heretic finetune reports upstream's name and says nothing
about which handler its tokens want.
"""
import json
from functools import lru_cache
from pathlib import Path, PureWindowsPath

FILE = Path(__file__).resolve().parents[1] / "install" / "brain_families.json"
# The projector handlers pixal_brain_server.py knows how to wire. A row naming
# anything else is a typo, and a typo must fail at read time, not spawn blind.
VISION_HANDLERS = ("qwen3.5", "qwen3-vl", "gemma")

_cache = {"path": None, "stamp": None, "table": None}


@lru_cache(maxsize=1)
def default_files():
    """The installer's recommended model and its matching vision projector."""
    catalog = json.loads(FILE.with_name("catalog.json").read_text(encoding="utf-8"))
    return tuple(next(lane for lane in catalog["lanes"] if lane["id"] == "brain")["files"])


def is_recommended(model_path):
    return _name(model_path) == _name(default_files()[0]["path"])


def _parse(path):
    table = json.loads(Path(path).read_text(encoding="utf-8"))
    families = table.get("families") if isinstance(table, dict) else None
    if not isinstance(families, list) or not families:
        raise ValueError(f"{Path(path).name}: 'families' must be a non-empty list")
    seen = set()
    for row in families:
        rid = row.get("id") if isinstance(row, dict) else None
        if not rid or rid in seen:
            raise ValueError(f"{Path(path).name}: missing or duplicate family id {rid!r}")
        seen.add(rid)
        if not row.get("match"):
            raise ValueError(f"{Path(path).name}: family {rid!r} has no match tokens")
        if row.get("vision") not in (None, *VISION_HANDLERS):
            raise ValueError(f"{Path(path).name}: family {rid!r} names an unknown "
                             f"vision handler {row.get('vision')!r}")
    table.setdefault("variants", [])
    return table


def load(path=None):
    """The parsed table, re-read whenever the file changes.

    The first read must succeed. A later unreadable edit keeps the last good
    table and says so: a typo in a data file must not blind or mislabel every
    brain until someone notices the picker went quiet.
    """
    path = Path(path or FILE)
    try:
        stat = path.stat()
        stamp = (stat.st_mtime_ns, stat.st_size)
    except OSError:
        stamp = None
    if (_cache["table"] is not None and _cache["path"] == path
            and _cache["stamp"] == stamp):
        return _cache["table"]
    try:
        table = _parse(path)
    except (OSError, ValueError) as exc:
        if _cache["table"] is not None and _cache["path"] == path:
            print(f"[pixal] {path.name} unreadable, keeping the last good table: {exc}",
                  flush=True)
            return _cache["table"]
        raise
    _cache.update(path=path, stamp=stamp, table=table)
    return table


def _name(model_path):
    # PureWindowsPath, not Path: the model path comes from config.json and is
    # authored on Windows, but the suite also runs on Linux, where a Path never
    # splits on a backslash. PureWindowsPath honours both separators anywhere.
    return PureWindowsPath(str(model_path or "")).name.lower()


def _hits(low, pattern):
    if isinstance(pattern, str):
        return bool(pattern) and pattern.lower() in low
    return bool(pattern) and all(str(p).lower() in low for p in pattern)


def family(model_path, table=None):
    """The first family row whose match hits the filename, or None."""
    low = _name(model_path)
    if not low:
        return None
    for row in (table or load())["families"]:
        if any(_hits(low, m) for m in row.get("match") or ()):
            return row
    return None


def variant(model_path, table=None):
    """The picker's variant label (Heretic, HauhauCS, ...) or ''."""
    low = _name(model_path)
    if not low:
        return ""
    for row in (table or load())["variants"]:
        if _hits(low, row.get("match", "")):
            return row.get("label", "")
    return ""
