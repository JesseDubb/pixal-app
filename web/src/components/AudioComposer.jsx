import { useEffect, useRef, useState } from "react";
import { ArrowClockwise, Check, Microphone, MusicNotes, Plus, Waveform, SlidersHorizontal, UploadSimple } from "@phosphor-icons/react";
import { Btn } from "../lib/Btn.jsx";
import { AudioPlayer } from "../lib/AudioPlayer.jsx";
import { Picker } from "../lib/Picker.jsx";
import { NumberField } from "../lib/NumberField.jsx";
import { PickerPill, ReferenceAttachment } from "../lib/CreationControls.jsx";
import { CREATION_MOTION_CSS } from "../lib/creation-motion.js";
import { FONT, ICON } from "../lib/design-tokens.js";
import { REFERENCE_FILE_ACCEPT, referenceFileProblem } from "../lib/reference-files.js";
import { AUDIO_DEFAULTS, AUDIO_LANGUAGES, SOUND_MODELS, soundModel } from "../lib/audio-draft.js";
import { audioOptions, audioUrl, uploadAudio } from "../transport.js";

const stack = { display: "grid", gap: 16, minWidth: 0 };
const field = { display: "grid", gap: 8, minWidth: 0, fontSize: 13, color: "var(--textSec)" };
const textStyle = { width: "100%", minHeight: 104, resize: "vertical", padding: 12, boxSizing: "border-box",
  fontFamily: FONT, fontSize: 14, lineHeight: 1.5, background: "var(--bg2)", color: "var(--text)",
  border: "1px solid var(--border)", borderRadius: 12 };

export function useAudioComposer(comfy) {
  const [draft, setDraft] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("pixal-sound-draft") || "null");
      const legacy = JSON.parse(localStorage.getItem("pixal-audio-draft") || "{}");
      const next = { ...AUDIO_DEFAULTS, ...(saved || { voice: legacy.voice || "", source: legacy.source || "" }) };
      return { ...next, mode: soundModel(next.mode).id };
    } catch { return { ...AUDIO_DEFAULTS }; }
  });
  const [options, setOptions] = useState(null), [error, setError] = useState("");
  const [uploading, setUploading] = useState(""), [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false), refreshId = useRef(0);
  const refresh = async (force = false) => {
    const id = ++refreshId.current;
    setRefreshing(true);
    try { const next = await audioOptions(force); if (id === refreshId.current) { setOptions(next); setError(""); } }
    catch (e) { if (id === refreshId.current) setError(e.message); }
    finally { if (id === refreshId.current) setRefreshing(false); }
  };
  useEffect(() => { refresh(); return () => { ++refreshId.current; }; }, [comfy]);
  useEffect(() => { try { localStorage.setItem("pixal-sound-draft", JSON.stringify(draft)); } catch {} }, [draft]);
  const change = (key, value) => {
    setDraft((old) => ({ ...old, [key]: value, ...(key === "voice" ? { reference_text: "" } : {}) }));
    setError("");
  };
  const select = (id) => {
    setDraft((old) => ({ ...old, mode: id, checkpoint: "",
      seconds: id === "sound_effect" ? 5 : Math.max(10, old.seconds) }));
    setError("");
  };
  const upload = async (key, file) => {
    if (!file) return;
    setUploading(key); setError("");
    try {
      const result = await uploadAudio(file); change(key, result.name);
      setOptions((old) => ({ ...old, inputs: [...new Set([...(old?.inputs || []), result.name])] }));
    } catch (e) { setError(e.message); }
    finally { setUploading(""); }
  };
  const reuse = async (entry) => {
    const response = await fetch("/api/history");
    if (!response.ok) throw new Error("Could not load the saved sound settings.");
    const full = (await response.json()).entries?.find((item) => item.id === (entry.id || entry.job_id));
    if (!full) throw new Error("The saved sound is no longer in history.");
    setDraft({ ...AUDIO_DEFAULTS, ...full.spec, mode: full.template, seed: full.seed });
    setError("");
    return full.template === "voice_convert" ? "" : full.scene || "";
  };
  return { draft, options, error, setError, busy, setBusy, uploading, refreshing, refresh, change, select, upload, reuse };
}

