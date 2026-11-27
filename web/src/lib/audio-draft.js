export const SOUND_MODELS = [
  { id: "voice_qwen", group: "Voice", label: "Qwen3-TTS", detail: "Clone a voice from a recording · 1.7B" },
  { id: "voice_clone", group: "Voice", label: "Chatterbox", detail: "Speak new words in a reference voice" },
  { id: "voice_convert", group: "Voice", label: "Chatterbox Voice Conversion", detail: "Re-voice an existing recording" },
  { id: "ace_step", group: "Music", label: "ACE-Step 1.5", detail: "Songs with lyrics or instrumentals" },
  { id: "stable_audio", group: "Music", label: "Stable Audio 3", detail: "Instrumental music and ambience" },
  { id: "sound_effect", group: "SFX", label: "Stable Audio 3", detail: "Sound effects and environments" },
];
export const AUDIO_DEFAULTS = { mode: "voice_qwen", lyrics: "", seconds: 30, bpm: 120,
  seed: 0, voice: "", source: "", start: 0, end: 27, checkpoint: "", reference_text: "", language: "English",
  exaggeration: 0.5, cfg_weight: 0.5, temperature: 0.8 };
export const AUDIO_LANGUAGES = ["Auto", "English", "Chinese", "Japanese", "Korean", "German", "French",
  "Russian", "Portuguese", "Spanish", "Italian"];
export const soundModel = (id) => SOUND_MODELS.find((m) => m.id === id) || SOUND_MODELS[0];
export const soundAction = (id) => id === "voice_convert" ? "Convert voice" : id.startsWith("voice_")
  ? "Generate speech" : id === "sound_effect" ? "Generate sound" : "Generate music";
export const soundPlaceholder = (id) => id === "voice_convert" ? "Choose a source recording and reference voice…"
  : id.startsWith("voice_") ? "Enter the words you want the voice to say…"
  : id === "sound_effect" ? "Describe the sound, action, and surroundings…" : "Describe the style, instruments, and mood…";
export function audioDraftProblem({ draft, options, uploading, busy }, text, heldSeed = 0) {
  if (uploading) return "Wait for the audio upload to finish.";
  if (busy) return "Queueing audio…";
  if (!options) return "Checking sound models…";
  if (!options.comfy) return "ComfyUI is offline.";
  if (!options.modes?.find((m) => m.id === draft.mode)?.available) return "This sound model needs setup.";
  if (draft.mode !== "voice_convert" && !text.trim()) return "Enter a sound prompt.";
  if (text.length > 8000) return "Keep the sound prompt under 8,000 characters.";
  if (draft.mode.startsWith("voice_") && !draft.voice) return "Choose a reference voice.";
  if (draft.mode === "voice_convert" && !draft.source) return "Choose a source recording.";
  if (draft.mode === "voice_convert" && (draft.end <= draft.start || draft.end - draft.start > 120))
    return "Choose a source segment between 0.1 and 120 seconds.";
  const seed = Number(heldSeed || draft.seed);
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) return "Sound seeds must be between 0 and 4,294,967,295. Clear the seed lock to use a new seed.";
  return "";
}
export function audioRequest(audio, text, heldSeed = 0) {
  const problem = audioDraftProblem(audio, text, heldSeed);
  if (problem) throw new Error(problem);
  const mode = audio.options.modes.find((m) => m.id === audio.draft.mode);
  return { ...audio.draft, text, seed: Number(heldSeed || audio.draft.seed),
    checkpoint: mode.models?.includes(audio.draft.checkpoint) ? audio.draft.checkpoint : mode.models?.[0] || "" };
}
