import { useEffect, useRef, useState } from "react";
import { ArrowCounterClockwise, Check, DownloadSimple, MagnifyingGlass,
  Plus, SlidersHorizontal, Sparkle, UploadSimple, UserCircle } from "@phosphor-icons/react";
import { Btn } from "../lib/Btn.jsx";
import { Picker } from "../lib/Picker.jsx";
import { PickerPill, ReferenceAttachment } from "../lib/CreationControls.jsx";
import { Disclosure } from "../lib/Disclosure.jsx";
import { HEIGHT, ICON } from "../lib/design-tokens.js";
import { NumberField } from "../lib/NumberField.jsx";
import { Switch } from "../lib/Switch.jsx";
import { SegmentedControl } from "../lib/SegmentedControl.jsx";
import { InfoTip } from "./InfoTip.jsx";
import { MiniMaxMark, LightricksMark } from "../lib/BrandMarks.jsx";
import { inputImages, inputImgUrl, thumbUrl, upload, videoBrief, subscribe } from "../transport.js";
import { REFERENCE_FILE_ACCEPT, referenceFileProblem } from "../lib/reference-files.js";
import { VIDEO_DRAFT_KEY, readVideoSettings, selectedVideoModel, videoProfile, updateVideoSettings,
  videoModels, videoVariant, videoCanUpscale, videoResolutions, videoRequest, videoShotCount, videoIsScript,
  videoBuildLabel, videoModelLabel, videoFrameTarget, videoSpeeds, resolveVideoMode, videoKey } from "../lib/video-draft.js";

const shortName = (name = "") => name.replaceAll("\\", "/").split("/").pop().replace(/\.(safetensors|gguf)$/i, "");
const characterThumb = (c) => "/api/characters/" + encodeURIComponent(c.id) + "/ref-thumb?v=" + (c.ref_rev || 0);
const localPreferences = () => { try { return window.localStorage; } catch { return null; } };
export const generationSource = (entry) => {
  const im = entry?.images?.find((i) => (i.media || "image") === "image");
  if (!im) return null;
  return { kind: "generation", id: entry.id || entry.job_id, label: entry.scene || "Starting frame", thumbnail: thumbUrl(im) };
};

export function useVideoComposer(options) {
  const [settings, setSettings] = useState(() => readVideoSettings(localPreferences()));
  const [source, setSource] = useState(null), [endSource, setEndSource] = useState(null);
  const [drafting, setDrafting] = useState(false), [error, setError] = useState("");
  const draftRun = useRef(0);
  const draftRequest = useRef(0);
  useEffect(() => {
    const refresh = (previous) => {
      if (previous?.kind !== "character") return previous;
      const character = options?.characters?.find((c) => c.id === previous.id);
      if (!character?.has_ref) return null;
      const thumbnail = characterThumb(character);
      if (previous.thumbnail === thumbnail && previous.label === character.name) return previous;
      draftRun.current++;
      return { ...previous, thumbnail, label: character.name };
    };
    setSource(refresh); setEndSource(refresh);
  }, [options]);
  useEffect(() => () => { draftRequest.current++; draftRun.current++; }, []);
  const picked = selectedVideoModel(settings, options);
  const model = resolveVideoMode(picked, source, options);
  // A hybrid moving to reference mode can hold a first-frame-only speed
  // (the turbos); it runs the engine's default instead of refusing.
  const stored = videoProfile(settings, model);
  const speeds = videoSpeeds(model);
  const profile = speeds.length && !speeds.some((m) => m.id === stored.speed && m.available !== false)
    ? { ...stored, speed: (speeds.find((m) => m.id === model.engine.speed_default) || speeds[0]).id }
    : stored;
  useEffect(() => { try { localStorage.setItem(VIDEO_DRAFT_KEY, JSON.stringify(settings)); } catch {} }, [settings]);
  const patch = (values) => { draftRun.current++; setError(""); setSettings((s) => updateVideoSettings(s, model, values)); };
  const select = (next) => { setSettings((s) => ({ ...s, selected: next.key })); setError(""); draftRun.current++; };
  const reset = () => patch(videoProfile({}, model));
  const attach = (next, end = false) => { (end ? setEndSource : setSource)(next); setError(""); draftRun.current++; };
  const selectCharacter = (character) => {
    const refModel = videoModels(options).find((m) => m.available && m.engine.id === "h3" && videoVariant(m) === "ref2va");
    if (!character?.has_ref) { setError("This character needs a reference photo."); return false; }
    if (!refModel) { setError("Install an H3 reference build to direct a character in a new scene."); return false; }
    // A picked hybrid takes the character itself - attaching it is what moves
    // the build to reference mode. Only a first-frame-only build is swapped.
    if (!(picked?.hybrid && picked.available) &&
        (videoVariant(model) !== "ref2va" || model?.engine.id !== "h3" || !model.available)) select(refModel);
    attach({ kind: "character", id: character.id, label: character.name, thumbnail: characterThumb(character) });
    attach(null, true);
    return true;
  };
  const draftBrief = async (prompt, onResult, renderProfile = profile) => {
    const request = ++draftRequest.current, revision = draftRun.current;
    const current = () => request === draftRequest.current && revision === draftRun.current;
    setDrafting(true); setError("");
    try {
      const body = videoRequest({ model, profile: renderProfile, source, endSource, prompt });
      delete body.script; body.hint = prompt.trim() || null;
      const result = await videoBrief(body);
      if (!result?.ok) throw new Error(result?.error || "The direction could not be drafted.");
      if (current()) onResult(result.brief);
    } catch (e) { if (current()) setError(e.message); }
    finally { if (request === draftRequest.current) setDrafting(false); }
  };
  const cancelBrief = () => { draftRequest.current++; draftRun.current++; setDrafting(false); };
  return { settings, model, profile, source, endSource, patch, reset, select, attach, selectCharacter,
    drafting, draftBrief, cancelBrief, error, setError, revision: () => draftRun.current,
    invalidateBrief: () => { draftRun.current++; } };
}

