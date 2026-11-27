// ProductionsPanel.jsx - the Productions dock: what an installed add-on can
// make, one form for it, the run in progress and the runs before it. One
// scroll, no tabs and no nested boxes: the only container is the pitch box,
// which borrows the chat composer's shell (surfaceInset, hairline,
// RADIUS.composer) because a production starts the same way a render does -
// a sentence. Everything else is rows and text on the dock. Rules live in
// lib/productions.js; the server owns runs, licences and files.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowSquareOut, Browser, CaretRight, Check, File, FolderOpen, Ghost, ImageSquare,
  LockKey, MusicNotes, Play, Stop, UploadSimple, Warning, X,
} from "@phosphor-icons/react";
import { Btn } from "../lib/Btn.jsx";
import { Switch } from "../lib/Switch.jsx";
import { Picker } from "../lib/Picker.jsx";
import { SegmentedControl } from "../lib/SegmentedControl.jsx";
import { Disclosure } from "../lib/Disclosure.jsx";
import { FONT, HEIGHT, MOTION, RADIUS } from "../lib/design-tokens.js";
import {
  STATE_LABEL, initialFields, minutesLine, missingRequired, overallProgress, pitchField,
  runBody, runImages, runTitle, secretLine, selectControl, stageLine, unlockLabel, unlocked,
} from "../lib/productions.js";
import * as transport from "../transport.js";
import { SETTINGS_CSS } from "./SettingsWorkspace.jsx";
import { PRESETS_CSS } from "./PresetsPanel.jsx";

const POLL_MS = 1000;
const ADDONS_URL = "https://getpixal.com";

const typing = (el) => !!el?.closest?.("input, textarea, [contenteditable='true']");

const when = (ts) => {
  if (!ts) return "";
  const d = new Date(ts * 1000);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) + " · "
    + d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
};

const KIND_ICON = { audio: MusicNotes, page: Browser, folder: FolderOpen, image: ImageSquare };

// A run's files: pictures as a grid of themselves, everything else as a line
// of named links - an icon in an empty square is a box, not a preview.
const Files = ({ run }) => {
  const pictures = runImages(run);
  const others = (run.files || []).filter((file) => file.kind !== "image");
  if (!pictures.length && !others.length) return null;
  return (<>
    {pictures.length > 0 && (
      <div className="px-prod-files">
        {pictures.map((file) => (
          <a key={file.path} className="px-prod-file" href={transport.runFileUrl(run.run_id, file.path)}
            target="_blank" rel="noreferrer" title={file.label}>
            <img src={transport.runFileUrl(run.run_id, file.path)} alt={file.label || ""}
              loading="lazy" decoding="async" />
          </a>
        ))}
      </div>
    )}
    {others.length > 0 && (
      <div className="px-prod-links">
        {others.map((file) => {
          const Icon = KIND_ICON[file.kind] || File;
          return (
            <a key={file.path} className="px-prod-link" href={transport.runFileUrl(run.run_id, file.path)}
              target="_blank" rel="noreferrer"><Icon size={14} />{file.label || file.path}</a>
          );
        })}
      </div>
    )}
  </>);
};

const Gates = ({ gates }) => (gates?.length ? (
  <ul className="px-prod-gates">
    {gates.map((gate) => (
      <li key={gate.id} data-ok={gate.ok}>
        {gate.ok ? <Check size={12} weight="bold" /> : <Warning size={12} weight="bold" />}
        <span>{gate.message || gate.id}</span>
      </li>
    ))}
  </ul>
) : null);

