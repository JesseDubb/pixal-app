"""The still finish chain's values: ranges, reads and patches, without IO.

Settings, saved presets and the finishers themselves share these ranges, so a
dial's limits change in one place.
"""
import math
from collections.abc import Sequence

STILL_SWITCHES = ("film_grain", "de_shine", "dlss5")
# (minimum, maximum) per dial. A patch clamps into the range; a read that
# finds a value outside it clamps the same way.
STILL_DIALS = {"film_grain_amount": (0.1, 8.0), "de_shine_strength": (0.1, 1.0),
               "dlss5_tone": (0.0, 2.0), "dlss5_mix": (0.0, 1.0)}
STILL_KEYS = ("film_grain", "film_grain_amount", "de_shine", "de_shine_strength",
              "dlss5", "dlss5_style", "dlss5_tone", "dlss5_mix")
DLSS5_STYLES = ("default", "natural", "cinematic")


def finite_still_value(cfg: dict, key: str, *, default: float) -> float:
    minimum, maximum = STILL_DIALS[key]
    try:
        value = float(cfg["still"][key])
    except (KeyError, TypeError, ValueError):
        return default
    if not math.isfinite(value):
        return default
    return min(max(value, minimum), maximum)


def dlss5_style(cfg: dict, choices: Sequence[str]) -> str:
    try:
        style = str(cfg["still"]["dlss5_style"])
    except (KeyError, TypeError):
        return "default"
    return style if style in choices else "default"


def patch_still(target: dict, source: dict, dlss5_styles: Sequence[str]) -> None:
    """Copy the still keys present in source into target, in STILL_KEYS order.

    A switch must be a real bool and a dial a finite number, clamped into its
    range; anything else raises ValueError naming the value. Keys source does
    not carry leave target untouched.
    """
    for key in STILL_KEYS:
        if key not in source:
            continue
        value = source[key]
        if key in STILL_SWITCHES:
            if not isinstance(value, bool):
                raise ValueError(f"not a bool: {value}")
            target[key] = value
        elif key == "dlss5_style":
            if value not in dlss5_styles:
                raise ValueError(f"unknown dlss5 style: {value}")
            target[key] = value
        else:
            try:
                number = float(value)
            except (TypeError, ValueError):
                number = float("nan")
            if not math.isfinite(number):
                raise ValueError(f"not a number: {value}")
            minimum, maximum = STILL_DIALS[key]
            target[key] = min(max(number, minimum), maximum)