export const VideoModelChoices = ({ options, selected, onSelect, refreshOptions }) => {
  const [query, setQuery] = useState("");
  const models = videoModels(options);
  const groups = (options?.video_engines || []).map((engine) => ({ engine,
    models: models.filter((m) => m.engine.id === engine.id &&
      (m.label + " " + engine.label + " " + m.id + " " + (m.checkpoint || "")).toLowerCase().includes(query.toLowerCase())),
  })).filter((g) => g.models.length);
  return <>
    <label style={{ display: "flex", alignItems: "center", gap: 8, padding: "0 12px", height: 34,
      border: "1px solid var(--border)", borderRadius: 10, color: "var(--textTer)", background: "var(--surfaceInset)" }}>
      <MagnifyingGlass size={14} /><input value={query} onChange={(e) => setQuery(e.target.value)}
        aria-label="Search video models" placeholder="Search" className="px-input"
        style={{ width: "100%", background: "none", border: "none", color: "var(--text)", outline: "none", font: "inherit", fontSize: 12 }} />
    </label>
    {groups.map(({ engine, models: rows }) => <section key={engine.id}>
      <div className="px-model-family">{engine.label}</div>
      {(engine.id === "h3" ? [
        // One row per hybrid build: its key is the build's, and the attachment
        // picks the mode (resolveVideoMode).
        { id: "hybrid", label: "HYBRID · First frame or character", rows: rows
          .filter((m) => m.hybrid && videoVariant(m) === "ref2va")
          .map((m) => ({ ...m, key: videoKey(engine.id, m.build_id) })) },
        { id: "fl2va", label: "FL2VA · First / last frame", rows: rows.filter((m) => !m.hybrid && videoVariant(m) === "fl2va") },
        { id: "ref2va", label: "REF2VA · Character reference", rows: rows.filter((m) => !m.hybrid && videoVariant(m) === "ref2va") },
      ] : [{ id: engine.id, rows }]).filter((g) => g.rows.length).map((group) => <div key={group.id} className="px-video-model-group">
      {group.label && <div className="px-video-model-group-title">{group.label}<span>{group.rows.length} builds</span></div>}
      <div style={{ display: "grid", gap: 8 }}>{group.rows.map((m) => {
        const ref = videoVariant(m) === "ref2va" && engine.id === "h3" && !m.hybrid;
        return <button type="button" key={m.key} className="px-video-model" aria-pressed={selected?.key === m.key}
          data-video-model={m.key} disabled={!m.available} onClick={() => onSelect(m)}
          title={!m.available ? (engine.missing || []).join(", ") : (m.checkpoint || m.id) + "\n" + m.description}>
          <span className="px-video-model-mark">{engine.id === "h3" ? <MiniMaxMark size={23} /> : <LightricksMark size={23} />}</span>
          <span className="px-video-model-copy"><span className="px-video-model-title">{videoBuildLabel(m)}</span>
            <span className="px-video-model-detail">{m.checkpoint ? shortName(m.checkpoint) : ref ? "Carry a character into a new scene" : "Bring a starting frame to life"}</span>
            <span className="px-video-model-tags">{m.hybrid && <span>Character reference</span>}
              <span>{ref ? "Character reference" : "First frame"}</span>
              {engine.id === "h3" && !ref && <span>End frame</span>}<span>Audio</span>
              {!m.available && <span>Not installed</span>}</span>
          </span>
          {selected?.key === m.key && <Check size={18} style={{ color: "var(--accent)", flexShrink: 0 }} />}
        </button>;
      })}</div></div>)}
      {engine.vram_note && <div className="px-creation-sub" style={{ margin: "10px 4px 0" }}>{engine.vram_note}</div>}
      {engine.quant_hint && <LighterVideoBuilds engine={engine} refreshOptions={refreshOptions} />}
    </section>)}
    {!groups.length && <p className="px-creation-sub">{models.length ? "No matching video models." : "Video models will appear after the model scan."}</p>}
  </>;
};

