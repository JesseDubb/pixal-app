"""Pure saved-style validation and slot expansion; no catalogs or file access."""
import math
import re

from pixal.config.values import DLSS5_STYLES, STILL_KEYS, patch_still

TUNING_KEYS = ("steps", "cfg", "sampler_name", "scheduler", "eta", "shift")
COVER_TYPES = ("output", "input", "temp")
_SLOT_TOKEN_RE = re.compile(r"\{([^{}]+)\}")
_CHARACTER_ID_RE = re.compile(r"[a-z0-9_]{1,128}")


def validate_style_tuning(tuning):
    """Shape-check a tuning block: keys, types, ranges. No catalog access.

    Deliberately does NOT check the seat or the enum values - that needs the
    model catalog, which is not warm at boot, and a load-time check against it
    would reject perfectly good styles on the way up. Those checks live in
    check_style_runnable(), which runs when the user SAVES and is present.
    """
    if tuning in (None, {}):
        return {}
    if not isinstance(tuning, dict):
        raise ValueError("tuning must be an object")
    unknown = [k for k in tuning if k not in TUNING_KEYS]
    if unknown:
        raise ValueError(f"unknown tuning setting: {', '.join(sorted(unknown))}")
    out = {}
    if "steps" in tuning:
        try:
            steps = int(tuning["steps"])
        except (TypeError, ValueError):
            raise ValueError(f"steps must be a whole number, got {tuning['steps']!r}") from None
        if not 1 <= steps <= 200:
            raise ValueError(f"steps must be between 1 and 200, got {steps}")
        out["steps"] = steps
    if "cfg" in tuning:
        try:
            cfg = float(tuning["cfg"])
        except (TypeError, ValueError):
            raise ValueError(f"cfg must be a number, got {tuning['cfg']!r}") from None
        if not math.isfinite(cfg) or not 0.0 <= cfg <= 30.0:
            raise ValueError(f"cfg must be between 0 and 30, got {cfg:g}")
        out["cfg"] = cfg
    if "shift" in tuning:
        # ModelSamplingAuraFlow declares shift as a float in [0, 100] (default
        # 1.73). Anything useful on Z-Image lives in 0.5-8; the node's range is
        # kept rather than narrowed, because which seats even HAVE a shift is
        # check_style_runnable's job and this stays catalog-free.
        try:
            shift = float(tuning["shift"])
        except (TypeError, ValueError):
            raise ValueError(
                f"shift must be a number, got {tuning['shift']!r}") from None
        if not math.isfinite(shift) or not 0.0 <= shift <= 100.0:
            raise ValueError(f"shift must be between 0 and 100, got {shift:g}")
        out["shift"] = shift
    if "eta" in tuning:
        # Bounds are the node's own declared range, not a guess: RES4LYF
        # declares eta as a float in [-100, 100] (default 0.5). Which seats
        # even HAVE it is check_style_runnable's job - this stays catalog-free.
        try:
            eta = float(tuning["eta"])
        except (TypeError, ValueError):
            raise ValueError(f"eta must be a number, got {tuning['eta']!r}") from None
        if not math.isfinite(eta) or not -100.0 <= eta <= 100.0:
            raise ValueError(f"eta must be between -100 and 100, got {eta:g}")
        out["eta"] = eta
    for key in ("sampler_name", "scheduler"):
        if key not in tuning:
            continue
        value = str(tuning[key] or "").strip()
        if not value:
            raise ValueError(f"{key} cannot be empty")
        if len(value) > 64:
            raise ValueError(f"{key} is longer than 64 characters")
        out[key] = value
    return out


def style_slug(text):
    return re.sub(r"[^a-z0-9]+", "_", str(text or "").lower()).strip("_")[:64]


def style_finish(raw):
    """A preset's finish chain -> the still settings it applies.

    The same keys and ranges Settings takes (pixal.config.values). Empty means
    the preset leaves the finish as it is.
    """
    if raw in (None, {}):
        return {}
    if not isinstance(raw, dict):
        raise ValueError("finish must be an object")
    unknown = [k for k in raw if k not in STILL_KEYS]
    if unknown:
        raise ValueError(f"unknown finish setting: {', '.join(sorted(unknown))}")
    out = {}
    try:
        patch_still(out, raw, DLSS5_STYLES)
    except ValueError as exc:
        raise ValueError(f"finish: {exc}") from None
    return out


def style_character(raw):
    """A preset's character id, or None. Whether it still exists is the
    loader's question: a deleted character shows as missing, not as an error."""
    if raw in (None, ""):
        return None
    if not isinstance(raw, str) or not _CHARACTER_ID_RE.fullmatch(raw):
        raise ValueError("character must be a character id")
    return raw


