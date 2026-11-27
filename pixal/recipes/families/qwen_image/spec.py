"""Qwen-Image: the text-to-image line's parts and lane, as plain data."""
from pixal.recipes.families.qwen_edit.spec import QWEN_EDIT_CLIP, QWEN_EDIT_VAE

# ── parts ────────────────────────────────────────────────────────────────────
# Qwen-Image is the text-to-image line (Qwen-Image, Qwen-Image-2512), separate
# from the Qwen-Image-Edit line (qwen_edit/spec.py). It shares the 2.5-VL
# encoder and the VAE, imported from there.
QWEN_IMAGE_MODEL = "Qwen\\qwen_image_2512_fp8_e4m3fn.safetensors"
# What ComfyUI's shipped image_qwen_image workflow runs on its default path
# (euler/simple, no Lightning LoRA). The graph that carries them is
# templates/qwen_image.json - these name its numbers so tests/test_recipes.py
# can hold the template to them; editing them here changes no render.
QWEN_IMAGE_SHIFT = 3.1
QWEN_IMAGE_CFG = 4.0
QWEN_IMAGE_STEPS = 20

# ── lanes ────────────────────────────────────────────────────────────────────
LANES = {
    "qwen_image": {
        "label": "Qwen Image", "tag": "photographic · Qwen-Image",
        "family": "qwen_image",
        "default_model": QWEN_IMAGE_MODEL,
        "aspect": "2:3 (Portrait Photo)", "mp": 1.5,
        "lora_stack_revision": 1, "lora_boundary": "sampler", "lora_stages": [],
        "required_text_encoders": [QWEN_EDIT_CLIP],
        "required_vaes": [QWEN_EDIT_VAE],
    },
}

# ── official templates ───────────────────────────────────────────────────────
# ComfyUI's own Qwen Image 2.1 workflow: the source of the "Developer"
# sampler preset (see zimage/spec.py). ComfyUI does ship a plain 2512
# template (image_qwen_Image_2512: euler/simple, 50 steps, cfg 4, shift 3.1),
# but install/families.json has no 2512 variant - every build that is not
# 2.1 reports "any" - so a mapping here would claim 2512's schedule for the
# original Qwen Image too. It needs its own variant first.
OFFICIAL_TEMPLATES = {
    "2.1": {"label": "Qwen Image 2.1", "templates": ("image_qwen_image_2_1_t2i",)},
}