// Uses the existing curated download path; a file is fetched only by its
// explicit Download action. Installation never changes the selected draft.
const LighterVideoBuilds = ({ engine, refreshOptions }) => {
  const [catalog, setCatalog] = useState(null), [progress, setProgress] = useState(null);
  const download = useRef(null);
  useEffect(() => subscribe((ev) => {
    if (ev.type !== "quant_fetch" || ev.filename !== download.current) return;
    setProgress(ev);
    if (ev.done && !ev.error) refreshOptions?.();
  }), [refreshOptions]);
  const find = async () => {
    setCatalog({ loading: true });
    try {
      const data = await (await fetch("/api/quant_alternatives?engine=" + encodeURIComponent(engine.id))).json();
      setCatalog(data.ok ? data : { error: data.error || "Could not find lighter builds." });
    } catch (e) { setCatalog({ error: e.message }); }
  };
  const install = async (file) => {
    download.current = file.filename;
    setProgress({ got: 0, total: file.size });
    try {
      const data = await (await fetch("/api/quant_fetch", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repo: file.repo, filename: file.filename, kind: file.kind }) })).json();
      if (!data.ok) throw new Error(data.error || "The download could not start.");
    } catch (e) { setProgress({ done: true, error: e.message }); }
  };
  return <div style={{ margin: "12px 4px 0" }}>
    <Btn variant="link" size="sm" disabled={catalog?.loading} icon={<DownloadSimple size={13} />} onClick={find}>
      {catalog?.loading ? "Finding builds…" : "Find a lighter build"}</Btn>
    {catalog?.error && <p role="status" className="px-creation-sub">{catalog.error}</p>}
    {catalog?.files?.map((f) => <div key={f.repo + "/" + f.filename} style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 12 }}>
      <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 11, overflowWrap: "anywhere", color: "var(--textSec)" }}>{shortName(f.filename)}</div>
        <div className="px-creation-sub">{f.blackwell_only ? "Blackwell GPUs only" : f.fits ? "Within estimated memory budget" : "Above estimated memory budget"}</div></div>
      <Btn size="sm" disabled={!!progress && !progress.done} icon={<DownloadSimple size={12} />}
        title={"Download " + f.filename} onClick={() => install(f)}>{(f.size / 1e9).toFixed(1)} GB</Btn>
    </div>)}
    {progress && <p role="status" className="px-creation-sub">{progress.error || (progress.done ? "Downloaded. Rescan models to pick up the new build."
      : `Downloading · ${(progress.got / 1e9).toFixed(1)} / ${progress.total ? (progress.total / 1e9).toFixed(1) : "?"} GB`)}</p>}
  </div>;
};

