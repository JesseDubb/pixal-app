// Composer.jsx — the options bar inside the chat composer box.
// Docked-widget IA, ported from an earlier chat widget of mine: pills
// bottom-left (type / model / references / settings), with compact
// attached-reference tabs beside the composer. The ordered LoRA chain lives
// in its execution rail (or in-flow on narrow layouts). Phosphor duotone per
// the design system; popovers open upward (composer sits at the page bottom).
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
// Character iconography is the Phosphor UserCircle family, by state:
// dashed = empty/draft, check = locked in, plus = create, plain = the
// automatic identity mode. UserFocus survives ONLY as the identity-REF glyph
// (a face-lock on a photo, not a character entity).
import {
  ArrowCounterClockwise, ArrowsInLineVertical, ArrowsOutLineVertical, CaretDown, CaretLeft,
  CaretRight, CaretUp, Cube, DotsSixVertical, Faders,
  FilmSlate, FrameCorners, ImageSquare, Lightning, MagnifyingGlass, Monitor, Waveform, Palette, PencilSimple, Plus,
  SidebarSimple, Sparkle, Stack, TagSimple, Trash, TShirt, UserCircle, UserCircleCheck,
  UserCircleDashed, UserCirclePlus, UserFocus, X,
} from "@phosphor-icons/react";
import { FONT, W, TYPE, SPACE, RADIUS, MOTION, SHADOW, ICON, HEIGHT } from "../lib/design-tokens.js";
import { AspectShape } from "../lib/AspectShape.jsx";
import { SegmentedControl } from "../lib/SegmentedControl.jsx";
import { MiniSlider } from "../lib/MiniSlider.jsx";
import { NumberField } from "../lib/NumberField.jsx";
import { FinishSection } from "./setup/FinishSection.jsx";
import { Switch, SWITCH_W } from "../lib/Switch.jsx";
import { AccordionPanel, AccordionChevron } from "../lib/Accordion.jsx";
import { InfoTip } from "./InfoTip.jsx";
import { ModelBrowser, CreationIcon, ReferenceCount } from "../lib/CreationControls.jsx";
import { AudioSources, AudioSettings, SoundModelChoices } from "./AudioComposer.jsx";
import { REFERENCE_FILE_ACCEPT, referenceFileProblem } from "../lib/reference-files.js";
import { soundModel } from "../lib/audio-draft.js";
import { CREATION_MOTION_CSS } from "../lib/creation-motion.js";
import { Btn } from "../lib/Btn.jsx";
import { VideoModelChoices, VideoSources, VideoSettings } from "./VideoComposer.jsx";
import { videoChipLabel } from "../lib/video-draft.js";
import { familyName, modelVariantName, tuningLine } from "../lib/names.js";
import {
  addLora, characterSourceCard, loraIncompatible, moveCard, ownerLine, profileKeys, project,
  removeCard,
  setEnabled, setStrength,
} from "../lib/chains.js";
import { inputImages, inputImgUrl, setInputRefType, styleFromImage, upload } from "../transport.js";

import { Pop } from "../lib/Popover.jsx";
import { CARD_PAD, CARD_LINE, CARD_HEAD, CARD_CONTROL, CARD_LEAD, CARD_ICON, HAIRLINE, DIVIDER, CardLead, CARD_HEAD_ROW, CARD_TITLE, CARD_SUMMARY, CARD_CHEVRON, CARD_DRAWER, TuningCard, seatCache, seatKey, clearTuning } from "./setup/SamplerCard.jsx";
export { VideoTuningCard } from "./setup/SamplerCard.jsx";

const REF_KINDS = [
  { key: "identity", label: "identity", Icon: UserFocus },
  { key: "style",    label: "style",    Icon: Palette },
  { key: "clothing", label: "clothing", Icon: TShirt },
  { key: "object",   label: "object",   Icon: Cube },
];
const REF_ICON = Object.fromEntries(REF_KINDS.map((k) => [k.key, k.Icon]));
// "edit photo" rides in the same picker but is NOT a reference kind: the four
// above are conditioning for a render, this one names the source Qwen Image Edit
// rewrites. Kept out of REF_KINDS so no graph, saved tag or attach path can
// mistake it for a ref.
const EDIT_KIND = { key: "edit", label: "edit photo", Icon: PencilSimple };
const PICK_KINDS = [...REF_KINDS, EDIT_KIND];
// Newest-first is the right default and the wrong only option: the reference you
// want is often an old one you remember by name, not by when you uploaded it.
const REF_SORTS = [
  { key: "new",  label: "newest" },
  { key: "old",  label: "oldest" },
  { key: "name", label: "A–Z" },
];

const short = (n) => (n || "").split("\\").pop().split("/").pop()
  .replace(/\.(safetensors|gguf|ckpt|pt|pth)$/i, "");

// ── small shared bits ────────────────────────────────────────────────────────
const PillBtn = ({ Icon, label, active, expanded, onClick, children, maxWidth = 190, title }) => (
  <Btn size="md" icon={<CreationIcon icon={Icon} />} iconRight={children ? <CreationIcon icon={children} disclosure /> : undefined} title={title || label}
    className="px-composer-pill" data-active={active || undefined}
    aria-haspopup="dialog" aria-expanded={expanded} onClick={onClick}
    style={{ maxWidth, minWidth: 0, padding: "0 10px" }}>
    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</span>
  </Btn>
);

const RoundBtn = ({ Icon, active, expanded, onClick, title, badge }) => (
  <span style={{ position: "relative", display: "inline-flex" }}>
    <Btn size="md" iconOnly icon={<CreationIcon icon={Icon} />} title={title} onClick={onClick}
      aria-label={badge ? `${title} · ${badge} attached` : title}
      className="px-composer-pill" data-active={active || undefined}
      aria-haspopup="dialog" aria-expanded={expanded} />
    <ReferenceCount count={badge} />
  </span>
);

/* A picker row. The selected one is a SURFACE, not a tinted word: accent-muted
   fill plus an inset accent rail, which is what PillBtn and the toggle rows in
   this file already use for "on". Recolouring the label alone was the whole
   affordance, and in an eighteen-row shelf nobody could tell which one they
   were on. Hover stays --bg3 and never fires on the selected row, so the two
   states can't be confused for each other. */
const Row = ({ sel, onClick, children, style, disabled = false, title }) => (
  <button
    type="button"
    className="px-composer-row" data-selected={sel || undefined}
    title={title}
    disabled={disabled}
    onClick={disabled ? undefined : onClick}
    style={{
      display: "flex", alignItems: "center", gap: SPACE[8], width: "100%",
      padding: `${SPACE[6]}px ${SPACE[8]}px`, border: "none", borderRadius: RADIUS.input,
      background: sel ? "var(--accentMut)" : "transparent",
      boxShadow: sel ? "inset 2px 0 0 var(--accent)" : "none",
      color: sel ? "var(--accent)" : "var(--textSec)",
      fontFamily: FONT, fontSize: TYPE.ui, fontWeight: sel ? W.nav : W.body,
      textAlign: "left",
      cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.62 : 1,
      transition: `background ${MOTION.hover}`, ...style,
    }}
    onMouseEnter={(e) => {
      if (!disabled && !sel) e.currentTarget.style.background = "var(--bg3)";
    }}
    onMouseLeave={(e) => {
      e.currentTarget.style.background = sel ? "var(--accentMut)" : "transparent";
    }}
  >
    {children}
  </button>
);

const Tag = ({ children, title }) => (
  <span title={title} className="px-composer-tag"
        style={{ marginLeft: "auto", fontFamily: "ui-monospace, Consolas, monospace",
                 fontSize: 9, color: "var(--textTer)", minWidth: 0,
                 overflow: "hidden", textOverflow: "ellipsis",
                 whiteSpace: "nowrap" }}>{children}</span>
);

const MONO = "ui-monospace, Consolas, monospace";

/* ── canvas menu ───────────────────────────────────────────────────────
   A labelled group with its current value stated on the same line, so the
   menu answers "what is this set to" without you decoding which chip is
   lit. Aspect and megapixels are different questions and now look it. */
const SizeGroup = ({ label, value, children }) => (
  <div className="px-canvas-group">
    <div style={{ display: "flex", alignItems: "baseline", gap: SPACE[8],
                  padding: `0 2px ${SPACE[8]}px` }}>
      <span style={{ fontSize: TYPE.label, fontWeight: W.nav,
                     color: "var(--textTer)" }}>{label}</span>
      <span style={{ marginLeft: "auto", fontFamily: MONO, fontSize: 9,
                     color: "var(--textTer)", whiteSpace: "nowrap" }}>{value}</span>
    </div>
    {children}
  </div>
);

/* ── chip census (brief 9.20, 2026-08-23; lines as of that date) ───────
   Eight components answer to "chip". Which are the same control:
   - NewChip (:373) ≡ VariantChip (:383): the identical 9px pill shell,
     filled-accent vs outlined - one badge, two tones.
   - Chip (SettingsMenu.jsx:192), MiniChip (SettingsMenu.jsx:393) and
     BrainChip's inner tag (Chat.jsx:50) are three more size/tone points of
     that same static badge. Five implementations, ONE control: a tiny
     non-interactive label with tone (filled / outlined / accent) and size
     (8-9px) axes - the fold candidate for a future brief.
   - SizeChip (below) and Pill (Chat.jsx:341) are both <button>s but
     genuinely different controls: a grid toggle with selected state vs an
     action button. Neither is a badge.
   - Tag (:289) is a chip in name only - unbordered mono metadata text.
   - BrainChip (Chat.jsx:48) is a composite status line that CONTAINS
     chips, not one itself.
   Reading only, no refactor - the next brief that touches chips inherits
   this map. */
const SizeChip = ({ on, wide, title, onClick, children, disabled = false }) => (
  // aria-disabled, not the attribute: a disabled button swallows mouse events
  // and the title (the cap's explanation) would never show.
  <button type="button" title={title} onClick={disabled ? undefined : onClick}
    className="px-canvas-choice" aria-pressed={on}
    aria-disabled={disabled || undefined}
    style={{
      display: "flex", alignItems: "center", justifyContent: "center",
      height: 40, width: "100%", ...(wide ? { marginTop: SPACE[6] } : null),
      border: "1px solid", borderRadius: 12,
      borderColor: on ? "var(--accent)" : "var(--border)",
      background: on ? "var(--accentMut)" : "transparent",
      color: on ? "var(--accent)" : "var(--textSec)",
      fontFamily: FONT, fontSize: TYPE.ui, whiteSpace: "nowrap",
      cursor: disabled ? "default" : "pointer",
      opacity: disabled ? 0.35 : 1,
      transition: `border-color ${MOTION.hover}`,
    }}
    onMouseEnter={(e) => { if (!on && !disabled) e.currentTarget.style.borderColor = "var(--borderHov)"; }}
    onMouseLeave={(e) => { if (!on) e.currentTarget.style.borderColor = "var(--border)"; }}
  >{children}</button>
);

// The unit, set small against the figure: the number is what you compare.
const Unit = ({ children }) => (
  <i style={{ fontStyle: "normal", fontSize: TYPE.micro, opacity: 0.6,
              marginLeft: 2 }}>{children}</i>
);

// ASPECTS ship as "3:4 (Portrait Standard)"; the name is the useful half here.
const aspectName = (a) => (String(a).match(/\(([^)]+)\)/) || [, String(a)])[1];

// Mirrors server.py dims_for() exactly — same grid, same candidate search,
// same weighting, same half-up rounding (which is why the server does NOT use
// Python's bankers round()). If that function changes, this changes with it: a
// canvas readout that disagrees with what renders is worse than no readout.
const CANVAS_MULTIPLE = 16;
const CANVAS_RATIO_WEIGHT = 6;
const dimsFor = (aspect, mp, multiple = CANVAS_MULTIPLE) => {
  const [aw, ah] = String(aspect).split(" ")[0].split(":").map(Number);
  const ratio = aw / ah;
  const target = Math.max(0, Number(mp)) * 1e6;
  const step = Math.max(1, Math.trunc(multiple));
  if (!(target > 0) || !(ratio > 0)) return null;
  const centre = Math.max(1, Math.round(Math.sqrt(target * ratio) / step));
  let best = null;
  for (let offset = -3; offset <= 3; offset += 1) {
    const w = (centre + offset) * step;
    if (w < step) continue;
    const h = Math.max(step, Math.round(w / ratio / step) * step);
    const score = Math.abs(w * h - target) / target
      + CANVAS_RATIO_WEIGHT * Math.abs((w / h) - ratio) / ratio;
    // Ties go to the larger canvas, matching the server's (score, -area) key.
    if (!best || score < best.score - 1e-12
        || (score - best.score <= 1e-12 && w * h > best.w * best.h))
      best = { score, w, h };
  }
  return best ? [best.w, best.h] : null;
};

// Badges a model that arrived after Pixal already knew the collection - the
// point of a rescan is finding what you just downloaded.
const NewChip = () => (
  <span style={{
    flexShrink: 0, padding: "0 5px", borderRadius: RADIUS.pill, lineHeight: "13px",
    background: "var(--accent)", color: "var(--bg1)", fontFamily: FONT,
    fontSize: 9, fontWeight: 600,
  }}>New</span>
);

// Quiet outlined counterpart to NewChip: says what is inside without competing
// with it. Z-Image Base vs Turbo is the split this exists for.
const VariantChip = ({ children }) => (
  <span style={{
    flexShrink: 0, padding: "0 5px", borderRadius: RADIUS.pill, lineHeight: "13px",
    border: "1px solid var(--border)", color: "var(--textTer)", fontFamily: FONT,
    fontSize: 9,
  }}>{children}</span>
);

// One family = one folder. Two tight lines: what it is, and what is in it.
// A blocked family is dimmed but still opens: the point of greying rather than
// hiding is that the builds inside stay countable and browsable.
const FamilyCard = ({ family, selected, onClick, preview }) => (
  <button
    type="button"
    onClick={onClick}
    title={`${family.label} · ${family.models.length} installed${
      family.blocked ? " · unavailable while an identity source is set" : ""}`}
    style={{
      display: "flex", alignItems: "center",
      gap: 12, padding: 16, minWidth: 0, minHeight: 88,
      border: `1px solid ${selected ? "var(--accent)" : "var(--border)"}`,
      borderRadius: 14, background: selected ? "var(--bg3)" : "var(--surfaceInset)",
      color: "var(--text)", fontFamily: FONT, fontSize: TYPE.label, textAlign: "left",
      cursor: "pointer", opacity: family.blocked ? 0.55 : 1,
      transition: `background ${MOTION.hover}`,
    }}
    onMouseEnter={(e) => { e.currentTarget.style.background = "var(--bg3)"; }}
    onMouseLeave={(e) => {
      e.currentTarget.style.background = selected ? "var(--bg3)" : "var(--surfaceInset)";
    }}
  >
    <LoraThumb src={preview} size={44} Glyph={ImageSquare} />
    <div style={{ flex: 1, minWidth: 0 }}>
    <div style={{ display: "flex", alignItems: "center", gap: SPACE[4],
                  width: "100%", minWidth: 0, lineHeight: "20px", fontSize: 13 }}>
      <span style={{ overflow: "hidden", textOverflow: "ellipsis",
                     whiteSpace: "nowrap" }}>{family.label}</span>
      {family.isNew && <NewChip />}
      <CaretRight size={10} weight="bold" style={{ marginLeft: "auto", flexShrink: 0,
                                                   color: "var(--textTer)" }} />
    </div>
    <div style={{ display: "flex", alignItems: "center", gap: SPACE[4],
                  flexWrap: "wrap", minWidth: 0, marginTop: 5 }}>
      {family.variants.length > 1
        ? family.variants.map((v) => (
          <VariantChip key={v.name}>{v.name} {v.count}</VariantChip>
        ))
        : (
          <span style={{ fontSize: 9, fontFamily: "ui-monospace, Consolas, monospace",
                         color: "var(--textTer)", lineHeight: "13px" }}>
            {family.models.length} {family.models.length === 1 ? "build" : "builds"}
          </span>
        )}
    </div>
    </div>
  </button>
);

// A search field states itself with its icon, not a sentence of
// placeholder: `icon` pins a glyph inside the field's left edge and the
// input's padding steps aside for it. No icon = the plain full-width input
// it always was.
const FilterInput = ({ value, onChange, autoFocus, placeholder, icon, label }) => {
  const field = (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={label || placeholder}
      autoFocus={autoFocus}
      style={{
        width: "100%", height: 32, background: "var(--bg2)",
        border: "1px solid var(--border)", borderRadius: RADIUS.input,
        padding: `0 ${SPACE[10]}px 0 ${icon ? 26 : SPACE[10]}px`,
        fontSize: TYPE.ui, color: "var(--text)",
        fontFamily: FONT, outline: "none",
        ...(icon ? {} : { marginBottom: SPACE[6] }),
      }}
    />
  );
  if (!icon) return field;
  return (
    <div style={{ position: "relative", marginBottom: SPACE[6] }}>
      <span aria-hidden="true"
            style={{ position: "absolute", left: 8, top: 0, bottom: 0,
                     display: "inline-flex", alignItems: "center",
                     color: "var(--textTer)", pointerEvents: "none" }}>
        {icon}
      </span>
      {field}
    </div>
  );
};

// ── lora thumbnails ──────────────────────────────────────────────────────────
// Lora-Manager previews: shimmer while loading, 200ms fade-in, video previews
// hold their first frame and play on hover. No preview = quiet Stack glyph.
const thumbMedia = (loaded) => ({
  position: "absolute", inset: 0, width: "100%", height: "100%",
  objectFit: "cover", opacity: loaded ? 1 : 0,
  transition: "opacity 200ms cubic-bezier(0.16,1,0.3,1)",
});

const LoraThumb = ({ src, size = 44, fill = false, Glyph = Stack }) => {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  // fill = stretch to the grid cell instead of a fixed square, for the browse tiles
  const box = fill
    ? { width: "100%", aspectRatio: "1 / 1", borderRadius: RADIUS.inner,
        overflow: "hidden", position: "relative", background: "var(--bg2)" }
    : { width: size, height: size, borderRadius: RADIUS.inner, flexShrink: 0,
        overflow: "hidden", position: "relative", background: "var(--bg2)" };
  if (!src || failed) {
    return (
      <div aria-hidden="true" style={{ ...box, display: "flex", alignItems: "center",
                                       justifyContent: "center", color: "var(--textMut)" }}>
        <Glyph size={Math.round(size * 0.36)} weight="duotone" />
      </div>
    );
  }
  return (
    <div aria-hidden="true" style={box}>
      {!loaded && <div className="px-thumbload" style={{ position: "absolute", inset: 0 }} />}
      {/\.(mp4|webm)(\?|$)/i.test(src) ? (
        <video src={src} muted loop playsInline preload="metadata"
          onLoadedData={() => setLoaded(true)} onError={() => setFailed(true)}
          onMouseEnter={(e) => e.currentTarget.play().catch(() => {})}
          onMouseLeave={(e) => { e.currentTarget.pause(); e.currentTarget.currentTime = 0; }}
          style={thumbMedia(loaded)} />
      ) : (
        <img src={src} alt="" loading="lazy" decoding="async"
          onLoad={() => setLoaded(true)} onError={() => setFailed(true)}
          style={thumbMedia(loaded)} />
      )}
    </div>
  );
};

// The list density: a scan-by-name mode for when you already know the one you
// want. The row has the width the grid tile lacks, so the name stands whole -
// no clamp, no ellipsis; the distinguishing tail of a community LoRA name is
// exactly what this mode is for. Same thumb, same badges, same filtered set -
// a view is a density, not a different screen.
// A list row, not a card: fixed 44px on a hairline, the cover at 32, the name
// at UI size in text colour - one rhythm for the whole list.
const LoraRow = ({ lora, onClick, reason }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={!!reason}
    title={[reason || null,
            (lora.words || []).join(", ") || lora.name]
             .filter(Boolean).join(" — ")}
    style={{
      display: "flex", alignItems: "center", gap: SPACE[10],
      padding: `${SPACE[6]}px ${SPACE[6]}px`, minHeight: 44, boxSizing: "border-box",
      width: "100%", minWidth: 0,
      border: "none", borderBottom: "1px solid var(--border)",
      borderRadius: RADIUS.inner,
      background: "transparent", color: "var(--text)", fontFamily: FONT,
      fontSize: TYPE.ui, textAlign: "left",
      cursor: reason ? "default" : "pointer",
      opacity: reason ? 0.5 : 1,
      transition: `background ${MOTION.hover}`,
    }}
    onMouseEnter={(e) => { if (!reason) e.currentTarget.style.background = "var(--bg2)"; }}
    onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
  >
    <LoraThumb src={lora.thumb} size={32} />
    <span style={{ flex: 1, minWidth: 0, lineHeight: 1.3,
                   overflowWrap: "anywhere" }}>
      {lora.title || lora.short || lora.name}
      {reason && (
        <span style={{ display: "block", fontFamily: "ui-monospace, Consolas, monospace",
                       fontSize: 9, color: "var(--textMut)" }}>{reason}</span>
      )}
    </span>
    {lora.is_new && <NewChip />}
  </button>
);

