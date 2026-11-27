"""Spawn wrapper for Qwen3-VL and Qwen3.5 vision (and Vicuna-format text brains) in llama_cpp.server.

Why this file exists
--------------------
llama-cpp-python 0.3.39 (the JamePeng Windows CUDA fork Pixal installs) DEFINES
`Qwen3VLChatHandler` in llama_chat_format.py but never dispatches it: the
`--chat_format` if/elif chain in `llama_cpp/server/model.py` stops at
"qwen2.5-vl", and there is no registry entry either. `--chat_format qwen3-vl`
raises "Invalid chat handler". The class is reachable only from Python.

Two things were measured on 2026-08-18 with qwen3-vl-4b-heretic-Q8_0 + the
base-model qwen3vl mmproj:

  * Borrowing the 2.5 handler does NOT work. It encodes the image fine (432
    tokens, 88 ms) but advances position by rows (+24) instead of by image
    tokens (+432). The model then sees a corrupt position stream and emits EOS
    immediately - an EMPTY reply, not a crash. Silent quality failure.
  * With the real Qwen3VLChatHandler and image_min_tokens=1024 the same pair
    answers accurately in ~1.0-1.5 s.

`server/model.py` resolves the handler class by ATTRIBUTE LOOKUP at call time,
so pointing that attribute at a Qwen3-VL subclass makes the existing dispatch
construct the right thing. We do that here rather than patching site-packages,
which the installer would overwrite on every wheel refresh.

Defensive, because the wheel version floats at install time (it is resolved from
a third-party fork's GitHub releases):
  * if a released version ever gains a native "qwen3-vl" branch, we use it and
    skip the rebind entirely;
  * every attribute we touch is hasattr-guarded, and a failure to patch is
    reported loudly rather than silently serving a blind brain.

Usage is identical to `python -m llama_cpp.server ...`; the family comes from
--model's row in brain_families.json and --chat_format is set accordingly.

Qwen3.5 follows the same dispatch bridge using Qwen35ChatHandler, with thinking
disabled for interactive prompting. server.py normalizes its native XML tool
calls separately from the older Qwen JSON format.
"""
import runpy
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
# The brain runtime's interpreter is the embeddable build: isolated and
# safe-path, so this script's own directory is NOT on sys.path and `pixal`
# would not resolve. Put it there before the import.
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))
from pixal import brain_families  # noqa: E402 - needs the path edit above

IMAGE_MIN_TOKENS = 1024   # default (-1) yields 432 tokens - too coarse to ground on


def _arg(argv, name):
    """Value of `--name X` (or `--name=X`) in argv, or None."""
    for i, a in enumerate(argv):
        if a == name and i + 1 < len(argv):
            return argv[i + 1]
        if a.startswith(name + "="):
            return a.split("=", 1)[1]
    return None


def _without(argv, name):
    """argv minus `--name X` and `--name=X`: both spellings, value included."""
    out, skip = [], False
    for a in argv:
        if skip:
            skip = False
            continue
        if a == name:
            skip = True
            continue
        if a.startswith(name + "="):
            continue
        out.append(a)
    return out


def _family(model_path):
    """The launcher's routing key for a gguf, from its brain_families.json row:
    the vision handler it can wire, else the prompt format a template-less
    file was trained on (vicuna for WizardLM), else None - llama_cpp then
    reads the file's own template."""
    row = brain_families.family(model_path) or {}
    return row.get("vision") or row.get("chat_format") or None


def _gguf_context_length(model_path):
    """The model's own trained context (`<arch>.context_length`) from the GGUF
    header, or None. A minimal reader: only the key-value section is parsed,
    tensors are never touched, and any surprise returns None."""
    import struct
    try:
        with open(model_path, "rb") as f:
            if f.read(4) != b"GGUF":
                return None
            version = struct.unpack("<I", f.read(4))[0]
            if version < 2:
                return None
            n_tensors = struct.unpack("<Q", f.read(8))[0]
            n_kv = struct.unpack("<Q", f.read(8))[0]
            sizes = {0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8}
            fmts = {4: "<I", 5: "<i", 10: "<Q", 11: "<q"}

            def read_str():
                n = struct.unpack("<Q", f.read(8))[0]
                return f.read(n).decode("utf-8", "replace")

            def read_val(kind):
                if kind == 8:
                    return read_str()
                if kind == 9:
                    inner = struct.unpack("<I", f.read(4))[0]
                    n = struct.unpack("<Q", f.read(8))[0]
                    return [read_val(inner) for _ in range(n)]
                raw = f.read(sizes[kind])
                return struct.unpack(fmts[kind], raw)[0] if kind in fmts else raw

            arch = None
            found = {}
            for _ in range(n_kv):
                key = read_str()
                kind = struct.unpack("<I", f.read(4))[0]
                value = read_val(kind)
                if key == "general.architecture":
                    arch = value
                elif key.endswith(".context_length") and isinstance(value, int):
                    found[key] = value
            if arch and f"{arch}.context_length" in found:
                return found[f"{arch}.context_length"]
            return next(iter(found.values()), None)
    except Exception:
        return None