const Field = ({ label, tip, children }) => <div className="px-creation-field">
  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>{label}{tip && <InfoTip text={tip} />}</span>{children}
</div>;
const Group = ({ title, children, open, onToggle }) => <section className="px-creation-group" aria-label={title}>
  {onToggle ? <Disclosure open={open} onToggle={onToggle} caretSide="trailing"
    trigger={<span className="px-creation-group-title">{title}</span>}
    triggerStyle={{ color: "var(--text)", justifyContent: "space-between", minHeight: HEIGHT.rail }}>
    <div className="px-creation-group-content">{children}</div>
  </Disclosure> : <><h4 className="px-creation-group-title">{title}</h4>
    <div className="px-creation-group-content">{children}</div></>}
</section>;

const VideoCanvasSize = ({ video }) => {
  const { model, profile, source } = video;
  const [result, setResult] = useState(null);
  const query = new URLSearchParams({ resolution: profile.resolution });
  if (source?.kind === "generation") query.set("id", source.id);
  else if (source?.kind === "input") query.set("input", source.file);
  else if (source?.kind === "character") query.set("character", source.id);
  const url = model?.engine.id === "h3" && source ? "/api/h3/canvas?" + query : "";
  const key = url + (source?.thumbnail || "");
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    fetch(url, { signal: controller.signal })
      .then((r) => r.json())
      .then((data) => {
        if (!controller.signal.aborted) setResult({ key, ...data });
      }).catch(() => { if (!controller.signal.aborted) setResult({ key, ok: false }); });
    return () => controller.abort();
  }, [url, key]);
  if (!url) return null;
  const current = result?.key === key, ready = current && result.ok;
  const scale = profile.upscale ? 2 : 1;
  const size = ready ? `${(result.width * scale).toLocaleString()} × ${(result.height * scale).toLocaleString()}` : current ? "Unavailable" : "…";
  return <div className="px-creation-sub px-video-canvas" data-video-canvas aria-busy={!current}>
    Final size <span>{size}{ready ? " px" : ""}</span>
  </div>;
};

