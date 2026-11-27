// PresetsPanel.jsx - the Presets dock: every saved setup, filed under the style
// lane it runs on, with the setup on screen at the top. Same shell as Settings
// (SETTINGS_CSS: titlebar, search, tabs, cards, footer); the rows, the current
// setup card and the save form are its own. Logic lives in lib/presets.js and
// the store; this file only shows it.
import { useEffect, useRef, useState } from "react";
import {
  ArrowCounterClockwise, CaretRight, Check, Copy, ImageSquare, MagnifyingGlass,
  PencilSimple, Plus, Stack, Trash, X,
} from "@phosphor-icons/react";
import { Btn } from "../lib/Btn.jsx";
import { Switch } from "../lib/Switch.jsx";
import { Disclosure } from "../lib/Disclosure.jsx";
import { FONT, HEIGHT, MOTION } from "../lib/design-tokens.js";
import {
  INCLUDES, groupPresets, pickFinish, presetChanges, presetFile, presetRecord,
  presetSummary, uniquePresetId,
} from "../lib/presets.js";
import * as transport from "../transport.js";
import { SETTINGS_CSS } from "./SettingsWorkspace.jsx";

const TAB_KEY = "pixal.presets.tab";
const MONO = "ui-monospace, Consolas, monospace";

const typing = (el) => !!el?.closest?.("input, textarea, [contenteditable='true']");

// What Update keeps: a preset that never carried a finish or a character
// does not start carrying one because it was updated.
const includesOf = (preset) => ({ finish: !!preset.finish, character: !!preset.character });

const Thumb = ({ cover, size }) => cover
  ? <img className="px-preset-thumb" src={transport.thumbUrl(cover)} alt=""
      loading="lazy" decoding="async" style={size ? { width: size, height: size } : undefined} />
  : <span className="px-preset-thumb px-preset-thumb-empty" aria-hidden="true"
      style={size ? { width: size, height: size } : undefined}>
      <ImageSquare size={16} weight="light" />
    </span>;

// The setup as labelled values - one line of chips, the same words the rows use.
const Values = ({ summary, finishLabel }) => (
  <div className="px-values">
    <span className="px-value"><b>Model</b>{summary.model}</span>
    <span className="px-value"><b>Sampler</b>{summary.sampler}</span>
    <span className="px-value"><b>LoRAs</b>{summary.loras.length}</span>
    {summary.size && <span className="px-value"><b>Size</b>{summary.size}</span>}
    <span className="px-value"><b>Finish</b>{finishLabel}</span>
    {summary.character && <span className="px-value"><b>Character</b>{summary.character}</span>}
  </div>
);

const Detail = ({ summary }) => (
  <dl className="px-preset-detail">
    <dt>Model</dt><dd>{summary.model}</dd>
    <dt>Sampler</dt><dd>{summary.sampler}</dd>
    <dt>LoRAs</dt><dd>{summary.loras.length
      ? summary.loras.map((l) => `${l.name} ${l.strength.toFixed(2)}`).join("  ·  ") : "None"}</dd>
    {summary.size && <><dt>Size</dt><dd>{summary.size}</dd></>}
    <dt>Finish</dt><dd>{summary.finish || "Leaves yours as it is"}</dd>
    {summary.character && <><dt>Character</dt><dd>{summary.character}</dd></>}
  </dl>
);

