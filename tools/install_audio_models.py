"""Plan or explicitly download Pixal's audio weights; never starts a GPU process.

Run using ComfyUI's Python (which supplies huggingface_hub):
  python tools/install_audio_models.py --comfy-root PATH
  python tools/install_audio_models.py --comfy-root PATH --download
Custom-node installation and runtime verification are separate; see AUDIO.md.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from pixal.paths import resolve_comfy_dir


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--comfy-root", required=True)
    parser.add_argument("--download", action="store_true", help="Download the pinned model files")
    parser.add_argument("--group", choices=("core", "qwen"), help="Install only this audio model group")
    args = parser.parse_args()
    comfy = resolve_comfy_dir(args.comfy_root)
    if comfy is None:
        parser.error("ComfyUI's models directory was not found under --comfy-root")
    manifest = json.loads((ROOT / "install/audio_models.json").read_text(encoding="utf-8"))
    if args.group:
        manifest["models"] = [model for model in manifest["models"] if model.get("group", "core") == args.group]
    missing = []
    for model in manifest["models"]:
        target = comfy / "models" / model["destination"]
        exists = target.is_file() and target.stat().st_size == model["size"]
        print(f"{'Present' if exists else 'Needed'}: {model['destination']} ({model['size'] / 1e9:.2f} GB)", flush=True)
        if target.exists() and not exists:
            raise RuntimeError(f"Existing file has an unexpected size; inspect it before continuing: {target}")
        if not exists:
            missing.append(model)
    total = sum(model["size"] for model in missing)
    free = shutil.disk_usage(comfy / "models").free
    print(f"Download: {total / 1e9:.2f} GB; free space: {free / 1e9:.2f} GB", flush=True)
    if not args.download:
        print("Plan only. Nothing was downloaded or started.")
        return
    if free < total + 2 * 1024**3:
        raise RuntimeError("Not enough disk space for these audio models plus 2 GiB of headroom.")
    os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
    from huggingface_hub import hf_hub_download
    for model in manifest["models"]:
        target = comfy / "models" / model["destination"]
        if model in missing:
            # Local-dir downloads resume interrupted transfers and avoid a second cache copy.
            download_root = target.parent
            source_parent = Path(model["filename"]).parent
            for _ in source_parent.parts:
                download_root = download_root.parent
            path = Path(hf_hub_download(model["repo"], model["filename"], revision=model["revision"],
                                       local_dir=str(download_root)))
            if path.resolve() != target.resolve():
                raise RuntimeError(f"Unexpected download destination: {path}")
        if target.stat().st_size != model["size"]:
            raise RuntimeError(f"Incomplete model: {target}")
        if model.get("sha256"):
            with target.open("rb") as stream:
                digest = hashlib.file_digest(stream, "sha256").hexdigest()
            if digest != model["sha256"]:
                raise RuntimeError(f"Model checksum mismatch: {target}")
        print(f"Verified: {model['destination']}", flush=True)
    print("Model files verified. Install the required audio nodes, then choose Sound in Pixal and refresh models.")


if __name__ == "__main__":
    main()
