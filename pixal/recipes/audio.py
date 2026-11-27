"""Local audio graphs, based on Comfy-Org templates and Fill-ChatterBox."""
from __future__ import annotations

import math
from pathlib import PurePosixPath


AUDIO_EXTENSIONS = frozenset({".wav", ".mp3", ".flac", ".ogg", ".m4a", ".webm"})
ACE_CHECKPOINT = "ace_step_1.5_turbo_aio.safetensors"
STABLE_CHECKPOINTS = ("stable_audio_3_medium.safetensors", "stable_audio_3_small_music.safetensors",
                      "stable_audio_3_small_sfx.safetensors", "stable_audio_3_medium_base.safetensors")
STABLE_ENCODER = "t5gemma_b_b_ul2.safetensors"
# (steps, cfg) per checkpoint, from the Comfy-Org templates. The distilled checkpoints run 8 lcm steps
# at CFG 1; the undistilled medium base runs 50 at CFG 7 and renders as mush on the distilled recipe.
STABLE_SAMPLING = {"stable_audio_3_medium_base.safetensors": (50, 7.0)}
STABLE_DISTILLED = (8, 1.0)
VOICE_FILES = {
    "voice_clone": ("chatterbox", ("ve.safetensors", "t3_cfg.safetensors", "s3gen.safetensors", "tokenizer.json", "conds.pt")),
    "voice_convert": ("chatterbox_vc", ("s3gen.pt", "conds.pt")),
}
QWEN_ROOT = "TTS/qwen3_tts"
QWEN_FILES = tuple(f"{QWEN_ROOT}/{folder}/{name}" for folder, files in (
    ("Qwen3-TTS-12Hz-1.7B-Base", ("config.json", "model.safetensors", "vocab.json", "merges.txt",
        "tokenizer_config.json", "preprocessor_config.json", "speech_tokenizer/config.json",
        "speech_tokenizer/model.safetensors", "speech_tokenizer/preprocessor_config.json")),
    ("asr/Qwen3-ASR-1.7B", ("config.json", "model.safetensors.index.json",
        "model-00001-of-00002.safetensors", "model-00002-of-00002.safetensors", "vocab.json", "merges.txt",
        "tokenizer_config.json", "preprocessor_config.json")),
) for name in files)
QWEN_LANGUAGES = ("Auto", "English", "Chinese", "Japanese", "Korean", "German", "French",
                  "Russian", "Portuguese", "Spanish", "Italian")
# Chatterbox's delivery dials: FL_ChatterboxTTS's own ranges and defaults, read from the live node.
CHATTERBOX_DIALS = {"exaggeration": ("Exaggeration", 0.25, 2.0, 0.5),
                    "cfg_weight": ("CFG weight", 0.2, 1.0, 0.5),
                    "temperature": ("Temperature", 0.05, 5.0, 0.8)}
AUDIO_MODES = {
    "voice_qwen": {"label": "Clone a voice", "engine": "Qwen3-TTS", "nodes": (
        "LoadAudio", "Qwen3TTSEngineNode", "CharacterVoicesNode", "UnifiedASRTranscribeNode",
        "UnifiedTTSTextNode", "SaveAudioMP3")},
    "ace_step": {"label": "Song", "engine": "ACE-Step 1.5", "nodes": (
        "CheckpointLoaderSimple", "TextEncodeAceStepAudio1.5", "ModelSamplingAuraFlow",
        "EmptyAceStep1.5LatentAudio", "ConditioningZeroOut", "KSampler", "VAEDecodeAudio", "SaveAudioMP3")},
    "stable_audio": {"label": "Instrumental & effects", "engine": "Stable Audio 3", "nodes": (
        "CheckpointLoaderSimple", "CLIPLoader", "CLIPTextEncode", "EmptyLatentAudio", "KSampler",
        "VAEDecodeAudio", "SaveAudioMP3")},
    "voice_clone": {"label": "Speak in a voice", "engine": "Chatterbox", "nodes": (
        "LoadAudio", "FL_ChatterboxTTS", "SaveAudioMP3")},
    "voice_convert": {"label": "Convert a voice", "engine": "Chatterbox", "nodes": (
        "LoadAudio", "TrimAudioDuration", "FL_ChatterboxVC", "SaveAudioMP3")},
}
AUDIO_MODES["sound_effect"] = {**AUDIO_MODES["stable_audio"], "label": "Sound effect"}