const Row = ({ preset, options, inUse, open, saved, onToggle, onApply, onUpdate, onDuplicate,
               onRename, onDelete, busy }) => {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(preset.name);
  const [confirming, setConfirming] = useState(false);
  const rowRef = useRef(null);
  // The row a save just wrote comes into view, wherever A-Z filed it.
  useEffect(() => { if (saved) rowRef.current?.scrollIntoView?.({ block: "nearest" }); }, [saved]);
  const missing = !preset.available;
  const reasons = preset.missing || [];
  const summary = presetSummary(preset, options);
  useEffect(() => { if (!open) { setRenaming(false); setConfirming(false); } }, [open]);
  const commitName = () => {
    const next = name.trim();
    setRenaming(false);
    if (next && next !== preset.name) onRename(next);
    else setName(preset.name);
  };
  return (
    <div className="px-preset" ref={rowRef} data-open={open} data-saved={saved || undefined}>
      <div className="px-preset-row" data-missing={missing}>
        <Thumb cover={preset.cover} />
        <div className="px-preset-id">
          {renaming ? (
            <input className="px-preset-field" value={name} autoFocus aria-label="Preset name"
              maxLength={64} onChange={(e) => setName(e.target.value)} onBlur={commitName}
              onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); commitName(); }
                if (e.key === "Escape") { e.preventDefault(); setName(preset.name); setRenaming(false); }
              }} />
          ) : (
            <span className="px-preset-name"><span>{preset.name}</span>
              {inUse && <span className="px-preset-badge">In use</span>}</span>
          )}
          <span className="px-preset-sub" title={missing ? reasons.join("\n") : undefined}>
            {missing ? <span className="px-preset-missing">{reasons[0] || "Unavailable"}</span> : summary.model}
          </span>
        </div>
        {!missing && <Btn size="sm" disabled={busy} onClick={onApply}
          icon={<Check size={12} weight="bold" />}>Apply</Btn>}
        <Btn size="sm" variant="link" iconOnly title={open ? "Hide details" : "Details"}
          aria-expanded={open} onClick={onToggle}
          icon={<CaretRight size={12} weight="bold" className="px-preset-caret" />} />
      </div>
      <Disclosure open={open}>
        <Detail summary={summary} />
        <div className="px-preset-actions">
          <Btn size="sm" disabled={busy} onClick={onUpdate}
            icon={<ArrowCounterClockwise size={12} />}>Update from current</Btn>
          <Btn size="sm" disabled={busy} onClick={onDuplicate} icon={<Copy size={12} />}>Duplicate</Btn>
          <Btn size="sm" disabled={busy} onClick={() => { setName(preset.name); setRenaming(true); }}
            icon={<PencilSimple size={12} />}>Rename</Btn>
          <Btn size="sm" variant="danger" disabled={busy}
            onClick={() => (confirming ? onDelete() : setConfirming(true))}
            icon={<Trash size={12} />}>{confirming ? "Confirm delete" : "Delete"}</Btn>
        </div>
      </Disclosure>
    </div>
  );
};

// Save: a name, the cover, and what to include. Everything is on by default
// except what the setup does not have.
const SaveCard = ({ summary, finishLabel, cover, hasCharacter, busy, onCancel, onSave }) => {
  const [name, setName] = useState("");
  const [include, setInclude] = useState(() => Object.fromEntries(
    INCLUDES.map(({ key }) => [key, key !== "character" || hasCharacter])));
  const [useCover, setUseCover] = useState(!!cover);
  const hints = {
    sampler: summary.sampler,
    loras: summary.loras.length ? summary.loras.map((l) => l.name).join(" · ") : "None",
    size: summary.size || "Recipe canvas",
    finish: finishLabel,
    character: summary.character || "None selected",
  };
  const submit = () => name.trim() && onSave({ name, include, cover: useCover ? cover : null });
  return (
    <section className="px-settings-card">
      <div className="px-settings-card-header">
        <span className="px-settings-card-title">Save preset</span>
        <span className="px-settings-card-gloss">The setup on screen, as one file</span>
      </div>
      <div className="px-set-rows">
        <div className="px-setting">
          <div className="px-setting-label"><span className="px-setting-name">Name</span></div>
          <div className="px-setting-rail">
            <input className="px-preset-field" value={name} autoFocus maxLength={64}
              placeholder="Name this preset" aria-label="Preset name"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } }} />
          </div>
        </div>
        <div className="px-setting">
          <div className="px-setting-label"><span className="px-setting-name">Cover</span>
            <span className="px-setting-hint">{cover ? "Latest render" : "Render something first"}</span></div>
          <div className="px-setting-rail px-save-cover">
            {cover && <Thumb cover={cover} size={32} />}
            <Switch label="Cover" on={useCover && !!cover} disabled={!cover} onChange={setUseCover} />
          </div>
        </div>
        <div className="px-preset-subheading">Includes</div>
        {INCLUDES.map(({ key, label }) => (
          <div className="px-setting" key={key}>
            <div className="px-setting-label"><span className="px-setting-name">{label}</span>
              <span className="px-setting-hint px-preset-mono">{hints[key]}</span></div>
            <div className="px-setting-rail">
              <Switch label={label} on={include[key]}
                disabled={key === "character" && !hasCharacter}
                onChange={(on) => setInclude({ ...include, [key]: on })} />
            </div>
          </div>
        ))}
      </div>
      <div className="px-preset-card-actions">
        <Btn onClick={onCancel}>Cancel</Btn>
        <Btn variant="primary" disabled={busy || !name.trim()} onClick={submit}
          icon={<Plus size={14} weight="bold" />}>Save preset</Btn>
      </div>
    </section>
  );
};

