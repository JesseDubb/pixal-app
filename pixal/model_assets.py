"""Compatible VAE/text-encoder menus and reviewed Hugging Face sources.

Inventory is supplied by the caller; no model scans or configuration reads here.
"""
import json
import re
from functools import lru_cache
from pathlib import Path

from pixal.config.model_settings import model_key
from pixal.recipes.krea_vae import KREA_VAES
from pixal.recipes.ltx_models import is_ltx25_text_encoder
from pixal.recipes.qwen21 import is_qwen21


@lru_cache(maxsize=1)
def asset_manifest():
    return json.loads((Path(__file__).resolve().parents[1] / "install/model_assets.json")
                      .read_text(encoding="utf-8"))["assets"]


PROFILE_ASSETS = {
    "krea2": {"vae_decode": ("qwen_vae",), "vae_encode": ("qwen_vae",),
              "text_encoder": ("krea_te", "krea_te_fp8")},
    "zimage": {"vae": ("flux_vae",), "text_encoder": ("zimage_te", "zimage_te_fp8")},
    "anima": {"vae": ("qwen_vae",), "text_encoder": ("anima_te",)},
    # MOSS-Image samples in FLUX.2's latent: the template's small decoder, or
    # the full FLUX.2 VAE Klein already downloads (byte-identical file).
    "moss_image": {"vae": ("moss_vae_small", "klein_vae"),
                   "text_encoder": ("moss_te_w4a8", "moss_te_int8", "moss_te_bf16")},
    "qwen_image": {"vae": ("qwen_vae",), "text_encoder": ("qwen_te", "qwen_te_fp8")},
    "qwen_edit": {"vae": ("qwen_vae",), "text_encoder": ("qwen_te", "qwen_te_fp8")},
    "qwen21": {"vae": ("qwen21_vae",), "text_encoder": ("qwen21_te_int8", "qwen21_te_bf16", "qwen21_te_w4a8")},
    "klein": {"vae": ("klein_vae",), "text_encoder": ("klein_te", "klein_te_fp8")},
    # The 4B Klein uses Qwen3 4B, not the 9B build's Qwen3 8B.
    # Its official BF16 file is byte-identical to Comfy-Org/z_image_turbo's.
    "klein4b": {"vae": ("klein_vae",), "text_encoder": ("zimage_te", "zimage_te_fp8")},
    "minimax_h3": {"vae": ("h3_vae",), "text_encoder": ("h3_te", "h3_te_int8")},
    "ltx25": {"vae": ("ltx_vae", "ltx_vae_conv"), "text_encoder": ("ltx_te", "ltx_te_int8")},
}

KREA_EXTRAS = {
    key: (KREA_VAES[key]["candidates"][0], KREA_VAES[key]["label"])
    for key in ("sharp", "wan")
}


def asset_profile(model, family):
    if family in ("qwen_image", "qwen_edit", "qwen21") and is_qwen21(model):
        return "qwen21"
    if family == "klein" and re.search(r"(?:^|[^0-9])4b(?:[^0-9]|$)", model_key(model)):
        return "klein4b"
    return family


def installed_match(entries, path):
    wanted = model_key(path)
    exact = next((e for e in entries if model_key(e["rel"]) == wanted), None)
    if exact:
        return exact
    basename = wanted.rsplit("\\", 1)[-1]
    matches = [e for e in entries if model_key(e["rel"]).rsplit("\\", 1)[-1] == basename]
    return matches[0] if len(matches) == 1 else None


def compatible_local(profile, slot, name):
    basename = model_key(name).rsplit("\\", 1)[-1]
    compact = re.sub(r"[^a-z0-9]", "", basename)
    if not basename.endswith(".safetensors"):
        return False
    if slot == "text_encoder":
        if profile == "ltx25":
            return is_ltx25_text_encoder(name)
        prefix = {"krea2": "qwen3vl4b", "zimage": "qwen34b", "anima": "qwen306bbase",
                  "qwen_image": "qwen25vl7b", "qwen_edit": "qwen25vl7b", "klein": "qwen38b",
                  "klein4b": "qwen34b", "minimax_h3": "qwen3vl32bminimaxh3", "qwen21": "qwen3vl8b",
                  "moss_image": "qwen359b"}.get(profile)
        return bool(prefix and compact.startswith(prefix))
    if profile == "qwen21":
        return compact.startswith("qwenimage21vae")
    if profile in ("krea2", "qwen_image", "qwen_edit", "anima"):
        return (compact.startswith("qwenimagevae") and "upscale" not in compact)
    if profile == "zimage":
        return (basename == "ae.safetensors" or compact.startswith(("fluxvae", "ultraflux", "zimageclearvae", "zibae")))
    if profile == "moss_image":
        return compact.startswith("flux2vae")
    if profile in ("klein", "klein4b"):
        # MOSS-Image's flux2-vae_small is a slimmed decoder for its own
        # template; the Klein edit lanes ENCODE through this slot too.
        return compact.startswith(("flux2vae", "flux2kleinvae")) and "small" not in compact
    if profile == "ltx25":
        return compact.startswith("ltx25videovae")
    if profile == "minimax_h3":
        return compact.startswith("minimaxh3videovae")
    return False


def profile_options(profile, catalog):
    manifest = asset_manifest()
    slots = {}
    for slot, asset_ids in PROFILE_ASSETS[profile].items():
        kind = "text_encoders" if slot == "text_encoder" else "vae"
        entries = catalog.get(kind, ())
        options, seen = [], set()
        for asset_id in asset_ids:
            source = manifest[asset_id]
            installed = installed_match(entries, source["dest"])
            if installed:
                seen.add(model_key(installed["rel"]))
            choice_id = "normal" if profile == "krea2" and asset_id == "qwen_vae" else asset_id
            options.append({"id": choice_id,
                "label": KREA_VAES["normal"]["label"] if choice_id == "normal" else source["label"],
                "group": source["group"], "file": installed["rel"] if installed else None,
                "size": installed.get("size", source["bytes"]) if installed else source["bytes"],
                "installed": bool(installed), "download_id": asset_id,
                "source": f"https://huggingface.co/{source['repo']}/blob/main/{source['path']}",
                "repo": source["repo"]})
        if profile == "krea2" and slot.startswith("vae_"):
            for key, (name, label) in KREA_EXTRAS.items():
                installed = installed_match(entries, name)
                if installed:
                    seen.add(model_key(installed["rel"]))
                options.append({"id": key, "label": label, "group": "Community / legacy",
                                "file": installed["rel"] if installed else None,
                                "size": installed.get("size") if installed else None,
                                "installed": bool(installed)})
        for entry in entries:
            if model_key(entry["rel"]) not in seen and compatible_local(profile, slot, entry["rel"]):
                seen.add(model_key(entry["rel"]))
                options.append({"id": "file:" + entry["rel"],
                    "label": entry["rel"].replace("\\", "/").rsplit("/", 1)[-1],
                    "group": "Installed variants", "file": entry["rel"],
                    "size": entry.get("size"), "installed": True})
        slots[slot] = options
    return slots


def resolve_choice(options, choice):
    return next((item for item in options if model_key(item["id"]) == model_key(choice)), None)
