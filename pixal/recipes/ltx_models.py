"""Names accepted by the LTX 2.5 distilled video graph."""
import re


def checkpoint_key(name):
    return str(name or "").strip().replace("\\", "/").casefold()


def is_ltx25_distilled(name):
    """Keep 2.3/dev weights and auxiliary assets out of the distilled graph."""
    basename = checkpoint_key(name).rsplit("/", 1)[-1]
    return (basename.endswith((".safetensors", ".gguf"))
            and bool(re.search(r"ltx[-_. ]?2[._-]?5(?:dist|[-_. ])", basename))
            and bool(re.search(r"dist(?:illed)?(?:[-_. ]|$)", basename))
            and not any(part in basename for part in
                        ("lora", "vae", "gemma", "upscal", "text_encoder", "connector")))


def is_ltx25_text_encoder(name):
    basename = checkpoint_key(name).rsplit("/", 1)[-1]
    compact = re.sub(r"[^a-z0-9]", "", basename)
    return (basename.endswith(".safetensors")
            and all(token in compact for token in ("gemma4", "12b", "proj", "ltx25")))
