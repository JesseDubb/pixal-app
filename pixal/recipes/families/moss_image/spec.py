"""MOSS-Image: the family's parts and lane, as plain data.

The negative, the per-build SLG switch and the graph that applies them stay in
server.py with build_moss_image.
"""

# ── parts ────────────────────────────────────────────────────────────────────
# The three files ComfyUI's own "Text to Image (MOSS-Image)" template loads,
# from Comfy-Org/MOSS-Image, filed in a MOSS-Image folder per kind. The text
# encoder is a Qwen3.5 9B SAFETENSORS - a CLIPLoader input of type
# "moss_image", never a chat brain (the brain scan reads .gguf only) and no
# other family's encoder (pixal/model_assets.compatible_local keys it by its
# own "qwen359b" prefix). The VAE is FLUX.2's latent space with a smaller
# decoder; the full flux2-vae.safetensors decodes the same latent.
MOSS_IMAGE_MODEL = "MOSS-Image\\moss_image_sft_int8_convrot.safetensors"
MOSS_IMAGE_CLIP = "MOSS-Image\\qwen3.5_9b_w4a8_gptq.safetensors"
MOSS_IMAGE_VAE = "MOSS-Image\\flux2-vae_small.safetensors"

# ── lanes ────────────────────────────────────────────────────────────────────
LANES = {
    # One graph and no style/quality variants, like Anima and Qwen-Image: the
    # model IS the style. 1024x1024 is the template's own canvas (its
    # ResolutionSelector: 1:1, 1 MP, multiple of 16); the model trains at
    # 1-2 MP, and dims_for snaps to 16.
    "moss_image": {
        "label": "MOSS-Image", "tag": "photo & design · 25 steps", "family": "moss_image",
        "default_model": MOSS_IMAGE_MODEL,
        "aspect": "1:1 (Square)", "mp": 1.05,
        "required_text_encoders": [MOSS_IMAGE_CLIP],
        "required_vaes": [MOSS_IMAGE_VAE],
        "lora_stack_revision": 1, "lora_boundary": "sampler", "lora_stages": [],
    },
}

# ── official templates ───────────────────────────────────────────────────────
# ComfyUI's own MOSS-Image workflow: the source of the "Developer" sampler
# preset (see zimage/spec.py). Keyed by execution profile. The SFT template is
# the one Pixal's graph is ported from. The Base build has its own template
# (image_moss_image_base_t2i) with Skip Layer Guidance switched ON, and a
# workflow that patches the model offers no Developer preset by design, so
# Base is deliberately not listed.
OFFICIAL_TEMPLATES = {
    "moss_image_sft": {"label": "MOSS-Image", "templates": ("image_moss_image_t2i",),
                       "models": ("moss_image_sft_int8_convrot", "moss_image_sft_bf16")},
}