// A LoRA is chosen by its preview, not its filename - lora-manager gives us a
// thumbnail for nearly all of them. A grid of those shows ~15 at a glance where
// the old text rows showed 6, which is the whole difference between browsing a
// collection and scrolling one.
const LoraTile = ({ lora, onClick, reason }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={!!reason}
    title={[reason || null,
            (lora.words || []).join(", ") || lora.name]
             .filter(Boolean).join(" — ")}
    style={{
      display: "flex", flexDirection: "column", gap: SPACE[6], padding: 4, minWidth: 0,
      border: "1px solid transparent", borderRadius: RADIUS.input,
      background: "transparent", color: "var(--textSec)", fontFamily: FONT,
      fontSize: TYPE.label, textAlign: "left",
      cursor: reason ? "default" : "pointer",
      opacity: reason ? 0.5 : 1,
      contentVisibility: "auto", containIntrinsicSize: "120px 150px",
      transition: `border-color ${MOTION.hover}`,
    }}
    onMouseEnter={(e) => { if (!reason) e.currentTarget.style.borderColor = "var(--accent)"; }}
    onMouseLeave={(e) => { e.currentTarget.style.borderColor = "transparent"; }}
  >
    {/* The badge rides the cover, not the name line: the name's two-line
        clamp is 9.19c's measured compromise, and a chip beside it would fight
        for the width the tail needs. */}
    <div style={{ position: "relative" }}>
      <LoraThumb src={lora.thumb} fill />
      {lora.is_new && (
        <span style={{ position: "absolute", top: 6, right: 6 }}>
          <NewChip />
        </span>
      )}
    </div>
    {/* Two lines, and the tail is what matters: a community LoRA's
        distinguishing suffix sits at the END of its name, so mid-token
        breaks are allowed (line two fills instead of the name clipping at
        the first word gap) and the full string rides one hover away. */}
    <span title={lora.title || lora.short || lora.name}
          style={{ lineHeight: 1.3, overflow: "hidden",
                   display: "-webkit-box", WebkitBoxOrient: "vertical",
                   WebkitLineClamp: 2, overflowWrap: "anywhere" }}>
      {lora.title || lora.short || lora.name}
    </span>
    {/* The one micro line under the name is the reason this file is greyed. */}
    {reason ? (
      <span style={{ fontFamily: "ui-monospace, Consolas, monospace", fontSize: 9,
                     color: "var(--textMut)", overflow: "hidden",
                     textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {reason}
      </span>
    ) : null}
  </button>
);

// ── attached-source icons (composer top-right, beside prompt enhance) ────────
// Every attached identity/character/style/clothing/object is one quiet 40×30
// glyph in the sparkle's own row — same hit target, stacked leftward from it.
// Hover (or focus) lifts a card above the composer showing the actual pixels
// riding the next render; click detaches. Replaced the bud-on-the-edge tab
// strip (2026-08-11): chrome outside the composer read as clutter.
export const AttachmentIcon = ({ Icon, ident, label, image, onRemove,
                                 hint = "click to detach" }) => {
  const [hover, setHover] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);
  useEffect(() => setThumbFailed(false), [image]);
  return (
    <span role="listitem" style={{ position: "relative", display: "inline-flex" }}>
      <button type="button" aria-label={`Remove ${label}`} onClick={onRemove}
        onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
        onFocus={() => setHover(true)} onBlur={() => setHover(false)}
        style={{
          width: 40, height: 30, padding: 0, display: "inline-flex",
          alignItems: "center", justifyContent: "center",
          border: "1px solid transparent", borderRadius: RADIUS.pill,
          background: hover ? "var(--bg3)" : "transparent",
          // Every icon here IS an active attachment, so the whole row reads
          // in the enabled accent, not just identity.
          color: "var(--accent)", cursor: "pointer",
          transition: `background ${MOTION.hover}, color ${MOTION.hover}`,
        }}>
        <CreationIcon icon={<Icon weight="duotone" aria-hidden="true" />} />
      </button>
      {hover && (
        <div role="tooltip" style={{
          position: "absolute", bottom: "calc(100% + 8px)", right: 0, width: 148,
          padding: SPACE[6], pointerEvents: "none", zIndex: 8,
          background: "var(--bg1)", border: "1px solid var(--borderHov)",
          borderRadius: RADIUS.card, boxShadow: SHADOW.md,
        }}>
          {image && !thumbFailed && (
            <img src={image} alt="" decoding="async"
                 onError={() => setThumbFailed(true)}
                 style={{ width: "100%", height: 120, objectFit: "cover",
                          borderRadius: RADIUS.input, display: "block" }} />
          )}
          <div style={{ marginTop: image && !thumbFailed ? SPACE[6] : 0,
                        fontFamily: FONT, fontSize: TYPE.label,
                        color: "var(--accent)",
                        // No thumbnail means the label IS the payload (the
                        // frozen seed): wrap it whole instead of ellipsizing.
                        ...(image && !thumbFailed
                          ? { overflow: "hidden", textOverflow: "ellipsis",
                              whiteSpace: "nowrap" }
                          : { overflowWrap: "anywhere" }) }}>{label}</div>
          <div style={{ fontFamily: FONT, fontSize: 9, color: "var(--textTer)" }}>
            {hint}
          </div>
        </div>
      )}
    </span>
  );
};

export const AttachmentIcons = ({ opts, setOpts, selectCharacter, removeReference,
                                  selectIdentityReference, options }) => {
  const imageByName = useMemo(() =>
    new Map(inputImages(options).map((image) => [image.name, image])), [options]);
  if (!((opts.refs || []).length > 0 || opts.character)) return null;
  const clearRef = (ref, index) => {
    if (removeReference) removeReference(ref.kind, ref.file);
    else if (ref.kind === "identity") selectIdentityReference("");
    else setOpts({ refs: opts.refs.filter((_, itemIndex) => itemIndex !== index) });
  };
  // Identity rides closest to the sparkle: other kinds first, identity refs
  // after them, the character anchor last. Removal keys on the ORIGINAL index.
  const entries = opts.refs.map((ref, index) => ({ ref, index }));
  const ordered = [...entries.filter((e) => e.ref.kind !== "identity"),
                   ...entries.filter((e) => e.ref.kind === "identity")];
  // ?v= makes the hover preview re-fetch when the reference is re-cropped or
  // replaced; ref_rev is the identity file's mtime riding /api/options,
  // never its name (the server keeps the filename private).
  const anchor = opts.character
    ? ((options && options.characters) || []).find((c) => c.id === opts.character)
    : null;
  return (
    <span role="list" aria-label="Attached references"
          style={{ display: "inline-flex", alignItems: "center" }}>
      {ordered.map(({ ref, index }) => {
        const RefIcon = REF_ICON[ref.kind] || ImageSquare;
        return (
          <AttachmentIcon key={`${ref.kind}:${ref.file}:${index}`} Icon={RefIcon}
            ident={ref.kind === "identity"}
            image={inputImgUrl(imageByName.get(ref.file) || { name: ref.file })}
            label={`${ref.kind} · ${short(ref.file) || ref.file}`}
            onRemove={() => clearRef(ref, index)} />
        );
      })}
      {opts.character && (
        <AttachmentIcon Icon={UserCircleCheck} ident
          label={`identity · ${(anchor && anchor.name) || opts.character}`}
          image={`/api/characters/${encodeURIComponent(opts.character)
            }/ref-thumb?v=${(anchor && anchor.ref_rev) || 0}`}
          onRemove={() => selectCharacter("")} />
      )}
    </span>
  );
};

const ReferenceImageCard = ({ image, kind, attached, disabled, onPick, onRetag }) => {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState(false);
  const [saving, setSaving] = useState(false);
  const savedKind = REF_KINDS.some((item) => item.key === image.kind) ? image.kind : "";
  const SavedKindIcon = REF_ICON[savedKind] || ImageSquare;
  // "edit photo" is a source pick, not a tag: the server stores only real
  // reference kinds, so offering to save one would fail, and honouring a saved
  // tag here would quietly turn "edit this" into "attach this as identity".
  const editing = kind === "edit";
  const canRetag = !!onRetag && !disabled && !editing && savedKind !== kind;
  // A saved label is the answer to "what is this image", so attaching honours it
  // over whatever the picker happens to be set to - otherwise a face tagged
  // identity silently comes in as a style ref and the identity recipe never runs.
  const attachKind = editing ? "edit" : (savedKind || kind);
  return (
    <div style={{ position: "relative", minWidth: 0 }}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
    <button type="button" disabled={disabled} aria-pressed={attached}
      aria-label={editing ? `Edit ${image.name}`
        : `Use ${image.name} as ${attachKind} reference`}
      title={`${image.name}${savedKind ? ` · saved as ${savedKind}` : ""}`}
      onClick={() => onPick(attachKind)}
      style={{
        width: "100%",
        minWidth: 0, padding: 4, display: "flex", flexDirection: "column", gap: 5,
        border: "1px solid", borderRadius: RADIUS.input, overflow: "hidden",
        borderColor: attached ? "var(--accent)" : "var(--border)",
        background: attached ? "var(--accentMut)" : "var(--bg2)",
        color: attached ? "var(--accent)" : "var(--textSec)",
        cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.58 : 1,
        contentVisibility: "auto", containIntrinsicSize: "96px 114px",
      }}>
      <span style={{
        position: "relative", display: "flex", width: "100%", aspectRatio: "1 / 1",
        alignItems: "center", justifyContent: "center", overflow: "hidden",
        borderRadius: RADIUS.inner, background: "var(--bg3)", color: "var(--textMut)",
      }}>
        {!loaded && !failed && <span className="px-thumbload"
          style={{ position: "absolute", inset: 0 }} />}
        {!failed ? (
          <img src={inputImgUrl(image)} alt="" loading="lazy" decoding="async"
            onLoad={() => setLoaded(true)} onError={() => setFailed(true)}
            style={{ width: "100%", height: "100%", objectFit: "cover",
                     opacity: loaded ? 1 : 0, transition: `opacity ${MOTION.hover}` }} />
        ) : <ImageSquare size={22} weight="duotone" aria-hidden="true" />}
        <span aria-hidden="true" style={{
          position: "absolute", left: 5, bottom: 5, height: 22,
          display: "inline-flex", alignItems: "center", justifyContent: "center",
          gap: savedKind ? 4 : 0, padding: savedKind ? "0 7px" : 0,
          width: savedKind ? "auto" : 22,
          border: "1px solid var(--borderHov)", borderRadius: RADIUS.pill,
          background: "rgba(10,12,13,0.82)", color: "var(--accent)",
        }}>
          <SavedKindIcon size={12} weight="duotone" />
          {savedKind && <span style={{ fontSize: 9, lineHeight: 1 }}>{savedKind}</span>}
        </span>
      </span>
      <span style={{ width: "100%", overflow: "hidden", textOverflow: "ellipsis",
                     whiteSpace: "nowrap", fontFamily: "ui-monospace, Consolas, monospace",
                     fontSize: 9, textAlign: "left" }}>
        {short(image.name) || image.name}
      </span>
    </button>
    {canRetag && (hover || saving) && (
      // The saved type is what the badge shows on every future visit; picking a
      // card only attaches it for this turn.
      <button type="button" disabled={saving}
        aria-label={`Save ${image.name} as a ${kind} reference`}
        title={`save as ${kind}`}
        onClick={async () => {
          setSaving(true);
          try { await onRetag(image, kind); } finally { setSaving(false); }
        }}
        style={{
          position: "absolute", top: 8, right: 8, height: 22, width: 22,
          display: "inline-flex", alignItems: "center", justifyContent: "center",
          border: "1px solid var(--borderHov)", borderRadius: RADIUS.pill,
          background: "rgba(10,12,13,0.82)", color: "var(--accent)",
          cursor: saving ? "default" : "pointer", opacity: saving ? 0.5 : 1,
        }}>
        <TagSimple size={12} weight="duotone" aria-hidden="true" />
      </button>
    )}
    </div>
  );
};

// ── the bar ──────────────────────────────────────────────────────────────────
// The server owns recipe stages; lib/chains.js projects the chain into the
// plan it receives, core overrides and all.
const planProfile = (opts, options, recipe) => {
  const selected = (options?.model_meta || {})[opts.model];
  const fallback = (options?.model_meta || {})[recipe?.default_model];
  return {
    family: selected?.family || recipe?.family || fallback?.family || "krea2",
    variant: selected?.variant || fallback?.variant || recipe?.variants?.[0] || "any",
  };
};

// The compatibility verdict is the SERVER's: options() ships each LoRA a sparse
// "family:variant" -> reason-code map computed by lora_compatible, the one
// callable lora_stack enforces at build time. This used to be a JS restatement
// of the rule (family match + a hardcoded Z-Image base/turbo gate); the day
// 9.19a made the rule table-driven in families.json, the copy became a lie
// waiting for a new row. lib/chains.js reads that map for the picker and the
// chain alike.
const loraMatchesProfile = (lora, profile, keys) => !loraIncompatible(lora, profile, keys);

// A recipe's own name for its stage beats the catalog's title for the file:
// "Identity edit" says what the stage does, "krea2_identity_edit_v1_2" what
// the file was called. Sentence case when the name comes from the slot, as every other
// label reads. (A name the person gave the file wins over both - labelFor.)
const recipeStageLabel = (stage, meta) => stage?.title ||
  (stage?.slot ? stage.slot.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase())
               : meta?.title || short(stage?.name));

// The number box for LoRA strengths: type, arrows, spinner, and the gesture
// home a value back on the recipe's own number clears the override (the
// store drops it). Brief 9.14 gave the recipe dials this same box; they moved
// to a snapped MiniSlider on 2026-08-25 (see renderDialRow) because a
// controlled box that refills with the default cannot be cleared - the two
// controls now differ on purpose, by what each number is: a strength you
// type, a dial you drag.
export const StrengthInput = ({ value, onChange, onCommit, label, step = 0.05, disabled = false,
                         min, max, compact = false }) => onCommit ? (
  <NumberField value={value} onCommit={onCommit} label={label} step={step}
    disabled={disabled} min={min} max={max} width={compact ? SPACE[48] : SPACE[48] + SPACE[8]}
    style={{ height: HEIGHT.rail, background: "var(--bg1)", border: "none",
      boxShadow: HAIRLINE, borderRadius: RADIUS.input, padding: `0 ${SPACE[4]}px`,
      fontFamily: "ui-monospace, Consolas, monospace", fontSize: TYPE.micro }} />
) : (
  <input type="number" step={step} value={value} aria-label={label}
    disabled={disabled}
    {...(min !== undefined ? { min } : {})}
    {...(max !== undefined ? { max } : {})}
    onChange={(event) => onChange(event.target.value)}
    style={{ width: 56, height: CARD_HEAD, background: "var(--bg1)",
             border: "none", boxShadow: HAIRLINE, borderRadius: RADIUS.input,
             padding: `0 ${SPACE[4]}px`, fontFamily: "ui-monospace, Consolas, monospace",
             fontSize: 10, color: "var(--text)", textAlign: "center",
             outline: "none" }} />
);

const MiniAction = ({ label, disabled, onClick, children }) => (
  <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick}
    style={{ width: CARD_CONTROL, height: CARD_CONTROL, display: "inline-flex", alignItems: "center",
             justifyContent: "center", flexShrink: 0, padding: 0,
             border: "none", boxShadow: HAIRLINE, borderRadius: RADIUS.control,
             background: "transparent", color: "var(--textTer)",
             cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.3 : 1 }}>
    {children}
  </button>
);

// The LoRA row toggle was this same 30x17 switch hand-rolled a second time;
// since 9.83 the ONE recipe is the shared lib/Switch (MotionDirector's was
// the third copy). `onChange` fires with the next value.

const LORA_RAIL_COLLAPSED_KEY = "pixal.loraRail.collapsed.v1";
// Grid browses by look - the default, and the better glance. List
// scans by name when you already know the one you want, and is the one place a
// full community LoRA name (its distinguishing part rides at the END) fits
// without a clamp. Persisted exactly like the collapsed state: one key, a lazy
// read, an effect write - not a second mechanism.
const LORA_PICKER_VIEW_KEY = "pixal.loraPicker.view.v1";
const LORA_PICKER_VIEWS = ["grid", "list"];
// Per-family collapsed state for the grouped popup (filter off / searching):
// {family: bool}. A family with no entry follows the default - the active
// profile's family open, the rest collapsed.
const LORA_PICKER_GROUPS_KEY = "pixal.loraPicker.groups.v1";
// "compact" or "full": the chain's row density, remembered per browser.
const LORA_DENSITY_KEY = "pixal.lora.density";
// The Setup rail's open tab (2026-09-25): "loras" or "render", per viewer.
const SETUP_TAB_KEY = "pixal.setup.tab.v1";
const SETUP_TABS = ["loras", "render"];
// The Render tab's "something here is changed" mark: a hidden override must
// never surprise, so the tab states it while the Sampler card rests shut.
const TAB_DOT = { display: "inline-block", width: SPACE[6], height: SPACE[6],
                  marginLeft: SPACE[6], verticalAlign: "middle",
                  borderRadius: RADIUS.pill, background: "var(--accent)" };
// The LoRAs tab's card count: a quieter figure beside its label.
const TAB_COUNT = { marginLeft: SPACE[6], color: "var(--textTer)", fontWeight: W.body,
                    fontVariantNumeric: "tabular-nums" };
// The context row's Reset: a text button on the rail height, no box.
const CONTEXT_RESET = {
  height: HEIGHT.rail, display: "inline-flex", alignItems: "center", gap: SPACE[4],
  padding: `0 ${SPACE[4]}px`, border: "none", background: "transparent",
  color: "var(--textTer)", fontFamily: FONT, fontSize: TYPE.ui, cursor: "pointer" };


