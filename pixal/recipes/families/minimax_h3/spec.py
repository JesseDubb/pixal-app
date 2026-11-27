"""MiniMax H3 as a still camera: the parts, lanes and sampler presets, as data.

The four still lanes and everything they name: the fl2va and ref2va builds,
the encoder and VAEs, the style LoRA stack they share, and the picture lane's
canvas caps. The Animate (video) tables, the build-lane recognition and the
encoder stand-ins stay in server.py with their builders.
"""

# ── parts ────────────────────────────────────────────────────────────────────
# The files the still lanes below name: both builds, the encoder, and the
# VAEs - the audio VAE too, because the ref2va still's ReferenceToVideo node
# takes it as an input even with no audio decoded. How the stills are built
# (prompt-only at the 5-frame floor, frame 0 kept) is server.py's, beside
# build_h3_still, with the rest of the H3 constants and the Animate builders.
H3_MODEL = "Minimax H3\\minimax_h3_fl2va_pruned_int8_convrot.safetensors"
H3_REF2V_MODEL = "Minimax H3\\minimax_h3_ref2va_pruned_int8_convrot.safetensors"
H3_CLIP = "Qwen\\qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors"
# Prefer the smaller ConvRot VAE; keep FP16-only installs runnable.
# INT8 ConvRot requires ComfyUI >= 0.31.0 (this studio runs 0.37.0).
H3_VIDEO_VAE = "MiniMax-H3\\minimax_h3_video_vae_fp16.safetensors"
H3_VIDEO_VAE_INT8 = "MiniMax-H3\\minimax_h3_video_vae_int8_convrot.safetensors"
H3_AUDIO_VAE = "MiniMax-H3\\minimax_h3_audio_vae_fp32.safetensors"

# ── style LoRAs ──────────────────────────────────────────────────────────────
# The H3 creative LoRA the still recipes pin as their editable style stage
# (9.74): a known-good one-click row, OFF by default so the untouched plan
# renders exactly the pre-9.74 graph. The Animate lanes offer the same file
# through H3_VIDEO_LORAS (defined with the video tables in server.py).
H3_HMNSFW_LORA = "Minimax H3\\HMNSFW_AIO_V2.safetensors"
# The three style LoRAs the 2026-08-30 session settled on, each measured on
# the ref still lane and each picked by eye at 0.6 before the stack was
# built (docs/2026-08-30-h3-ref-realism.md). They ship as editable stages at
# 0.2, all OFF by default: an untouched plan still renders the pre-1.1.4b
# graph, and a machine without the files shows the rows greyed rather than
# failing a render.
#
# 0.2 rather than 0.6 is the finding, not a hedge. Each of the three at 0.6
# renders its own house style; a third of each renders a look that is none
# of them, which is what the approved set ran.
H3_DIGICAM_LORA = "Minimax H3\\minimax-h3-digicam.safetensors"
H3_GALAXYACE_LORA = "Minimax H3\\H3-GalaxyAce.safetensors"
H3_RELIM_LORA = "Minimax H3\\relim_h3_lora_v1_500.safetensors"
H3_STYLE_STACK_STRENGTH = 0.2
# One list object, shared by all four H3 still specs. The spec-equality test
# pins each 2x row to its first pass, and a shared literal is how that stays
# true when a row is added: there is nothing to keep in sync.
H3_STILL_LORA_STAGES = [
    {"slot": "style", "name": H3_HMNSFW_LORA, "strength": 1.0,
     "role": "style", "zone": "editable", "order_locked": False,
     "strength_editable": True, "removable": True,
     "active_by_default": False},
    {"slot": "digicam", "name": H3_DIGICAM_LORA,
     "strength": H3_STYLE_STACK_STRENGTH,
     "role": "style", "zone": "editable", "order_locked": False,
     "strength_editable": True, "removable": True,
     "active_by_default": False},
    {"slot": "galaxyace", "name": H3_GALAXYACE_LORA,
     "strength": H3_STYLE_STACK_STRENGTH,
     "role": "style", "zone": "editable", "order_locked": False,
     "strength_editable": True, "removable": True,
     "active_by_default": False},
    {"slot": "relim", "name": H3_RELIM_LORA,
     "strength": H3_STYLE_STACK_STRENGTH,
     "role": "style", "zone": "editable", "order_locked": False,
     "strength_editable": True, "removable": True,
     "active_by_default": False},
]