def audio_path(value):
    if not isinstance(value, str) or not value or "\\" in value or ":" in value or "\x00" in value:
        raise ValueError("Choose an uploaded audio file.")
    path = PurePosixPath(value)
    if path.is_absolute() or ".." in path.parts or path.suffix.lower() not in AUDIO_EXTENSIONS:
        raise ValueError("Choose a WAV, MP3, FLAC, OGG, M4A or WebM audio file.")
    return str(path)


def number(value, label, minimum, maximum, *, integer=False):
    if isinstance(value, bool):
        raise ValueError(f"{label} must be a number between {minimum} and {maximum}.")
    try:
        result = float(value)
    except (TypeError, ValueError):
        result = float("nan")
    if not math.isfinite(result) or not minimum <= result <= maximum or (integer and not result.is_integer()):
        raise ValueError(f"{label} must be {'an integer' if integer else 'a number'} between {minimum} and {maximum}.")
    return int(result) if integer else result


def validate_audio_request(body):
    if not isinstance(body, dict) or not isinstance(body.get("mode"), str) or body["mode"] not in AUDIO_MODES:
        raise ValueError("Choose a supported audio action.")
    mode = body["mode"]
    text = body.get("text", "")
    if not isinstance(text, str) or len(text) > 8000:
        raise ValueError("The audio prompt must be text, up to 8,000 characters.")
    text = text.strip()
    if mode != "voice_convert" and not text:
        raise ValueError("Enter the words to speak or describe the music you want.")
    args = {"seed": number(body.get("seed", 0), "Seed", 0, 4294967295, integer=True)}
    if mode in ("ace_step", "stable_audio", "sound_effect"):
        args["seconds"] = number(body.get("seconds", 5 if mode == "sound_effect" else 30),
                                  "Duration", 10 if mode == "ace_step" else 1, 300)
    if mode == "ace_step":
        lyrics = body.get("lyrics", "")
        if not isinstance(lyrics, str) or len(lyrics) > 12000:
            raise ValueError("Lyrics must be text, up to 12,000 characters.")
        args.update(lyrics=lyrics, bpm=number(body.get("bpm", 120), "Tempo", 10, 300, integer=True))
    if mode.startswith("voice_"):
        args["voice"] = audio_path(body.get("voice"))
    if mode == "voice_qwen":
        transcript = body.get("reference_text", "")
        if not isinstance(transcript, str) or len(transcript) > 8000:
            raise ValueError("Reference transcript must be text, up to 8,000 characters.")
        language = body.get("language", "English")
        if language not in QWEN_LANGUAGES:
            raise ValueError("Choose a supported speech language.")
        args.update(reference_text=transcript.strip(), language=language)
    if mode == "voice_clone":
        args.update({key: number(body.get(key, default), label, low, high)
                     for key, (label, low, high, default) in CHATTERBOX_DIALS.items()})
    if mode == "voice_convert":
        args["source"] = audio_path(body.get("source"))
        args["start"] = number(body.get("start", 0), "Trim start", 0, 3600)
        args["end"] = number(body.get("end", 27), "Trim end", 0.1, 3600)
        if args["end"] <= args["start"] or args["end"] - args["start"] > 120:
            raise ValueError("Select a source segment between 0.1 and 120 seconds long.")
        text = f"Voice conversion · {PurePosixPath(args['source']).name}"
    return mode, text, args


def _basename(path):
    return str(path).replace("\\", "/").rsplit("/", 1)[-1]