def _clamp_n_ctx(argv, model_path):
    """Never ask llama.cpp for more context than the model was trained on.
    Pixal launches every brain at --n_ctx 16384; a 4096-token Llama-2 GGUF
    accepts that and then extrapolates RoPE past 4096, which degrades to
    garbage silently instead of failing. Clamp to the file's own number and
    say so."""
    limit = _gguf_context_length(model_path)
    asked = _arg(argv, "--n_ctx")
    if not limit or not asked or not asked.isdigit() or int(asked) <= limit:
        return argv
    print(f"[brain] --n_ctx {asked} exceeds the model's trained context "
          f"{limit}; using {limit}", flush=True)
    return _without(argv, "--n_ctx") + ["--n_ctx", str(limit)]


def _server_has_native(fmt):
    """True when the installed llama_cpp.server dispatch already knows `fmt`."""
    try:
        import inspect

        import llama_cpp.server.model as m
        return f'"{fmt}"' in inspect.getsource(m) or f"'{fmt}'" in inspect.getsource(m)
    except Exception:
        return False


def _install_qwen3vl():
    """Point the 'qwen2.5-vl' dispatch at Qwen3-VL. Returns the chat_format to use."""
    import llama_cpp.llama_chat_format as fmt

    if not hasattr(fmt, "Qwen3VLChatHandler"):
        raise RuntimeError(
            "this llama-cpp-python has no Qwen3VLChatHandler - the local brain "
            "cannot see. Reinstall the brain runtime or pick an API key.")
    if not hasattr(fmt, "Qwen25VLChatHandler"):
        raise RuntimeError(
            "this llama-cpp-python has no Qwen25VLChatHandler to borrow the "
            "dispatch slot from - the server cannot route Qwen3-VL.")

    base = fmt.Qwen3VLChatHandler

    class PixalQwen3VL(base):
        """Qwen3-VL with a grounding-grade image budget.

        The CLI has no --image_min_tokens, and the default (-1) resolves to 432
        image tokens, which measurably under-resolves faces and small text.
        """

        def __init__(self, *a, **kw):
            kw.setdefault("image_min_tokens", IMAGE_MIN_TOKENS)
            super().__init__(*a, **kw)

    fmt.Qwen25VLChatHandler = PixalQwen3VL
    return "qwen2.5-vl"


def _install_response_schema():
    """Bridge the installed wheel's public schema type to its grammar reader.

    In 0.3.39 the HTTP TypedDict keeps json_schema.schema, but the chat
    formatter only reads a top-level schema key which HTTP silently discards.
    JSON mode therefore enforces punctuation but not the requested structure.
    Keep this adapter here with the other runtime bridges, not in site-packages.
    """
    import json
    import llama_cpp.llama_chat_format as fmt
    original = getattr(fmt, "_grammar_for_response_format", None)
    if original is None or getattr(original, "_pixal_schema_bridge", False):
        return
    from llama_cpp.llama_grammar import LlamaGrammar

    def grammar_for_format(response_format, verbose=False):
        nested = response_format.get("json_schema") or {}
        if response_format.get("type") in ("json_object", "json_schema") and nested.get("schema"):
            # Fail visibly on an unsupported schema; silently falling back to
            # generic JSON would misrepresent the director's actual guarantees.
            return LlamaGrammar.from_json_schema(json.dumps(nested["schema"]), verbose=verbose)
        return original(response_format, verbose=verbose)

    grammar_for_format._pixal_schema_bridge = True
    fmt._grammar_for_response_format = grammar_for_format


def _install_prefix_cache_fix():
    """Resume a fully cached prefix without evaluating it a second time.

    The Windows fork slices matched tokens only when it truncates the cache.
    When the whole cache matches, it appends the complete prompt again; context
    shifting then leaves the sampling cursor out of reach and generation loops.
    """
    import inspect
    from functools import wraps
    from llama_cpp import Llama

    original = Llama.generate
    if getattr(original, "_pixal_prefix_cache_fix", False):
        return
    signature = inspect.signature(original)

    @wraps(original)
    def generate(self, tokens, *args, **kwargs):
        call = signature.bind(self, tokens, *args, **kwargs)
        cached = self.n_tokens
        if (call.arguments.get("reset", True) and not getattr(self, "is_hybrid", False)
                and cached > 0 and len(tokens) > cached
                and self.longest_token_prefix(self._input_ids, tokens[:-1]) == cached):
            call.arguments["tokens"] = tokens[cached:]
            call.arguments["reset"] = False
        yield from original(*call.args, **call.kwargs)

    generate._pixal_prefix_cache_fix = True
    Llama.generate = generate