const CurrentCard = ({ summary, finishLabel, cover, active, changes, busy, onUpdate, onSave }) => (
  <section className="px-settings-card">
    <div className="px-settings-card-header">
      <span className="px-settings-card-title">Current setup</span>
      <span className="px-settings-card-gloss">{active
        ? `From ${active.name}${changes.length ? ` · ${changes.join(", ")} changed` : ""}`
        : "Not saved as a preset"}</span>
    </div>
    <div className="px-current">
      <Thumb cover={cover} size={64} />
      <Values summary={summary} finishLabel={finishLabel} />
    </div>
    <div className="px-preset-card-actions">
      {active && changes.length > 0 && <Btn disabled={busy} onClick={onUpdate}
        icon={<ArrowCounterClockwise size={14} />}>Update {active.name}</Btn>}
      <Btn variant="primary" disabled={busy} onClick={onSave}
        icon={<Plus size={14} weight="bold" />}>Save preset</Btn>
    </div>
  </section>
);

export const PresetsPanel = ({ store, onClose, calm }) => {
  const options = store.options || {};
  const presets = options.saved_styles || [];
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState(() => {
    try { return localStorage.getItem(TAB_KEY) || "all"; } catch { return "all"; }
  });
  const [openId, setOpenId] = useState(null);
  const [saving, setSaving] = useState(false);
  // The finish lives in Settings: undefined while it loads, null if it could
  // not be read. Neither may ever read as "Off".
  const [finish, setFinish] = useState(undefined);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const [savedId, setSavedId] = useState(null);   // the row the last save wrote
  const searchRef = useRef(null);

  const loadFinish = () => transport.getSettings()
    .then((d) => setFinish(pickFinish(d?.still))).catch(() => setFinish(null));
  useEffect(() => { loadFinish(); }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.defaultPrevented) return;
      if (e.key === "Escape") {
        e.preventDefault();
        if (query) setQuery("");
        else if (saving) setSaving(false);
        else onClose();
      } else if (e.key === "/" && !typing(e.target)) {
        e.preventDefault(); searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [query, saving, onClose]);

  const lanes = groupPresets(presets, "", options);
  const current = tab === "all" || lanes.some((l) => l.id === tab) ? tab : "all";
  const shown = groupPresets(presets, query, options)
    .filter((l) => current === "all" || l.id === current);
  const chooseTab = (id) => {
    setTab(id);
    try { localStorage.setItem(TAB_KEY, id); } catch { /* private mode */ }
  };

  const active = presets.find((p) => p.id === store.opts.saved_style && p.available) || null;
  const draft = store.presetDraft(finish || null);
  const summary = presetSummary(draft, options);
  const finishLabel = finish === undefined ? "Loading…" : finish === null ? "Unavailable"
    : summary.finish || "Off";
  // Nothing saves before the finish has loaded: the file would lose it.
  const blocked = busy || finish === undefined;
  const changes = active ? presetChanges(active, draft, options) : [];
  const cover = store.latestStill;
  const taken = [...presets, ...(options.recipes || [])];

  // Every action reports in the footer, success or the server's reason.
  const run = async (done, action) => {
    setBusy(true); setNote(null); setSavedId(null);
    const r = await action();
    setBusy(false);
    setNote(r?.ok ? { ok: true, text: done } : { ok: false, text: r?.error || "That did not work" });
    return r;
  };
  const update = (preset) => run(`Updated ${preset.name}`, async () => {
    const r = await store.saveStyle({
      ...presetRecord(draft, { name: preset.name, include: includesOf(preset), cover: preset.cover }),
      id: preset.id,
    });
    if (r.ok) setSavedId(preset.id);
    return r;
  });
  const saveNew = ({ name, include, cover: chosen }) => run(`Saved ${name.trim()}`, async () => {
    const record = { ...presetRecord(draft, { name, include, cover: chosen }),
                     id: uniquePresetId(name, taken) };
    const r = await store.saveStyle(record);
    if (r.ok) {
      setSaving(false);
      setSavedId(r.id);
      await store.loadOptions();
      store.selectSavedStyle(r.id);
    }
    return r;
  });

  return (
    <div className="px-settings px-presets" style={{
      width: "100%", height: "100%", position: "relative",
      background: calm ? "var(--surfaceSolid)" : "var(--surface)",
      border: "1px solid var(--border)", borderRadius: 32,
      backdropFilter: calm ? "none" : "blur(18px)",
      WebkitBackdropFilter: calm ? "none" : "blur(18px)",
      display: "flex", flexDirection: "column", overflow: "hidden",
    }}>
      <style>{SETTINGS_CSS + PRESETS_CSS}</style>
      <header className="px-settings-header">
        <div className="px-settings-titlebar">
          <div className="px-settings-title"><Stack size={20} weight="duotone" /><h2>Presets</h2></div>
          <span className="px-settings-local">{presets.length} saved</span>
          <Btn iconOnly size="sm" title="Close presets" onClick={onClose} icon={<X size={14} />} />
        </div>
        <div className="px-settings-search">
          <MagnifyingGlass size={16} aria-hidden="true" />
          <input ref={searchRef} value={query} aria-label="Search presets"
            placeholder="Find a preset, model or LoRA…" autoComplete="off" spellCheck={false}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && query) { e.preventDefault(); setQuery(""); }
            }} />
          {query ? <Btn variant="link" iconOnly size="sm" title="Clear search"
            onClick={() => { setQuery(""); searchRef.current?.focus(); }} icon={<X size={14} />} />
            : <kbd>/</kbd>}
        </div>
        <nav className="px-settings-tabs" role="tablist" aria-label="Preset lanes">
          {[{ id: "all", label: "All", items: presets }, ...lanes].map((lane) => (
            <button key={lane.id} type="button" role="tab" aria-selected={lane.id === current}
              onClick={() => chooseTab(lane.id)}>
              {lane.label}<span className="px-tab-count">{lane.items.length}</span>
            </button>
          ))}
        </nav>
      </header>
      <div className="px-scroll px-settings-body">
        {saving ? (
          <SaveCard summary={summary} finishLabel={finishLabel} cover={cover}
            hasCharacter={!!draft.character}
            busy={blocked} onCancel={() => setSaving(false)} onSave={saveNew} />
        ) : (
          <CurrentCard summary={summary} finishLabel={finishLabel} cover={cover}
            active={active} changes={changes}
            busy={blocked} onUpdate={() => update(active)} onSave={() => setSaving(true)} />
        )}
        {shown.map((lane) => (
          <section className="px-settings-group" key={lane.id}>
            <div className="px-settings-group-heading">
              <span>{lane.label}</span><span className="px-preset-count">{lane.items.length}</span>
            </div>
            <div className="px-settings-group-body">
              <div className="px-set-rows px-preset-list">
                {lane.items.map((preset) => (
                  <Row key={preset.id} preset={preset} options={options} busy={blocked}
                    inUse={preset.id === active?.id} open={openId === preset.id}
                    saved={preset.id === savedId}
                    onToggle={() => setOpenId(openId === preset.id ? null : preset.id)}
                    onApply={() => run(`Applied ${preset.name}`, async () => {
                      const r = await store.applyPreset(preset.id);
                      if (r.ok) loadFinish();
                      return r;
                    })}
                    onUpdate={() => update(preset)}
                    onDuplicate={() => run(`Duplicated ${preset.name}`, () => store.saveStyle({
                      // A copy is a new file: its own id, and no borrowed creation date.
                      ...presetFile(preset), provenance: undefined,
                      name: `${preset.name} copy`.slice(0, 64),
                      id: uniquePresetId(`${preset.name} copy`, taken) }))}
                    onRename={(name) => run(`Renamed to ${name}`, () =>
                      store.saveStyle({ ...presetFile(preset), name }))}
                    onDelete={() => run(`Deleted ${preset.name}`, () => store.deleteStyle(preset.id))} />
                ))}
              </div>
            </div>
          </section>
        ))}
        {!shown.length && (
          <p className="px-preset-empty">{query ? "No preset matches that search"
            : "No presets yet. Save the setup on screen to make the first one."}</p>
        )}
      </div>
      <footer className="px-settings-footer" aria-live="polite"
        data-error={note && !note.ok ? "true" : undefined} data-done={note?.ok || undefined}>
        {/* Keyed on the note, so each success replays the check's settle-in. */}
        <span className="px-settings-save-icon" aria-hidden="true" key={note?.ok ? note.text : "rest"}>
          {note && !note.ok ? "!" : <Check size={13} weight="bold" />}</span>
        <span title={note?.text}>{note?.text || "Apply loads the model, LoRAs, sampler, size and finish"}</span>
        <kbd title="Close presets">Esc</kbd>
      </footer>
    </div>
  );
};

