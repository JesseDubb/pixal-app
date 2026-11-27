"""Anima: the family's parts and lane, as plain data.

The prompt scaffolding, negatives and per-variant sampling numbers stay in
server.py with the builder that applies them.
"""

# ── parts ────────────────────────────────────────────────────────────────────
# Anima's text encoder (a Qwen3-0.6B BASE) and VAE (Qwen-Image's), as ComfyUI's
# own blueprint "Text to Image (Anima Base 1.0)" loads them. How they are wired,
# the CLIPLoader type included, is server.py's, beside build_anima.
ANIMA_CLIP = "Anima\\qwen_3_06b_base.safetensors"
ANIMA_VAE_CANDIDATES = ("Qwen-Image\\Qwen_Image_VAE.safetensors",
                        "Qwen-Image\\qwen_image_vae.safetensors",
                        "qwen_image_vae.safetensors")

# ── lanes ────────────────────────────────────────────────────────────────────
LANES = {
    # Anima has one graph and no style/quality variants, like qwen_image: the
    # model IS the style. 896x1152 is the workflow's own canvas.
    "anima": {
        "label": "Anima", "tag": "anime illustration · 30 steps", "family": "anima",
        "default_model": "Anima\\anima-base-v1.0.safetensors",
        "aspect": "3:4 (Portrait Standard)", "mp": 1.03,
        "required_text_encoders": [ANIMA_CLIP],
        "lora_stack_revision": 1, "lora_boundary": "sampler", "lora_stages": [],
    },
}

# ── official templates ───────────────────────────────────────────────────────
# ComfyUI's own Anima Base workflow: the source of the "Developer" sampler
# preset (see zimage/spec.py). Turbo has no text-to-image template. Every
# non-Turbo build reports the base profile - anima-aesthetic-v1.1 included -
# so `models` names the one build the workflow was written for; Aesthetic
# gets no Developer pill rather than Base v1's numbers under its name.
OFFICIAL_TEMPLATES = {
    "anima_base": {"label": "Anima Base", "templates": ("image_anima_base_v1",),
                   "models": ("anima-base-v1.0",)},
}
