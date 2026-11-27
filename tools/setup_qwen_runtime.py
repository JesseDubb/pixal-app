"""Prepare TTS Audio Suite's isolated Qwen runtime without loading a model.

Run with ComfyUI's Python. The suite inherits its PyTorch installation while
keeping Transformers 4.x inside the dedicated runtime. See AUDIO.md.
"""
import argparse
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pixal.paths import resolve_comfy_dir
from tools.fix_audio_compat import apply_qwen_fixes


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--comfy-root", required=True)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    comfy = resolve_comfy_dir(args.comfy_root)
    if comfy is None:
        parser.error("Could not find ComfyUI.")
    pack = (comfy / "custom_nodes" / "tts_audio_suite").resolve()
    if not (pack / "utils/runtimes/profiles.py").is_file():
        parser.error("Install TTS Audio Suite with Qwen3-TTS dedicated runtime support first.")
    sys.path.insert(0, str(pack))
    from utils.runtimes.profiles import get_runtime_profile
    from utils.runtimes.bootstrap import ensure_runtime, resolve_runtime_dir
    profile = get_runtime_profile("qwen3_tts_transformers4_dedicated")
    if profile is None:
        parser.error("This TTS Audio Suite version lacks the Qwen3-TTS dedicated runtime profile.")
    target = resolve_runtime_dir(profile).resolve()
    # The suite rebuilds incomplete runtimes. Verify the exact deletion target
    # before allowing its bootstrap to run, including Windows junctions.
    expected = pack / "runtimes" / "qwen3_tts_t4_dedicated"
    if target != expected or not target.is_relative_to(pack):
        parser.error(f"Unexpected runtime target: {target}")
    print(f"Dedicated runtime: {target}")
    apply_qwen_fixes(pack, apply=args.apply)
    if args.apply:
        print(ensure_runtime(profile, base_python=sys.executable))
    else:
        print("Plan only. Add --apply to install the runtime dependencies.")


if __name__ == "__main__":
    main()