// The run in progress, or the one that just ended. The bar is transform-only.
const RunNow = ({ run, busy, onStop, onOpen, onPreview, onDismiss }) => {
  const running = run.state === "running";
  const progress = overallProgress(run);
  return (
    <section className="px-prod-section" aria-live="polite">
      <div className="px-settings-group-heading">
        <span>{running ? "Making" : STATE_LABEL[run.state] || "Run"}</span>
        <span className="px-preset-mono">{Math.round(progress * 100)}%</span>
      </div>
      <div className="px-prod-run">
        <div className="px-prod-run-title">
          <span>{runTitle(run)}</span>
          <span>{run.production_label}</span>
        </div>
        <div className="px-prod-track" data-state={run.state}>
          <div className="px-prod-fill" style={{ transform: `scaleX(${progress})` }} />
        </div>
        <span className="px-prod-stage">{run.state === "done" ? "Finished" : stageLine(run)}
          {running && run.message ? ` · ${run.message}` : ""}</span>
        {run.error && <span className="px-prod-error">{run.error}</span>}
        <Gates gates={run.gates} />
        <Files run={run} />
        <div className="px-prod-actions">
          {running ? (
            <Btn variant="danger" disabled={busy} onClick={onStop}
              icon={<Stop size={14} weight="fill" />}>Stop</Btn>
          ) : (<>
            <Btn variant="link" onClick={onDismiss}>Dismiss</Btn>
            <Btn onClick={onOpen} icon={<FolderOpen size={14} />}>Show folder</Btn>
            {run.preview && <Btn variant="primary" onClick={onPreview}
              icon={<ArrowSquareOut size={14} weight="bold" />}>Open title screen</Btn>}
          </>)}
        </div>
      </div>
    </section>
  );
};

// The composer's attachment, for an image field: a button until a picture is
// chosen, then the picture, its label and a remove.
const ImageAttach = ({ field, value, onChange, onNote }) => {
  const [uploading, setUploading] = useState(false);
  if (value) {
    return (
      <span className="px-prod-attached">
        <img src={transport.inputImgUrl({ name: value })} alt="" />
        <span>{field.label}</span>
        <Btn size="sm" variant="link" iconOnly title={`Remove ${field.label.toLowerCase()}`}
          onClick={() => onChange("")} icon={<X size={12} />} />
      </span>
    );
  }
  return (
    <Btn size="sm" as="label" disabled={uploading} icon={<UploadSimple size={12} />}>
      {uploading ? "Uploading…" : field.label}
      <input type="file" accept="image/*" hidden disabled={uploading} onChange={async (e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;
        setUploading(true);
        try { onChange((await transport.upload(file)).name); }
        catch (err) { onNote({ ok: false, text: err.message }); }
        setUploading(false);
      }} />
    </Btn>
  );
};

// The pitch box: the production's first text area, with its one-line text
// fields above it and its image fields below, like a message and its
// attachments.
const PitchBox = ({ pitch, lines, images, values, set, onNote, pitchRef }) => (
  <div className="px-prod-box">
    {lines.map((field) => (
      <input key={field.id} className="px-prod-line" value={values[field.id] ?? ""} maxLength={4000}
        placeholder={field.placeholder || field.label} aria-label={field.label}
        onChange={(e) => set(field.id, e.target.value)} />
    ))}
    <textarea ref={pitchRef} className="px-prod-pitch" value={values[pitch.id] ?? ""} rows={3} maxLength={4000}
      placeholder={pitch.placeholder || pitch.label} aria-label={pitch.label}
      onChange={(e) => set(pitch.id, e.target.value)} />
    {images.length > 0 && (
      <div className="px-prod-box-foot">
        {images.map((field) => (
          <ImageAttach key={field.id} field={field} value={values[field.id]} onNote={onNote}
            onChange={(v) => set(field.id, v)} />
        ))}
      </div>
    )}
  </div>
);