// The chain's owner hands it over as cards (lib/chains.js) and takes back a new
// chain for every edit; the rail never builds a plan itself. `identity` is the
// picked character ({id, name, thumb}) or identity reference, when there is
// one, and `onClearIdentity` is what the likeness card's remove does.
export const LoraChain = ({ opts, options, recipeId, chain, onChain, onReset,
                            identity = null, onClearIdentity = null, onDial, onTuning,
                            // A ready-made sampler card takes the recipe card's
                            // seat: the video rail supplies its own, driven by
                            // the model's schedule rather than a recipe seat.
                            tuningCard = null,
                            // That seat's own override state, for the Render
                            // tab's dot and Reset. Without them the rail reads
                            // the recipe's opts.tuning and clears it through
                            // onTuning, exactly as the Sampler card does.
                            tuned = null, onResetTuning = null,
                            // Setup's fold-to-strip, shown in the header when
                            // the chain is the right-hand surface.
                            onFold = null,
                            // (file, name) -> the name Pixal shows for a LoRA;
                            // without it the cards cannot be renamed.
                            onRenameLora = null,
                            rail = false, mediaMode = "image", finish = null, finishError = null,
                            onFinish, onLoadFinish, onFinishSettings }) => {
  const [adding, setAdding] = useState(false);
  // Density: a busy chain in compact rows - name,
  // strength, switch - so the rail does not run out of room. A compact card
  // opens on its own when clicked; the rest stay compact.
  const [compact, setCompact] = useState(() => {
    try { return window.localStorage.getItem(LORA_DENSITY_KEY) === "compact"; }
    catch { return false; }
  });
  useEffect(() => {
    try { window.localStorage.setItem(LORA_DENSITY_KEY, compact ? "compact" : "full"); }
    catch { /* private mode / storage disabled */ }
  }, [compact]);
  const [expanded, setExpanded] = useState(null);
  const [filter, setFilter] = useState("");
  const [showAll, setShowAll] = useState(false);
  // Renaming a card's LoRA in place: the card id being named, and the draft.
  const [renaming, setRenaming] = useState(null);
  const [draftName, setDraftName] = useState("");
  const namingRef = useRef(null);
  // Collapsing is NOT a rail concern - it was gated to `rail` until 2026-08-16,
  // which is exactly backwards. The rail is the roomy desktop column; the place
  // the chain actually hurts is the phone, where it renders in-flow above the
  // composer and ate roughly a third of the viewport with no way to shrink it
  // ("hard to use with that Lora manager taking up so much mobile space").
  // Collapsed keeps the stack visible as ordered thumbnails - what is loaded and
  // in what order - just not editable.
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      const saved = window.localStorage.getItem(LORA_RAIL_COLLAPSED_KEY);
      if (saved !== null) return saved === "1";
    } catch { /* private mode / storage disabled */ }
    // No stored preference: start collapsed on a phone, open on a desktop.
    // Same breakpoint Chat.jsx uses to decide rail vs in-flow.
    return typeof window.innerWidth === "number" && window.innerWidth < 960;
  });
  useEffect(() => {
    try {
      window.localStorage.setItem(LORA_RAIL_COLLAPSED_KEY, collapsed ? "1" : "0");
    } catch { /* private mode / storage disabled */ }
  }, [collapsed]);
  const [pickerView, setPickerView] = useState(() => {
    if (typeof window === "undefined") return "grid";
    try {
      const saved = window.localStorage.getItem(LORA_PICKER_VIEW_KEY);
      // The settings tab's restore guard: a saved value that names no current
      // view (a retired one) cannot restore, and lands on the default.
      if (saved !== null) return LORA_PICKER_VIEWS.includes(saved) ? saved : "grid";
    } catch { /* private mode / storage disabled */ }
    return "grid";
  });
  useEffect(() => {
    try {
      window.localStorage.setItem(LORA_PICKER_VIEW_KEY, pickerView);
    } catch { /* private mode / storage disabled */ }
  }, [pickerView]);
  // Group collapse persists the same way the view does: one key, a lazy read,
  // an effect write. A corrupt saved value restores to the defaults rather
  // than trapping every group shut (or open) forever.
  const [groupsCollapsed, setGroupsCollapsed] = useState(() => {
    if (typeof window === "undefined") return {};
    try {
      const saved = window.localStorage.getItem(LORA_PICKER_GROUPS_KEY);
      if (saved) return JSON.parse(saved) || {};
    } catch { /* private mode / storage disabled / corrupt value */ }
    return {};
  });
  useEffect(() => {
    try {
      window.localStorage.setItem(LORA_PICKER_GROUPS_KEY, JSON.stringify(groupsCollapsed));
    } catch { /* private mode / storage disabled */ }
  }, [groupsCollapsed]);
  // The rail has no glyph strip (2026-09-25): its tabs split the column and
  // Fold Setup takes the whole surface to a strip, so a third way to shrink
  // it would only hide cards. In flow - the phone - the strip stays.
  const shrunk = collapsed && !rail;
  // The rail's two tabs: the chain, and how it renders. Remembered per
  // viewer; anything unreadable lands on LoRAs.
  const [tab, setTab] = useState(() => {
    try {
      const saved = window.localStorage.getItem(SETUP_TAB_KEY);
      return SETUP_TABS.includes(saved) ? saved : "loras";
    } catch { return "loras"; }
  });
  useEffect(() => {
    try { window.localStorage.setItem(SETUP_TAB_KEY, tab); }
    catch { /* private mode / storage disabled */ }
  }, [tab]);
  // Pointer-driven reorder. This was HTML5 drag-and-drop until 2026-08-18,
  // which meant the browser's own ghost image, no indication of where the row
  // would land, and no motion whatsoever - "super janky" was the verdict. The
  // pointer is tracked directly instead: the grabbed row lifts and follows it,
  // the rows it displaces slide out of the way, and an accent pill marks the
  // gap it will drop into.
  const [drag, setDrag] = useState(null);   // {from, to, dy, startY, tops}
  const listRef = useRef(null);
  const sectionRef = useRef(null);
  const addAnchorRef = useRef(null);
  const recipe = (options?.recipes || []).find((item) => item.id === recipeId);
  // Brief 9.23a: every dial lives on the card it acts on. The declaration is
  // still the server's (RECIPE_SPECS[..].dials riding /api/options, brief
  // 9.14): a dial that names a stage belongs to that stage's card - the
  // identity Build chooses which patch file that stage loads, so it sits on
  // that card; the rest are recipe-level (sampler/encode numbers
  // no single LoRA owns) and sit on the recipe card leading the column.
  // onDial is the wire the standalone fold used; without it (the style
  // dialog's plan editor) no dial renders at all.
  const allDials = typeof onDial === "function" ? (recipe?.dials || []) : [];
  // A dial names the LoRA card it lives on: `stage` for a number dial (the
  // identity patch's Likeness and Grounding), `choices_from` for a choice
  // dial whose options come from that slot's scan and that names no stage
  // (none since Krea 2's bypass variant retired on 2026-09-26). Only
  // a dial naming neither falls back to the recipe card: advanced settings
  // belong under the LoRA they edit, not on their own card at the top of the
  // LoRA explorer.
  const dialHome = (dial) => dial.stage || dial.choices_from || "";
  const recipeCardDials = allDials.filter((dial) => !dialHome(dial));
  const dialsBySlot = new Map();
  for (const dial of allDials) {
    const home = dialHome(dial);
    if (!home) continue;
    dialsBySlot.set(home, [...(dialsBySlot.get(home) || []), dial]);
  }
  // The frozen wire: overrides read from opts.dials[recipeId], written
  // through onDial -> store.setRecipeDial. A dial back on the recipe's own
  // number clears the override there - always a way home.
  const dialOverridesMap = ((opts?.dials || {}))[recipeId] || {};
  // Quick tuning rides beside the dials: same sparse map, keyed by recipe.
  const tuneOverrides = ((opts?.tuning || {}))[recipeId] || {};
  const tuneAny = Object.keys(tuneOverrides).length > 0;
  const savedStyle = opts?.saved_style
    ? (options?.saved_styles || []).find((s) => s.id === opts.saved_style) : null;
  const styleTuning = savedStyle && savedStyle.base === recipeId ? (savedStyle.tuning || {}) : {};
  const tuneModel = opts?.model || recipe?.default_model || "";
  // In flow: open while overridden, like the dial cards - an override never
  // hides. In the rail the card rests shut on its one-line summary, and the
  // Render tab's dot is what says something there is changed.
  const [tuneOpen, setTuneOpen] = useState(() => !rail && tuneAny);
  // Bumped when the Sampler card's seat lands: the Render tab's state is read
  // from the same seat cache, and only this re-render makes it read again.
  const [, setSeatTick] = useState(0);
  const onSeat = () => setSeatTick((t) => t + 1);
  useEffect(() => { if (tuneAny && !rail) setTuneOpen(true); }, [tuneAny, rail]);
  const isSet = (key) => dialOverridesMap[key] !== undefined;
  const resolvedDial = (dial) => dialOverridesMap[dial.key] ?? dial.default;
  // A choice dial's display label is the option's own ("2-vector"), not the
  // bare value - in the collapsed summary and the "recipe" home marker alike.
  const dialValueLabel = (dial, v) => dial.kind === "choice"
    ? (((dial.choices || []).find((c) => c.value === v) || {}).label ?? String(v))
    : v;
  // A choice the machine cannot run is never offered: the server sends only
  // installed variants, and a one-option switch is no choice at all (9.15).
  // Its row stays as a dimmed note instead of vanishing, so a set override
  // can never hide inside its card.
  const dialRunnable = (dial) => dial.kind !== "choice" || (dial.choices || []).length >= 2;
  // Open while overridden: an override must never hide inside a collapsed
  // card, so a card carrying a set dial opens itself (and keeps the resolved
  // values stated on its collapsed line).
  const [openCards, setOpenCards] = useState(() => {
    const open = {};
    for (const dial of allDials)
      if (dialOverridesMap[dial.key] !== undefined)
        open[dialHome(dial) || "recipe"] = true;
    return open;
  });
  const toggleCard = (id) => setOpenCards((open) => ({ ...open, [id]: !open[id] }));
  // Overrides can also arrive while mounted (the chat brain's tool schema
  // writes the same map): open the card that carries the dial, never steal
  // a closed state the user chose for cards it does not touch.
  useEffect(() => {
    setOpenCards((open) => {
      let changed = false;
      const next = { ...open };
      for (const dial of allDials) {
        if (dialOverridesMap[dial.key] === undefined) continue;
        const id = dialHome(dial) || "recipe";
        if (!next[id]) { next[id] = true; changed = true; }
      }
      return changed ? next : open;
    });
  }, [opts?.dials, recipeId, options]);
  const profile = planProfile(opts, options, recipe);
  // The profiles the server judged every LoRA on (lib/chains.js loraIncompatible).
  const keys = useMemo(() => profileKeys(options), [options?.lora_profile_keys]);
  const profileLabel = recipe?.family_label ? recipe.family_label : profile.family === "zimage"
    ? `Z-Image${["base", "turbo"].includes(profile.variant)
      ? ` ${profile.variant[0].toUpperCase()}${profile.variant.slice(1)}` : ""}`
    : familyName(profile.family);
  // The chain projected onto this recipe and model (lib/chains.js): the same
  // pass that makes the plan the server is sent, so every card below states
  // what will actually run - its load number, or why it will not.
  const view = useMemo(() => recipe && Array.isArray(chain)
    ? project(chain, recipe, { loras: options?.loras || [], profile, keys }) : null,
  [chain, recipe, options?.loras, profile.family, profile.variant, keys]);

  if (!recipe || !Array.isArray(recipe.lora_stages) || !view) return null;

  const cards = view.cards;
  // Drag works on the person's cards; structural stages hold the head of the
  // list because that is where the server applies them.
  const movable = cards.filter((card) => card.kind === "lora");
  // A LoRA keeps one name across the family's lanes: Realistic Snapshot is a
  // slot on Realism and a plain card on Identity Edit, and reads the same on
  // both, so a card with no stage here borrows the name another lane gives it.
  const stageNamed = new Map();
  for (const r of options?.recipes || [])
    for (const stage of r.lora_stages || [])
      if (!stageNamed.has(stage.name)) stageNamed.set(stage.name, stage);
  // A name the person gave the file wins everywhere; then the recipe's name
  // for its own stage, then the catalog's title.
  const plainLabel = (card, meta) => card.stage ? recipeStageLabel(card.stage, meta)
    : (meta?.title || card.title ||
       (stageNamed.has(card.name) ? recipeStageLabel(stageNamed.get(card.name), meta)
                                  : short(card.name)));
  const labelFor = (card) => card.meta?.renamed ? card.meta.title : plainLabel(card, card.meta);
  // What a card's name goes back to when a given name is cleared.
  const ownName = (card) => card.meta?.renamed
    ? plainLabel(card, { ...card.meta, title: card.meta.original_title || "" })
    : labelFor(card);
  const nameable = (card) => typeof onRenameLora === "function" && !!card.meta && !!card.name;
  // The ref answers "is this card still being named?" for a blur that lands
  // after Escape already closed the field - that blur must not save.
  const startRename = (card) => {
    namingRef.current = card.id;
    setDraftName(labelFor(card));
    setRenaming(card.id);
  };
  const cancelRename = () => { namingRef.current = null; setRenaming(null); };
  const commitRename = (card) => {
    if (namingRef.current !== card.id) return;
    const next = draftName.trim();
    cancelRename();
    if (!nameable(card) || next === labelFor(card)) return;
    // Typing the LoRA's own name back (or nothing) clears the given one.
    onRenameLora(card.name, !next || next === ownName(card) ? "" : next);
  };
  // How a picked character reaches an H3 still, stated as a read-only card.
  const source = characterSourceCard(recipe, identity);
  const lookLabel = (look) => (options?.recipes || []).find((r) => r.id === look)?.label || "";
  const reasonFor = (card) => ownerLine(card, { familyLabel: profileLabel,
    lookLabel: lookLabel(card.look), identityName: identity?.name || "" });
  // The whole chain in render order, reduced to what a thumbnail can carry:
  // which LoRA, where in the stack, and whether it runs.
  const chainGlyphs = cards.map((card) => ({
    name: card.name, enabled: card.state === "runs",
    label: labelFor(card), thumb: card.meta?.thumb,
  }));
  // Everything pickable: the catalog minus what already rides the chain. A
  // structural stage switched off offers its file again - picking it brings
  // the stage back (lib/chains.js addLora).
  const inChain = new Set(cards.filter((card) => card.kind === "lora" ||
    card.state !== "off").map((card) => card.name));
  // A recipe row that names a file the machine does not have is never
  // offered: the server annotates every stage with `installed` (the same
  // _catalog_has the readiness list reads), and a click that can only fail
  // at build time is worse than no row - "if they have that lora" (9.86).
  const absentStages = new Set((recipe.lora_stages || [])
    .filter((stage) => stage.installed === false).map((stage) => stage.name));
  const available = (options?.loras || []).filter((lora) =>
    !inChain.has(lora.name) && !absentStages.has(lora.name));
  // The flat list (filter on, not searching) is the compatible set.
  const installedAll = available.filter((lora) => loraMatchesProfile(lora, profile, keys));
  // Cap what is rendered, but say so - a silent truncation reads as "that is
  // everything you have installed", which it is not.
  const installedTotal = installedAll.length;
  const installed = installedAll.slice(0, 120);
  // Searching hunts the WHOLE catalog - name, filename and declared base -
  // regardless of the compatibility filter: finding a file you own is not the
  // filter's decision to make. The verdict still shows, as the dimmed reason.
  const searching = !!filter.trim();
  const textMatch = (lora) =>
    (!filter || `${lora.title || ""} ${lora.short || ""} ${lora.name}`
      .toLowerCase().includes(filter.toLowerCase())) ||
    (lora.base_model || "").toLowerCase().includes(filter.toLowerCase());
  const pool = searching ? available.filter(textMatch) : available;
  // Filter off (or any search): everything, grouped by family. The active
  // profile's family leads and starts open; the rest follow by size, collapsed.
  const familyGroups = (() => {
    if (!searching && !showAll) return [];
    const by = new Map();
    for (const lora of pool) {
      const fam = lora.family || "unknown";
      if (!by.has(fam)) by.set(fam, []);
      by.get(fam).push(lora);
    }
    return [...by.entries()].map(([fam, items]) => ({ fam, items }))
      .sort((a, b) => a.fam === profile.family ? -1
        : b.fam === profile.family ? 1 : b.items.length - a.items.length);
  })();
  const groupLabel = (fam) => fam === "unknown" ? "not identified yet" : familyName(fam);
  const searchSummary = searching
    ? familyGroups.map((g) => g.fam === "unknown"
        ? `${g.items.length} not identified yet`
        : `${g.items.length} in ${groupLabel(g.fam)}`).join(" · ")
    : "";
  // Collapsed is a preference, never a hiding place: a search ignores it,
  // because a search result behind a fold is the junk-drawer bug again.
  const groupCollapsed = (group) =>
    groupsCollapsed[group.fam] ?? (group.fam !== profile.family);
  const toggleGroup = (group) =>
    setGroupsCollapsed((current) => ({ ...current, [group.fam]: !groupCollapsed(group) }));

  // Drag indices count the movable cards only; a move is a new chain.
  const moveEntry = (from, to) => {
    if (from === to || !movable[from] || !movable[to]) return;
    onChain(moveCard(chain, movable[from].id, movable[to].id));
  };
  // Row geometry in the scroll container's OWN coordinates: offsetTop, not
  // getBoundingClientRect, so the numbers survive the list scrolling and can be
  // handed straight to the absolutely-positioned drop pill.
  const ROW_GAP = SPACE[8];
  // Even, so the pill centres in the 8px gap on whole pixels: 3 above, 3 below.
  const PILL_H = 2;
  const measureRows = () => {
    const box = listRef.current;
    if (!box) return null;
    return [...box.querySelectorAll("[data-lora-row]")]
      .sort((a, b) => Number(a.dataset.loraRow) - Number(b.dataset.loraRow))
      .map((el) => ({ top: el.offsetTop, height: el.offsetHeight }));
  };
  // Walk out from the grabbed row for as long as its centre has cleared a
  // neighbour's centre. Comparing midpoints rather than edges is what stops the
  // target flickering between two rows while the pointer sits on a boundary.
  const dropTarget = (state, dy) => {
    const centre = state.tops[state.from].top + state.tops[state.from].height / 2 + dy;
    let to = state.from;
    for (let i = state.from - 1; i >= 0; i--) {
      if (centre >= state.tops[i].top + state.tops[i].height / 2) break;
      to = i;
    }
    for (let i = state.from + 1; i < state.tops.length; i++) {
      if (centre <= state.tops[i].top + state.tops[i].height / 2) break;
      to = i;
    }
    return to;
  };
  // The grabbed row follows the pointer; every row between its old home and its
  // new one slides a row-height the other way - the SAME distance for each of
  // them, because what is leaving or arriving is the grabbed row.
  const rowMotion = (index) => {
    if (!drag) return null;
    if (index === drag.from) {
      // The lifted card's hairline turns accent; the shadow carries both.
      return { transform: `translateY(${drag.dy}px) scale(1.015)`, zIndex: 3,
               position: "relative", boxShadow: `inset 0 0 0 1px var(--accent), ${SHADOW.lg}`,
               transition: "none", cursor: "grabbing" };
    }
    const step = drag.tops[drag.from].height + ROW_GAP;
    const shift = (drag.from < drag.to && index > drag.from && index <= drag.to) ? -step
      : (drag.from > drag.to && index >= drag.to && index < drag.from) ? step : 0;
    return { transform: `translateY(${shift}px)`, transition: `transform ${MOTION.layout}` };
  };
  // Where it will land, drawn as a line IN the gap rather than a highlight on a
  // neighbouring row - a highlight cannot say whether it means above or below.
  const dropPillTop = () => {
    if (!drag) return null;
    const row = drag.tops[drag.to];
    if (!row) return null;
    const raw = (drag.to <= drag.from ? row.top : row.top + row.height)
      - ROW_GAP / 2 - PILL_H / 2;
    // Clamp inside the list. Scrolling is frozen mid-drag, so a pill half a gap
    // above the first row (there is no gap up there when the chain has no core
    // stages) or below the last one lands outside the box and is simply not
    // drawn - the one moment the user most needs to see it.
    const last = drag.tops[drag.tops.length - 1];
    return Math.max(0, Math.min(last.top + last.height - PILL_H, raw));
  };
  // Every edit is a pure step on the chain (lib/chains.js); the owner of the
  // chain projects it again.
  const changeStrength = (card, value) => onChain(setStrength(chain, card.id, value));
  const flipCard = (card) => onChain(setEnabled(chain, card.id, !card.enabled));
  const removeEntry = (card) => onChain(removeCard(chain, card.id));
  const addInstalled = (lora) => {
    onChain(addLora(chain, lora, recipe));
    setAdding(false); setFilter("");
  };

  // One dial row, on whichever card owns the dial: label + InfoTip + the
  // recipe's own number (only while overridden - an untouched dial already
  // IS the recipe's number, printing it beside itself is noise) on the left,
  // the control on the right. A choice dial's track needs the full width, so
  // it drops to its own row under the label. Numbers use the LoRA strength
  // box unchanged; the choice uses the shared segmented control's grid
  // variant (its labels must never clip).
  // A number dial is a snapped slider on its own line under the label (the
  // shared MiniSlider on Pixal's tokens): it only lands on the dial's steps, the
  // readout sits at the right, and a double-click returns to the recipe's own
  // number. The number box it replaced refilled with that default the moment
  // it was emptied, so the value could not be typed over without selecting
  // it first. Choice dials
  // keep the segmented control.
  const dialFormat = (dial) => (v) => {
    const decimals = Math.max(0, Math.ceil(-Math.log10(dial.step || 1)));
    return Number(v).toFixed(decimals);
  };
  // Label line: sentence case at label size (not all caps), the tip beside it, and when the dial is off the recipe's number
  // the way home stated quietly at the right - the accent goes on the
  // readout itself, which is the thing that changed.
  const renderDialRow = (dial) => (
    <div key={dial.key} style={{
      display: "grid", gridTemplateColumns: "minmax(0,1fr)",
      gap: SPACE[8], alignItems: "center" }}>
      <span style={{ minWidth: 0, display: "flex", alignItems: "center", height: CARD_LINE,
                     gap: SPACE[6], fontSize: TYPE.label, lineHeight: `${CARD_LINE}px`,
                     fontWeight: W.label, color: "var(--textSec)" }}>
        {dial.label}
        <InfoTip text={dial.help} />
        {isSet(dial.key) && (
          <span title={`double-click the slider to return to ${dialValueLabel(dial, dial.default)}`}
                style={{ marginLeft: "auto",
                         fontFamily: "ui-monospace, Consolas, monospace",
                         fontSize: TYPE.micro, color: "var(--textMut)" }}>
            recipe {dialValueLabel(dial, dial.default)}
          </span>
        )}
      </span>
      {dial.kind === "choice" ? (
        dialRunnable(dial) ? (
          <SegmentedControl variant="grid" size="sm" ariaLabel={`${dial.label} variant`}
            options={(dial.choices || []).map((c) =>
              // An option may carry its own title: the Build dial's labels
              // stay short (Full / r128 / r64 - sized labels overflow the
              // drawer's unshrinkable grid) and the size rides the tooltip
              // (9.56). The bypass dial has no title and shows its rel.
              ({ v: c.value, label: c.label, title: c.title || c.name }))}
            value={resolvedDial(dial)}
            onChange={(v) => onDial(dial.key, v)} />
        ) : (
          <span style={{ fontFamily: "ui-monospace, Consolas, monospace",
                         fontSize: 9, color: "var(--textMut)" }}>
            only {(dial.choices || [])[0]?.label || "one variant"} installed
          </span>
        )
      ) : (
        <MiniSlider value={resolvedDial(dial)} step={dial.step}
          min={dial.min} max={dial.max} resetTo={dial.default}
          emphasis={isSet(dial.key)}
          format={dialFormat(dial)} ariaLabel={`${dial.label} dial`}
          onChange={(value) => onDial(dial.key, value)} />
      )}
    </div>
  );

  // Every card in this column is its header plus CARD_PAD above and below,
  // and the header has an exact height - two 16px lines (32) on a full card,
  // one 24px control line on a compact one - so a card is 48 or 40 tall with
  // its content dead centre. The cards used to be a minHeight with a
  // top-aligned column inside it and a 1px border on top: the content sat 9
  // from the top and 13 from the bottom, not vertically centred. The hairline is an inset shadow, so
  // it takes no layout; nothing here is a minimum.
  const rowBase = {
    display: "grid",
    gridTemplateColumns: `${CARD_LEAD}px minmax(0,1fr) 56px ${CARD_CONTROL + SPACE[8] + SWITCH_W}px`,
    alignItems: "center", gap: SPACE[8],
    // Never a flex item that shrinks: the list is a scrolling flex column,
    // and flexbox would squeeze a row when the rail overflows - an open dial
    // drawer then spilled over the rows below instead of pushing them
    // The list scrolls; rows do not give.
    flexShrink: 0,
    padding: CARD_PAD, borderRadius: RADIUS.inner,
    background: "var(--bg2)", border: "none", boxShadow: HAIRLINE,
  };
  // A compact card is one 40px line: grip or load number, name, strength,
  // switch. Everything else is one click away - the card opens on its own.
  // The strength column is wide enough for "Missing", right-aligned, so the
  // numbers and switches stack in columns.
  const compactRow = { ...rowBase,
                       gridTemplateColumns: `${CARD_LEAD}px minmax(0,1fr) 48px ${SWITCH_W}px` };
  const cardLabelStyle = (on) => ({
    minWidth: 0, fontSize: TYPE.body, lineHeight: `${CARD_LINE}px`,
    color: on ? "var(--text)" : "var(--textTer)",
    overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" });
  const cardSubStyle = {
    fontFamily: "ui-monospace, Consolas, monospace", fontSize: 9, lineHeight: `${CARD_LINE}px`,
    color: "var(--textMut)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
  // The Sampler card, built once and placed once: the Render tab on the rail,
  // under the recipe card in flow. A seat the owner supplies (the video rail's
  // schedule) takes the recipe's own card's place.
  const samplerCard = (typeof tuningCard === "function" && tuningCard({ rowBase }))
    || (typeof onTuning === "function" && (
      <TuningCard recipeId={recipeId} model={tuneModel} styleTuning={styleTuning}
        overrides={tuneOverrides} onTuning={onTuning} rowBase={rowBase}
        open={tuneOpen} onToggle={() => setTuneOpen((v) => !v)} onSeat={onSeat} />
    ));
  // Untunable seats keep their existing empty card. A still lane still has
  // global Finish; only a video/audio pane without a sampler is empty.
  const seatUntunable = typeof tuningCard !== "function"
    && seatCache.get(seatKey(recipeId, tuneModel))?.tunable === false;
  const hasSampler = !!samplerCard && !seatUntunable;
  const hasFinish = mediaMode === "image";
  const hasRender = hasSampler || hasFinish;
  // Overrides are kept per recipe, tunability per recipe AND model: on a model
  // that sets its own schedule they do not run, so no dot marks a change that
  // cannot render and cannot be reached.
  const renderTuned = hasSampler && !!(tuned ?? tuneAny);
  // A seat the owner supplies resets through the owner, or not at all.
  const resetRender = hasSampler && (onResetTuning
    || (typeof tuningCard !== "function" && typeof onTuning === "function"
      ? () => clearTuning(Object.keys(tuneOverrides), tuneOverrides, onTuning) : null));
  const shownTab = rail && tab === "render" && hasRender ? "render" : "loras";
  // Leaving the LoRAs tab takes the Add picker with it: it is anchored there.
  const pickTab = (next) => {
    setAdding(false); setTab(next);
    if (next === "render" && hasFinish && finishError) onLoadFinish?.();
  };
  const toggleDensity = () => { setCompact((v) => !v); setExpanded(null); };
  const densityLabel = compact ? "Full cards" : "Compact cards";
  const densityIcon = compact ? <ArrowsOutLineVertical size={ICON.disclosure} weight="bold" />
                              : <ArrowsInLineVertical size={ICON.disclosure} weight="bold" />;

  // One card, whatever put it in the chain. The person's cards drag; the
  // recipe's structural stages hold the head, numbered where they run. The
  // sub-line says where it loads, why it is there, and - when it will not
  // run - why not. Nothing is locked: a structural stage switches off, the
  // likeness card clears the character, everything else also removes.
  const renderCard = (card) => {
    const structural = card.kind === "stage";
    const likeness = card.owner === "character";
    const index = structural ? -1 : movable.indexOf(card);
    const label = labelFor(card);
    const runs = card.state === "runs";
    const unavailable = card.state === "skipped" || card.state === "missing";
    const cardDials = structural ? (dialsBySlot.get(card.slot) || []) : [];
    const hasDrawer = cardDials.length > 0 || likeness;
    const small = compact && expanded !== card.id;
    const reason = reasonFor(card);
    const status = card.state === "off" ? "off" : card.why;
    const headHeight = small ? CARD_CONTROL : CARD_HEAD;
    const lead = structural ? (
      <span style={{ height: headHeight, display: "inline-flex", alignItems: "center",
                     justifyContent: "center", fontFamily: "ui-monospace, Consolas, monospace",
                     fontSize: 9, color: "var(--textTer)" }}>
        {runs ? card.seq : "—"}
      </span>
    ) : (
      <button type="button" aria-label={`Reorder ${label}`} title="Drag to reorder"
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          const tops = measureRows();
          if (!tops || !tops[index]) return;
          // Claim the pointer so the drag survives leaving the button, and
          // stop the browser starting a text selection instead.
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          setDrag({ from: index, to: index, dy: 0, startY: event.clientY, tops });
        }}
        onPointerMove={(event) => {
          const y = event.clientY;     // read before the updater runs
          setDrag((state) => {
            if (!state || state.from !== index) return state;
            const dy = y - state.startY;
            return { ...state, dy, to: dropTarget(state, dy) };
          });
        }}
        onPointerUp={(event) => {
          event.currentTarget.releasePointerCapture?.(event.pointerId);
          if (drag && drag.to !== drag.from) moveEntry(drag.from, drag.to);
          setDrag(null);
        }}
        onPointerCancel={() => setDrag(null)}
        onKeyDown={(event) => {
          const step = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
          if (!step || !movable[index + step]) return;
          event.preventDefault();
          moveEntry(index, index + step);
        }}
        style={{ width: CARD_LEAD, height: headHeight, padding: 0, display: "inline-flex",
                 alignItems: "center", justifyContent: "center", border: "none",
                 borderRadius: RADIUS.control, background: "transparent",
                 color: drag?.from === index ? "var(--accent)" : "var(--textTer)",
                 cursor: drag?.from === index ? "grabbing" : "grab",
                 transition: `color ${MOTION.hover}`, touchAction: "none" }}>
        <DotsSixVertical size={CARD_ICON} weight="bold" />
      </button>
    );
    // An overridden dial states itself on the closed card, in accent - an
    // override never hides.
    const dialNote = cardDials.some((dial) => isSet(dial.key)) ? (
      <span style={{ color: "var(--accent)" }}>
        {" · "}{cardDials.map((dial) => dialValueLabel(dial, resolvedDial(dial))).join(" · ")}
      </span>
    ) : "";
    // The stage's tip rides the name's hover: the sub-line already says why
    // the card is there, and at rail width an icon beside the name cost the
    // name itself ("vector byp...").
    const canName = nameable(card);
    const naming = renaming === card.id;
    const name = (
      <div title={card.stage?.tip ? `${label}. ${card.stage.tip}` : label}
           onDoubleClick={canName && !compact ? () => startRename(card) : undefined}
           style={{ ...cardLabelStyle(runs), flex: "0 1 auto" }}>{label}</div>
    );
    // A weirdly named file is named once, here, and reads that way everywhere.
    // The pencil takes no width until the name is
    // hovered or the pencil has focus, so the name keeps the whole column -
    // and that is CSS (.px-rename in Chat.jsx), so pointing at a card never
    // re-renders the chain.
    const pencil = canName && !small && (
      <button type="button" className="px-rename" aria-label={`Rename ${label}`} title="Rename"
        onClick={() => startRename(card)}
        style={{ height: CARD_LINE, flexShrink: 0, padding: 0, overflow: "hidden",
                 display: "inline-flex", alignItems: "center", justifyContent: "center",
                 border: "none", background: "transparent", color: "var(--textTer)",
                 cursor: "pointer" }}>
        <PencilSimple size={12} weight="duotone" />
      </button>
    );
    const subLine = (
      <div style={cardSubStyle}>
        {runs && `${card.seq} · `}{reason && `${reason} · `}{short(card.name)}{dialNote}
        {status && ` · ${status}`}
      </div>
    );
    const nameField = (
      <input value={draftName} autoFocus maxLength={80} aria-label={`Name for ${short(card.name)}`}
        placeholder={ownName(card)}
        onFocus={(event) => event.target.select()}
        onChange={(event) => setDraftName(event.target.value)}
        onBlur={() => commitRename(card)}
        onKeyDown={(event) => {
          if (event.key === "Enter") { event.preventDefault(); commitRename(card); }
          if (event.key === "Escape") { event.preventDefault(); cancelRename(); }
        }}
        style={{ width: "100%", minWidth: 0, height: headHeight, boxSizing: "border-box",
                 padding: `0 ${SPACE[8]}px`, border: "none",
                 boxShadow: "inset 0 0 0 1px var(--accent)",
                 borderRadius: RADIUS.control, background: "var(--bg1)", color: "var(--text)",
                 fontFamily: FONT, fontSize: TYPE.body, outline: "none" }} />
    );
    // Exactly one line tall: a compact card says why it will not run in one
    // word where its strength sits, and the whole reason on hover.
    const header = (
      <div style={{ display: "grid", alignItems: "center", height: headHeight,
                    gridTemplateColumns: (small ? compactRow : rowBase).gridTemplateColumns,
                    gap: SPACE[8] }}>
        {lead}
        {naming ? (
          // While naming, the field takes the strength column's room and
          // both lines' height: it IS the card's first line until Enter.
          <div style={{ minWidth: 0, gridColumn: "span 2" }}>{nameField}</div>
        ) : (
          <div className="px-card-name" style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: SPACE[4], minWidth: 0,
                          height: CARD_LINE }}>
              {compact ? (
                // In compact density the name is the way in (and back out).
                <button type="button" onClick={() => setExpanded(small ? card.id : null)}
                  aria-expanded={!small} title={small ? `Open ${label}` : `Close ${label}`}
                  style={{ flex: "1 1 auto", minWidth: 0, height: CARD_LINE, padding: 0,
                           border: "none", background: "transparent", textAlign: "left",
                           cursor: "pointer", fontFamily: FONT }}>
                  {name}
                </button>
              ) : name}
              {pencil}
            </div>
            {!small && subLine}
          </div>
        )}
        {naming ? null : small ? (
          <span title={unavailable ? card.why : undefined}
                style={{ fontFamily: "ui-monospace, Consolas, monospace", fontSize: 10,
                         lineHeight: `${CARD_LINE}px`, textAlign: "right",
                         color: runs ? "var(--textSec)" : "var(--textMut)" }}>
            {unavailable ? (card.state === "missing" ? "Missing" : "Skipped")
              : Number(Number(card.strength).toFixed(2))}
          </span>
        ) : (
          <StrengthInput value={card.strength} label={`${label} strength`}
            onChange={(value) => changeStrength(card, value)} />
        )}
        {/* Fixed slots, so the strength box and the switch share one x down
            the whole column: the first holds the drawer's chevron or the
            remove button (a card never has both), the second the switch. The
            likeness card's switch lives in its drawer, so its clear button
            takes that slot, flush right like every switch above it. */}
        <div style={{ display: "grid", alignItems: "center", gap: SPACE[8],
                      gridTemplateColumns: small ? `${SWITCH_W}px`
                                                 : `${CARD_CONTROL}px ${SWITCH_W}px` }}>
          {!small && (
            <span style={{ display: "inline-flex" }}>
              {hasDrawer ? (
                <button type="button" onClick={() => toggleCard(card.slot)}
                  aria-expanded={!!openCards[card.slot]} aria-label={`${label} controls`}
                  title={openCards[card.slot] ? `collapse the ${label} controls`
                                              : `expand the ${label} controls`}
                  style={CARD_CHEVRON}>
                  <AccordionChevron open={!!openCards[card.slot]} />
                </button>
              ) : !structural && (
                <MiniAction label="Remove LoRA" onClick={() => removeEntry(card)}>
                  <X size={10} weight="bold" />
                </MiniAction>
              )}
            </span>
          )}
          <span style={{ display: "inline-flex", justifyContent: "flex-end" }}>
            {!likeness ? (
              <Switch on={card.enabled} label={label}
                title={`${card.enabled ? "Switch off" : "Switch on"} ${label}`}
                onChange={() => flipCard(card)} />
            ) : !small && onClearIdentity && (
              <MiniAction label={`Clear ${identity?.name || "the identity"}`} onClick={onClearIdentity}>
                <X size={10} weight="bold" />
              </MiniAction>
            )}
          </span>
        </div>
      </div>
    );
    return (
      <div key={card.id} data-lora-row={structural ? undefined : index}
           style={{ ...(small ? compactRow : rowBase), display: "flex", flexDirection: "column",
                    alignItems: "stretch", gap: 0,
                    background: runs ? "var(--bg2)" : "transparent",
                    opacity: unavailable ? 0.55 : card.state === "off" ? 0.7 : 1,
                    ...(!structural ? rowMotion(index) || {} : {}) }}>
        {header}
        {/* The drawer opens BELOW the header row, inside the card, so
            expanding never moves the header out from under the cursor
            mid-click. */}
        {!small && hasDrawer && (
          <AccordionPanel open={!!openCards[card.slot]}>
            <div style={{ ...CARD_DRAWER, gap: SPACE[16] }}>
              {cardDials.map(renderDialRow)}
              {likeness && (
                <div style={{ display: "flex", alignItems: "center", gap: SPACE[6],
                              height: CARD_CONTROL, fontSize: TYPE.label,
                              lineHeight: `${CARD_LINE}px`, fontWeight: W.label,
                              color: "var(--textSec)" }}>
                  Identity LoRA
                  <InfoTip text={"Switches the LoRA alone. The photo patch still runs, so "
                    + "the face can drift. Clear the character to render without the likeness."} />
                  {/* inline-flex: sized by the switch, not by a 19px line box */}
                  <span style={{ marginLeft: "auto", display: "inline-flex" }}>
                    <Switch on={card.enabled} label="Identity LoRA" onChange={() => flipCard(card)} />
                  </span>
                </div>
              )}
            </div>
          </AccordionPanel>
        )}
      </div>
    );
  };
  const addSearch = (
    <div style={{ display: "flex", flexDirection: "column", gap: SPACE[10],
                  marginBottom: SPACE[10] }}>
      <FilterInput value={filter} onChange={setFilter} autoFocus
                   icon={<MagnifyingGlass size={13} weight="duotone" />}
                   placeholder="Search" />
      {searching && (
        <div style={{ padding: `0 ${SPACE[4]}px`, color: "var(--textTer)",
                      fontSize: TYPE.label }}>
          {searchSummary || "no matches"}
        </div>
      )}
      {/* Density, not a different screen: the same filtered set feeds both
          views, and the choice persists (LORA_PICKER_VIEW_KEY). */}
      <SegmentedControl variant="flex" size="md" ariaLabel="LoRA picker view"
        options={[{ v: "grid", label: "Grid", title: "Browse by cover" },
                  { v: "list", label: "List", title: "Scan by full name" }]}
        value={pickerView} onChange={setPickerView} />
    </div>
  );

  // The filter and what it currently offers are ONE chip on the popover's
  // title row: "Krea 2 · 110" flips to "all · 416". The strength box went -
  // a LoRA enters at 1.0 and its row is where the number lives. What remains stacks on a 10px rhythm: search, then the
  // view capsule, then the list.
  const pickerTitle = (
    <>
      <span>Add a LoRA</span>
      <button type="button" onClick={() => setShowAll(!showAll)}
        title={showAll ? "back to the LoRAs this profile can run"
                       : "every installed LoRA, grouped by family"}
        style={{ height: 22, padding: `0 ${SPACE[8]}px`, flexShrink: 0,
                 border: `1px solid ${showAll ? "var(--accent)" : "var(--border)"}`,
                 borderRadius: RADIUS.pill,
                 background: showAll ? "var(--accentMut)" : "transparent",
                 color: showAll ? "var(--accent)" : "var(--textTer)",
                 fontFamily: FONT, fontSize: TYPE.label, fontWeight: W.label,
                 cursor: "pointer", whiteSpace: "nowrap",
                 transition: `all ${MOTION.state}` }}>
        {showAll ? `all · ${available.length}`
         : `${profileLabel} · ${installed.length < installedTotal
              ? `${installed.length} of ${installedTotal}` : installedTotal}`}
      </button>
    </>
  );
  // Lifted out of the header so it can sit BELOW the rows: adding is the last
  // thing you do to a chain, and stacking it beside reset made the header wrap
  // onto a second line in the rail.
  const addControl = (
    <div ref={addAnchorRef} style={{ position: "relative", marginTop: SPACE[8],
                                   display: "flex", flexDirection: "column", flexShrink: 0 }}>
      <Btn size="md" icon={<Plus size={14} weight="bold" />} aria-label="Add a LoRA"
        aria-haspopup="dialog" aria-expanded={adding}
        onClick={() => { setAdding(!adding); setFilter(""); }}
        style={{ width: "100%", borderStyle: "dashed", background: "transparent" }}>
        Add
      </Btn>
      {adding && (
        <Pop title={pickerTitle} onClose={() => setAdding(false)} xl
             down={rail} alignRight={rail} rail={rail}
             anchorRef={addAnchorRef} boundsRef={sectionRef}>
          {rail && addSearch}
          {!rail && addSearch}
          {(searching || showAll) ? (
            familyGroups.length ? familyGroups.map((group) => {
              const collapsed = !searching && groupCollapsed(group);
              return (
                <div key={group.fam}>
                  <button type="button" onClick={() => toggleGroup(group)}
                    aria-expanded={!collapsed}
                    style={{ display: "flex", alignItems: "center", gap: SPACE[4],
                             width: "100%", padding: `${SPACE[6]}px ${SPACE[4]}px`,
                             background: "none", border: "none", cursor: "pointer",
                             color: "var(--textTer)", fontFamily: FONT,
                             fontSize: TYPE.label, textAlign: "left" }}>
                    <CaretRight size={10} weight="bold"
                      style={{ flexShrink: 0, transform: collapsed ? "none" : "rotate(90deg)",
                               transition: `transform ${MOTION.hover}` }} />
                    {groupLabel(group.fam)} · {group.items.length}
                  </button>
                  {group.fam === "unknown" && !collapsed && (
                    <div style={{ padding: `0 ${SPACE[4]}px ${SPACE[6]}px 22px`,
                                  color: "var(--textMut)", fontSize: TYPE.micro,
                                  lineHeight: 1.5 }}>
                      These will not render - the stack drops every LoRA whose family
                      it cannot identify before the sampler. Run a rescan (settings →
                      rescan folders) to identify one by hash, or drop a .metadata.json
                      sidecar beside the file.
                    </div>
                  )}
                  {!collapsed && (pickerView === "list" ? (
                    <div style={{ display: "flex", flexDirection: "column" }}>
                      {group.items.map((lora) => (
                        <LoraRow key={lora.name} lora={lora}
                                 reason={loraIncompatible(lora, profile, keys)}
                                 onClick={() => addInstalled(lora)} />
                      ))}
                    </div>
                  ) : (
                    <div style={{ display: "grid", gap: SPACE[8],
                                  gridTemplateColumns: "repeat(auto-fill, minmax(78px, 1fr))" }}>
                      {group.items.map((lora) => (
                        <LoraTile key={lora.name} lora={lora}
                                  reason={loraIncompatible(lora, profile, keys)}
                                  onClick={() => addInstalled(lora)} />
                      ))}
                    </div>
                  ))}
                </div>
              );
            }) : (
              <Row disabled>{searching
                ? `no installed LoRA matches “${filter.trim()}”`
                : "every installed LoRA already rides the chain"}</Row>
            )
          ) : (
            <>
          {/* Both densities map the same filtered, capped set - the search and
              the profile filter live upstream in installedAll, so they hold
              here without either view re-implementing them. */}
          {pickerView === "list" ? (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {installed.map((lora) => (
                <LoraRow key={lora.name} lora={lora}
                         onClick={() => addInstalled(lora)} />
              ))}
            </div>
          ) : (
            <div style={{ display: "grid", gap: SPACE[8],
                          gridTemplateColumns: "repeat(auto-fill, minmax(78px, 1fr))" }}>
              {installed.map((lora) => (
                <LoraTile key={lora.name} lora={lora}
                          onClick={() => addInstalled(lora)} />
              ))}
            </div>
          )}
          {!installed.length && (
            <Row disabled>No {profileLabel} LoRAs installed</Row>
          )}
            </>
          )}
        </Pop>
      )}
    </div>
  );

  return (
    <section ref={sectionRef} aria-label={`${recipe.label || recipe.id} LoRA chain`} style={{
      marginBottom: rail ? 0 : SPACE[8], minHeight: 0,
      // Rail: a flex child of the aside, not a 100%-height box - flex:1 fills
      // the aside exactly like height:100% did, and the chain's list inside
      // takes the leftover height and scrolls.
      display: "flex", flexDirection: "column",
      flex: rail ? "1 1 auto" : undefined,
      maxHeight: rail ? "100%" : undefined,
      // In the rail the <aside> IS the surface - it already owns the width, the
      // padding and the dividing border. Painting a second tinted, bordered box
      // inside it just draws a frame around a frame, and costs SPACE[10] of
      // width on the narrowest column in the app. In-flow (narrow layouts) the
      // chain sits among other content and still has to read as its own card.
      padding: rail ? 0 : SPACE[10],
      background: rail ? "transparent" : "rgba(255,255,255,0.025)",
      border: rail ? "none" : "1px solid var(--border)",
      borderRadius: rail ? 0 : RADIUS.card,
    }}>
      {rail ? (
        <>
          {/* The rail's head (2026-09-25): two tabs - what loads, and how it
              renders - with Fold Setup beside them. The shared segmented
              control, held to the row height. */}
          <div style={{ display: "flex", alignItems: "center", gap: SPACE[8],
                        height: HEIGHT.row, flexShrink: 0, minWidth: 0 }}>
            <SegmentedControl variant="flex" size="sm" ariaLabel="Setup view"
              value={shownTab} onChange={pickTab}
              style={{ flex: 1, minWidth: 0, height: HEIGHT.row, boxSizing: "border-box" }}
              options={[
                { v: "loras",
                  label: <>LoRAs<span style={TAB_COUNT}>{cards.length}</span></>,
                  buttonProps: { title: `LoRAs · ${cards.length} in the chain`,
                                 "aria-label": `LoRAs, ${cards.length}` } },
                { v: "render", disabled: !hasRender,
                  label: <>Render{renderTuned && (
                    <span data-render-dot="" aria-hidden="true" style={TAB_DOT} />)}</>,
                  buttonProps: {
                    title: !hasRender ? "Render · this model sets its own schedule"
                      : renderTuned ? "Render · sampler changed from the recipe" : "Render · sampler",
                    "aria-label": renderTuned ? "Render, changed" : "Render" } },
              ]} />
            {onFold && (
              <button type="button" onClick={onFold} title="Fold Setup" aria-label="Fold Setup"
                style={{ height: HEIGHT.row, width: HEIGHT.row, flexShrink: 0,
                         display: "inline-flex", alignItems: "center", justifyContent: "center",
                         padding: 0, cursor: "pointer", border: "1px solid var(--border)",
                         borderRadius: RADIUS.pill, background: "var(--bg2)",
                         color: "var(--textTer)" }}>
                <SidebarSimple size={ICON.control} weight="duotone"
                  style={{ transform: "scaleX(-1)" }} />
              </button>
            )}
          </div>
          {/* What the tab is for, and its own way home. The stack rule and
              revision the old head printed ride the tooltip. */}
          <div style={{ display: "flex", alignItems: "center", gap: SPACE[8],
                        height: HEIGHT.rail, marginTop: SPACE[16], marginBottom: SPACE[8],
                        minWidth: 0, flexShrink: 0 }}>
            <span title={shownTab === "loras"
                    ? [recipe.label || recipe.id,
                       recipe.lora_stack_revision && `stack revision ${recipe.lora_stack_revision}`,
                       "model enters at 1 · top applies first"].filter(Boolean).join(" · ")
                    : recipe.label || recipe.id}
                  style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis",
                           whiteSpace: "nowrap", fontSize: TYPE.ui, color: "var(--textSec)" }}>
              For <span style={{ color: "var(--text)", fontWeight: W.heading }}>
                {recipe.label || recipe.id}
              </span>
            </span>
            <div style={{ marginLeft: "auto", display: "flex", alignItems: "center",
                          gap: SPACE[4], flexShrink: 0 }}>
              {shownTab === "loras" && (
                <button type="button" onClick={toggleDensity}
                  title={densityLabel} aria-label={densityLabel} aria-pressed={compact}
                  style={{ height: HEIGHT.rail, width: HEIGHT.rail, display: "inline-flex",
                           alignItems: "center", justifyContent: "center", padding: 0,
                           cursor: "pointer", border: "none", borderRadius: RADIUS.input,
                           background: "transparent",
                           color: compact ? "var(--accent)" : "var(--textTer)" }}>
                  {densityIcon}
                </button>
              )}
              {shownTab === "loras" ? (
                <button type="button" onClick={onReset} title="Restore recipe defaults"
                  aria-label="Restore recipe defaults" style={CONTEXT_RESET}>
                  <ArrowCounterClockwise size={ICON.disclosure} weight="duotone" />Reset
                </button>
              ) : (
                <button type="button" onClick={resetRender || undefined} disabled={!resetRender}
                  title="Clear sampler changes" aria-label="Clear sampler changes"
                  style={{ ...CONTEXT_RESET, cursor: resetRender ? "pointer" : "default" }}>
                  <ArrowCounterClockwise size={ICON.disclosure} weight="duotone" />Reset
                </button>
              )}
            </div>
          </div>
        </>
      ) : (
      /* In flow: one line at any width - the lane's name gives way, the
         controls never wrap under it. */
      <div style={{ display: "flex", alignItems: "center", gap: SPACE[8],
                    marginBottom: SPACE[8], minWidth: 0 }}>
        <Faders size={14} weight="duotone" style={{ color: "var(--accent)", flexShrink: 0 }} />
        <span style={{ fontSize: TYPE.ui, fontWeight: W.heading, color: "var(--text)",
                       whiteSpace: "nowrap", flexShrink: 0 }}>
          LoRA chain
        </span>
        <span title={recipe.label || recipe.id}
              style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis",
                       whiteSpace: "nowrap", fontSize: TYPE.label, color: "var(--textTer)" }}>
          {recipe.label || recipe.id}
          <span style={{ fontFamily: "ui-monospace, Consolas, monospace", fontSize: 9,
                         color: "var(--textMut)", marginLeft: SPACE[8] }}>
            {recipe.lora_stack_revision}
          </span>
        </span>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: SPACE[4],
                      flexShrink: 0 }}>
          <button type="button" onClick={onReset} title="Restore recipe defaults"
            aria-label="Restore recipe defaults"
            style={{ height: 24, display: "inline-flex", alignItems: "center", gap: SPACE[4],
                     padding: `0 ${shrunk ? SPACE[4] : SPACE[6]}px`, border: "none",
                     background: "transparent", color: "var(--textTer)", fontFamily: FONT,
                     fontSize: TYPE.label, cursor: "pointer" }}>
            <ArrowCounterClockwise size={12} weight="duotone" />{shrunk ? "" : "Reset"}
          </button>
          {!shrunk && (
            <button type="button" onClick={toggleDensity}
              title={densityLabel} aria-label={densityLabel} aria-pressed={compact}
              style={{ height: 24, width: 24, display: "inline-flex", alignItems: "center",
                       justifyContent: "center", padding: 0, cursor: "pointer",
                       border: `1px solid ${compact ? "var(--accent)" : "var(--border)"}`,
                       borderRadius: RADIUS.control,
                       background: compact ? "var(--accentMut)" : "var(--bg2)",
                       color: compact ? "var(--accent)" : "var(--textTer)" }}>
              {densityIcon}
            </button>
          )}
          {(
            <button type="button" onClick={() => setCollapsed((v) => !v)}
              title={collapsed ? "expand the chain" : "collapse the chain"}
              aria-expanded={!collapsed}
              style={{ height: 24, width: 24, display: "inline-flex", alignItems: "center",
                       justifyContent: "center", padding: 0, cursor: "pointer",
                       border: "1px solid var(--border)", borderRadius: RADIUS.control,
                       background: "var(--bg2)", color: "var(--textTer)" }}>
              {collapsed ? <CaretDown size={ICON.disclosure} weight="bold" />
                         : <CaretUp size={ICON.disclosure} weight="bold" />}
            </button>
          )}
        </div>
      </div>
      )}

      {shrunk ? (
        // Collapsed: the stack stays legible as ordered thumbnails - what is
        // loaded and in what order - without the rows that eat the height.
        <>
        <button type="button" onClick={() => setCollapsed(false)}
          title="expand the LoRA chain"
          style={{ display: "grid", gap: SPACE[4], width: "100%", padding: 0,
                   gridTemplateColumns: "repeat(auto-fill, minmax(34px, 1fr))",
                   border: "none", background: "transparent", cursor: "pointer" }}>
          {chainGlyphs.map((item, i) => (
            <span key={`${item.name}-${i}`} title={`${i + 1}. ${item.label}`}
              style={{ position: "relative", display: "block",
                       opacity: item.enabled ? 1 : 0.35 }}>
              <LoraThumb src={item.thumb} fill />
              <span aria-hidden="true" style={{
                position: "absolute", left: 2, bottom: 1,
                fontFamily: "ui-monospace, Consolas, monospace", fontSize: 8,
                lineHeight: 1.4, padding: "0 3px", borderRadius: RADIUS.pill,
                background: "rgba(0,0,0,0.66)",
                color: item.enabled ? "var(--accent)" : "var(--textMut)",
              }}>{i + 1}</span>
            </span>
          ))}
          {chainGlyphs.length === 0 && (
            <span style={{ gridColumn: "1 / -1", fontFamily: FONT, fontSize: TYPE.label,
                           color: "var(--textMut)", textAlign: "left" }}>
              no LoRAs in the chain
            </span>
          )}
        </button>
        {/* The dial cards collapse with the chain, but an override never
            hides: while the chain is a glyph strip, a set dial still states
            itself here in accent. */}
        {allDials.some((dial) => isSet(dial.key)) && (
          <div title="expand the chain to change these"
               style={{ marginTop: SPACE[6],
                        fontFamily: "ui-monospace, Consolas, monospace", fontSize: 9,
                        lineHeight: 1.5, color: "var(--accent)" }}>
            {allDials.filter((dial) => isSet(dial.key))
              .map((dial) => `${dial.label.toLowerCase()} ${dialValueLabel(dial, resolvedDial(dial))}`)
              .join(" · ")}
          </div>
        )}
        {tuneAny && (
          <div title="expand the chain to change these"
               style={{ marginTop: SPACE[6],
                        fontFamily: "ui-monospace, Consolas, monospace", fontSize: 9,
                        lineHeight: 1.5, color: "var(--accent)" }}>
            sampler · {tuningLine(tuneOverrides)}
          </div>
        )}
        </>
      ) : (
        <>

      {/* The LoRAs tab - and, in flow, the whole chain. Both tab panes stay
          mounted and the idle one is display:none, so the Sampler card keeps
          fetching its seat (and its skeleton) whichever tab is showing. */}
      <div role={rail ? "region" : undefined} aria-label={rail ? "LoRAs" : undefined}
           hidden={shownTab !== "loras"}
           style={{ display: shownTab === "loras" ? "flex" : "none",
                    flexDirection: "column", minHeight: 0,
                    flex: rail ? "1 1 auto" : undefined }}>

      {/* 9.23a: recipe-level dials get a card in the column - same card
          shape as the chain's, same expand affordance. The
          collapsed card states its overrides; the drawer opens below the
          header, so what is under the cursor never moves mid-click. Pinned
          above the scroll list so the dials stay reachable at any scroll. */}
      {/* The style is chosen and named in the composer's style pill, the
          central command surface; this card no longer repeats it. It appears
          only for a recipe dial that no LoRA card owns - today every dial
          names its card through `stage` or `choices_from`. */}
      {recipeCardDials.length > 0 && (
        <div style={{ ...rowBase, display: "flex", flexDirection: "column",
                      alignItems: "stretch", gap: 0, marginBottom: SPACE[8] }}>
          <div style={CARD_HEAD_ROW}>
            {/* Identity Edit is about a face (UserFocus);
                the other recipes keep the sliders glyph. */}
            <CardLead>
              {recipe.id === "identity_edit"
                ? <UserFocus size={CARD_ICON} weight="duotone" />
                : <Palette size={CARD_ICON} weight="duotone" />}
            </CardLead>
            <div style={{ minWidth: 0 }}>
              <div title="model enters at 1 · top applies first"
                   style={{ ...CARD_TITLE, display: "block", textOverflow: "ellipsis" }}>
                Recipe dials
              </div>
            </div>
            {/* The way home travels with the dials. The 78 words of prose
                these dials used to carry stay in the InfoTips; what stays
                visible is the label, the override state, and the recipe's
                own number to come back to. */}
            {recipeCardDials.length > 0 && (
              <InfoTip text={"These override the recipe for this render only. Put a "
                + "dial back on the recipe's own number, or double-click a slider, and "
                + "the override goes away."} />
            )}
            {!openCards.recipe && recipeCardDials.length > 0 && (
              <span style={{ marginLeft: "auto", minWidth: 0, textAlign: "right",
                             // Wraps rather than truncates: at rail width the
                             // resolved numbers take a second line, and a
                             // hidden value is the one thing this line exists
                             // to prevent. Each line is CARD_LINE, so a wrap
                             // grows the card by one whole line.
                             whiteSpace: "normal", lineHeight: `${CARD_LINE}px`,
                             fontFamily: "ui-monospace, Consolas, monospace",
                             fontSize: TYPE.micro, color: "var(--textTer)" }}>
                {!recipeCardDials.some((dial) => isSet(dial.key)) && "follows the recipe · "}
                {recipeCardDials.map((dial, i) => (
                  <span key={dial.key}>
                    {i > 0 && " · "}
                    <span style={isSet(dial.key) ? { color: "var(--accent)" } : undefined}>
                      {dial.label.toLowerCase()} {dialValueLabel(dial, resolvedDial(dial))}
                    </span>
                  </span>
                ))}
              </span>
            )}
            {recipeCardDials.length > 0 && (
              <button type="button" onClick={() => toggleCard("recipe")}
                aria-expanded={!!openCards.recipe}
                aria-label={`${recipe.label || recipe.id} recipe dials`}
                title={openCards.recipe ? "collapse the recipe dials"
                                        : "expand the recipe dials"}
                style={{ ...CARD_CHEVRON, marginLeft: "auto" }}>
                <AccordionChevron open={!!openCards.recipe} />
              </button>
            )}
          </div>
          {recipeCardDials.length > 0 && (
            <AccordionPanel open={!!openCards.recipe}>
              <div style={{ ...CARD_DRAWER, gap: SPACE[16] }}>
                {recipeCardDials.map(renderDialRow)}
              </div>
            </AccordionPanel>
          )}
        </div>
      )}
      {!rail && samplerCard}
      {/* In the rail the list takes only the height its cards need, so Add
          sits right under the last card; past the rail's height it scrolls
          and Add stays in view beneath it. */}
      <div className="px-scroll" ref={listRef}
           style={{ display: "flex", flexDirection: "column",
                    gap: SPACE[8], minHeight: 0, position: "relative",
                    maxHeight: rail ? undefined : "min(280px, 34dvh)",
                    flex: rail ? "0 1 auto" : undefined,
                    // Scrolling is frozen for the length of a drag: the row
                    // offsets are measured once at grab time, and letting the
                    // list move under them would aim the pill at the wrong gap.
                    overflowY: drag ? "hidden" : "auto",
                    userSelect: drag ? "none" : undefined }}>
        {drag && dropPillTop() !== null && (
          <div aria-hidden="true"
               style={{ position: "absolute", left: SPACE[8], right: SPACE[8],
                        top: 0, transform: `translateY(${dropPillTop()}px)`,
                        height: PILL_H, borderRadius: 999,
                        background: "var(--accent)", boxShadow: SHADOW.glow,
                        // under the lifted row (z 3), over the static ones
                        zIndex: 2, pointerEvents: "none",
                        transition: `transform ${MOTION.state}` }} />
        )}
        {source && (
          // How the picked character reaches this H3 still: read-only, and
          // dimmed when the build has no reference input to carry the photo.
          // The same card as the chain's: one line compact, two lines full.
          <div key={source.id} title={source.why}
               style={{ ...(compact ? compactRow : rowBase),
                        gridTemplateColumns: `${CARD_LEAD}px minmax(0,1fr)`,
                        gridAutoRows: compact ? CARD_CONTROL : CARD_HEAD,
                        background: source.state === "runs" ? "var(--bg2)" : "transparent",
                        opacity: source.state === "runs" ? 1 : 0.55 }}>
            <span style={{ height: "100%", display: "inline-flex", alignItems: "center",
                           justifyContent: "center", color: "var(--textTer)" }}>
              <UserCircle size={CARD_ICON} weight="duotone" />
            </span>
            <div style={{ minWidth: 0 }}>
              <div style={cardLabelStyle(source.state === "runs")}>{source.name}</div>
              {!compact && <div style={cardSubStyle}>{source.why}</div>}
            </div>
          </div>
        )}
        {cards.map(renderCard)}
      </div>

      {addControl}
      </div>

      {/* The Render tab: the Sampler card, resting shut on its summary. */}
      {rail && (
        <div role="region" aria-label="Render" hidden={shownTab !== "render"}
             className="px-scroll"
             style={{ display: shownTab === "render" ? "flex" : "none",
                      flexDirection: "column", minHeight: 0, flex: "1 1 auto",
                      overflowY: "auto" }}>
          {samplerCard}
          {hasFinish && <FinishSection finish={finish} error={finishError} onChange={onFinish}
            onSettings={onFinishSettings} rowStyle={compactRow} />}
        </div>
      )}

        </>
      )}
    </section>
  );
};