export const VideoSettings = ({ video }) => {
  const { model, profile: p, patch } = video;
  const [advanced, setAdvanced] = useState(false);
  if (!model) return null;
  const e = model.engine, resolutions = videoResolutions(model);
  const shots = videoShotCount(video.prompt || "", p, model);
  const scripted = videoIsScript(video.prompt || "", model);
  const currentRes = resolutions.find((r) => r.id === p.resolution);
  // The recipe, sampler and LoRAs are the rail's beside the chat (2026-09-16),
  // the same seat every image model keeps them in; this pill is the clip.
  const summary = [currentRes?.label || "Native", `${p.seconds * shots}s`, shots > 1 ? `${shots} shots` : "",
    p.upscale ? "2× finish" : ""].filter(Boolean).join(" · ");
  return <PickerPill leading={<SlidersHorizontal />} label={summary} title="Video settings" width={420}>
    {() => <div className="px-video-settings">
      <header className="px-video-settings-header"><h3>Video settings</h3>
        <div className="px-creation-sub">{e.label} · {videoModelLabel(model)} · Audio included</div></header>
      <Group title="Output">
        {resolutions.length > 0 && <Field label="Resolution" tip="Framing follows your reference. A larger canvas needs more memory and render time; Draft gives you a smaller starting point.">
          <Picker label="Video resolution" hug value={p.resolution} onChange={(v) => patch({ resolution: v })}
            options={resolutions.map((r) => ({ id: r.id, label: r.label, description: r.mp + " MP" }))} /></Field>}
        <Field label={shots > 1 ? "Duration per shot" : "Duration"}><Picker label="Video duration" hug value={String(p.seconds)} onChange={(v) => patch({ seconds: Number(v) })}
          options={(e.lengths || []).map((l) => ({ id: String(l.s), label: l.s + " seconds" }))} /></Field>
        {(e.shots_max || 1) > 1 && videoVariant(model) !== "ref2va" && <Field label="Shots" tip="Write shots separated by --- to send a script. Its sections set the shot count.">
          <NumberField label="Video shots" value={shots} disabled={scripted} min={1} max={e.shots_max} step={1} onCommit={(v) => patch({ shots: v })} /></Field>}
        {(p.upscale || (videoCanUpscale(model) && shots === 1)) && <Field label="2× upscale" tip={e.upscale_two_stage
          ? "Samples the first half of the steps at this canvas, doubles the latent with H3's own upscaler, and finishes the second half at twice the size. One schedule; the audio is sampled once."
          : "Doubles width and height, then refines the video in overlapping sections. The sampling recipe controls the first pass only."}><Switch on={p.upscale} label="Video 2x upscale" onChange={(v) => patch({ upscale: v })} /></Field>}
        {p.upscale && <div className="px-creation-sub px-video-workload">
          <strong>4× the pixels{currentRes?.max_pixels ? ` · up to ${(currentRes.max_pixels * 4 / 1e6).toFixed(1)} MP` : ""}.</strong>{" "}
          {e.upscale_two_stage ? "Half the steps run at twice the size. About twice the render time"
            : e.upscale_refine_steps ? `${e.upscale_refine_steps} refinement steps per section. Much slower, even with Turbo` : "A separate refinement pass. Much slower, even with Turbo"}.
        </div>}
        <VideoCanvasSize video={video} />
      </Group>
      <Group title="Advanced controls" open={advanced} onToggle={() => setAdvanced(!advanced)}>
        <div className="px-video-seed-controls">
          <Field label="Seed"><input aria-label="Video seed" inputMode="numeric" value={p.seed} placeholder="Random"
            disabled={!!video.heldSeed} title={video.heldSeed ? "Unfreeze the seed lock in the composer to change this seed" : "Leave empty for a random seed"}
            onChange={(ev) => patch({ seed: ev.target.value })} className="px-input"
            style={{ width: 150, height: 26, borderRadius: 13, border: "1px solid var(--border)", background: "var(--bg3)", color: "var(--text)", padding: "0 10px", fontSize: "var(--control-font-size)" }} /></Field>
          {e.sparse && <Field label="Sparse attention"><Switch on={p.sparse} label="Video sparse attention" onChange={(v) => patch({ sparse: v })} /></Field>}
        </div>
        <Btn variant="link" size="sm" icon={<ArrowCounterClockwise size={13} />} className="px-video-reset"
          title="Restore this model's initial render settings" onClick={video.reset}>Reset model settings</Btn>
      </Group>
    </div>}
  </PickerPill>;
};