// Every other field as a plain settings row on the dock.
const FieldRow = ({ field, value, onChange, onNote }) => {
  let control;
  if (field.type === "textarea") {
    return (
      <label className="px-prod-block">
        <span className="px-setting-name">{field.label}</span>
        <textarea className="px-preset-field px-prod-textarea" value={value ?? ""} rows={3}
          maxLength={4000} aria-label={field.label} onChange={(e) => onChange(e.target.value)} />
      </label>
    );
  }
  if (field.type === "text") {
    control = <input className="px-preset-field" value={value ?? ""} maxLength={4000}
      aria-label={field.label} onChange={(e) => onChange(e.target.value)} />;
  } else if (field.type === "number") {
    control = <input className="px-preset-field px-prod-number" type="number" value={value ?? ""}
      min={field.min} max={field.max} step={field.step ?? 1} aria-label={field.label}
      onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))} />;
  } else if (field.type === "toggle") {
    control = <Switch label={field.label} on={!!value} onChange={onChange} />;
  } else if (field.type === "select") {
    control = selectControl(field) === "segmented"
      ? <SegmentedControl variant="pill" ariaLabel={field.label} value={value}
          onChange={onChange} options={field.options.map((o) => ({ v: o, label: o[0].toUpperCase() + o.slice(1) }))} />
      : <Picker hug label={field.label} value={value} onChange={onChange}
          options={field.options.map((o) => ({ id: o, label: o }))} />;
  } else if (field.type === "image") {
    control = <ImageAttach field={field} value={value} onChange={onChange} onNote={onNote} />;
  }
  return (
    <div className="px-setting">
      <div className="px-setting-label">
        <span className="px-setting-name">{field.label}</span>
        {field.hint && <span className="px-setting-hint">{field.hint}</span>}
      </div>
      <div className="px-setting-rail">{control}</div>
    </div>
  );
};

// A secret field (an API key): typed once, saved on this PC, never shown
// again - only its last four characters, the way the licence key reads.
const SecretRow = ({ field, state, busy, onSave, onRemove }) => {
  const [value, setValue] = useState("");
  const [replacing, setReplacing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const editing = !state?.set || replacing;
  const save = async () => {
    if (!value.trim()) return;
    const r = await onSave(value.trim());
    if (r?.ok) { setValue(""); setReplacing(false); }
  };
  return (
    <div className="px-setting">
      <div className="px-setting-label">
        <span className="px-setting-name">{field.label}</span>
        <span className="px-setting-hint">{state?.set && !replacing ? secretLine(state)
          : field.hint || "Saved on this PC, reused for every run"}</span>
      </div>
      <div className="px-setting-rail">
        {editing ? (
          <span className="px-prod-inline">
            <input className="px-preset-field" type="password" value={value} aria-label={field.label}
              placeholder={field.label} autoComplete="new-password" spellCheck={false}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); save(); }
                if (e.key === "Escape" && replacing) { e.preventDefault(); setValue(""); setReplacing(false); }
              }} />
            {replacing && <Btn size="sm" variant="link" onClick={() => { setValue(""); setReplacing(false); }}>
              Cancel</Btn>}
            <Btn size="sm" disabled={busy || !value.trim()} onClick={save}>Save</Btn>
          </span>
        ) : (
          <span className="px-prod-inline">
            <Btn size="sm" disabled={busy} onClick={() => { setConfirming(false); setReplacing(true); }}>
              Replace</Btn>
            <Btn size="sm" variant="danger" disabled={busy}
              onClick={async () => {
                if (!confirming) { setConfirming(true); return; }
                await onRemove();
                setConfirming(false);
              }}>{confirming ? "Confirm remove" : "Remove"}</Btn>
          </span>
        )}
      </div>
    </div>
  );
};

// Locked: the one button is Unlock. A key someone already has is behind a
// link, so an empty key field and a dead Activate never sit beside it.
const UnlockActions = ({ ext, onActivate, busy }) => {
  const [entering, setEntering] = useState(ext.licence?.state === "invalid");
  const [key, setKey] = useState("");
  const keyRef = useRef(null);
  // An empty key puts the cursor back in the field instead of greying the button.
  const submit = () => (key.trim() ? onActivate(key.trim()) : keyRef.current?.focus());
  if (entering) {
    return (
      <div className="px-prod-actions px-prod-key">
        <input ref={keyRef} className="px-preset-field" value={key} placeholder="Licence key"
          aria-label="Licence key" autoFocus autoComplete="off" spellCheck={false}
          onChange={(e) => setKey(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); submit(); }
            if (e.key === "Escape") { e.preventDefault(); setEntering(false); }
          }} />
        <Btn variant="link" onClick={() => setEntering(false)}>Cancel</Btn>
        <Btn variant="primary" size="lg" disabled={busy} onClick={submit}>Activate</Btn>
      </div>
    );
  }
  return (
    <div className="px-prod-actions">
      <span className="px-prod-why">{ext.licence?.state === "invalid"
        ? ext.licence.message || "This key no longer works"
        : `One key unlocks everything in ${ext.name}`}</span>
      <Btn variant="link" onClick={() => setEntering(true)}>I have a key</Btn>
      {ext.licence?.buy_url && <Btn variant="primary" size="lg" as="a" href={ext.licence.buy_url}
        target="_blank" rel="noreferrer" icon={<LockKey size={16} weight="bold" />}>
        {unlockLabel(ext.licence)}</Btn>}
    </div>
  );
};

