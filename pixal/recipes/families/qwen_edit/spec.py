"""Qwen-Image-Edit: the instruction editor's parts and lane, as plain data.

The encoder and VAE here are shared with Qwen-Image (qwen_image/spec.py
imports them). The edit accelerators and canvas caps stay in server.py
with the builder.
"""

# ── parts ────────────────────────────────────────────────────────────────────
# Qwen-Image-Edit is an instruction editor, not a text-to-image recipe: it always
# consumes a finished frame. Its conditioning stack is the non-VL Qwen 2.5 VL 7B
# encoder loaded as `qwen_image` - the Krea/Z-Image encoders are the wrong stack.
# 2511, not the original release: dated refreshes from 2509 on take the
# TextEncodeQwenImageEditPlus path that set_qwen_edit_encoder switches to on its
# own, so the default moves without any other change here.
QWEN_EDIT_MODEL = "Qwen\\qwen-image-edit-2511-Q6_K.gguf"
QWEN_EDIT_CLIP = "Qwen\\qwen_2.5_vl_7b_fp8_scaled.safetensors"
QWEN_EDIT_VAE = "Qwen-Image\\Qwen_Image_VAE.safetensors"
QWEN_EDIT_MP = 1.0        # the 1 MP working resolution Qwen-Image-Edit expects

# ── lanes ────────────────────────────────────────────────────────────────────
LANES = {
    # prefer: Qwen 2511 over FireRed on any box that has both - the
    # 2026-08-20 A/B, recorded rather than re-run.
    "qwen_edit": {
        "prefer": ("qwen_image_edit_2511", "qwen-image-edit-2511",
                   "qwen_image_edit", "qwen-image-edit"),
        "label": "Qwen Image Edit", "tag": "instruction edit · from a finished frame",
        "family": "qwen_edit",
        "default_model": QWEN_EDIT_MODEL,
        "aspect": "", "mp": QWEN_EDIT_MP,
        "lora_stack_revision": 1, "lora_boundary": "sampler", "lora_stages": [],
        "required_text_encoders": [QWEN_EDIT_CLIP],
        "required_vaes": [QWEN_EDIT_VAE],
        "needs_source_image": True,
    },
}