def _install_refusal_default():
    """Give every non-streamed chat reply the `refusal` field its schema requires.

    llama_cpp.server validates a finished reply against a message type that
    requires `refusal`, yet the chat handlers never set it, so FastAPI answers
    500 after the text is generated (0.3.x and 0.4.0 alike; streamed chunks are
    not validated). A null refusal is what OpenAI's API returns. Kept here,
    not as an edit in site-packages, so a fresh wheel keeps working.
    """
    from functools import wraps
    from llama_cpp import Llama

    original = Llama.create_chat_completion
    if getattr(original, "_pixal_refusal_default", False):
        return

    @wraps(original)
    def create_chat_completion(self, *args, **kwargs):
        result = original(self, *args, **kwargs)
        if isinstance(result, dict):
            for choice in result.get("choices") or ():
                message = choice.get("message")
                if isinstance(message, dict):
                    message.setdefault("refusal", None)
        return result

    create_chat_completion._pixal_refusal_default = True
    Llama.create_chat_completion = create_chat_completion


def main(argv):
    _install_response_schema()
    _install_prefix_cache_fix()
    _install_refusal_default()
    model = _arg(argv, "--model")
    row = brain_families.family(model) or {}
    # A vision handler is only wired when a projector actually rides along.
    fam = row.get("vision") if _arg(argv, "--clip_model_path") else None

    if fam == "qwen3.5":
        import llama_cpp.llama_chat_format as fmt
        if not hasattr(fmt, "Qwen35ChatHandler"):
            raise RuntimeError("This brain runtime needs Qwen35ChatHandler for Qwen3.5 vision.")
        base = fmt.Qwen35ChatHandler

        class PixalQwen35(base):
            def __init__(self, *a, **kw):
                kw.setdefault("image_min_tokens", IMAGE_MIN_TOKENS)
                kw.setdefault("enable_thinking", False)
                # Keep runtime errors, but stop dumping the entire private
                # conversation and multimodal template on every request.
                kw["verbose"] = False
                super().__init__(*a, **kw)

            def __call__(self, *, llama, **kw):
                # This runtime's hybrid checkpoint replay can reuse stale state
                # across changed or repeated requests (old scenes, or immediate
                # EOS). Re-evaluate the supplied conversation for each turn.
                # Keep weights resident; reset only inference state, before the
                # multimodal handler evaluates either text or image embeddings.
                if getattr(llama, "is_hybrid", False):
                    cache = getattr(llama, "_hybrid_cache_mgr", None)
                    if cache is not None:
                        cache.clear()
                        cache.max_checkpoints = 0
                    llama._ctx.memory_clear(True)
                    llama.n_tokens = 0
                return super().__call__(llama=llama, **kw)

        fmt.Qwen25VLChatHandler = PixalQwen35
        chat_format = "qwen2.5-vl"
        print("[brain] Qwen3.5 vision via its own handler", flush=True)
    elif fam == "qwen3-vl":
        if _server_has_native("qwen3-vl"):
            chat_format = "qwen3-vl"
            print("[brain] native qwen3-vl dispatch present - using it", flush=True)
        else:
            chat_format = _install_qwen3vl()
            print(f"[brain] Qwen3-VL via rebound dispatch, "
                  f"image_min_tokens={IMAGE_MIN_TOKENS}", flush=True)
    elif fam == "gemma":
        chat_format = "gemma3"
        print("[brain] Gemma 3 vision", flush=True)
    elif row.get("chat_format"):
        # No chat template in the file: the prompt format its family was
        # trained on, named by the table.
        chat_format = row["chat_format"]
        print(f"[brain] {chat_format} prompt format for a "
              f"{row.get('label') or row['id']} file (no chat template in the GGUF)",
              flush=True)
    else:
        chat_format = None      # text-only; let llama_cpp.server pick from the gguf

    if chat_format:
        argv = _without(argv, "--chat_format") + ["--chat_format", chat_format]

    argv = _clamp_n_ctx(argv, model)
    sys.argv = ["llama_cpp.server"] + argv
    runpy.run_module("llama_cpp.server", run_name="__main__")


if __name__ == "__main__":
    main(sys.argv[1:])
