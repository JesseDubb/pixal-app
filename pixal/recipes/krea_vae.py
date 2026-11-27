"""Krea 2 VAE choices and model preference rules, without runtime I/O."""
from pixal.config.model_settings import model_key, effective_model_preferences

# Krea's released inference loads Qwen/Qwen-Image, subfolder="vae":
# https://github.com/krea-ai/krea-2/blob/main/autoencoder.py
# ComfyUI's official Krea 2 workflow calls it qwen_image_vae.safetensors, and it
# is every Krea 2 lane's default. The other two are choices a user makes in
# Settings (model_family_settings), offered only where the file is installed.
KREA_VAES = {
    "normal": {
        "label": "Normal · Qwen-Image",
        "description": "Stock Qwen-Image VAE used by Krea 2's official inference. The default.",
        "candidates": ("qwen_image_vae.safetensors",),
    },
    "sharp": {
        "label": "Sharp · Krea 2",
        "description": "Sharper community VAE.",
        "candidates": ("Qwen-Image\\qwenImageVAESharpKrea2_fp32.safetensors",),
    },
    "wan": {
        "label": "Wan 2.1 · FP32",
        "description": "Wan 2.1's VAE, which reads the same latent.",
        "candidates": ("Wan\\Wan2_1_VAE_fp32.safetensors",),
    },
}


def model_vae_preference(cfg, model):
    return effective_model_preferences(cfg, model, "krea2").get("vae_decode") or ""


def vae_label(name):
    basename = model_key(name).rsplit("\\", 1)[-1]
    return next((spec["label"] for spec in KREA_VAES.values()
                 if any(model_key(path).rsplit("\\", 1)[-1] == basename
                        for path in spec["candidates"])), name)