def audio_capabilities(names, inventory, voice_files):
    """Use live loader choices; never advertise a guessed model filename."""
    checkpoints = inventory.get("checkpoints", [])
    encoders = inventory.get("encoders", [])
    result = []
    for mode, spec in AUDIO_MODES.items():
        missing = [n for n in spec["nodes"] if n not in (names or ())]
        models, encoder = [], None
        if mode == "ace_step":
            models = [p for p in checkpoints if _basename(p) == ACE_CHECKPOINT]
            if not models:
                missing.append(ACE_CHECKPOINT)
        elif mode in ("stable_audio", "sound_effect"):
            supported = [p for p in STABLE_CHECKPOINTS if
                         ("small_music" not in p if mode == "sound_effect" else "small_sfx" not in p)]
            models = [p for wanted in supported for p in checkpoints if _basename(p) == wanted]
            encoder = next((p for p in encoders if _basename(p) == STABLE_ENCODER), None)
            if not models:
                missing.append(STABLE_CHECKPOINTS[0])
            if not encoder:
                missing.append(STABLE_ENCODER)
        elif mode == "voice_qwen":
            missing.extend(name for name in QWEN_FILES if name not in inventory.get("qwen_files", ()))
        else:
            directory, files = VOICE_FILES[mode]
            missing.extend(f"chatterbox/{directory}/{name}" for name in files
                           if f"{directory}/{name}" not in voice_files)
        result.append({"id": mode, "label": spec["label"], "engine": spec["engine"],
                       "available": names is not None and not missing,
                       "missing": missing, "models": models, "encoder": encoder})
    return result


def _node(kind, **inputs):
    return {"class_type": kind, "inputs": inputs}


def _result(graph, mode, scene, seed, **info):
    return graph, scene, {"recipe": AUDIO_MODES[mode]["engine"], "media": "audio",
                          "seed": seed, **info}


def build_ace_step(scene, seed, checkpoint=ACE_CHECKPOINT, seconds=30, lyrics="", bpm=120):
    graph = {
        "1": _node("CheckpointLoaderSimple", ckpt_name=checkpoint),
        "2": _node("TextEncodeAceStepAudio1.5", clip=["1", 1], tags=scene,
                   lyrics=lyrics or "[Instrumental]", seed=seed, bpm=bpm, duration=seconds,
                   timesignature="4", language="en", keyscale="C major", generate_audio_codes=True,
                   cfg_scale=2.0, temperature=0.85, top_p=0.9, top_k=0, min_p=0.0),
        "3": _node("ConditioningZeroOut", conditioning=["2", 0]),
        "4": _node("ModelSamplingAuraFlow", model=["1", 0], shift=3.0),
        "5": _node("EmptyAceStep1.5LatentAudio", seconds=seconds, batch_size=1),
        "6": _node("KSampler", model=["4", 0], positive=["2", 0], negative=["3", 0],
                   latent_image=["5", 0], seed=seed, steps=8, cfg=1.0, sampler_name="euler", scheduler="simple", denoise=1.0),
        "7": _node("VAEDecodeAudio", samples=["6", 0], vae=["1", 2]),
        "8": _node("SaveAudioMP3", audio=["7", 0], filename_prefix=f"pixal_dm/audio/song_{seed}", quality="V0"),
    }
    return _result(graph, "ace_step", scene, seed, model=checkpoint, seconds=seconds, bpm=bpm)


def build_stable_audio(scene, seed, checkpoint=STABLE_CHECKPOINTS[0], encoder=STABLE_ENCODER, seconds=30):
    steps, cfg = STABLE_SAMPLING.get(_basename(checkpoint), STABLE_DISTILLED)
    graph = {
        "1": _node("CheckpointLoaderSimple", ckpt_name=checkpoint),
        "2": _node("CLIPLoader", clip_name=encoder, type="stable_audio", device="default"),
        "3": _node("CLIPTextEncode", clip=["2", 0], text=scene),
        "4": _node("CLIPTextEncode", clip=["2", 0], text=""),
        "5": _node("EmptyLatentAudio", seconds=seconds, batch_size=1),
        "6": _node("KSampler", model=["1", 0], positive=["3", 0], negative=["4", 0],
                   latent_image=["5", 0], seed=seed, steps=steps, cfg=cfg, sampler_name="lcm", scheduler="simple",
                   denoise=1.0),
        "7": _node("VAEDecodeAudio", samples=["6", 0], vae=["1", 2]),
        "8": _node("SaveAudioMP3", audio=["7", 0], filename_prefix=f"pixal_dm/audio/instrumental_{seed}", quality="V0"),
    }
    return _result(graph, "stable_audio", scene, seed, model=checkpoint, seconds=seconds)