export const IdentityModelNotice = ({ opts, options, onClear }) => {
  const character = opts.character && (options?.characters || [])
    .find((item) => item.id === opts.character);
  const refs = (opts.refs || []).filter((ref) => ref.kind === "identity" && ref.file);
  if (!opts.character && !refs.length) return null;
  return (
    <div role="status" style={{ marginBottom: SPACE[8], padding: SPACE[8],
      border: "1px solid var(--border)", borderRadius: RADIUS.input,
      fontSize: TYPE.label, lineHeight: 1.45 }}>
      <div style={{ color: "var(--text)", overflowWrap: "anywhere" }}>
        {opts.character ? `Character attached: ${character?.name || opts.character}`
          : `Identity reference attached: ${refs.map((ref) => ref.file.split(/[\\/]/).pop()).join(", ")}`}
      </div>
      <div style={{ color: "var(--textTer)", marginTop: SPACE[4] }}>
        This limits which models can keep the person's likeness. Remove the identity
        attachment to choose freely.
      </div>
      <Btn size="sm" onClick={onClear} style={{ marginTop: SPACE[8] }}
        icon={<CreationIcon icon={<X />} />}>
        Clear identity attachment
      </Btn>
    </div>
  );
};

export const ComposerBar = ({ opts, setOpts, selectCharacter, clearIdentitySources,
                              selectIdentityReference, addReference, deleteCharacter,
                              options, onNewCharacter, onEditCharacter, refreshOptions,
                              selectSavedStyle, onNewStyle, onEditStyle, onStyleFromImage,
                              promptEnhance = true, mediaMode = "image", onMediaModeChange,
                              video, audio, history, onFileProblem }) => {
  const [pop, setPop] = useState(null);        // model|style|char|size|ref
  const [browseMedia, setBrowseMedia] = useState(mediaMode);
  const isVideo = mediaMode === "video";
  const isSound = mediaMode === "sound";
  const [refKind, setRefKind] = useState("style");
  const [filter, setFilter] = useState("");
  const [refSort, setRefSort] = useState("new");   // new|old|name
  // The model picker is two levels: a short shelf of families, then that
  // family's own builds. null = the shelf. A long flat list of every installed
  // file was the thing nobody could find anything in.
  const [familyOpen, setFamilyOpen] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [refError, setRefError] = useState(null);
  const [deletingCharacter, setDeletingCharacter] = useState(null);
  const [characterDeleteError, setCharacterDeleteError] = useState(null);
  const fileRef = useRef(null);
  const uploadKindRef = useRef("style");
  // 9.66: "from image" reads a render's ComfyUI metadata into a style draft.
  // Its own input beside fileRef - the shared one uploads to ComfyUI/input,
  // which is reference plumbing, not style intake.
  const styleImageRef = useRef(null);
  const [styleImageError, setStyleImageError] = useState(null);
  const [styleImageBusy, setStyleImageBusy] = useState(false);

  const open = (p) => {
    setPop(pop === p ? null : p);
    setFilter("");
    if (p === "model") setBrowseMedia(mediaMode);
    // Reopen the picker on the family the current model belongs to, so the
    // shelf is not a step backwards once a choice has been made.
    if (p === "model")
      setFamilyOpen(opts.model
        ? (((options && options.model_meta) || {})[opts.model] || {}).family || null
        : null);
    if (p === "char") setCharacterDeleteError(null);
    if (p === "ref") setRefError(null);
  };
  const recipes = (options && options.recipes) || [];
  const recipeById = (id) => recipes.find((recipe) => recipe.id === id);
  const hasIdentityRef = (opts.refs || []).some((r) => r.kind === "identity" && r.file);
  const hasIdentitySource = !!opts.character || hasIdentityRef;
  // Identity Edit is a Krea 2 recipe. Everything else stays on the shelf greyed
  // instead of filtered away: a collection that silently shrinks to one family
  // reads as models having gone missing from disk, not as a mode narrowing what
  // can run. The store already clears an incompatible selection when identity
  // engages (identityCompatibleSelections), so nothing here can be left picked.
  // MiniMax H3 is the exemption (9.67): its builds take the anchor's photo as
  // a native reference - h3_ref_still on a ref2va build, the plain caption on
  // fl2va - so the character locks nothing in this family.
  const identityBlocked = (m) => hasIdentitySource && m.family !== "minimax_h3" &&
    !(m.family === "krea2" && (m.compatible_recipes || []).includes("identity_edit"));
  // The H3 ref2va still is the one model row that NEEDS the anchor: with no
  // character there is no reference to carry. Read off the recipe rows'
  // needs_character flag (/api/options), matched by family+variant so
  // identity_edit - which declares no variants - never greys a Krea 2 row.
  // A hybrid fl2va/ref2va build switches to its fl2va still unanchored.
  const needsCharModel = (m) => !opts.character &&
    !(m.lanes || []).includes("fl2va") &&
    recipes.some((r) => r.needs_character && r.family === m.family &&
                 (r.variants || []).includes(m.variant));
  const styleKey = ["realism", "anime", "fantasy"].includes(opts.style)
    ? opts.style : "realism";
  const quality = opts.quality === "refined" ? "refined" : "standard";
  const STYLES = [
    { key: "realism", label: "Realism", Icon: Lightning },
    { key: "anime", label: "Anime", Icon: Palette },
    { key: "fantasy", label: "Fantasy", Icon: Sparkle },
  ];
  const selectedStyle = STYLES.find((style) => style.key === styleKey) || STYLES[0];
  // Canvas megapixels. Seven values plus auto fills two rows of four exactly,
  // which is why the ladder is this length. The list is not closed, though:
  // the server accepts 0.1 to 8, and a saved style can carry anything in that
  // range ported from a ComfyUI graph - Ultra Realism's 5.9 arrived that way.
  // Off-ladder values get the full-width slot rather than a ninth cell, so the
  // grid never ends in one orphan button.
  const MP_LADDER = [1, 1.5, 2, 3, 4, 6, 8];
  const customMp = Number(opts.mp) > 0 && !MP_LADDER.includes(Number(opts.mp))
    ? Number(opts.mp) : null;
  // A recipe can cap the ladder (h3_still tops out at its native 2K): rungs
  // above the cap render disabled and name it, and a stored mp above it reads
  // out the clamped canvas rather than promising one the model cannot render.
  const cappedRecipe = recipeById(opts.engine);
  const mpCap = (cappedRecipe && cappedRecipe.mp_cap) || null;
  const mpCapTitle = mpCap
    ? `${cappedRecipe.label} tops out at ${(((options || {}).defaults || {})[opts.engine] || {}).mp ?? mpCap} MP`
    : "";
  const canvasDims = opts.aspect && opts.mp
    ? dimsFor(opts.aspect, mpCap ? Math.min(Number(opts.mp), mpCap) : Number(opts.mp))
    : null;
  const savedStyles = (options && options.saved_styles) || [];
  // The ACTIVE saved style, gated on availability the same way the store and
  // the server gate it - so the pill can never name a style that will not run.
  const activeSavedStyle = savedStyles.find(
    (s) => s.id === opts.saved_style && s.available) || null;
  // No identity guard: the rows themselves disable styles whose model cannot
  // carry the identity patch, and the store heals the rest.
  const chooseSavedStyle = (id) => {
    selectSavedStyle(id);
    setFilter(""); setPop(null);
  };
  const selectedModelMeta = ((options && options.model_meta) || {})[opts.model] || {};

  /* ── the saved-style shelf, organised by model family ──────────────────
     A saved style SETS the model (selectSavedStyle), so the family is the
     fact that separates one from the next and the axis the shelf is built
     on. Chips filter, breakers label, and the family you are currently on
     leads - which is the whole of "I can't tell which of these is MiniMax".
     `null` on the chip means the family of the model you are on, so opening
     the shelf lands on your own styles without a click; "All" is one chip
     away, because picking a style is also HOW you change family. */
  const savedFamilyOf = (s) =>
    (((options && options.model_meta) || {})[s.model] || {}).family || "unknown";
  const currentFamily = selectedModelMeta.family || null;
  const savedFamilies = [...new Set(savedStyles.map(savedFamilyOf))]
    .sort((a, b) => (a === currentFamily ? -1 : b === currentFamily ? 1 : 0) ||
                    familyName(a).localeCompare(familyName(b)));
  const [savedFamily, setSavedFamily] = useState(null);
  // A chip for a family that no longer has styles (or a model change that
  // moved the shelf under you) must not leave an empty list with no reason.
  const activeFamily = savedFamily && savedFamilies.includes(savedFamily)
    ? savedFamily
    : savedFamily === "all"
      ? "all"
      : (currentFamily && savedFamilies.includes(currentFamily))
        ? currentFamily : "all";
  const savedStyleGroups = savedFamilies
    .filter((f) => activeFamily === "all" || f === activeFamily)
    .map((family) => ({
      family,
      label: familyName(family),
      current: family === currentFamily,
      items: savedStyles.filter((s) => savedFamilyOf(s) === family),
    }))
    .filter((g) => g.items.length);
  const modelLabel = opts.model ? (selectedModelMeta.title || short(opts.model))
    : "let Pixal choose";
  const identityRecipe = recipeById("identity_edit");
  const identityAvailable = !!identityRecipe?.available;
  const identityMissing = (identityRecipe?.missing || []).join("\n");

  // Krea 2 owns no Anime or Fantasy graph, but its photo recipe can still be
  // DIRECTED into either - the server sends the register as craft direction.
  // So the choice is real on Krea; it just isn't a different graph, and it
  // needs none of Z-Image's anime/fantasy assets on disk. The identity graph
  // is a Krea 2 recipe too, so an identity source takes the same direction.
  const styleDirected = (style) => style !== "realism" &&
    (hasIdentitySource || selectedModelMeta.family === "krea2");

  // A DIRECTED style and Cinematic are both craft direction the brain writes
  // into the scene. With Prompt Enhance off the user's words go to the sampler
  // untouched - so there is nowhere for that direction to land, and the render
  // silently came back straight and un-styled while the pill still claimed it.
  // Say so instead: never show a pick the render will not honour.
  const craftNeedsBrain = !promptEnhance;

  const styleAvailable = (style) => styleDirected(style) ? true
    : style === "realism"
      ? hasIdentitySource ||
        ["realism", "realism_ii", "zimage"].some((id) => recipeById(id)?.available)
      : !!recipeById(style)?.available;

  // The selected model is authoritative. Z-Image Turbo uses Realism; Z-Image
  // Base can also run Anime and Fantasy on their own graphs.
  const styleAllowedByModel = (style) => {
    if (!opts.model) return true;
    if (selectedModelMeta.family === "krea2") return true;
    if (selectedModelMeta.family === "zimage" && selectedModelMeta.variant === "turbo")
      return style === "realism";
    if (selectedModelMeta.family === "zimage" && selectedModelMeta.variant === "base")
      return true;
    // Qwen-Image renders one way. Realism stays lit so the pill matches what
    // withExecutionRecipe pins it to, rather than leaving every style inert.
    if (selectedModelMeta.family === "qwen_image") return style === "realism";
    // MOSS-Image: the same one-graph pin as Qwen-Image.
    if (selectedModelMeta.family === "moss_image") return style === "realism";
    // Anima draws anime and only anime; lighting Anime keeps the pill honest
    // about what withExecutionRecipe pins it to.
    if (selectedModelMeta.family === "anima") return style === "anime";
    // MiniMax H3 renders one still way; Realism stays lit so the pill matches
    // what withExecutionRecipe pins it to (the qwen_image pattern).
    if (selectedModelMeta.family === "minimax_h3") return style === "realism";
    const compatible = selectedModelMeta.compatible_recipes || [];
    return style === "realism"
      ? compatible.some((id) => ["realism", "realism_ii", "zimage"].includes(id))
      : compatible.includes(style);
  };
  // Refined is per-family: Realism II on Krea 2, the in-family 2x latent
  // refine on a MiniMax H3 build - each gated on its own recipe's
  // availability. On H3 the id depends on the LANE: an anchored ref2va build
  // refines through h3_ref_still_2x (9.84). Naming h3_still_2x for every H3
  // model is what let this control render enabled and tagged "two-pass
  // finish" on the one lane whose chooser ignored it, so the row must follow
  // the same condition store.js routes on - family, variant AND character.
  const refinedRecipeId = selectedModelMeta.family !== "minimax_h3"
    ? "realism_ii"
    : (selectedModelMeta.variant === "ref2va" && opts.character
        ? "h3_ref_still_2x" : "h3_still_2x");
  const refinedAvailable = !!recipeById(refinedRecipeId)?.available &&
    (selectedModelMeta.family === "minimax_h3" || !opts.model ||
     selectedModelMeta.family === "krea2");

  const chooseStyle = (style) => {
    if (!styleAvailable(style) || !styleAllowedByModel(style)) return;
    const nextQuality = style === "realism" && (quality !== "refined" || refinedAvailable)
      ? quality : "standard";
    setOpts({ style, quality: nextQuality });
    setFilter(""); setPop(null);
  };

  const chooseQuality = (nextQuality) => {
    if (hasIdentitySource || styleKey !== "realism" ||
        (nextQuality === "refined" && !refinedAvailable)) return;
    setOpts({ quality: nextQuality });
    setFilter(""); setPop(null);
  };

  const chooseModel = (n, m) => {
    if (!m.supported || identityBlocked(m) || needsCharModel(m)) return;
    onMediaModeChange?.("image");
    setOpts({ model: n }); setPop(null);
  };

  const clearModel = () => {
    onMediaModeChange?.("image");
    setOpts({ model: "" }); setFilter(""); setFamilyOpen(null); setPop(null);
  };

  // Every model this composer could legitimately offer, before the two-level
  // navigation narrows it. source_only models (Qwen Image Edit) have no
  // text-to-image path: they are reached from a finished frame's edit action.
  const pickableModels = options ? options.models.filter((n) => {
    const m = (options.model_meta || {})[n] || {};
    return !!m.supported && !m.source_only;
  }) : [];

  const matchesFilter = (n) => {
    const m = (options.model_meta || {})[n] || {};
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    return (m.title || short(n)).toLowerCase().includes(q) ||
      n.toLowerCase().includes(q) ||
      (m.base || "").toLowerCase().includes(q) ||
      familyName(m.family).toLowerCase().includes(q);
  };

  // Families become the folders. Ordered by how many builds each holds, so the
  // collection someone actually invested in leads.
  const families = useMemo(() => {
    const by = new Map();
    for (const n of pickableModels) {
      const m = (options.model_meta || {})[n] || {};
      const key = m.family || "unknown";
      if (!by.has(key))
        by.set(key, { key, label: familyName(key), models: [], isNew: false,
                      thumb: null, counts: new Map(), pickable: 0 });
      const group = by.get(key);
      group.models.push(n);
      if (!identityBlocked(m) && !needsCharModel(m)) group.pickable += 1;
      const variant = modelVariantName(m);
      if (variant) group.counts.set(variant, (group.counts.get(variant) || 0) + 1);
      if (m.is_new) group.isNew = true;
      if (!group.thumb && m.thumb) group.thumb = m.thumb;
    }
    return [...by.values()].map((group) => ({
      ...group,
      // Dimmed, not dropped - the folder still opens so its builds stay visible.
      blocked: group.pickable === 0,
      variants: [...group.counts.entries()]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    })).sort((a, b) => b.models.length - a.models.length ||
      a.label.localeCompare(b.label));
  }, [pickableModels.join("|"), options && options.model_meta, hasIdentitySource]);

  const searching = !!filter.trim();
  const modelList = searching
    ? pickableModels.filter(matchesFilter)
    : familyOpen
      ? pickableModels.filter((n) =>
        (((options || {}).model_meta || {})[n] || {}).family === familyOpen)
      : [];

  // Inside a family, split by variant. Z-Image Base and Turbo are different
  // schedules, not just different weights, so they are the real choice being
  // made here - interleaving them alphabetically hides it.
  const modelGroups = useMemo(() => {
    if (searching || !familyOpen) return [{ variant: "", models: modelList }];
    const by = new Map();
    for (const n of modelList) {
      const key = modelVariantName(((options || {}).model_meta || {})[n]);
      if (!by.has(key)) by.set(key, []);
      by.get(key).push(n);
    }
    const groups = [...by.entries()].map(([variant, models]) => ({
      variant, models,
      // The packaging is only worth a tag when it tells the rows apart; five
      // rows all labelled "safetensors" is just noise down the right edge.
      mixedFormats: new Set(models.map((n) =>
        ((options || {}).model_meta || {})[n]?.format)).size > 1,
    }));
    if (groups.length < 2) return [{ variant: "", models: modelList }];
    return groups.sort((a, b) => a.variant.localeCompare(b.variant));
  }, [modelList.join("|"), searching, familyOpen, options && options.model_meta]);
  // ComfyUI/input is a junk drawer that only grows - newest-first alone stops
  // being findable the moment the thing you want is not from today.
  const inputAll = useMemo(() => inputImages(options), [options]);
  const inputList = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const byName = (a, b) => a.name.localeCompare(b.name);
    const rows = q ? inputAll.filter((image) => image.name.toLowerCase().includes(q))
                   : inputAll.slice();
    return rows.sort(
      refSort === "name" ? byName
        : refSort === "old" ? (a, b) => (a.mtime || 0) - (b.mtime || 0) || byName(a, b)
          : (a, b) => (b.mtime || 0) - (a.mtime || 0) || byName(a, b));
  }, [inputAll, filter, refSort]);

  // Everything the next render will actually carry, in one place. The edit
  // source rides along because it is picked from this same popup, even though
  // it is a source and not a reference.
  const attachedNow = useMemo(() => [
    ...(opts.refs || []).map((ref) => ({ kind: ref.kind, file: ref.file })),
    ...(opts.editSource ? [{ kind: "edit", file: opts.editSource }] : []),
  ], [opts.refs, opts.editSource]);

  const detachRef = (item) => {
    if (item.kind === "edit") return setOpts({ editSource: "" });
    if (item.kind === "identity" && selectIdentityReference)
      return selectIdentityReference("");
    setOpts({ refs: (opts.refs || []).filter(
      (ref) => !(ref.kind === item.kind && ref.file === item.file)) });
  };

  const addRef = (kind, file) => {
    // Picking under "edit photo" arms the next message as an edit instruction
    // instead of attaching a reference - one source at a time, so it replaces.
    if (kind === "edit") {
      setOpts({ editSource: file });
      setRefError(null);
      setPop(null); setFilter("");
      return true;
    }
    const added = addReference
      ? addReference(kind, file)
      : kind === "identity" ? selectIdentityReference(file)
        : (setOpts({ refs: [...(opts.refs || []), { kind, file }] }), true);
    if (!added) {
      setRefError(kind === "identity"
        ? "Identity Edit is unavailable with the currently installed recipe assets."
        : "That reference could not be attached.");
      return false;
    }
    setRefError(null);
    setPop(null); setFilter("");
    return true;
  };
  const doRetag = async (image, kind) => {
    setRefError(null);
    try {
      await setInputRefType(image.name, kind);
      if (refreshOptions) await refreshOptions();
    } catch (error) {
      setRefError(error?.message || "The reference type could not be saved.");
    }
  };

  // 9.66: a render file -> a style draft. The server reads the embedded
  // ComfyUI metadata and answers a draft + what it could not map; the draft
  // opens in the style editor (Chat owns the form) and saving stays the
  // editor's own button. No metadata is an answer, not a crash.
  const doStyleFromImage = async (f) => {
    if (!f) return;
    setStyleImageBusy(true); setStyleImageError(null);
    try {
      const r = await styleFromImage(f);
      if (!r?.ok) {
        setStyleImageError(r?.error || "no render metadata in that image");
        return;
      }
      setPop(null);
      onStyleFromImage && onStyleFromImage(r);
    } catch (error) {
      setStyleImageError("the image could not be read");
    } finally {
      setStyleImageBusy(false);
    }
  };

  const doUpload = async (f, kind) => {
    if (!f) return;
    const problem = referenceFileProblem(f, { media: "image", model: modelLabel });
    if (problem) { setPop(null); onFileProblem?.(problem); return; }
    setUploading(true); setRefError(null);
    try {
      const image = await upload(f, kind === "edit" ? "" : kind);
      if (refreshOptions) await refreshOptions();
      addRef(kind, image.name);
    } catch (error) {
      setRefError(error?.message || "The image could not be uploaded.");
    } finally {
      setUploading(false);
    }
  };

  const removeCharacter = async (character) => {
    const confirmed = window.confirm(
      `Delete the "${character.name}" character anchor?\n\n` +
      "This removes only the anchor. Its source image stays in ComfyUI/input.");
    if (!confirmed) return;
    setDeletingCharacter(character.id);
    setCharacterDeleteError(null);
    const result = await deleteCharacter(character.id);
    if (!result?.ok)
      setCharacterDeleteError(result?.error || "Could not delete the character anchor.");
    setDeletingCharacter(null);
  };

  const defaultRecipeId = hasIdentitySource ? "identity_edit"
    : quality === "refined" ? "realism_ii"
    : styleKey === "anime" || styleKey === "fantasy" ? styleKey : "realism";
  const defaultModel = recipeById(defaultRecipeId)?.default_model || "";
  const openFamily = families.find((f) => f.key === familyOpen);

  const modelChoices = options ? (
    <>
      {/* The recommended path, stated as what it does rather than as a shrug. */}
      <Row sel={!opts.model} onClick={clearModel}
           style={{ alignItems: "flex-start", border: `1px solid ${!opts.model
             ? "var(--accent)" : "var(--border)"}`, borderRadius: RADIUS.input,
             padding: `${SPACE[8]}px ${SPACE[10]}px`, marginBottom: SPACE[8] }}>
        <Sparkle size={16} weight="duotone" style={{ flexShrink: 0, marginTop: 1 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: SPACE[6] }}>
            <span style={{ color: "var(--text)" }}>Let Pixal choose</span>
            <span style={{ fontFamily: "ui-monospace, Consolas, monospace",
                           fontSize: 9, color: "var(--accent)" }}>recommended</span>
          </div>
          <div style={{ marginTop: 2, fontSize: TYPE.label, lineHeight: 1.45,
                        color: "var(--textTer)", whiteSpace: "normal" }}>
            {hasIdentitySource
              ? "Choose a model that keeps your identity attachment's likeness."
              : "Start with a model and render settings matched to your prompt."}
          </div>
        </div>
      </Row>

      <IdentityModelNotice opts={opts} options={options} onClear={clearIdentitySources} />

      <FilterInput value={filter} onChange={setFilter}
                   placeholder="Search" label="Search image models" icon={<MagnifyingGlass size={14} />} />

      {/* Level 1: the family shelf. Skipped entirely while searching. */}
      {!searching && !familyOpen && (
        families.length ? (
          <div style={{ display: "grid", gap: SPACE[8], marginTop: 12,
                        gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))" }}>
            {families.map((family) => (
              <FamilyCard key={family.key} family={family}
                          preview={family.models.map((n) => options.model_meta?.[n]?.thumb).find(Boolean)}
                          selected={selectedModelMeta.family === family.key}
                          onClick={() => setFamilyOpen(family.key)} />
            ))}
          </div>
        ) : (
          <div style={{ padding: `${SPACE[10]}px ${SPACE[8]}px`, color: "var(--textTer)",
                        fontSize: TYPE.label, lineHeight: 1.4 }}>
            No installed model has a supported Pixal profile yet.
          </div>
        )
      )}

      {/* Level 2 header: where you are, and the way back. */}
      {!searching && openFamily && (
        <Row onClick={() => setFamilyOpen(null)} style={{ marginBottom: SPACE[4] }}>
          <CaretLeft size={12} weight="bold" />
          <span style={{ color: "var(--text)" }}>{openFamily.label}</span>
          <Tag>{openFamily.models.length} installed · all families</Tag>
        </Row>
      )}

      {searching && (
        <div style={{ padding: `0 ${SPACE[8]}px ${SPACE[6]}px`, color: "var(--textTer)",
                      fontSize: TYPE.label }}>
          {modelList.length} {modelList.length === 1 ? "match" : "matches"} across every family
        </div>
      )}

      {modelGroups.map((group) => (
        <div key={group.variant || "all"}>
          {group.variant && (
            <div style={{ padding: `${SPACE[6]}px ${SPACE[8]}px 2px`,
                          fontFamily: "ui-monospace, Consolas, monospace",
                          fontSize: 9, letterSpacing: 0.4, textTransform: "uppercase",
                          color: "var(--textTer)" }}>
              {group.variant}
            </div>
          )}
          {group.models.map((n) => {
        const m = (options.model_meta || {})[n] || {};
        const recipeDefault = defaultModel === n;
        const variant = modelVariantName(m);
        // Say the thing the reader does not already have. Searching spans
        // families, so name the family; a variant heading above already names
        // the variant, so fall back to the packaging.
        const familyLabel = searching
          ? `${familyName(m.family)}${variant ? ` ${variant}` : ""}`
          : group.variant ? (group.mixedFormats ? m.format || "" : "")
          : variant || familyName(m.family);
        const blocked = identityBlocked(m);
        const needsChar = needsCharModel(m);
        return (
          <Row key={n} sel={opts.model === n} disabled={blocked || needsChar}
               title={blocked
                 ? `${n}\n\nIdentity Edit runs on Krea 2. Clear the character or identity reference to pick this model.`
                 : needsChar
                 ? `${n}\n\nNeeds an active character - the reference photo is the identity.`
                 : n}
               onClick={() => chooseModel(n, m)}
               style={{ border: `1px solid ${opts.model === n ? "var(--accent)" : "var(--border)"}`,
                 borderRadius: 14, padding: 14, marginTop: 8, background: "var(--surfaceInset)" }}>
            <LoraThumb src={m.thumb} size={36} Glyph={Monitor} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: SPACE[6],
                            minWidth: 0 }}>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis",
                               whiteSpace: "nowrap" }}>
                  {m.title || short(n)}
                </span>
                {m.is_new && <NewChip />}
              </div>
              <div style={{ fontFamily: "ui-monospace, Consolas, monospace",
                            fontSize: 9, color: "var(--textTer)",
                            overflow: "hidden", textOverflow: "ellipsis",
                            whiteSpace: "nowrap" }}>
                {m.title ? short(n) : (m.base || familyName(m.family))}
              </div>
              {m.profile_id && (
                <div style={{ marginTop: 2, fontSize: 9, color: "var(--accent)",
                              lineHeight: 1.3 }}>
                  tuned Pixal profile · {m.steps ? `${m.steps} steps · ` : ""}settings included
                </div>
              )}
            </div>
            <Tag>{blocked ? "not for identity"
              : needsChar ? "needs character"
              : recipeDefault ? "profile default"
              : quality === "refined" ? "refined profile"
              : familyLabel}</Tag>
          </Row>
        );
          })}
        </div>
      ))}
      {(searching || familyOpen) && modelList.length === 0 && (
        <div style={{ padding: `${SPACE[10]}px ${SPACE[8]}px`, color: "var(--textTer)",
                      fontSize: TYPE.label, lineHeight: 1.4 }}>
          {searching ? `No installed model matches “${filter.trim()}”.`
                     : "Nothing installed in this family yet."}
        </div>
      )}
    </>
  ) : null;

  return (
    <>
      <style>{CREATION_MOTION_CSS}</style>
      <div style={{ display: "flex", alignItems: "center", gap: SPACE[6], flexWrap: "wrap" }}>
        {isSound ? <AudioSources audio={audio} onFileProblem={onFileProblem} /> : isVideo
          ? <VideoSources video={video} history={history} options={options} refreshOptions={refreshOptions}
              onNewCharacter={onNewCharacter} onFileProblem={onFileProblem} /> : refControl()}
        {/* Primary choice: installed model. Technical recipe IDs stay hidden. */}
        <div style={{ position: "relative" }}>
          <PillBtn Icon={isSound ? <Waveform weight="duotone" /> : isVideo ? <FilmSlate weight="duotone" /> : <ImageSquare weight="duotone" />}
                   label={isSound ? soundModel(audio.draft.mode).label : isVideo ? videoChipLabel(video.model) : modelLabel}
                   title={isSound ? "Sound model" : isVideo ? "Video model" : "Image model"}
                   maxWidth={300} active={isSound || isVideo || !!opts.model} expanded={pop === "model"} onClick={() => open("model")}>
            <CaretDown size={11} weight="bold" style={{ opacity: 0.6 }} />
          </PillBtn>
          {pop === "model" && (
            <ModelBrowser media={browseMedia} onMediaChange={setBrowseMedia} onClose={() => setPop(null)}>
              {browseMedia === "image" ? modelChoices : browseMedia === "sound" ? <SoundModelChoices audio={audio}
                selected={isSound ? audio.draft.mode : null} onSelect={(id) => {
                  audio.select(id); onMediaModeChange?.("sound"); setPop(null);
                }} /> : <VideoModelChoices options={options}
                refreshOptions={refreshOptions}
                selected={isVideo ? video.model : null} onSelect={(model) => {
                  video.select(model); onMediaModeChange?.("video"); setPop(null);
                }} />}
            </ModelBrowser>
          )}
        </div>

        {/* Video's LoRAs and sampler live in the rail beside the chat, where
            every image model keeps them (2026-09-16); the pill holds what is
            specific to a clip - canvas, length, the 2x, its seed. */}
        {isSound ? <AudioSettings audio={audio} /> : isVideo ? <VideoSettings video={video} /> : <>
        {/* Creative direction is independent of model family. */}
        <div style={{ position: "relative" }}>
          <PillBtn Icon={hasIdentitySource
                     ? <UserCircle weight="duotone" />
                     : selectedStyle
                       ? <selectedStyle.Icon weight="duotone" />
                       : <Palette weight="duotone" />}
                   label={`style · ${hasIdentitySource
                     ? `identity${!craftNeedsBrain && styleDirected(styleKey)
                         ? ` · ${selectedStyle.label.toLowerCase()}` : ""}`
                     : activeSavedStyle ? activeSavedStyle.name
                     : `${(craftNeedsBrain && styleDirected(styleKey)
                           ? "realism" : selectedStyle.label.toLowerCase())}${
                         quality === "refined" ? " · refined" : ""}`}${
                       opts.cinematic && !craftNeedsBrain ? " · cinematic" : ""}`}
                   title={hasIdentitySource
                     ? "Identity runs on Krea 2; Anime and Fantasy are directed into the identity render"
                     : "Choose a visual style"}
                   active={hasIdentitySource || !!selectedStyle} expanded={pop === "style"}
                   onClick={() => open("style")}>
            <CaretDown size={11} weight="bold" style={{ opacity: 0.6 }} />
          </PillBtn>
          {pop === "style" && (
            <Pop title="Visual style" onClose={() => setPop(null)} wide>
              <div style={{ padding: `0 ${SPACE[8]}px ${SPACE[8]}px`, color: "var(--textTer)",
                            fontSize: TYPE.label, lineHeight: 1.4 }}>
                {hasIdentitySource
                  ? "Keep your character while changing the look of the scene."
                  : activeSavedStyle
                    ? `Using ${activeSavedStyle.name}. Choose a look below to change it.`
                    // "Which of these work with my model?" has no answer while
                    // the shelf stays silent about the rule, so state it: a
                    // saved style carries its own model and switches to it.
                    : "Built-in styles keep your model. Saved styles include a model."}
              </div>
              {STYLES.map((style) => {
                const assetsReady = styleAvailable(style.key);
                const modelAllows = styleAllowedByModel(style.key);
                // a directed style exists only in the brain's craft direction
                const needsBrain = craftNeedsBrain && styleDirected(style.key);
                const available = assetsReady && modelAllows && !needsBrain;
                return (
                  <Row key={style.key} sel={!activeSavedStyle && styleKey === style.key}
                       disabled={!available}
                       title={!assetsReady ? `${style.label} assets are missing`
                         : !modelAllows ? `${modelLabel} supports Realism only`
                         : needsBrain
                           ? `${modelLabel} has no ${style.label} graph, so this style is written into the scene - turn Prompt enhance on to use it`
                           : undefined}
                       onClick={() => chooseStyle(style.key)}>
                    <style.Icon size={12} weight="duotone" />
                    <span>{style.label}</span>
                    <Tag>{!assetsReady ? "assets missing"
                      : !modelAllows ? "not for this model"
                      : needsBrain ? "needs prompt enhance"
                      : styleDirected(style.key) ? "directed" : "ready"}</Tag>
                  </Row>
                );
              })}

              {/* Frame stays reachable under a character or identity reference:
                  the server applies CINEMATIC_DIRECTIVE on that branch too, so
                  hiding the switch left it armed with no way to turn it off. */}
              {(
                <>
                  <div style={{ borderTop: "1px solid var(--border)",
                                margin: `${SPACE[8]}px 0` }} />
                  <div style={{ padding: `0 ${SPACE[8]}px ${SPACE[6]}px`,
                                fontSize: TYPE.micro, fontWeight: W.heading,
                                letterSpacing: "0.08em", textTransform: "uppercase",
                                color: "var(--textTer)" }}>
                    frame
                  </div>
                  <Row sel={!opts.cinematic} onClick={() => setOpts({ cinematic: false })}>
                    <ImageSquare size={12} weight="duotone" /> Straight
                    <Tag>deep focus</Tag>
                  </Row>
                  <Row sel={!!opts.cinematic && !craftNeedsBrain}
                       disabled={craftNeedsBrain}
                       onClick={() => setOpts({ cinematic: true })}
                       title={craftNeedsBrain
                         ? "Cinematic is written into the scene, so it needs Prompt enhance on"
                         : "Anamorphic lens, a shallow plane of focus, motivated practical light and a graded palette."}>
                    <FilmSlate size={12} weight="duotone" /> Cinematic
                    <Tag>{craftNeedsBrain ? "needs prompt enhance"
                      : "shallow focus · graded"}</Tag>
                  </Row>
                </>
              )}
              {/* Saved styles — user-authored recipes from recipes/*.json.
                  They sit BELOW the built-ins because they are additions to
                  the shelf, not replacements for it, and an unavailable one
                  stays visible with its reason rather than vanishing: a style
                  that disappears reads as data loss, not as a missing file. */}
              {(
                <>
                  <div style={{ borderTop: "1px solid var(--border)",
                                margin: `${SPACE[8]}px 0` }} />
                  <div style={{ display: "flex", alignItems: "center",
                                padding: `0 ${SPACE[8]}px ${SPACE[6]}px`,
                                fontSize: TYPE.micro, fontWeight: W.heading,
                                letterSpacing: "0.08em", textTransform: "uppercase",
                                color: "var(--textTer)" }}>
                    <span>saved styles</span>
                    <button type="button" disabled={styleImageBusy}
                      onClick={() => { setStyleImageError(null); styleImageRef.current?.click(); }}
                      title="From image — reads ComfyUI metadata"
                      style={{ marginLeft: "auto", display: "inline-flex",
                               alignItems: "center", gap: SPACE[4], height: 20,
                               padding: `0 ${SPACE[6]}px`, border: "none",
                               background: "transparent",
                               color: styleImageBusy ? "var(--textTer)" : "var(--accent)",
                               fontFamily: FONT, fontSize: TYPE.label,
                               textTransform: "none", letterSpacing: 0,
                               cursor: styleImageBusy ? "default" : "pointer" }}>
                      <ImageSquare size={10} weight="duotone" /> from image
                    </button>
                    <button type="button" onClick={() => { setPop(null); onNewStyle?.(); }}
                      title="Save the current model, LoRA stack and sampler as a style"
                      style={{ marginLeft: SPACE[4], display: "inline-flex",
                               alignItems: "center", gap: SPACE[4], height: 20,
                               padding: `0 ${SPACE[6]}px`, border: "none",
                               background: "transparent", color: "var(--accent)",
                               fontFamily: FONT, fontSize: TYPE.label,
                               textTransform: "none", letterSpacing: 0,
                               cursor: "pointer" }}>
                      <Plus size={10} weight="bold" /> save current
                    </button>
                  </div>
                  {styleImageError && (
                    <div style={{ padding: `0 ${SPACE[8]}px ${SPACE[8]}px`,
                                  color: "#E3A7B0", fontSize: TYPE.label,
                                  lineHeight: 1.4 }}>
                      {styleImageError}
                    </div>
                  )}
                  {/* Tiny label chips, one per family that actually has
                      styles. They answer "where are the MiniMax ones" before
                      the list is even read, and they are the only control
                      here that can be wrong in a harmless direction: All is
                      always one click away. */}
                  {savedFamilies.length > 1 && (
                    <div style={{ display: "flex", flexWrap: "wrap",
                                  gap: SPACE[4],
                                  padding: `0 ${SPACE[8]}px ${SPACE[6]}px` }}>
                      {["all", ...savedFamilies].map((f) => {
                        const on = activeFamily === f;
                        return (
                          <button key={f} type="button"
                            onClick={() => setSavedFamily(f)}
                            title={f === "all" ? "Every saved style"
                              : `Saved styles that run on ${familyName(f)}`}
                            style={{
                              height: 20, padding: `0 ${SPACE[10]}px`,
                              borderRadius: RADIUS.pill,
                              border: `1px solid ${on ? "var(--accent)" : "var(--border)"}`,
                              background: on ? "var(--accentMut)" : "transparent",
                              color: on ? "var(--accent)" : "var(--textTer)",
                              fontFamily: FONT, fontSize: 9,
                              fontWeight: on ? W.nav : W.body,
                              letterSpacing: "0.04em", cursor: "pointer",
                              whiteSpace: "nowrap",
                            }}>
                            {f === "all" ? "All" : familyName(f)}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {savedStyleGroups.map((group) => (
                  <Fragment key={group.family}>
                  {/* A breaker per model family, the family you are ON first
                      and said out loud. Eighteen flat rows gave no way to find
                      the MiniMax ones, and the model is what a saved style
                      actually switches - so the model is what the list is
                      organised by. Other families stay below rather than being
                      filtered away: picking a style IS how you change model,
                      so hiding them would be a shelf you can never leave. */}
                  {savedStyleGroups.length > 1 && (
                    <div style={{ display: "flex", alignItems: "center",
                                  gap: SPACE[8],
                                  padding: `${SPACE[8]}px ${SPACE[8]}px ${SPACE[4]}px`,
                                  fontSize: TYPE.micro, fontWeight: W.heading,
                                  letterSpacing: "0.08em", textTransform: "uppercase",
                                  color: group.current ? "var(--accent)" : "var(--textTer)" }}>
                      <span>{group.label}</span>
                      {group.current && (
                        <span style={{ fontSize: 9, letterSpacing: 0,
                                       textTransform: "none",
                                       color: "var(--textTer)" }}>
                          current model
                        </span>
                      )}
                      <span style={{ flex: 1, height: 1, marginLeft: SPACE[4],
                                     background: "var(--border)" }} />
                    </div>
                  )}
                  {group.items.map((saved) => {
                    // Under an identity source a style is pickable when its
                    // model can carry the identity patch (any Krea 2 build) -
                    // OR when it is MiniMax H3, which needs no patch: the
                    // anchor's photo rides H3's own reference input (9.67).
                    // The model rows have exempted H3 since 9.67; this shelf
                    // never did, so a character greyed out every H3 style -
                    // including Minimax Realism, the settled ref stack.
                    const meta = ((options && options.model_meta) || {})[saved.model] || {};
                    const identityOk = meta.family === "minimax_h3" ||
                      (meta.family === "krea2" &&
                       (meta.compatible_recipes || []).includes("identity_edit"));
                    const locked = hasIdentitySource && !identityOk;
                    return (
                    <div key={saved.id} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <Row sel={opts.saved_style === saved.id} style={{ flex: 1, minWidth: 0 }}
                         disabled={!saved.available || locked}
                         title={locked
                           ? `${saved.name} runs on ${short(saved.model)}, which ` +
                             "cannot carry the identity patch (Krea 2 and MiniMax H3 only)"
                           : saved.available
                           ? `${saved.base_label} · ${short(saved.model)}`
                           : (saved.missing || []).join("\n")}
                         onClick={() => { chooseSavedStyle(saved.id); }}>
                      <Palette size={12} weight="duotone" />
                      <span style={{ minWidth: 0, overflow: "hidden",
                                     textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {saved.name}
                      </span>
                      {/* The tag names the MODEL, not the lane. Picking a
                          saved style sets opts.model to the style's own build
                          (selectSavedStyle), so the model is the fact that
                          separates one row from the next - fourteen rows all
                          tagged "Realism" is what made the shelf unreadable. */}
                      <Tag title={saved.available
                             ? `${saved.base_label} · ${short(saved.model)}`
                             : (saved.missing || []).join("\n")}>
                        {saved.available ? short(saved.model) : "unavailable"}
                      </Tag>
                    </Row>
                    <Btn size="sm" iconOnly icon={<PencilSimple size={12} weight="duotone" />} title={`Edit ${saved.name}`}
                      onClick={() => { setPop(null); onEditStyle(saved.id); }} style={{ borderColor: "transparent", background: "transparent" }} />
                    </div>
                    );
                  })}
                  </Fragment>
                  ))}
                  {!savedStyles.length && (
                    <div style={{ padding: `0 ${SPACE[8]}px ${SPACE[8]}px`,
                                  color: "var(--textTer)", fontSize: TYPE.label,
                                  lineHeight: 1.4 }}>
                      None yet. Tune a render until it looks right, then “save
                      current” keeps the model, LoRA stack and sampler under a
                      name of your own.
                    </div>
                  )}
                  {opts.saved_style && (
                    <Row onClick={() => chooseSavedStyle("")}>
                      <ArrowCounterClockwise size={12} weight="duotone" />
                      <span>back to built-in styles</span>
                    </Row>
                  )}
                  {/* The selected style's {slot} tokens as fields (9.77):
                      the formula is the style's, the fills are the shoot's.
                      Empty renders as the slot's default, so the placeholder
                      IS the empty state - no reset button, no hint essay. */}
                  {activeSavedStyle && Object.entries(activeSavedStyle.slots || {})
                    .map(([name, slot]) => (
                    <label key={name} style={{ display: "flex", flexDirection: "column",
                                               gap: SPACE[4],
                                               padding: `0 ${SPACE[8]}px ${SPACE[8]}px` }}>
                      <span style={{ fontSize: 10, color: "var(--textTer)",
                                     fontFamily: FONT, textTransform: "uppercase",
                                     letterSpacing: "0.08em" }}>
                        {(slot && slot.label) || name}
                      </span>
                      <input value={((opts.style_slots || {})[name]) || ""}
                             placeholder={(slot && slot.default) || ""}
                             onChange={(e) => setOpts({ style_slots:
                               { ...(opts.style_slots || {}), [name]: e.target.value } })}
                             style={{ width: "100%", height: 32, background: "var(--bg2)",
                                      border: "1px solid var(--border)",
                                      borderRadius: RADIUS.input, padding: `0 ${SPACE[10]}px`,
                                      fontSize: TYPE.ui, color: "var(--text)",
                                      fontFamily: FONT, outline: "none" }} />
                    </label>
                  ))}
                </>
              )}
              {!hasIdentitySource && !opts.saved_style && styleKey === "realism" && (
                <>
                  <div style={{ borderTop: "1px solid var(--border)",
                                margin: `${SPACE[8]}px 0` }} />
                  <div style={{ padding: `0 ${SPACE[8]}px ${SPACE[6]}px`,
                                fontSize: TYPE.micro, fontWeight: W.heading,
                                letterSpacing: "0.08em", textTransform: "uppercase",
                                color: "var(--textTer)" }}>
                    realism quality
                  </div>
                  <Row sel={quality === "standard"} onClick={() => chooseQuality("standard")}>
                    <Lightning size={12} weight="duotone" /> Standard
                    <Tag>single pass</Tag>
                  </Row>
                  <Row sel={quality === "refined"}
                       disabled={!refinedAvailable}
                       title={!recipeById(refinedRecipeId)?.available
                         ? (recipeById(refinedRecipeId)?.missing || []).join("\n")
                         : selectedModelMeta.family === "minimax_h3"
                           ? "2x latent refine in the model's own family\nlashes and pores at 3072x4096, and it repairs distant faces\n~3 min"
                           : opts.model && selectedModelMeta.family !== "krea2"
                             ? "Refined is available with Krea 2 models" : undefined}
                       onClick={() => chooseQuality("refined")}>
                    <Stack size={12} weight="duotone" /> Refined
                    <Tag>{!recipeById(refinedRecipeId)?.available ? "assets missing"
                      : refinedAvailable ? "two-pass finish" : "Krea 2 only"}</Tag>
                  </Row>
                </>
              )}
            </Pop>
          )}
        </div>

        {/* character anchor — dashed while empty, check once locked in */}
        <div style={{ position: "relative" }}>
          <PillBtn Icon={opts.character
                     ? <UserCircleCheck weight="duotone" />
                     : <UserCircleDashed weight="duotone" />}
                   label={opts.character
                     ? ((options && (options.characters || [])
                         .find(c => c.id === opts.character)?.name) || opts.character)
                     : "character"}
                   title="Choose a character" active={!!opts.character} expanded={pop === "char"} onClick={() => open("char")}>
            <CaretDown size={11} weight="bold" style={{ opacity: 0.6 }} />
          </PillBtn>
          {pop === "char" && options && (
            <Pop title="Character" onClose={() => setPop(null)}>
              <div style={{ padding: `0 ${SPACE[8]}px ${SPACE[8]}px`, color: "var(--textTer)",
                            fontSize: TYPE.label, lineHeight: 1.4 }}>
                {identityAvailable
                  ? "Identity Edit needs a character with a reference image."
                  : "Identity Edit is unavailable until its missing assets are installed."}
              </div>
              {characterDeleteError && (
                <div role="alert" style={{ margin: `0 ${SPACE[8]}px ${SPACE[8]}px`,
                                           color: "#E3A7B0", fontSize: TYPE.label,
                                           lineHeight: 1.4 }}>
                  {characterDeleteError}
                </div>
              )}
              <Row sel={!opts.character} onClick={() =>
                { selectCharacter(""); setPop(null); }}><UserCircle size={18} weight="duotone" />No character</Row>
              {(options.characters || []).map((c) => {
                const reason = !identityAvailable
                  ? `Identity Edit unavailable${identityMissing ? `:\n${identityMissing}` : ""}`
                  : !c.has_ref ? "Reference image required for Identity Edit" : "";
                const deleting = deletingCharacter === c.id;
                const meta = [...[c.age, c.sex, c.race].filter(Boolean), "ref"].join(" · ");
                return (
                  <div key={c.id} className="px-character-choice" style={{ display: "flex", alignItems: "center",
                                           gap: SPACE[4] }}>
                    <Row sel={opts.character === c.id} disabled={!!reason || deleting}
                         style={{ flex: 1, width: "auto", minWidth: 0, overflow: "hidden" }}
                         title={reason || `Use ${c.name} with Identity Edit`}
                         onClick={() => { selectCharacter(c.id); setPop(null); }}>
                      {/* The NAME is what the row is scanned for, so it is the
                          one thing that does not yield: both it and the meta
                          Tag could shrink, so a long meta squeezed "Zakra" down
                          to "Z...". The meta is the expendable half. maxWidth
                          keeps a pathological name from evicting it entirely. */}
                      {c.has_ref ? <img src={"/api/characters/" + encodeURIComponent(c.id) + "/ref-thumb?v=" + (c.ref_rev || 0)} alt="" loading="lazy" className="px-character-thumb" />
                        : <span className="px-character-thumb"><UserCircle size={24} weight="duotone" /></span>}
                      <span style={{ minWidth: 0, flex: 1 }}><span className="px-character-name">{c.name}</span>
                        <span className="px-character-meta" title={meta}>{deleting ? "Deleting…" : reason
                          ? (!identityAvailable ? "Identity Edit unavailable" : "Reference required")
                          : "Reference ready"}</span></span>
                    </Row>
                    <button type="button" disabled={!!deletingCharacter}
                      aria-label={`Edit ${c.name} character anchor`}
                      title={`Edit ${c.name}`}
                      onClick={() => { setPop(null); onEditCharacter && onEditCharacter(c.id); }}
                      style={{ width: 28, height: 28, flexShrink: 0, display: "inline-flex",
                               alignItems: "center", justifyContent: "center",
                               border: "none", borderRadius: RADIUS.control,
                               background: "transparent", color: "var(--textSec)",
                               cursor: deletingCharacter ? "default" : "pointer",
                               opacity: deletingCharacter ? 0.35 : 1 }}
                      onMouseEnter={(e) => { if (!deletingCharacter)
                        e.currentTarget.style.background = "var(--bg3)"; }}
                      onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}>
                      <PencilSimple size={13} weight="duotone" />
                    </button>
                    <button type="button" disabled={!!deletingCharacter}
                      aria-label={`Delete ${c.name} character anchor`}
                      title={`Delete ${c.name} anchor — source image stays`}
                      onClick={() => removeCharacter(c)}
                      style={{ width: 28, height: 28, flexShrink: 0, display: "inline-flex",
                               alignItems: "center", justifyContent: "center",
                               border: "none", borderRadius: RADIUS.control,
                               background: "transparent", color: "var(--textSec)",
                               cursor: deletingCharacter ? "default" : "pointer",
                               opacity: deletingCharacter && !deleting ? 0.35 : 1 }}
                      onMouseEnter={(e) => { if (!deletingCharacter)
                        e.currentTarget.style.background = "var(--bg3)"; }}
                      onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}>
                      <Trash size={13} weight="duotone" />
                    </button>
                  </div>
                );
              })}
              {/* 9.83: the per-render suppression for the anchor's wired
                  accessories. Shown only when the selected anchor HAS any -
                  a toggle that cannot change the render is not offered. The
                  switch is the control (role=switch is keyboard-reachable);
                  the row itself is a plain flex line, never a button
                  wrapping a button. */}
              {(() => {
                const sel = (options.characters || [])
                  .find((c) => c.id === opts.character);
                return sel && (sel.accessories || 0) > 0 ? (
                  <div style={{ display: "flex", alignItems: "center",
                                gap: SPACE[6],
                                padding: `${SPACE[4]}px ${SPACE[8]}px` }}>
                    <Switch on={opts.accessories !== false}
                      label={`wire ${sel.name}'s accessories`}
                      title={opts.accessories !== false
                        ? "wired into this render — switch off to leave them behind for this one"
                        : "off — the anchor keeps its list; this render wires the identity photo alone"}
                      onChange={(next) => setOpts({ accessories: next })} />
                    <span style={{ fontSize: TYPE.ui, color: "var(--textSec)" }}>
                      accessories
                    </span>
                    <Tag>{opts.accessories !== false
                      ? `${sel.accessories} wired` : "off"}</Tag>
                    <InfoTip text={"The anchor's accessory references wire "
                      + "beside its identity photo on the MiniMax H3 lanes. Every "
                      + "wired reference rides every sampling step, so off is the "
                      + "fast render. Per-accessory switches live on the character "
                      + "page (the pencil beside each anchor)."} />
                  </div>
                ) : null;
              })()}
              <div style={{ borderTop: "1px solid var(--border)", margin: `${SPACE[10]}px 0` }} />
              <Row onClick={() => { setPop(null); onNewCharacter && onNewCharacter(); }}>
                <UserCirclePlus size={16} weight="duotone" /> New character
              </Row>
            </Pop>
          )}
        </div>

        {/* size */}
        <div style={{ position: "relative" }}>
          <PillBtn Icon={<FrameCorners weight="duotone" />}
                   label={(opts.aspect ? opts.aspect.split(" ")[0] : "size") +
                          (opts.mp ? " · " + opts.mp + "MP" : "")}
                   title="Image size" active={!!(opts.aspect || opts.mp)} expanded={pop === "size"} onClick={() => open("size")}>
            <CaretDown size={11} weight="bold" style={{ opacity: 0.6 }} />
          </PillBtn>
          {pop === "size" && options && (
            <Pop title="Canvas" onClose={() => setPop(null)} wide>
              {/* Two different questions, so two labelled groups with a rule
                  between them. Rendered as one undifferentiated field of pills
                  they read as a pile: an aspect and a megapixel count looked
                  like the same kind of choice, and neither said what it was. */}
              <SizeGroup label="Aspect ratio"
                         value={opts.aspect ? aspectName(opts.aspect) : "auto"}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)",
                              gap: SPACE[6] }}>
                  {options.aspects.map((a) => (
                    <SizeChip key={a} on={opts.aspect === a}
                      title={aspectName(a)}
                      onClick={() => setOpts({ aspect: opts.aspect === a ? "" : a })}>
                      {/* The shape is the glanceable half, the numbers the
                          precise one - at this width both fit, but if room
                          ran short the shape is what would yield. The chip's
                          currentColor carries it, lit or not. */}
                      <AspectShape ratio={a} />
                      <span style={{ marginLeft: SPACE[4] }}>{a.split(" ")[0]}</span>
                    </SizeChip>
                  ))}
                </div>
              </SizeGroup>

              <div style={{ height: 1, background: "var(--border)",
                            margin: `${SPACE[12]}px 0` }} />

              <SizeGroup label="Megapixels"
                         value={opts.mp ? `${opts.mp} MP` : "auto"}>
                {/* Eight values, four columns: two full rows, never an orphan.
                    Anything off the ladder gets the full-width slot below
                    instead of being tacked on as a ninth cell. */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)",
                              gap: SPACE[6] }}>
                  {[null, ...MP_LADDER].map((v) => {
                    const capped = v !== null && mpCap && v > mpCap;
                    return (
                    <SizeChip key={String(v)} on={opts.mp === v}
                      disabled={!!capped}
                      title={capped ? mpCapTitle
                                    : v === null ? "Let the recipe choose the canvas"
                                                 : `${v} megapixels`}
                      onClick={() => setOpts({ mp: v })}>
                      {v === null ? "auto" : <>{v}<Unit>MP</Unit></>}
                    </SizeChip>
                    );
                  })}
                </div>
                {customMp !== null && (
                  <SizeChip on={opts.mp === customMp} wide
                    title={`${customMp} megapixels`}
                    onClick={() => setOpts({ mp: customMp })}>
                    {customMp}<Unit>MP</Unit>
                    <span style={{ marginLeft: SPACE[8], fontSize: TYPE.micro,
                                   opacity: 0.55 }}>
                      {activeSavedStyle && activeSavedStyle.mp === customMp
                        ? `from ${activeSavedStyle.name}` : "custom"}
                    </span>
                  </SizeChip>
                )}
              </SizeGroup>

              {/* What those two numbers actually produce. Mirrors the server's
                  dims_for() exactly, including the multiple-of-16 rounding —
                  without it the two rows above are abstractions and you only
                  learn the real canvas after a render. */}
              <div style={{ marginTop: SPACE[12], paddingTop: SPACE[8],
                            borderTop: "1px solid var(--border)",
                            display: "flex", alignItems: "baseline", gap: SPACE[8],
                            fontSize: TYPE.label, color: "var(--textTer)" }}>
                <span>renders at</span>
                <span style={{ marginLeft: "auto", fontFamily: MONO,
                               color: canvasDims ? "var(--textSec)" : "var(--textTer)" }}>
                  {canvasDims ? `${canvasDims[0]} × ${canvasDims[1]} px`
                              : "the recipe’s own canvas"}
                </span>
              </div>
            </Pop>
          )}
        </div>

        </>}
        {/* The frozen-seed indicator moved to the switch row beside the
            sparkle: same unlock, hover shows the seed,
            and the pill row keeps its space. */}
      </div>

      <input ref={fileRef} type="file" accept={REFERENCE_FILE_ACCEPT} style={{ display: "none" }}
             onChange={(e) => {
               doUpload(e.target.files[0], uploadKindRef.current);
               e.target.value = "";
             }} />
      <input ref={styleImageRef} type="file" accept="image/*" style={{ display: "none" }}
             onChange={(e) => {
               doStyleFromImage(e.target.files[0]);
               e.target.value = "";
             }} />
    </>
  );

  // Declared below the return deliberately: function declarations hoist, so the
  // row can render the attach control FIRST while its popover - by far the
  // longest markup in this component - stays out of the way of the four pills
  // that follow it. Called, not mounted as <RefControl/>: a component redefined
  // every render would remount the popover on every keystroke.
  function refControl() {
    return (
        <div style={{ position: "relative" }}>
          <RoundBtn Icon={<Plus weight="bold" />}
                    badge={(opts.refs || []).length + Number(!!opts.character) + Number(!!opts.editSource)} title="Add file"
                    active={!!opts.editSource || (opts.refs || []).length > 0} expanded={pop === "ref"}
                    onClick={() => open("ref")} />
          {pop === "ref" && options && (
            <Pop title="Reference image" onClose={() => setPop(null)} xl>
              <div role="group" aria-label="Reference type"
                   style={{ display: "flex", gap: SPACE[6], marginBottom: SPACE[10] }}>
                {PICK_KINDS.map((k) => (
                  <button key={k.key} type="button"
                    disabled={k.key === "identity" && !identityAvailable}
                    aria-pressed={refKind === k.key}
                    title={k.key === "identity" && !identityAvailable
                      ? `Identity Edit unavailable${identityMissing ? `:\n${identityMissing}` : ""}`
                      : undefined}
                    onClick={() => { setRefKind(k.key); setRefError(null); }}
                    style={{
                      flex: 1, display: "flex", flexDirection: "column", alignItems: "center",
                      gap: 3, padding: `${SPACE[6]}px 2px`, border: "1px solid",
                      borderRadius: RADIUS.input,
                      cursor: k.key === "identity" && !identityAvailable ? "default" : "pointer",
                      opacity: k.key === "identity" && !identityAvailable ? 0.45 : 1,
                      fontSize: 10,
                      borderColor: refKind === k.key ? "var(--accent)" : "var(--border)",
                      background: refKind === k.key ? "var(--accentMut)" : "transparent",
                      color: refKind === k.key ? "var(--accent)" : "var(--textTer)",
                    }}>
                    <k.Icon size={13} weight="duotone" />{k.label}
                  </button>
                ))}
              </div>
              <p style={{ margin: `0 ${SPACE[4]}px ${SPACE[12]}px`, fontSize: 12,
                          lineHeight: 1.5, color: "var(--textSec)" }}>
                {refKind === "edit" ? "Start from this image and describe what you want to change."
                  : refKind === "style" ? "Borrow the look for a new image. Choose Edit photo to transform the image itself."
                    : refKind === "identity" ? "Use this person as the identity for a new scene."
                      : refKind === "clothing" ? "Use the outfit’s cut, colours and materials in a new image."
                        : "Use this object’s appearance in a new image."}
              </p>
              <Row disabled={uploading}
                   onClick={() => {
                     uploadKindRef.current = refKind;
                     fileRef.current?.click();
                   }}
                   style={{ marginBottom: SPACE[12] }}>
                <ImageSquare size={12} weight="duotone" />
                {uploading ? "uploading…" : "Add file"}
              </Row>
              {refError && (
                <div role="alert" style={{ margin: `0 ${SPACE[4]}px ${SPACE[10]}px`,
                                            color: "#E3A7B0", fontSize: TYPE.label,
                                            lineHeight: 1.4 }}>
                  {refError}
                </div>
              )}
              {/* What is attached RIGHT NOW, stated rather than hidden as one
                  highlighted tile somewhere down a grid of a hundred. */}
              {(attachedNow.length > 0) && (
                <div role="list" aria-label="Attached now"
                     style={{ display: "flex", flexWrap: "wrap", gap: SPACE[4],
                              margin: `0 ${SPACE[4]}px ${SPACE[8]}px`,
                              paddingBottom: SPACE[8],
                              borderBottom: "1px solid var(--border)" }}>
                  <span style={{ width: "100%", color: "var(--textTer)",
                                 fontSize: TYPE.label, marginBottom: 2 }}>
                    attached now
                  </span>
                  {attachedNow.map((item) => {
                    const ItemIcon = REF_ICON[item.kind] || ImageSquare;
                    return (
                      <span key={`${item.kind}:${item.file}`} role="listitem"
                        title={`${item.kind} · ${item.file}`}
                        style={{ display: "inline-flex", alignItems: "center", gap: 5,
                                 maxWidth: "100%", height: 26, paddingRight: 3,
                                 paddingLeft: 3, border: "1px solid var(--accent)",
                                 borderRadius: RADIUS.pill, background: "var(--accentMut)",
                                 color: "var(--accent)", fontSize: 10 }}>
                        <img src={inputImgUrl({ name: item.file })} alt="" loading="lazy"
                             style={{ width: 20, height: 20, objectFit: "cover",
                                      borderRadius: "50%" }} />
                        <ItemIcon size={11} weight="duotone" aria-hidden="true" />
                        <span style={{ maxWidth: 150, overflow: "hidden",
                                       textOverflow: "ellipsis", whiteSpace: "nowrap",
                                       fontFamily: "ui-monospace, Consolas, monospace" }}>
                          {short(item.file) || item.file}
                        </span>
                        <button type="button" aria-label={`Detach ${item.file}`}
                          onClick={() => detachRef(item)}
                          style={{ display: "inline-flex", alignItems: "center",
                                   justifyContent: "center", width: 18, height: 18,
                                   border: "none", borderRadius: "50%",
                                   background: "transparent", color: "inherit",
                                   cursor: "pointer", padding: 0 }}>
                          <X size={10} weight="bold" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}
              <FilterInput value={filter} onChange={setFilter}
                           placeholder="filter input images by name…" />
              <div style={{ display: "flex", alignItems: "center", gap: SPACE[4],
                            margin: `0 ${SPACE[4]}px ${SPACE[8]}px`,
                            color: "var(--textTer)", fontSize: TYPE.label }}>
                <span>ComfyUI/input</span>
                <span style={{ fontFamily: "ui-monospace, Consolas, monospace",
                               fontSize: 9 }}>
                  {filter.trim() ? `${inputList.length} of ${inputAll.length}`
                                 : inputList.length}
                </span>
                <span role="group" aria-label="Sort input images"
                      style={{ marginLeft: "auto", display: "inline-flex", gap: 2 }}>
                  {REF_SORTS.map((s) => (
                    <button key={s.key} type="button" aria-pressed={refSort === s.key}
                      onClick={() => setRefSort(s.key)}
                      style={{ height: 20, padding: `0 ${SPACE[6]}px`,
                               border: "1px solid",
                               borderColor: refSort === s.key ? "var(--accent)" : "var(--border)",
                               borderRadius: RADIUS.pill, cursor: "pointer", fontSize: 9,
                               fontFamily: FONT,
                               background: refSort === s.key ? "var(--accentMut)" : "transparent",
                               color: refSort === s.key ? "var(--accent)" : "var(--textTer)" }}>
                      {s.label}
                    </button>
                  ))}
                </span>
              </div>
              {inputList.length ? (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                              gap: SPACE[6] }}>
                  {inputList.map((image) => {
                    const editMode = refKind === "edit";
                    const attachKind = REF_KINDS.some((k) => k.key === image.kind)
                      ? image.kind : refKind;
                    return (
                      <ReferenceImageCard key={image.name} image={image} kind={refKind}
                        disabled={uploading}
                        attached={editMode
                          ? opts.editSource === image.name
                          : (opts.refs || []).some((ref) =>
                              ref.kind === attachKind && ref.file === image.name)}
                        // The card offers its SAVED tag when it has one, which is
                        // right for a ref and wrong here: an edit pick names the
                        // source, so the tag is ignored rather than obeyed.
                        onPick={(k) => addRef(editMode ? "edit" : k, image.name)}
                        onRetag={doRetag} />
                    );
                  })}
                </div>
              ) : (
                <div style={{ padding: SPACE[16], textAlign: "center",
                              color: "var(--textTer)", fontSize: TYPE.ui }}>
                  No input images yet. Upload one above.
                </div>
              )}
            </Pop>
          )}
        </div>
    );
  }
};