# ── canvas ───────────────────────────────────────────────────────────────────
# The PICTURE lane's own pixel ceiling (1.2.1b). Until now the stills borrowed
# the video Max tier's 1536x2048, which is a VIDEO number: H3's video canvas is
# walled by the shimmer band past a 1344px long edge and by frames x mp on the
# card. A still pays neither - it is one frame, and the 2026-09-02 lookdev ran
# the reference lane at 1984x2976 (5.90 MP) all day on a 32 GB card with
# 1.5-2.5 GiB free, then at 8 MP without trouble. So the still lanes get the
# composer ladder's top rung instead, and the video tiers are left alone.
#
# 8.12 MP, not a round 8: dims_for scores aspect over area, and the ladder's
# 8 MP rung at the recipe's own 3:4 lands on 2464x3296 = 8,121,344. A ceiling
# of exactly 8e6 would walk that back a step and hand the composer a canvas
# one rung short of the button the user pressed.
#
# Two things this is NOT. It is not a promise the card can hold it: the VRAM
# butler prices every job on info["canvas_mp"] and shrinks-and-retries once on
# an OOM, which is the layer that answers for a 12 GB card. And it is not the
# 2x lanes' cap - the refine DOUBLES this canvas, so those keep the native-2K
# first pass they were measured on (see build_h3_still_2x).
H3_STILL_MAX_PIXELS = 2464 * 3296
H3_STILL_MP_CAP = 8.15
# The refine lanes' first pass, unchanged: the delivered canvas is already 4x
# this (3072x4096, ~12.6 MP) and the reference row measures ~6 min at it.
H3_STILL_2X_MP_CAP = 3.15

# ── lanes ────────────────────────────────────────────────────────────────────
LANES = {
    # MiniMax H3's fl2va builds as a still camera (brief 9.58): the video
    # model renders one frame at its native 2K ceiling. The quality path is
    # the default - no turbo distillation is authored here, so there are no
    # dials. The LoRA lane takes every H3 LoRA, the speed distills included
    # (lora_variants ["any", "speed"], 2026-10-19): a distill is the
    # person's pick, with the step count they set. compatible_recipes keeps
    # gating MODELS on variants. The one editable stage pins a known-good
    # style LoRA, OFF by default so an untouched plan renders exactly the
    # pre-9.74 graph. mp_cap is the picture lane's own ceiling (1.2.1b), so
    # the composer's MP ladder runs to its top rung; `mp` stays the native-2K
    # default, which is what the tag prices.
    "h3_still": {
        "label": "MiniMax H3", "tag": "2K still · 8 steps · ~1 min",
        "family": "minimax_h3", "variants": ["fl2va"],
        "lora_variants": ["any", "speed"],
        "default_model": H3_MODEL,
        "aspect": "3:4 (Portrait Standard)", "mp": 3.1, "mp_cap": H3_STILL_MP_CAP,
        "required_text_encoders": [H3_CLIP],
        "required_vaes": [H3_VIDEO_VAE],
        # revision 2 (9.74): the editable style lane joined, so plans saved
        # against revision 1 are discarded rather than replayed.
        "lora_stack_revision": 3, "lora_boundary": "sampler",
        "lora_stages": H3_STILL_LORA_STAGES,
    },
    # What "Refined" means on an H3 build (brief 9.59): the same still, then
    # its own latent re-sampled at 2x through the MMH3 pack's 3D upscaler -
    # the measured best-looking still in the app (lashes and pores at
    # 3072x4096; distant-face mush in full-body shots gets repainted out).
    # aspect/mp/mp_cap are the FIRST pass's - the cap prices what the model
    # samples first; the refine doubles the delivered canvas on top of it.
    "h3_still_2x": {
        "label": "MiniMax H3 2x", "tag": "2K still + 2x latent refine · ~3 min",
        "family": "minimax_h3", "variants": ["fl2va"], "look": "h3_still",
        "lora_variants": ["any", "speed"],
        "default_model": H3_MODEL,
        "aspect": "3:4 (Portrait Standard)", "mp": 3.1, "mp_cap": H3_STILL_2X_MP_CAP,
        "required_text_encoders": [H3_CLIP],
        "required_vaes": [H3_VIDEO_VAE],
        # h3_still's 9.74 lane, same revision and stage: the style rides the
        # first pass and the 2x refine follows the same tail.
        "lora_stack_revision": 3, "lora_boundary": "sampler",
        "lora_stages": H3_STILL_LORA_STAGES,
    },
    # The ref2va build as a still camera (brief 9.67): the active character's
    # identity photo is the ONE wired reference, so the reference IS the
    # identity mechanism - no identity LoRA, no identity_edit stage, no
    # bypass chain. The ReferenceToVideo node takes audio_vae even though no
    # audio is decoded, so the audio VAE is a real requirement here (unlike
    # h3_still). Same rule as h3_still: no dials, and the LoRA lane takes
    # every H3 LoRA, the speed distills included.
    "h3_ref_still": {
        "label": "MiniMax H3 Ref",
        "tag": "2K still from a reference · 20 steps · ~2 min",
        "family": "minimax_h3", "variants": ["ref2va"], "look": "h3_still",
        "lora_variants": ["any", "speed"],
        "default_model": H3_REF2V_MODEL,
        "aspect": "3:4 (Portrait Standard)", "mp": 3.1, "mp_cap": H3_STILL_MP_CAP,
        "required_text_encoders": [H3_CLIP],
        "required_vaes": [H3_VIDEO_VAE, H3_AUDIO_VAE],
        "needs_character": True,
        "lora_stack_revision": 3, "lora_boundary": "sampler",
        "lora_stages": H3_STILL_LORA_STAGES,
    },
    # h3_ref_still + the in-family 2x latent refine (brief 9.84). The pair
    # h3_still/h3_still_2x are to each other exactly what these two are, and
    # the spec-equality test pins both pairs: everything except label, tag
    # and the refine itself must match the first-pass recipe, because the
    # refine re-samples the SAME graph and a divergent asset list would mean
    # the second pass loaded something the first did not.
    "h3_ref_still_2x": {
        "label": "MiniMax H3 Ref 2x",
        # ~6 min MEASURED end to end on the 5090 (349 s, 2026-08-30), not
        # extrapolated from h3_still_2x's ~3 min. The reference lane is
        # dearer than the prompt-only one for a structural reason: the
        # wired photo is ~10k latent tokens that every tile re-attends, and
        # the tile grid at 3072x4096 is 24 tiles x 6 steps = 144 passes.
        # Fewer, larger tiles is the lever if this ever needs to be cheaper.
        "tag": "2K still from a reference + 2x latent refine · ~6 min",
        "family": "minimax_h3", "variants": ["ref2va"], "look": "h3_still",
        "lora_variants": ["any", "speed"],
        "default_model": H3_REF2V_MODEL,
        "aspect": "3:4 (Portrait Standard)", "mp": 3.1, "mp_cap": H3_STILL_2X_MP_CAP,
        "required_text_encoders": [H3_CLIP],
        "required_vaes": [H3_VIDEO_VAE, H3_AUDIO_VAE],
        "needs_character": True,
        "lora_stack_revision": 3, "lora_boundary": "sampler",
        "lora_stages": H3_STILL_LORA_STAGES,
    },
}