export const VideoSources = ({ video, history, options, refreshOptions, onNewCharacter, onFileProblem }) => {
  const [tab, setTab] = useState("creations"), [target, setTarget] = useState("start");
  const [busy, setBusy] = useState(false), [query, setQuery] = useState("");
  const [limit, setLimit] = useState(36);
  const fileRef = useRef(null), uploadTarget = useRef("start"), closePicker = useRef(null);
  useEffect(() => setLimit(36), [query, tab]);
  const refMode = video.model?.engine.id === "h3" && videoVariant(video.model) === "ref2va";
  const endAllowed = video.model?.engine.id === "h3" && !refMode;
  const uploadImage = async (file) => {
    if (!file) return;
    const problem = referenceFileProblem(file, { media: "video", model: videoModelLabel(video.model) });
    if (problem) { closePicker.current?.(); onFileProblem?.(problem); return; }
    setBusy(true); video.setError("");
    const isEnd = uploadTarget.current === "end", revision = video.revision();
    try { const result = await upload(file); await refreshOptions?.();
      if (revision !== video.revision()) return;
      video.attach({ kind: "input", file: result.name, label: file.name, thumbnail: inputImgUrl({ name: result.name }) }, isEnd);
      closePicker.current?.();
    } catch (e) { if (revision === video.revision()) video.setError(e.message || "The image could not be uploaded."); }
    finally { setBusy(false); }
  };
  const creations = (history || []).map(generationSource).filter(Boolean);
  const inputs = inputImages(options).map((im) => ({ kind: "input", file: im.name, label: shortName(im.name), thumbnail: inputImgUrl(im) }));
  const choices = (tab === "uploads" ? inputs : creations).filter((s) => s.label.toLowerCase().includes(query.toLowerCase()));
  return <>
    <PickerPill iconOnly leading={<Plus weight="bold" />} title="Add file" width={430}
      referenceCount={Number(!!video.source) + Number(!!video.endSource)}
      onOpen={() => setTarget(videoFrameTarget(video.model, video.source, video.endSource))}>
      {({ close }) => <>
        <h3>{target === "end" ? "Ending frame" : refMode ? "Reference image" : "Starting frame"}</h3>
        <div className="px-creation-sub" style={{ marginBottom: 18 }}>{refMode ? "Carry a character or subject into your scene." : "Choose the image your video begins with."}</div>
        {video.error && <p role="status" className="px-creation-sub" style={{ color: "var(--error)" }}>{video.error}</p>}
        {endAllowed && <div style={{ marginBottom: 16 }}><SegmentedControl ariaLabel="Video frame role" value={target} onChange={(v) => { setTarget(v); if (tab === "characters") setTab("creations"); }}
          options={[{ v: "start", label: "Start frame" }, { v: "end", label: "End frame" }]} /></div>}
        <div style={{ display: "flex", gap: 8, marginBottom: 18 }}>
          <Btn icon={<UploadSimple size={14} />} disabled={busy} onClick={() => {
            uploadTarget.current = target; closePicker.current = close; fileRef.current?.click();
          }}>{busy ? "Uploading…" : "Add file"}</Btn>
          {target !== "end" && <Btn icon={<UserCircle size={14} />} onClick={() => setTab(tab === "characters" ? "creations" : "characters")}>Character</Btn>}
        </div>
        {tab === "characters" && target !== "end" ? <>
          <div className="px-video-source-grid">{(options?.characters || []).map((c) => <button type="button" className="px-video-source" key={c.id}
            disabled={!c.has_ref} onClick={() => { if (video.selectCharacter(c)) close(); }}>
            {c.has_ref ? <img src={characterThumb(c)} alt="" loading="lazy" />
              : <span style={{ display: "grid", placeItems: "center", aspectRatio: 1 }}><UserCircle size={28} /></span>}
            <span>{c.name}</span></button>)}</div>
          <Btn variant="link" icon={<Plus size={13} />} style={{ marginTop: 16 }} onClick={() => { close(); onNewCharacter?.(); }}>New character</Btn>
        </> : <>
          <div style={{ marginBottom: 12 }}><SegmentedControl ariaLabel="Video reference library" value={tab} onChange={setTab}
            options={[{ v: "creations", label: "Creations" }, { v: "uploads", label: "Uploads" }]} /></div>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" aria-label="Search video references" className="px-input"
            style={{ width: "100%", height: 34, marginBottom: 12, border: "1px solid var(--border)", borderRadius: 10, padding: "0 10px", background: "var(--bg2)", color: "var(--text)" }} />
          <div className="px-video-source-grid">{choices.slice(0, limit).map((s) => <button type="button" key={s.id || s.file} className="px-video-source"
            onClick={() => { video.attach(s, target === "end"); close(); }} title={s.label}><img src={s.thumbnail} alt="" loading="lazy" /><span>{s.label}</span></button>)}</div>
          {!choices.length && <p className="px-creation-sub">{query ? "No matching images." : "Upload an image or create a starting frame in Image mode."}</p>}
          {choices.length > limit && <Btn variant="link" style={{ marginTop: 16 }} onClick={() => setLimit((n) => n + 36)}>Show more</Btn>}
        </>}
      </>}
    </PickerPill>
    <input ref={fileRef} type="file" accept={REFERENCE_FILE_ACCEPT} style={{ display: "none" }} onChange={(e) => { uploadImage(e.target.files[0]); e.target.value = ""; }} />
  </>;
};

export const VideoAttachments = ({ video }) => {
  const refMode = videoVariant(video.model) === "ref2va" && video.model?.engine.id === "h3";
  return <div className="px-reference-attachments" role="list" aria-label="Attached video references">
    {[[video.source, false], [video.endSource, true]].filter(([s]) => s).map(([s, end]) =>
      <ReferenceAttachment key={end ? "end" : "source"} image={s.thumbnail} filename={s.label}
        label={end ? "End frame" : s.kind === "character" ? "Character" : refMode ? "Reference" : "Start frame"}
        onRemove={() => video.attach(null, end)} />)}
  </div>;
};
