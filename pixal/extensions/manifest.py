"""Read and validate extension.json, and check a run's fields against it.

A broken manifest is a listed extension with a named error, never an
exception at boot: `discover` returns one entry per folder either way.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

MANIFEST = "extension.json"
FIELD_TYPES = ("text", "textarea", "select", "image", "number", "toggle", "secret")
SECRET_LIMIT = 4000
PROVIDERS = ("lemonsqueezy",)
ID_PATTERN = re.compile(r"^[a-z0-9][a-z0-9_-]{0,63}$")
MODULE_PATTERN = re.compile(r"^[A-Za-z_]\w*(\.[A-Za-z_]\w*)*$")
TEXT_LIMIT = 4000
MAX_FIELDS = 32


class ManifestError(ValueError):
    """A manifest problem, named by where it is: `productions[0].module: ...`."""


class FieldError(ValueError):
    """A run request whose fields the production cannot take (HTTP 400)."""


@dataclass(frozen=True)
class Production:
    id: str
    label: str
    module: str
    description: str = ""
    minutes: str = ""
    fields: tuple[dict, ...] = ()
    targets: bool = False

    def public(self) -> dict:
        return {"id": self.id, "label": self.label, "description": self.description,
                "minutes": self.minutes, "fields": [dict(f) for f in self.fields],
                "targets": self.targets}


@dataclass(frozen=True)
class Licence:
    provider: str | None = None          # None: the pack is free
    product_id: str | None = None
    buy_url: str | None = None
    price: str | None = None


@dataclass(frozen=True)
class Extension:
    id: str
    folder: Path
    name: str = ""
    version: str = ""
    licence: Licence = field(default_factory=Licence)
    productions: tuple[Production, ...] = ()
    targets: tuple[dict, ...] = ()
    error: str | None = None

    def production(self, production_id: str) -> Production | None:
        return next((p for p in self.productions if p.id == production_id), None)

    def secret_fields(self) -> dict[str, dict]:
        """Every secret field any production declares, by id: one saved value
        serves every production that asks for it."""
        out: dict[str, dict] = {}
        for production in self.productions:
            for spec in production.fields:
                if spec["type"] == "secret":
                    out.setdefault(spec["id"], spec)
        return out


def _text(value: Any, where: str, *, required: bool = True, limit: int = 200) -> str:
    if value is None and not required:
        return ""
    if not isinstance(value, str) or (required and not value.strip()):
        raise ManifestError(f"{where}: must be {'a non-empty ' if required else 'a '}string")
    if len(value) > limit:
        raise ManifestError(f"{where}: longer than {limit} characters")
    return value.strip()


def _ident(value: Any, where: str) -> str:
    if not isinstance(value, str) or not ID_PATTERN.match(value):
        raise ManifestError(f"{where}: must be lowercase letters, digits, '-' or '_'")
    return value


def _url(value: Any, where: str) -> str | None:
    if value is None:
        return None
    text = _text(value, where, limit=500)
    if not text.startswith("https://"):
        raise ManifestError(f"{where}: must be an https:// link")
    return text


def _field(raw: Any, where: str) -> dict:
    if not isinstance(raw, dict):
        raise ManifestError(f"{where}: must be an object")
    kind = raw.get("type")
    if kind not in FIELD_TYPES:
        raise ManifestError(f"{where}.type: must be one of {', '.join(FIELD_TYPES)}")
    out = {"id": _ident(raw.get("id"), f"{where}.id"), "type": kind,
           "label": _text(raw.get("label"), f"{where}.label")}
    if "required" in raw:
        if not isinstance(raw["required"], bool):
            raise ManifestError(f"{where}.required: must be true or false")
        out["required"] = raw["required"]
    if raw.get("hint") is not None:
        out["hint"] = _text(raw["hint"], f"{where}.hint", limit=300)
    if raw.get("placeholder") is not None:
        if kind not in ("text", "textarea"):
            raise ManifestError(f"{where}.placeholder: only a text or textarea field shows one")
        out["placeholder"] = _text(raw["placeholder"], f"{where}.placeholder", limit=200)
    if kind == "select":
        options = raw.get("options")
        if (not isinstance(options, list) or not options
                or not all(isinstance(o, str) and o.strip() for o in options)):
            raise ManifestError(f"{where}.options: a select needs a list of strings")
        out["options"] = list(options)
    if kind == "number":
        for bound in ("min", "max", "step"):
            if bound in raw:
                if isinstance(raw[bound], bool) or not isinstance(raw[bound], (int, float)):
                    raise ManifestError(f"{where}.{bound}: must be a number")
                out[bound] = raw[bound]
    if "default" in raw:
        if kind == "secret":
            raise ManifestError(f"{where}.default: a secret field takes no default")
        out["default"] = _check_value(out, raw["default"], f"{where}.default", ManifestError)
    return out


def parse_manifest(data: Any, folder: Path) -> Extension:
    """Validate one parsed extension.json. Raises ManifestError with its place."""
    if not isinstance(data, dict):
        raise ManifestError("extension.json: must be a JSON object")
    ext_id = _ident(data.get("id"), "id")
    if ext_id != folder.name:
        raise ManifestError(f"id: '{ext_id}' must match its folder '{folder.name}'")
    licence = Licence()
    raw_licence = data.get("licence")
    if raw_licence is not None:
        if not isinstance(raw_licence, dict):
            raise ManifestError("licence: must be an object")
        provider = raw_licence.get("provider")
        if provider is not None and provider not in PROVIDERS:
            raise ManifestError(f"licence.provider: must be one of {', '.join(PROVIDERS)}")
        product = raw_licence.get("product_id")
        if product is not None and (isinstance(product, bool)
                                    or not isinstance(product, (int, str)) or not str(product).strip()):
            raise ManifestError("licence.product_id: must be a number, a string or null")
        price = raw_licence.get("price")
        licence = Licence(provider=provider,
                          product_id=None if product is None else str(product).strip(),
                          buy_url=_url(raw_licence.get("buy_url"), "licence.buy_url"),
                          price=None if price is None else _text(price, "licence.price", limit=24))
    targets = data.get("targets") or []
    if not isinstance(targets, list):
        raise ManifestError("targets: must be a list")
    parsed_targets = []
    for i, target in enumerate(targets):
        if not isinstance(target, dict):
            raise ManifestError(f"targets[{i}]: must be an object")
        parsed_targets.append({"id": _ident(target.get("id"), f"targets[{i}].id"),
                               "label": _text(target.get("label"), f"targets[{i}].label")})
    if len({t["id"] for t in parsed_targets}) != len(parsed_targets):
        raise ManifestError("targets: ids must be unique")
    productions = data.get("productions")
    if not isinstance(productions, list) or not productions:
        raise ManifestError("productions: must be a non-empty list")
    parsed = []
    for i, raw in enumerate(productions):
        where = f"productions[{i}]"
        if not isinstance(raw, dict):
            raise ManifestError(f"{where}: must be an object")
        module = raw.get("module")
        if not isinstance(module, str) or not MODULE_PATTERN.match(module):
            raise ManifestError(f"{where}.module: must be a dotted Python module name")
        fields = raw.get("fields") or []
        if not isinstance(fields, list) or len(fields) > MAX_FIELDS:
            raise ManifestError(f"{where}.fields: must be a list of at most {MAX_FIELDS}")
        parsed_fields = tuple(_field(f, f"{where}.fields[{j}]") for j, f in enumerate(fields))
        if len({f["id"] for f in parsed_fields}) != len(parsed_fields):
            raise ManifestError(f"{where}.fields: ids must be unique")
        wants_targets = raw.get("targets", False)
        if not isinstance(wants_targets, bool):
            raise ManifestError(f"{where}.targets: must be true or false")
        if wants_targets and not parsed_targets:
            raise ManifestError(f"{where}.targets: the manifest lists no targets")
        minutes = raw.get("minutes")
        parsed.append(Production(
            id=_ident(raw.get("id"), f"{where}.id"),
            label=_text(raw.get("label"), f"{where}.label"),
            module=module,
            description=_text(raw.get("description"), f"{where}.description",
                              required=False, limit=500),
            minutes="" if minutes is None else _text(str(minutes), f"{where}.minutes", limit=24),
            fields=parsed_fields, targets=wants_targets))
    if len({p.id for p in parsed}) != len(parsed):
        raise ManifestError("productions: ids must be unique")
    return Extension(id=ext_id, folder=folder,
                     name=_text(data.get("name"), "name", limit=80),
                     version=_text(data.get("version"), "version", limit=32),
                     licence=licence, productions=tuple(parsed),
                     targets=tuple(parsed_targets))


def load_extension(folder: Path) -> Extension:
    """One folder, always an Extension; a problem becomes its `error`."""
    try:
        raw = (folder / MANIFEST).read_text(encoding="utf-8-sig")
    except FileNotFoundError:
        return Extension(id=folder.name, folder=folder, name=folder.name,
                         error="extension.json: missing")
    except OSError as exc:
        return Extension(id=folder.name, folder=folder, name=folder.name,
                         error=f"extension.json: unreadable ({exc.strerror or exc})")
    try:
        return parse_manifest(json.loads(raw), folder)
    except json.JSONDecodeError as exc:
        error = f"extension.json: invalid JSON at line {exc.lineno} column {exc.colno}"
    except ManifestError as exc:
        error = str(exc)
    return Extension(id=folder.name, folder=folder, name=folder.name, error=error)


def discover(root: Path) -> list[Extension]:
    """Every folder under DATA_DIR/extensions, sorted by id. Missing root: none."""
    try:
        folders = sorted((p for p in root.iterdir() if p.is_dir() and not p.name.startswith(".")),
                         key=lambda p: p.name.lower())
    except OSError:
        return []
    return [load_extension(folder) for folder in folders]


def _check_value(spec: dict, value: Any, where: str, error: type[ValueError]) -> Any:
    kind = spec["type"]
    if kind in ("text", "textarea"):
        if not isinstance(value, str):
            raise error(f"{where}: must be text")
        if len(value) > TEXT_LIMIT:
            raise error(f"{where}: longer than {TEXT_LIMIT} characters")
        return value
    if kind == "select":
        if value not in spec["options"]:
            raise error(f"{where}: must be one of {', '.join(spec['options'])}")
        return value
    if kind == "toggle":
        if not isinstance(value, bool):
            raise error(f"{where}: must be true or false")
        return value
    if kind == "number":
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise error(f"{where}: must be a number")
        if "min" in spec and value < spec["min"]:
            raise error(f"{where}: below {spec['min']}")
        if "max" in spec and value > spec["max"]:
            raise error(f"{where}: above {spec['max']}")
        return value
    # image: the name /api/upload returned, inside ComfyUI/input.
    if not isinstance(value, str) or len(value) > 260:
        raise error(f"{where}: must be an uploaded image name")
    parts = value.replace("\\", "/").split("/")
    if value.startswith(("/", "\\")) or ":" in value or any(p in ("", ".", "..") for p in parts):
        raise error(f"{where}: must be an uploaded image name")
    return value


def check_fields(production: Production, fields: Any) -> dict:
    """The run's fields, validated and with defaults filled. Raises FieldError."""
    if fields is None:
        fields = {}
    if not isinstance(fields, dict):
        raise FieldError("fields: must be an object")
    known = {f["id"]: f for f in production.fields}
    unknown = sorted(set(fields) - set(known))
    if unknown:
        raise FieldError(f"fields.{unknown[0]}: not a field of {production.label}")
    for fid in sorted(fields):
        if known[fid]["type"] == "secret":
            raise FieldError(f"fields.{fid}: save {known[fid]['label']} with "
                             f"POST /api/extensions/<id>/secrets, never in a run")
    out = {}
    for fid, spec in known.items():
        if spec["type"] == "secret":
            continue                     # checked against the secret store, not the request
        value = fields.get(fid)
        empty = value is None or (isinstance(value, str) and not value.strip())
        if empty:
            if spec.get("required"):
                raise FieldError(f"fields.{fid}: {spec['label']} is required")
            if "default" in spec:
                out[fid] = spec["default"]
            continue
        out[fid] = _check_value(spec, value, f"fields.{fid}", FieldError)
    return out


def check_target(extension: Extension, production: Production, target: Any) -> str | None:
    """A production with targets runs on one of the manifest's; the first by default."""
    if not production.targets:
        return None
    ids = [t["id"] for t in extension.targets]
    if target is None or target == "":
        return ids[0]
    if target not in ids:
        raise FieldError(f"target: must be one of {', '.join(ids)}")
    return target