# ── sampler presets ──────────────────────────────────────────────────────────
# Filtered by recipe id: H3 stills and H3 video were A/B'd separately and
# disagreed, so each row names the lanes it speaks for.
H3_STILL_LANES = ("h3_still", "h3_still_2x", "h3_ref_still", "h3_ref_still_2x")

SAMPLER_PRESETS = (
    {"id": "res", "label": "Res 2s", "lanes": H3_STILL_LANES,
     "note": "Picked by eye, 2026-09-06: res_2s on bong_tangent at 8 steps, "
             "and what the prompt-only stills ship at. Second order, so "
             "two model calls a step. bong_tangent brings its own sigma "
             "curve and ignores H3's shift, which is why the reference "
             "lanes are not on it.",
     "tuning": {"sampler_name": "res_2s", "scheduler": "bong_tangent",
                "steps": 8}},
    {"id": "detail", "label": "Detail", "lanes": H3_STILL_LANES,
     "note": "Measured here: +74% mean fine detail over the community pick "
             "across six frames. ~104 s. What the REFERENCE stills ship "
             "at, and the prompt-only lanes' default until 2026-09-06.",
     "tuning": {"sampler_name": "dpmpp_sde_gpu", "scheduler": "beta",
                "steps": 20}},
    {"id": "speed", "label": "Speed", "lanes": H3_STILL_LANES,
     "note": "Measured here: ~35% faster at 68 s, less fine detail. This is "
             "the pair behind the best-received sets.",
     "tuning": {"sampler_name": "res_multistep", "scheduler": "simple",
                "steps": 20}},
    # The community table-topper (seeds_2 x ddim_uniform) was offered as a
    # third pill and cut 2026-09-01: measured lowest of the three here, and
    # in two runs it pushed the subject off a position the caption pinned
    # her to. docs/2026-08-31-sampler-presets.md keeps the measurements.
    # Video was A/B'd separately (2026-08-28) and the answer differs from
    # stills, which is exactly why the constants are already split.
    {"id": "video_detail", "label": "Detail",
     "lanes": ("h3_i2v", "h3_ref2v", "h3_multishot"),
     "note": "Picked by eye on detail and speed across two rounds - 4.3 min "
             "against 8.1 for the still default, on the same clip.",
     "tuning": {"sampler_name": "er_sde", "scheduler": "sgm_uniform"}},
)