// What the dock adds to the Settings shell. Whole-pixel line heights and inset
// hairlines, so every row lands on the 8px grid.
export const PRESETS_CSS = `
.px-presets .px-settings-body { gap:32px; }
.px-presets .px-settings-group { gap:8px; }
.px-presets .px-settings-card, .px-presets .px-settings-group-body > .px-set-rows { border:0; box-shadow:inset 0 0 0 1px var(--border); }
.px-presets .px-settings-card-header { border-bottom:0; box-shadow:inset 0 -1px 0 var(--border); padding:8px 0; margin-bottom:0; }
.px-presets .px-settings-card-title { line-height:16px; }
.px-presets .px-settings-card-gloss { line-height:16px; }
.px-presets .px-setting { min-height:48px; }
.px-presets .px-setting-label { gap:0; }
.px-presets .px-setting-name { line-height:16px; }
.px-presets .px-setting-hint { line-height:16px; }
.px-presets .px-settings-group-heading { line-height:16px; }
.px-tab-count { margin-left:6px; color:var(--textTer); font-weight:400; font-variant-numeric:tabular-nums; }
.px-preset-count { font-variant-numeric:tabular-nums; }
.px-preset-list { padding:0 16px !important; }
.px-preset { border-radius:12px; margin:0 -8px; padding:0 8px; transition:background ${MOTION.state}; }
.px-preset[data-open="true"] { background:var(--bg2); }
.px-preset[data-saved="true"] { background:var(--accentDimMut); }
.px-presets .px-settings-footer[data-done="true"] { color:var(--text); }
.px-presets .px-settings-footer[data-done="true"] .px-settings-save-icon { animation:px-saved-in ${MOTION.press} both; }
@keyframes px-saved-in { from { opacity:0; transform:scale(.4); } }
@media (prefers-reduced-motion: reduce) { .px-presets .px-settings-save-icon { animation:none !important; } }
.px-preset-row { display:flex; align-items:center; gap:12px; min-height:64px; padding:8px 0; }
.px-preset-thumb { width:48px; height:48px; border-radius:8px; object-fit:cover; flex:none; background:var(--bg3); box-shadow:inset 0 0 0 1px var(--border); }
.px-preset-thumb-empty { display:grid; place-items:center; color:var(--textMut); }
.px-preset-id { flex:1; min-width:0; display:flex; flex-direction:column; gap:4px; }
.px-preset-name { display:flex; align-items:center; gap:8px; min-width:0; color:var(--text); font:400 13px/16px ${FONT}; }
.px-preset-name > span:first-child { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.px-preset-sub { color:var(--textTer); font:400 11px/16px ${FONT}; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.px-preset-row[data-missing="true"] .px-preset-thumb { opacity:.4; filter:grayscale(1); }
.px-preset-row[data-missing="true"] .px-preset-name { color:var(--textSec); }
.px-preset-missing { color:var(--warning); }
.px-preset-badge { flex:none; font:500 10px/16px ${FONT}; letter-spacing:.02em; color:var(--accentDim); background:var(--accentDimMut); border-radius:999px; padding:0 8px; }
.px-preset-caret { transition:transform ${MOTION.state}; }
.px-preset[data-open="true"] .px-preset-caret { transform:rotate(90deg); }
.px-preset-detail { display:grid; grid-template-columns:72px 1fr; row-gap:8px; column-gap:16px; margin:0; padding:0 0 16px 60px; font:400 12px/16px ${FONT}; }
.px-preset-detail dt { color:var(--textTer); }
.px-preset-detail dd { margin:0; color:var(--textSec); font:400 11px/16px ${MONO}; min-width:0; overflow-wrap:anywhere; }
.px-preset-actions { display:flex; flex-wrap:wrap; align-items:center; gap:8px; min-height:48px; padding:0 0 16px 60px; box-sizing:border-box; }
.px-preset-actions > :last-child { margin-left:auto; }
.px-preset-field { height:32px; width:100%; max-width:280px; box-sizing:border-box; border-radius:8px; border:0; box-shadow:inset 0 0 0 1px var(--borderHov); background:var(--surfaceInset); color:var(--text); padding:0 12px; font:400 13px ${FONT}; outline:none; }
.px-preset-field:focus { box-shadow:inset 0 0 0 1px var(--accentStr), 0 0 0 3px var(--accentMut); }
.px-preset-id > .px-preset-field { height:${HEIGHT.rail}px; }
.px-current { display:flex; gap:16px; align-items:center; padding:8px 0; }
.px-current .px-preset-thumb { border-radius:12px; }
.px-values { display:flex; flex-wrap:wrap; gap:8px; min-width:0; }
.px-value { display:inline-flex; align-items:center; height:24px; padding:0 8px; border-radius:999px; background:var(--bg3); color:var(--textSec); font:400 11px/16px ${FONT}; white-space:nowrap; }
.px-value b { color:var(--text); font-weight:500; margin-right:6px; }
.px-preset-card-actions { display:flex; justify-content:flex-end; align-items:center; gap:8px; min-height:48px; }
.px-save-cover { gap:12px; }
.px-save-cover .px-preset-thumb { border-radius:6px; }
.px-preset-subheading { font:500 11px/16px ${FONT}; color:var(--textTer); padding:16px 0 0; }
.px-preset-mono { font-family:${MONO}; }
.px-preset-empty { margin:0; color:var(--textSec); font:400 12px/16px ${FONT}; }
`;