def style_cover(raw):
    """A preset's cover picture -> {filename, subfolder, type}, or None.

    Shape only: the thumbnail route resolves the path and refuses anything
    outside ComfyUI's folders, so a cover can point at a deleted render.
    """
    if raw in (None, {}):
        return None
    if not isinstance(raw, dict):
        raise ValueError("cover must be an object of filename, subfolder and type")
    filename = raw.get("filename")
    subfolder = raw.get("subfolder") or ""
    kind = raw.get("type") or "output"
    if not isinstance(filename, str) or not filename or len(filename) > 255 \
            or any(c in filename for c in "/\\") or filename in (".", ".."):
        raise ValueError("cover filename must be a file name")
    if not isinstance(subfolder, str) or len(subfolder) > 255 or ":" in subfolder \
            or ".." in re.split(r"[/\\]", subfolder):
        raise ValueError("cover subfolder must be a folder under ComfyUI's outputs")
    if kind not in COVER_TYPES:
        raise ValueError(f"cover type must be one of {', '.join(COVER_TYPES)}")
    return {"filename": filename, "subfolder": subfolder.strip("/\\"), "type": kind}


def _style_prompt_text(value, field):
    """An optional free-text clause on a style (negative, prompt_prefix,
    prompt_tail).

    Whitespace-collapsed and capped: these ride inside shared files and end up
    as single clauses in a caption, so a paste with newlines must not explode
    into one. Empty means absent - the key simply leaves the record.
    """
    if value is None:
        return None
    if not isinstance(value, str):
        raise ValueError(f"{field} must be a string")
    text = " ".join(value.split())
    if len(text) > 600:
        raise ValueError(f"{field} is longer than 600 characters")
    return text or None


def _style_slots(raw, *clauses):
    """A style's slot declarations -> {name: {"label", "default"}}.

    The formula is the product; the slots are the per-shoot input (9.77).
    Declared explicitly as a map, or inferred from the {name} tokens in the
    prompt frame when the map is absent - an inferred slot's default is "",
    so an unfilled field collapses its clause rather than inventing words.
    """
    if raw is None:
        names = []
        for clause in clauses:
            for token in _SLOT_TOKEN_RE.findall(clause or ""):
                name = " ".join(token.split())
                if name and name not in names:
                    names.append(name)
        return {name: {"label": "", "default": ""} for name in names}
    if not isinstance(raw, dict):
        raise ValueError("slots must be an object of name -> {label, default}")
    if len(raw) > 32:
        raise ValueError("a style can declare at most 32 slots")
    out = {}
    for key, spec in raw.items():
        name = " ".join(str(key).split())
        if not name or len(name) > 64 or "{" in name or "}" in name:
            raise ValueError(f"slot name {key!r} is not a usable {{token}}")
        if spec is None:
            spec = {}
        if not isinstance(spec, dict):
            raise ValueError(f"slot {name!r} must be an object of label/default")
        label, default = spec.get("label"), spec.get("default")
        if label is not None and not isinstance(label, str):
            raise ValueError(f"slot {name!r}: label must be a string")
        if default is not None and not isinstance(default, str):
            raise ValueError(f"slot {name!r}: default must be a string")
        label = " ".join((label or "").split())
        default = " ".join((default or "").split())
        if len(label) > 64:
            raise ValueError(f"slot {name!r}: label is longer than 64 characters")
        if len(default) > 600:
            raise ValueError(f"slot {name!r}: default is longer than 600 characters")
        out[name] = {"label": label, "default": default}
    return out


def fill_style_slots(text, slots, fills):
    """Render a style clause's {slot} tokens (9.77).

    A fill from the composer wins; an unfilled slot renders as its declared
    default. When the effective value is empty the slot's whole clause - the
    ;-separated segment it sits in - collapses, so "wearing {outfit top}"
    with nothing to wear never leaves a dangling "wearing" in the caption,
    and an undeclared token never leaks literal braces either.
    """
    if not text or "{" not in text:
        return text
    slots = slots or {}
    fills = fills if isinstance(fills, dict) else {}
    out = []
    for clause in text.split(";"):
        drop = False

        def repl(match):
            nonlocal drop
            name = " ".join(match.group(1).split())
            value = fills.get(name)
            if not isinstance(value, str) or not value.strip():
                value = (slots.get(name) or {}).get("default") or ""
            value = " ".join(value.split())
            if not value:
                drop = True
            return value

        rendered = _SLOT_TOKEN_RE.sub(repl, clause)
        if drop:
            continue
        rendered = " ".join(rendered.split())
        if rendered:
            out.append(rendered)
    return "; ".join(out)