def build_voice_clone(scene, seed, voice, exaggeration=CHATTERBOX_DIALS["exaggeration"][3],
                      cfg_weight=CHATTERBOX_DIALS["cfg_weight"][3], temperature=CHATTERBOX_DIALS["temperature"][3]):
    dials = {"exaggeration": exaggeration, "cfg_weight": cfg_weight, "temperature": temperature}
    graph = {
        "1": _node("LoadAudio", audio=voice),
        "2": _node("FL_ChatterboxTTS", text=scene, audio_prompt=["1", 0], seed=seed,
                   **dials, use_cpu=False, keep_model_loaded=False),
        "3": _node("SaveAudioMP3", audio=["2", 0], filename_prefix=f"pixal_dm/audio/voice_{seed}", quality="V0"),
    }
    return _result(graph, "voice_clone", scene, seed, voice=voice, **dials)


def build_voice_qwen(scene, seed, voice, reference_text="", language="English"):
    graph = {
        "1": _node("LoadAudio", audio=voice),
        "2": _node("Qwen3TTSEngineNode", model_variant="TTS - Base 1.7B (Voice Clone)",
                   device="auto", voice_preset="None (Zero-shot / Custom)", language=language,
                   instruct="", top_k=50, top_p=1.0, temperature=0.9, repetition_penalty=1.05,
                   max_new_tokens=2048, dtype="bfloat16", attn_implementation="sdpa",
                   x_vector_only_mode=False, use_torch_compile=False, use_cuda_graphs=False,
                   asr_use_forced_aligner=False, runtime_mode="⚠️ Dedicated Runtime"),
        "4": _node("CharacterVoicesNode", voice_name="none", reference_text=reference_text,
                   trim_start=0.0, trim_end=0.0, customized=False, opt_audio_input=["1", 0]),
        "5": _node("UnifiedTTSTextNode", TTS_engine=["2", 0], text=scene, narrator_voice="none",
                   seed=seed, opt_narrator=["4", 0], enable_chunking=True, max_chars_per_chunk=400,
                   chunk_combination_method="auto", silence_between_chunks_ms=100, enable_audio_cache=True),
        "6": _node("SaveAudioMP3", audio=["5", 0], filename_prefix=f"pixal_dm/audio/qwen_voice_{seed}", quality="V0"),
    }
    if not reference_text:
        graph["3"] = _node("UnifiedASRTranscribeNode", engine=["2", 0], audio=["1", 0],
                           language="Auto", task="transcribe", timestamps="none", enable_asr_cache=True)
        graph["4"]["inputs"]["reference_text"] = ["3", 0]
    return _result(graph, "voice_qwen", scene, seed, voice=voice, language=language)


def build_sound_effect(scene, seed, checkpoint=STABLE_CHECKPOINTS[0], encoder=STABLE_ENCODER, seconds=5):
    graph, full, info = build_stable_audio(scene, seed, checkpoint, encoder, seconds)
    graph["8"]["inputs"]["filename_prefix"] = f"pixal_dm/audio/sfx_{seed}"
    return graph, full, {**info, "recipe": "Stable Audio 3 · SFX"}


def build_voice_convert(scene, seed, voice, source, start=0, end=27):
    graph = {
        "1": _node("LoadAudio", audio=source),
        "2": _node("LoadAudio", audio=voice),
        "3": _node("TrimAudioDuration", audio=["1", 0], start_index=start, duration=end - start),
        "4": _node("FL_ChatterboxVC", input_audio=["3", 0], target_voice=["2", 0], seed=seed,
                   use_cpu=False, keep_model_loaded=False),
        "5": _node("SaveAudioMP3", audio=["4", 0], filename_prefix=f"pixal_dm/audio/conversion_{seed}", quality="V0"),
    }
    return _result(graph, "voice_convert", scene, seed, voice=voice, source=source)


AUDIO_BUILDERS = {"ace_step": build_ace_step, "stable_audio": build_stable_audio,
                  "voice_qwen": build_voice_qwen,
                  "voice_clone": build_voice_clone, "voice_convert": build_voice_convert,
                  "sound_effect": build_sound_effect}