export function SoundModelChoices({ audio, selected, onSelect }) {
  return <div style={{ ...stack, gap: 24 }}>
    {["Voice", "Music", "SFX"].map((group) => <section key={group} aria-label={`${group} models`}>
      <h3 style={{ margin: "0 0 10px", fontSize: 13, fontWeight: 550, color: "var(--textSec)" }}>{group}</h3>
      <div style={{ ...stack, gap: 6 }}>{SOUND_MODELS.filter((m) => m.group === group).map((model) => {
        const capability = audio.options?.modes?.find((m) => m.id === model.id);
        return <button key={model.id} type="button" aria-pressed={selected === model.id} onClick={() => onSelect(model.id)}
          style={{ display: "flex", gap: 12, alignItems: "center", textAlign: "left", padding: "14px 16px", cursor: "pointer",
            color: "var(--text)", fontFamily: FONT, background: selected === model.id ? "var(--bg3)" : "var(--bg2)",
            border: "1px solid " + (selected === model.id ? "var(--borderHov)" : "var(--border)"), borderRadius: 14 }}>
          {group === "Voice" ? <Microphone size={ICON.feature} style={{ flexShrink: 0 }} weight="duotone" /> : group === "Music" ? <MusicNotes size={ICON.feature} style={{ flexShrink: 0 }} weight="duotone" /> : <Waveform size={ICON.feature} style={{ flexShrink: 0 }} weight="duotone" />}
          <span style={{ flex: 1 }}><span style={{ display: "block", fontSize: 15 }}>{model.label}</span>
            <span style={{ display: "block", marginTop: 4, fontSize: 12, color: "var(--textTer)" }}>{model.detail}</span></span>
          <span style={{ fontSize: 11, color: "var(--textTer)" }}>{!audio.options ? "Checking…" : capability?.available ? "Installed" : "Setup needed"}</span>
          {selected === model.id && <Check size={ICON.control} />}
        </button>;
      })}</div>
    </section>)}
    <Btn variant="link" icon={<ArrowClockwise size={ICON.control} />} disabled={audio.refreshing} onClick={() => audio.refresh(true)}>
      {audio.refreshing ? "Checking models…" : "Refresh models"}
    </Btn>
    {audio.error && <div role="alert" style={{ color: "var(--error)", fontSize: 13 }}>{audio.error}</div>}
  </div>;
}

export function AudioFileField({ audio, name, label, onFileProblem, onDismiss }) {
  const voiceMode = audio.draft.mode.startsWith("voice_");
  const input = useRef(null), value = voiceMode ? audio.draft[name] : "";
  const addFile = (file) => {
    if (!file) return;
    const problem = referenceFileProblem(file, { media: "sound", audioMode: audio.draft.mode, model: soundModel(audio.draft.mode).label });
    if (problem) { onDismiss?.(); onFileProblem?.(problem); return; }
    audio.upload(name, file);
  };
  return <div style={stack}>
    {voiceMode && <div style={field}><span>{label}</span>
      <Picker label={label} value={value} onChange={(value) => audio.change(name, value)} placeholder="Choose uploaded audio"
        options={(audio.options?.inputs || []).map((name) => ({ id: name, label: name.split("/").pop() }))} />
    </div>}
    <Btn icon={<UploadSimple size={ICON.control} />} disabled={!!audio.uploading} onClick={() => input.current?.click()}>
      {audio.uploading === name ? "Uploading…" : "Add file"}
    </Btn>
    <input ref={input} type="file" accept={REFERENCE_FILE_ACCEPT} aria-label={`Upload ${label.toLowerCase()}`}
      style={{ display: "none" }} disabled={!!audio.uploading} onChange={(e) => { addFile(e.target.files?.[0]); e.target.value = ""; }} />
    {value && <><AudioPlayer src={audioUrl({ filename: value, type: "input" })} label={`Preview ${label.toLowerCase()}`} />
      <Btn variant="link" onClick={() => audio.change(name, "")}>Remove recording</Btn></>}
    {voiceMode && <p style={{ margin: 0, fontSize: 12, color: "var(--textTer)", lineHeight: 1.5 }}>
      {name === "voice" ? "Use a clear recording of one speaker." : "Choose the recording you want to re-voice."}
    </p>}
  </div>;
}

const attachedAudio = (draft) => !draft.mode.startsWith("voice_") ? []
  : [{ key: "voice", label: "Reference voice", Icon: Microphone },
      ...(draft.mode === "voice_convert" ? [{ key: "source", label: "Source recording", Icon: Waveform }] : [])]
    .filter(({ key }) => !!draft[key]);

