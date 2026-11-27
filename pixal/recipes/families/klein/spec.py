"""FLUX.2 Klein 9B: the family's parts and lanes, as plain data.

The per-build sampling schedules (KLEIN_SCHEDULES, KLEIN_T2I_SCHEDULES) and
the canvas caps stay in server.py with the builders that read them.
"""

# ── parts ────────────────────────────────────────────────────────────────────
# FLUX.2 Klein 9B's files. The graphs that load them, and the schedules each
# build samples with, are server.py's (the builders and KLEIN_SCHEDULES).
# License is the FLUX Non-Commercial License v2.1 - surface it like PiD's,
# never ship it silently.
# int8 convrot over bf16 (2026-08-12 same-seed A/B: parity quality,
# ~9GB lighter and faster). The bf16 stays on disk.
KLEIN_MODEL = "Flux\\flux-2-klein-9b_int8_convrot.safetensors"
KLEIN_CLIP = "Qwen\\qwen_3_8b_fp8mixed_abliterated.safetensors"
KLEIN_VAE = "Flux\\flux2-vae.safetensors"
# The measured detail LoRA (brief 9.86): without it sunglasses lenses render
# flat opaque black with the eyes gone; at 0.8 the eyes read through the
# glass with a real tint gradient and specular on the frame. The author's
# own 0.5 is barely better than nothing and 1.0 washes the lenses out
# (measured 2026-08-28). Apache 2.0, and it loads on DarkBeast too, so it is
# architecture-compatible across the Klein builds.
KLEIN_DETAIL_LORA = "Flux\\Flux2-Klein-9B-Enhanced-Details.safetensors"

# ── lanes ────────────────────────────────────────────────────────────────────
LANES = {
    "klein_inpaint": {
        "label": "Klein Inpaint", "tag": "paint the spot · only that redraws",
        "family": "klein",
        "default_model": KLEIN_MODEL,
        "aspect": "", "mp": 0,
        "lora_stack_revision": 1, "lora_boundary": "sampler", "lora_stages": [],
        "required_text_encoders": [KLEIN_CLIP],
        "required_vaes": [KLEIN_VAE],
        "needs_source_image": True,
    },
    "klein_edit": {
        "label": "Klein Edit", "tag": "whole-frame edit · keeps skin texture",
        "family": "klein",
        "default_model": KLEIN_MODEL,
        "aspect": "", "mp": 0,
        # revision 2 (9.86): the editable detail lane joined, so plans saved
        # against revision 1 are discarded rather than replayed - the 9.74
        # contract. The one stage pins the measured Enhanced-Details LoRA,
        # OFF by default so an untouched plan renders exactly the pre-9.86
        # graph.
        "lora_stack_revision": 2, "lora_boundary": "sampler",
        "lora_stages": [
            {"slot": "detail", "name": KLEIN_DETAIL_LORA, "strength": 0.8,
             "role": "detail", "zone": "editable", "order_locked": False,
             "strength_editable": True, "removable": True,
             "active_by_default": False},
        ],
        "required_text_encoders": [KLEIN_CLIP],
        "required_vaes": [KLEIN_VAE],
        "needs_source_image": True,
    },
    # Klein's text-to-image half. Same weights, encoder and VAE as the two
    # edit lanes above - FLUX.2 Klein is one unified model, so this costs no
    # new download and is the reason the family stopped being source_only.
    # 1024x1024 is the official template's own canvas; the family is
    # documented at 1-2 MP.
    "klein_t2i": {
        "label": "Klein", "tag": "photo · one model, edits too",
        "family": "klein",
        "default_model": KLEIN_MODEL,
        "aspect": "1:1 (Square)", "mp": 1.05,
        "lora_stack_revision": 1, "lora_boundary": "sampler", "lora_stages": [],
        "required_text_encoders": [KLEIN_CLIP],
        "required_vaes": [KLEIN_VAE],
    },
}