// One production: what it makes, the pitch box, the other fields as rows,
// then Make (or Unlock).
const ProductionForm = ({ ext, production, running, busy, onRun, onActivate, onNote,
                          onSaveSecret, onRemoveSecret }) => {
  const [values, setValues] = useState(() => initialFields(production));
  const [target, setTarget] = useState(ext.targets?.[0]?.id || null);
  const [tried, setTried] = useState(false);
  const pitchRef = useRef(null);
  const set = (id, v) => setValues((current) => ({ ...current, [id]: v }));
  const missing = missingRequired(production, values, ext.secrets);
  const pitch = pitchField(production);
  // Make stays live: a missing field is named once someone presses it, and the
  // pitch box takes the cursor, rather than a greyed button that never says why.
  const make = () => {
    if (!missing) { onRun(runBody(production, values, target)); return; }
    setTried(true);
    if (missing === pitch?.label) pitchRef.current?.focus();
  };
  const free = unlocked(ext.licence);
  const boxed = (field) => pitch && (field === pitch || (field.type === "text" && !field.required)
    || field.type === "image");
  const lines = pitch ? production.fields.filter((f) => f.type === "text" && boxed(f)) : [];
  const images = pitch ? production.fields.filter((f) => f.type === "image") : [];
  const rows = production.fields.filter((f) => !boxed(f));
  const minutes = minutesLine(production);
  return (
    <div className="px-prod-form">
      {(production.description || minutes) && (
        <p className="px-prod-lede">{production.description}
          {minutes && <span>{production.description ? " · " : ""}{minutes} on your GPU</span>}</p>
      )}
      {pitch && <PitchBox pitch={pitch} lines={lines} images={images} values={values} set={set}
        onNote={onNote} pitchRef={pitchRef} />}
      {(rows.length > 0 || (production.targets && ext.targets?.length > 0)) && (
        <div className="px-set-rows">
          {rows.map((field) => (field.type === "secret" ? (
            <SecretRow key={field.id} field={field} state={ext.secrets?.[field.id]} busy={busy}
              onSave={(value) => onSaveSecret(field, value)} onRemove={() => onRemoveSecret(field)} />
          ) : (
            <FieldRow key={field.id} field={field} value={values[field.id]} onNote={onNote}
              onChange={(v) => set(field.id, v)} />
          )))}
          {production.targets && ext.targets?.length > 0 && (
            <div className="px-setting">
              <div className="px-setting-label"><span className="px-setting-name">Engine</span>
                <span className="px-setting-hint">The layout your files arrive in</span></div>
              <div className="px-setting-rail">
                {ext.targets.length <= 4 ? (
                  <SegmentedControl variant="pill" ariaLabel="Engine" value={target} onChange={setTarget}
                    options={ext.targets.map((t) => ({ v: t.id, label: t.label }))} />
                ) : (
                  <Picker hug label="Engine" value={target} onChange={setTarget}
                    options={ext.targets.map((t) => ({ id: t.id, label: t.label }))} />
                )}
              </div>
            </div>
          )}
        </div>
      )}
      {free ? (
        <div className="px-prod-actions">
          <span className="px-prod-why" data-warn={!running && tried && !!missing}>
            {running ? `${runTitle(running)} is being made. One production runs at a time.`
              : tried && missing ? `Fill in “${missing}” first` : ""}</span>
          {!running && <Btn variant="primary" size="lg" disabled={busy} onClick={make}
            icon={<Play size={16} weight="fill" />}>Make</Btn>}
        </div>
      ) : <UnlockActions ext={ext} busy={busy} onActivate={onActivate} />}
    </div>
  );
};