export function AudioAttachments({ audio }) {
  const attached = attachedAudio(audio.draft);
  if (!attached.length) return null;
  return <div className="px-reference-attachments" role="list" aria-label="Attached audio">
    <style>{CREATION_MOTION_CSS}</style>
    {attached.map(({ key, label, Icon }) => <ReferenceAttachment key={key} label={label} Icon={Icon}
      filename={audio.draft[key].split(/[\\/]/).pop()} onRemove={() => audio.change(key, "")} />)}
  </div>;
}

export function AudioSources({ audio, onFileProblem }) {
  return <PickerPill iconOnly leading={<Plus weight="bold" />} width={380} title="Add file" referenceCount={attachedAudio(audio.draft).length}>
    {({ close }) => <div style={stack}>
      <AudioFileField audio={audio} name="voice" label="Reference voice" onFileProblem={onFileProblem} onDismiss={close} />
      {audio.draft.mode === "voice_convert" && <AudioFileField audio={audio} name="source" label="Source recording" onFileProblem={onFileProblem} onDismiss={close} />}
    </div>}
  </PickerPill>;
}

export function AudioSettingsFields({ audio }) {
  const { draft, change } = audio;
  const voice = draft.mode.startsWith("voice_"), capability = audio.options?.modes?.find((m) => m.id === draft.mode);
  const numeric = (key, label, min, max, step = 1) => <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, fontSize: 13 }}>
    {label}<NumberField label={label} value={draft[key]} onCommit={(value) => change(key, value)} min={min} max={max} step={step} width={110} />
  </label>;
  return <div style={stack}>
    {draft.mode === "voice_qwen" && <>
      <div style={field}><span>Language</span><Picker label="Speech language" value={draft.language} onChange={(v) => change("language", v)}
        options={AUDIO_LANGUAGES.map((id) => ({ id, label: id }))} /></div>
      <label style={field}>Reference transcript · optional
        <textarea style={textStyle} value={draft.reference_text} maxLength={8000} onChange={(e) => change("reference_text", e.target.value)}
          placeholder="The exact words spoken in your reference recording. Leave blank to transcribe automatically." />
      </label>
    </>}
    {draft.mode === "voice_clone" && <>{numeric("exaggeration", "Exaggeration", 0.25, 2, 0.05)}
      {numeric("cfg_weight", "CFG weight", 0.2, 1, 0.05)}{numeric("temperature", "Temperature", 0.05, 5, 0.05)}</>}
    {!voice && numeric("seconds", "Duration (seconds)", draft.mode === "ace_step" ? 10 : 1, 300)}
    {draft.mode === "ace_step" && <>{numeric("bpm", "Tempo (BPM)", 10, 300)}
      <label style={field}>Lyrics · optional<textarea style={{ ...textStyle, minHeight: 160 }} value={draft.lyrics} maxLength={12000}
        onChange={(e) => change("lyrics", e.target.value)} placeholder={"[Verse]\nWrite lyrics, or leave empty for an instrumental."} /></label></>}
    {draft.mode === "voice_convert" && <>{numeric("start", "Trim start (seconds)", 0, 3600, 0.1)}{numeric("end", "Trim end (seconds)", 0.1, 3600, 0.1)}</>}
    {capability?.models?.length > 1 && <div style={field}>Model size<Picker label="Sound model size" value={capability.models.includes(draft.checkpoint) ? draft.checkpoint : capability.models[0]}
      onChange={(v) => change("checkpoint", v)} options={capability.models.map((id) => ({ id, label: id.split(/[\\/]/).pop().replace(".safetensors", "").replaceAll("_", " ") }))} /></div>}
    {numeric("seed", "Seed (0 = random)", 0, 4294967295)}
  </div>;
}

export function AudioSettings({ audio }) {
  const { draft } = audio;
  const label = draft.mode === "voice_qwen" ? draft.language : draft.mode === "voice_convert" ? `${draft.start}–${draft.end}s`
    : draft.mode === "voice_clone" ? "Settings" : `${draft.seconds}s${draft.mode === "ace_step" ? ` · ${draft.bpm} BPM` : ""}`;
  return <PickerPill leading={<SlidersHorizontal />} label={label} title="Sound settings" width={380}>
    {() => <AudioSettingsFields audio={audio} />}
  </PickerPill>;
}
