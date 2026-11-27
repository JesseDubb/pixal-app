"""The names people give their LoRAs.

A community LoRA arrives as `zx_v3_final2.safetensors`, and lora-manager or
CivitAI can only offer the name its author chose. A name given in Pixal is the
one every surface shows - the picker, the chain's cards, a preset's summary -
because it is applied to the catalog rows /api/options sends, after every
other title source. The file on disk is never renamed: saved chains, presets
and ComfyUI graphs all address a LoRA by its path, and they keep working.

One JSON object under the data directory, {relative path: name}. Import is
inert; reads and writes take the path explicitly.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

from pixal.config.store import atomic_write_json

FILE_NAME = "lora_names.json"
MAX_LENGTH = 80
_CONTROL = re.compile(r"[\x00-\x1f\x7f]")


def clean(title) -> str:
    """A name as it will be stored: one line, trimmed, at most MAX_LENGTH."""
    text = _CONTROL.sub(" ", str(title or ""))
    return " ".join(text.split())[:MAX_LENGTH].strip()


def load(path: Path) -> dict:
    """{relative path: name}; an unreadable or foreign file reads as empty."""
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    if not isinstance(data, dict):
        return {}
    return {str(rel): name for rel, raw in data.items() if (name := clean(raw))}


def save(path: Path, names: dict) -> None:
    atomic_write_json(Path(path), dict(sorted(names.items(), key=lambda kv: kv[0].lower())))


def rename(path: Path, rel: str, title) -> dict:
    """Stores one name - an empty one gives the LoRA its own name back - and
    returns the whole map as saved."""
    names = load(path)
    name = clean(title)
    if name:
        names[rel] = name
    else:
        names.pop(rel, None)
    save(path, names)
    return names


def apply(rows, names: dict) -> None:
    """Puts the given names on catalog rows in place. The title the row had is
    kept as `original_title`, so the UI can offer it back."""
    if not names:
        return
    for row in rows:
        name = names.get(row.get("name"))
        if name:
            row["original_title"] = row.get("title") or ""
            row["title"] = name
            row["renamed"] = True
