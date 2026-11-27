"""Opt-in CPU regression for ComfyUI's quantized-weight unloading failure.

Run with the engine's Python interpreter and pass its ComfyUI directory.
No server, weights file, GPU allocation or configuration changes are required.
Based on the regression added by ComfyUI upstream commit 1329fc9.
"""
import argparse
import json
import sys


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("comfy_root")
    args = parser.parse_args()
    sys.path.insert(0, args.comfy_root)
    # ComfyUI imports parse process arguments; explicitly keep this check on CPU.
    sys.argv = [sys.argv[0], "--cpu"]
    import torch
    from comfy import ops, utils
    from comfy.quant_ops import QuantizedTensor

    weight = torch.randn(16, 16, dtype=torch.bfloat16)
    quantized = QuantizedTensor.from_float(weight, "TensorCoreFP8E4M3Layout")
    results = []
    for target in ("set_attr_param", "model_to_cpu"):
        model = torch.nn.Module()
        model.layer = ops.mixed_precision_ops({}).Linear(16, 16, device="cpu", dtype=torch.bfloat16)
        model.layer.weight = torch.nn.Parameter(quantized, requires_grad=False)
        model.layer.bias = torch.nn.Parameter(torch.randn(16, dtype=torch.bfloat16), requires_grad=False)
        model.layer.weight_function = []
        model.layer.bias_function = []
        try:
            with torch.inference_mode():
                if target == "set_attr_param":
                    utils.set_attr_param(model, "layer.weight", quantized)
                else:
                    model.to("cpu")
            assert isinstance(model.layer.weight, QuantizedTensor)
            assert torch.equal(model.layer.weight._qdata.view(torch.uint8), quantized._qdata.view(torch.uint8))
            results.append({"check": target, "ok": True, "bytes_preserved": True})
        except RuntimeError as error:
            results.append({"check": target, "ok": False, "error": str(error)})
    print(json.dumps(results))
    return 0 if all(result["ok"] for result in results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