// The heading says only what the form below cannot: unlocked, or a key that
// stopped working. A locked add-on's price is on its Unlock button already.
const LicenceBadge = ({ licence }) => {
  if (licence?.state === "active") return <span className="px-preset-badge">Unlocked</span>;
  if (licence?.state !== "invalid") return null;
  return <span className="px-prod-locked"><LockKey size={12} />Key not valid</span>;
};

// One installed add-on: its name, a chooser when it makes more than one
// thing, and the chosen production's form.
const AddOn = ({ ext, ...props }) => {
  const [chosen, setChosen] = useState(ext.productions?.[0]?.id);
  if (ext.error) {
    return (
      <section className="px-prod-section">
        <div className="px-settings-group-heading"><span>{ext.name || ext.id}</span></div>
        <span className="px-prod-error" title={ext.error}>This add-on could not be read: {ext.error}</span>
      </section>
    );
  }
  const production = ext.productions.find((p) => p.id === chosen) || ext.productions[0];
  if (!production) return null;
  return (
    <section className="px-prod-section">
      <div className="px-settings-group-heading">
        <span>{ext.name}</span>
        <LicenceBadge licence={ext.licence} />
      </div>
      {ext.productions.length > 1 && (
        <SegmentedControl variant="pill" ariaLabel={`${ext.name} productions`} value={production.id}
          onChange={setChosen} options={ext.productions.map((p) => ({ v: p.id, label: p.label }))} />
      )}
      {ext.productions.length === 1 && <h3 className="px-prod-name">{production.label}</h3>}
      <ProductionForm key={production.id} ext={ext} production={production} {...props} />
    </section>
  );
};

const PastRun = ({ run, open, onToggle, onOpen, onPreview }) => (
  <div className="px-preset" data-open={open}>
    <div className="px-preset-row px-prod-past-row">
      <div className="px-preset-id">
        <span className="px-preset-name"><span>{runTitle(run)}</span>
          {run.state !== "done" && <span className="px-prod-state" data-state={run.state}>
            {STATE_LABEL[run.state]}</span>}</span>
        <span className="px-preset-sub">{[run.production_label, when(run.started)].filter(Boolean).join(" · ")}</span>
      </div>
      {run.preview && <Btn size="sm" onClick={onPreview} title="Open title screen"
        icon={<ArrowSquareOut size={12} weight="bold" />}>
        <span className="px-prod-open-label">Title screen</span></Btn>}
      <Btn size="sm" variant="link" iconOnly title={open ? "Hide files" : "Files"}
        aria-expanded={open} onClick={onToggle}
        icon={<CaretRight size={12} weight="bold" className="px-preset-caret" />} />
    </div>
    <Disclosure open={open}>
      <div className="px-prod-past">
        {run.error && <span className="px-prod-error">{run.error}</span>}
        <Files run={run} />
        {!run.files?.length && <span className="px-preset-sub">No files</span>}
        <div className="px-prod-actions px-prod-past-actions">
          <Btn size="sm" onClick={onOpen} icon={<FolderOpen size={12} />}>Show folder</Btn>
        </div>
      </div>
    </Disclosure>
  </div>
);

