"""Which finish passes a delivered still gets, and in what order. Pure.

11.2 lifted these rules out of Hub._image_passes so the render delivery path
and POST /api/finish answer the same question the same way: the hub assembles
a STILL_KEYS dict (from job["finish"] when the job carries one, else from the
global readers) and maps each step to its delivered-frame callable; the route
plans once to refuse an all-off request before queueing. This module must not
import server - server re-exports dlss5_finish_tag under its old name.
"""
from typing import NamedTuple

from pixal.config.values import DLSS5_STYLES, dlss5_style, finite_still_value

# The defaults the server.py readers (still_dlss5_tone and friends) fall back
# to, so a partial values dict plans exactly what the global config would.
# 0.85 is server.py's DE_SHINE_STRENGTH, duplicated here because this module
# must not import server.
DEFAULTS = {"film_grain": False, "film_grain_amount": 1.6,
            "de_shine": False, "de_shine_strength": 0.85,
            "dlss5": False, "dlss5_style": "default",
            "dlss5_tone": 1.5, "dlss5_mix": 1.0}


class FinishStep(NamedTuple):
    """One planned pass: its kind, its ledger tag exactly as _image_passes
    writes it, and the parameters the callable needs (dlss5: style/tone/mix,
    deshine: strength, grain: amount)."""
    kind: str
    tag: str
    params: dict


def dlss5_finish_tag(style, tone, mix=1.0):
    """The ledger token: dlss5@default, tone only when it left the 1.5
    default. Rows written before 1.2.1b carry an intensity suffix that meant
    nothing - the node ignored that input - so an old ":2" is noise rather
    than a setting anyone chose."""
    tag = f"dlss5@{style}"
    if tone != 1.5:
        tag += f":{tone:g}"
    if mix != 1.0:
        tag += f"/mix{mix:g}"
    return tag


def plan_finish(media, template, values):
    """The finish passes for one delivered output, in run order.

    Only stills get passes. DLSS 5 runs FIRST (10.5): a whole-frame neural
    re-render must see the raw render; shine removal then measures the
    re-rendered skin (9.93: on the delivered frame, which is what orders it
    BEFORE any upscale model - the percentile is never measured on
    already-textured skin) and grain stays the last touch (10.1: grain
    belongs to final pixels). The upscale_image exemption is the double-apply
    rule: the pre-upscale file already carries DLSS 5 and de-shine, so the
    upscale lane's own output must not be re-rendered again; grain is not
    exempt, since the enlarger's pixels have never seen it. DLSS 5 needs its
    switch on and a mix above zero; 1.0 is the full pass, between 0 and 1 the
    mixed pass with the mix in its tag."""
    if media != "image":
        return []
    still = {**DEFAULTS, **(values or {})}
    cfg = {"still": still}
    steps = []
    if template != "upscale_image" and still["dlss5"]:
        style = dlss5_style(cfg, DLSS5_STYLES)
        tone = finite_still_value(cfg, "dlss5_tone", default=DEFAULTS["dlss5_tone"])
        mix = finite_still_value(cfg, "dlss5_mix", default=DEFAULTS["dlss5_mix"])
        if mix == 1.0:
            steps.append(FinishStep("dlss5", dlss5_finish_tag(style, tone),
                                    {"style": style, "tone": tone, "mix": 1.0}))
        elif mix > 0.0:
            steps.append(FinishStep("dlss5", dlss5_finish_tag(style, tone, mix),
                                    {"style": style, "tone": tone, "mix": mix}))
    if template != "upscale_image" and still["de_shine"]:
        strength = finite_still_value(cfg, "de_shine_strength",
                                      default=DEFAULTS["de_shine_strength"])
        steps.append(FinishStep("deshine", f"deshine@{strength:g}",
                                {"strength": strength}))
    if still["film_grain"]:
        amount = finite_still_value(cfg, "film_grain_amount",
                                    default=DEFAULTS["film_grain_amount"])
        steps.append(FinishStep("grain", f"grain@{amount:g}",
                                {"amount": amount}))
    return steps
