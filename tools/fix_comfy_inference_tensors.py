"""Apply ComfyUI's targeted quantized-weight fix without updating the engine.

Upstream: https://github.com/Comfy-Org/ComfyUI/commit/1329fc9
Only recognized old source is changed; originals are retained beside each file.
Run with the ComfyUI directory and --apply. Without --apply this only checks.
"""
import argparse
from pathlib import Path

OLD_UTIL = '''def set_attr_param(obj, attr, value):
    # Clone inference tensors (created under torch.inference_mode) since
    # their version counter is frozen and nn.Parameter() cannot wrap them.
    if (not torch.is_inference_mode_enabled()) and value.is_inference():
        value = value.clone()
    return set_attr(obj, attr, torch.nn.Parameter(value, requires_grad=False))'''

NEW_UTIL = '''def make_param(value):
    # ComfyUI upstream 1329fc9: preserve quantized wrappers across inference modes.
    if (not torch.is_inference_mode_enabled()) and value.is_inference():
        value = value.clone()
    elif torch.is_inference_mode_enabled() and (not value.is_inference()) and hasattr(value, "__tensor_flatten__"):
        attrs, ctx = value.__tensor_flatten__()
        inner_tensors = {name: getattr(value, name) for name in attrs}
        value = type(value).__tensor_unflatten__(inner_tensors, ctx, value.shape, value.stride())
    return torch.nn.Parameter(value, requires_grad=False)

def set_attr_param(obj, attr, value):
    return set_attr(obj, attr, make_param(value))'''

OLD_OPS = '''        if (not torch.is_inference_mode_enabled()) and p.is_inference():
            p = p.clone()
        module.register_parameter(key, torch.nn.Parameter(p, requires_grad=False))'''
NEW_OPS = '''        module.register_parameter(key, comfy.utils.make_param(p))'''


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("comfy_root", type=Path)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    root = args.comfy_root.resolve(strict=True)
    changes = []
    for name, old, new in (("utils.py", OLD_UTIL, NEW_UTIL), ("ops.py", OLD_OPS, NEW_OPS)):
        path = root / "comfy" / name
        original = path.read_bytes()
        text = original.decode("utf-8").replace("\r\n", "\n")
        if new in text:
            print(f"{name}: fix already present")
            continue
        if text.count(old) != 1:
            raise SystemExit(f"{name}: unrecognized version; no files changed")
        updated = text.replace(old, new, 1)
        compile(updated, str(path), "exec")
        if b"\r\n" in original:
            updated = updated.replace("\n", "\r\n")
        changes.append((path, original, updated.encode("utf-8")))
    if not args.apply:
        for path, _, _ in changes:
            print(f"{path.name}: recognized affected code; use --apply to fix")
        return
    # Validate both files before writing either, and never overwrite a backup.
    for path, original, _ in changes:
        backup = path.with_name(path.name + ".pixal-1329fc9.bak")
        if backup.exists() and backup.read_bytes() != original:
            raise SystemExit(f"{backup}: a different backup already exists; no files changed")
    for path, original, updated in changes:
        backup = path.with_name(path.name + ".pixal-1329fc9.bak")
        if not backup.exists():
            with backup.open("xb") as handle:
                handle.write(original)
        temporary = path.with_name(path.name + ".pixal-1329fc9.tmp")
        with temporary.open("xb") as handle:
            handle.write(updated)
        temporary.replace(path)
        print(f"{path.name}: patched; original retained at {backup.name}")
    if changes:
        print("Restart ComfyUI while idle to load the fix.")


if __name__ == "__main__":
    main()