export const ProductionsPanel = ({ onClose, calm }) => {
  const [extensions, setExtensions] = useState(null);       // null while loading
  const [runs, setRuns] = useState([]);
  const [openRun, setOpenRun] = useState(null);
  const [current, setCurrent] = useState(null);             // the run card's run
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const polling = useRef(false);

  const load = useCallback(async () => {
    const [ext, past] = await Promise.all([transport.extensions(), transport.extensionRuns()]);
    if (ext?.ok) setExtensions(ext.extensions);
    else { setExtensions([]); setNote({ ok: false, text: ext?.error || "Could not read add-ons" }); }
    if (past?.ok) {
      setRuns(past.runs);
      const live = past.runs.find((r) => r.state === "running");
      if (live) setCurrent((c) => (c?.run_id === live.run_id ? c : live));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  // While a run is live, its status is read once a second; the end refreshes the list.
  const live = current?.state === "running" ? current.run_id : null;
  useEffect(() => {
    if (!live) return undefined;
    const timer = setInterval(async () => {
      if (polling.current) return;
      polling.current = true;
      try {
        const run = await transport.extensionRun(live);
        if (run?.ok) {
          setCurrent(run);
          if (run.state !== "running") load();
        }
      } finally { polling.current = false; }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [live, load]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.defaultPrevented || e.key !== "Escape" || typing(e.target)) return;
      e.preventDefault(); onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Every action reports in the footer, success or the server's reason.
  const act = async (done, action) => {
    setBusy(true); setNote(null);
    let r;
    try { r = await action(); } catch (err) { r = { ok: false, error: err.message }; }
    setBusy(false);
    setNote(r?.ok ? (done ? { ok: true, text: done } : null)
      : { ok: false, text: r?.error || "That did not work" });
    return r;
  };
  const run = (ext, body) => act("Started", async () => {
    const r = await transport.startProduction(ext.id, body);
    if (r.ok) setCurrent(r.run);
    return r;
  });
  const activate = (ext, key) => act(`${ext.name} unlocked`, async () => {
    const r = await transport.activateLicence(ext.id, key);
    if (r.ok) await load();
    return r;
  });
  // A saved key changes only that add-on's secret states, read back from the answer.
  const keepSecrets = (ext, r) => {
    if (r.ok) setExtensions((list) => list.map((e) => (e.id === ext.id ? { ...e, secrets: r.secrets } : e)));
    return r;
  };
  const saveSecret = (ext, field, value) => act(`${field.label} saved`, async () =>
    keepSecrets(ext, await transport.saveExtensionSecret(ext.id, field.id, value)));
  const removeSecret = (ext, field) => act(`${field.label} removed`, async () =>
    keepSecrets(ext, await transport.removeExtensionSecret(ext.id, field.id)));
  const preview = (r) => window.open(transport.runFileUrl(r.run_id, r.preview), "_blank", "noopener");
  const folder = (r) => act(null, () => transport.openRunFolder(r.run_id));

  // The polled run is fresher than the list's copy of it.
  const running = (current?.state === "running" ? current : null)
    || runs.find((r) => r.state === "running") || null;
  const footer = note?.text || (running ? `${runTitle(running)} · ${stageLine(running)}` : "");
  const past = runs.filter((r) => r.run_id !== current?.run_id);

  return (
    <div className="px-settings px-presets px-productions" style={{
      width: "100%", height: "100%", position: "relative",
      background: calm ? "var(--surfaceSolid)" : "var(--surface)",
      border: "1px solid var(--border)", borderRadius: 32,
      backdropFilter: calm ? "none" : "blur(18px)",
      WebkitBackdropFilter: calm ? "none" : "blur(18px)",
      display: "flex", flexDirection: "column", overflow: "hidden",
    }}>
      <style>{SETTINGS_CSS + PRESETS_CSS + PRODUCTIONS_CSS}</style>
      <header className="px-settings-header">
        <div className="px-settings-titlebar">
          <div className="px-settings-title"><Ghost size={20} weight="duotone" /><h2>Productions</h2></div>
          <Btn iconOnly size="sm" title="Close productions" onClick={onClose} icon={<X size={14} />} />
        </div>
      </header>
      <div className="px-scroll px-settings-body">
        {current && (
          <RunNow run={current} busy={busy}
            onStop={() => act("Stopped", async () => {
              const r = await transport.stopProduction(current.run_id);
              if (r.ok) { setCurrent(r); load(); }
              return r;
            })}
            onOpen={() => folder(current)} onPreview={() => preview(current)}
            onDismiss={() => setCurrent(null)} />
        )}
        {extensions?.length === 0 && (
          <p className="px-preset-empty">No add-ons installed. <a className="px-prod-link"
            href={ADDONS_URL} target="_blank" rel="noreferrer">About add-ons</a></p>
        )}
        {(extensions || []).map((ext) => (
          <AddOn key={ext.id} ext={ext} busy={busy} running={running} onNote={setNote}
            onRun={(body) => run(ext, body)}
            onActivate={(key) => activate(ext, key)}
            onSaveSecret={(field, value) => saveSecret(ext, field, value)}
            onRemoveSecret={(field) => removeSecret(ext, field)} />
        ))}
        {past.length > 0 && (
          <section className="px-prod-section">
            <div className="px-settings-group-heading"><span>Earlier</span>
              <span className="px-preset-count">{past.length}</span></div>
            <div className="px-set-rows px-preset-list px-prod-past-list">
              {past.map((r) => (
                <PastRun key={r.run_id} run={r} open={openRun === r.run_id}
                  onToggle={() => setOpenRun(openRun === r.run_id ? null : r.run_id)}
                  onOpen={() => folder(r)} onPreview={() => preview(r)} />
              ))}
            </div>
          </section>
        )}
      </div>
      <footer className="px-settings-footer" aria-live="polite"
        data-error={note && !note.ok ? "true" : undefined} data-done={note?.ok || undefined}>
        <span className="px-settings-save-icon" aria-hidden="true" key={note?.ok ? note.text : "rest"}>
          {note && !note.ok ? "!" : footer ? <Check size={13} weight="bold" /> : null}</span>
        <span title={footer}>{footer}</span>
        <kbd title="Close productions">Esc</kbd>
      </footer>
    </div>
  );
};

// What this dock adds to the Presets shell. Every distance is on the 8 grid:
// sections 32 apart (the shell's body gap), 16 inside a section, the pitch
// box padded 12 inside RADIUS.composer like the chat composer it copies.
const PRODUCTIONS_CSS = `
.px-productions .px-settings-titlebar { justify-content:space-between; margin-bottom:0; padding-bottom:24px; box-shadow:inset 0 -1px 0 var(--border); }
.px-prod-section { display:flex; flex-direction:column; gap:16px; min-width:0; }
.px-prod-section > .px-settings-group-heading { line-height:16px; }
.px-prod-name { margin:0; color:var(--text); font:600 20px/24px ${FONT}; letter-spacing:-.035em; }
.px-prod-form { display:flex; flex-direction:column; gap:16px; min-width:0; }
.px-prod-lede { margin:0; color:var(--textSec); font:400 13px/16px ${FONT}; }
.px-prod-lede > span { color:var(--textTer); }
.px-prod-box { display:flex; flex-direction:column; padding:12px; border-radius:${RADIUS.composer}px; background:var(--surfaceInset); box-shadow:inset 0 0 0 1px var(--border); transition:box-shadow ${MOTION.hover}; }
.px-prod-box:focus-within { box-shadow:inset 0 0 0 1px var(--accentStr), 0 0 0 3px var(--accentMut); }
.px-settings .px-prod-box :is(input,textarea):focus-visible { outline:none; }
.px-prod-line, .px-prod-pitch { width:100%; box-sizing:border-box; border:0; outline:0; background:transparent; color:var(--text); font-family:${FONT}; padding:4px 8px; }
.px-prod-line { height:32px; font-size:13px; line-height:24px; box-shadow:inset 0 -1px 0 var(--border); border-radius:0; }
.px-prod-pitch { min-height:80px; font-size:14px; line-height:24px; resize:none; }
.px-prod-line::placeholder, .px-prod-pitch::placeholder { color:var(--textTer); }
.px-prod-box-foot { display:flex; flex-wrap:wrap; align-items:center; gap:8px; padding-top:8px; }
.px-prod-attached { display:inline-flex; align-items:center; gap:8px; height:${HEIGHT.rail}px; color:var(--textSec); font:400 11px/16px ${FONT}; }
.px-prod-attached img { width:${HEIGHT.rail}px; height:${HEIGHT.rail}px; border-radius:6px; object-fit:cover; }
.px-prod-form .px-set-rows { gap:0; }
.px-prod-form .px-setting { min-height:48px; padding:8px 0; }
.px-prod-block { display:flex; flex-direction:column; gap:8px; padding:8px 0; }
.px-prod-block .px-setting-name { line-height:16px; }
.px-prod-textarea { max-width:none; height:auto; min-height:72px; padding:8px 12px; line-height:16px; resize:vertical; font-family:${FONT}; }
.px-prod-number { width:96px; }
.px-prod-inline { display:flex; align-items:center; gap:8px; }
.px-prod-actions { display:flex; align-items:center; justify-content:flex-end; gap:8px; min-height:${HEIGHT.cta}px; }
.px-prod-why { margin-right:auto; color:var(--textTer); font:400 11px/16px ${FONT}; }
.px-prod-why[data-warn="true"] { color:var(--warning); }
.px-prod-key .px-preset-field { flex:1 1 160px; max-width:none; width:auto; height:${HEIGHT.cta}px; border-radius:999px; padding:0 16px; }
.px-prod-locked { display:inline-flex; align-items:center; gap:4px; color:var(--textTer); letter-spacing:.02em; text-transform:none; font:500 11px/16px ${FONT}; }
.px-prod-run { display:flex; flex-direction:column; gap:8px; }
.px-prod-run-title { display:flex; align-items:baseline; justify-content:space-between; gap:16px; min-width:0; }
.px-prod-run-title > span:first-child { color:var(--text); font:600 16px/24px ${FONT}; letter-spacing:-.02em; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.px-prod-run-title > span:last-child { color:var(--textTer); font:400 11px/16px ${FONT}; flex:none; }
.px-prod-stage { color:var(--textSec); font:400 12px/16px ${FONT}; }
.px-prod-section .px-preset-mono { font-variant-numeric:tabular-nums; letter-spacing:0; }
.px-prod-track { height:4px; border-radius:2px; background:var(--bg3); overflow:hidden; }
.px-prod-fill { height:100%; width:100%; border-radius:2px; background:var(--accent); transform-origin:left center; transition:transform ${MOTION.reveal}; }
.px-prod-track[data-state="error"] .px-prod-fill, .px-prod-track[data-state="stopped"] .px-prod-fill { background:var(--textMut); }
.px-prod-error { color:var(--warning); font:400 12px/16px ${FONT}; overflow-wrap:anywhere; }
.px-prod-gates { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:4px; }
.px-prod-gates li { display:flex; align-items:center; gap:8px; color:var(--textSec); font:400 11px/16px ${FONT}; }
.px-prod-gates li > svg { color:var(--accentDim); flex:none; }
.px-prod-gates li[data-ok="false"] > svg { color:var(--warning); }
.px-prod-files { display:grid; grid-template-columns:repeat(auto-fill, minmax(96px, 1fr)); gap:8px; padding-top:8px; }
.px-prod-file { display:block; aspect-ratio:1; border-radius:12px; overflow:hidden; background:var(--bg3); animation:px-prod-in ${MOTION.reveal} both; }
.px-prod-file img { width:100%; height:100%; object-fit:cover; display:block; transition:transform ${MOTION.hover}; }
.px-prod-file:hover img { transform:scale(1.03); }
.px-prod-links { display:flex; flex-wrap:wrap; gap:8px 16px; }
.px-prod-links .px-prod-link { display:inline-flex; align-items:center; gap:6px; font:400 12px/16px ${FONT}; }
@keyframes px-prod-in { from { opacity:0; transform:translateY(4px); } }
@media (prefers-reduced-motion: reduce) { .px-prod-file, .px-prod-fill, .px-prod-file img { animation:none !important; transition:none !important; } }
.px-prod-state { flex:none; font:500 10px/16px ${FONT}; letter-spacing:.02em; color:var(--textSec); background:var(--bg3); border-radius:999px; padding:0 8px; }
.px-prod-state[data-state="error"] { color:var(--warning); background:var(--warningMut); }
.px-prod-past-list { padding:0 !important; }
.px-prod-past-list .px-preset { margin:0 -8px; }
.px-prod-past-row { min-height:56px; padding:0; }
.px-prod-past { display:flex; flex-direction:column; gap:8px; padding:0 0 16px; }
.px-prod-past-actions { min-height:0; justify-content:flex-start; }
.px-prod-link { color:var(--accent); text-decoration:none; }
.px-prod-link:hover { text-decoration:underline; text-underline-offset:3px; }
@container (max-width: 480px) { .px-prod-open-label { display:none; } }
`;
