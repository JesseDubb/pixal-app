// Onboarding.jsx — the first-run tour (brief 11.7): the website's own three
// beats, with the website's own public media, filling the first ComfyUI boot.
// It derives everything it claims from lib/onboarding.js (what this PC has),
// watches THE shared /api/status poll (lib/comfy-status.js — the same tick
// ComfyBoot reads), and unmounts in every boot failure state so an error is
// never covered. Once per install (localStorage pixal.onboarded.v1);
// Settings → "Show the tour" replays it.
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, ArrowsLeftRight, Check, SpeakerHigh } from "@phosphor-icons/react";
import { useStore } from "../store.js";
import { Btn } from "../lib/Btn.jsx";
import { useComfyStatus } from "../lib/comfy-status.js";
import { Bar, SkeletonStyle } from "./Skeleton.jsx";
import {
  bootLine, finalButton, isOnboarded, markOnboarded, tourKey, tourSteps,
  tourYieldsToBoot, STEP_COUNT,
} from "../lib/onboarding.js";
import {
  FONT, GLASS_INK, GLASS_SOLID, HEIGHT, LH, MOTION, OVERLAY, RADIUS, SHADOW,
  SPACE, TYPE, W,
} from "../lib/design-tokens.js";

const MONO = "ui-monospace, Consolas, monospace";

// The media column and the mock's fixed stage (960×600, 448px media) are
// tour-only pixels; everything clickable and every rhythm is a token.
const TOUR_CSS = `
@keyframes px-tour-in { from { opacity: 0; transform: translateY(${SPACE[8]}px); } to { opacity: 1; transform: none; } }
@keyframes px-tour-step { from { opacity: 0; transform: translateY(${SPACE[4]}px); } to { opacity: 1; transform: none; } }
.px-tour-in { animation: px-tour-in ${MOTION.reveal} both; }
.px-tour-step { animation: px-tour-step ${MOTION.layout} both; }
@media (prefers-reduced-motion: reduce) {
  .px-tour-in, .px-tour-step { animation: none !important; }
}
.px-tour-dlg { display: grid; grid-template-columns: 448px minmax(0, 1fr); }
.px-tour-row { grid-template-columns: 96px minmax(0, 1fr) auto; }
.px-tour-foot { padding-bottom: ${SPACE[32]}px; }
@media (max-width: 719px) {
  .px-tour-foot { padding-bottom: ${SPACE[16]}px; }
  .px-tour-dlg { grid-template-columns: minmax(0, 1fr); grid-template-rows: 240px minmax(0, 1fr); }
  /* A phone has no room for the noun column: the model's own name is the row. */
  .px-tour-row { grid-template-columns: minmax(0, 1fr) auto; }
  .px-tour-k { display: none; }
  /* The final button already reads "Starting ComfyUI..." while it boots. */
  .px-tour-boot { display: none !important; }
  .px-tour-side { padding: ${SPACE[24]}px ${SPACE[20]}px 0 !important; }
}`;
// The side pane scrolls on a short screen; its buttons never do.
const FOOT_STICKY = { position: "sticky", bottom: 0, background: "var(--bg1)",
  paddingTop: SPACE[12] };

// The darkening gradient at the media's foot, so the caption reads over any
// frame. Media overlays are the sanctioned dark-on-image exception (GLASS).
const SHADE = {
  position: "absolute", inset: 0,
  background: "linear-gradient(180deg, rgba(0,0,0,0) 55%, rgba(0,0,0,0.62) 100%)",
};
const COVER = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" };

// The ask, drawn as the product's own user bubble.
const Ask = ({ children }) => (
  <div style={{ position: "absolute", left: SPACE[24], right: SPACE[24], top: SPACE[24],
                display: "flex", justifyContent: "flex-end" }}>
    <div style={{
      maxWidth: 320, padding: `${SPACE[10]}px ${SPACE[16]}px`,
      borderRadius: `${RADIUS.dialog}px ${RADIUS.dialog}px ${RADIUS.chip}px ${RADIUS.dialog}px`,
      background: "var(--surfaceSolid)", border: "1px solid var(--borderHov)",
      fontSize: TYPE.body, lineHeight: LH.body, color: "var(--text)",
    }}>{children}</div>
  </div>
);

// Frame metadata under the media: the model in Geist bold, the rest mono.
const Caption = ({ text, children }) => {
  const cut = text.indexOf(" · ");
  const head = cut < 0 ? text : text.slice(0, cut);
  const rest = cut < 0 ? "" : text.slice(cut);
  return (
    <div style={{
      position: "absolute", left: SPACE[24], right: SPACE[24], bottom: SPACE[20],
      display: "flex", gap: SPACE[8], alignItems: "center",
      fontFamily: MONO, fontSize: TYPE.label, lineHeight: `${LH.long}em`, color: GLASS_INK,
    }}>
      <span>
        <b style={{ fontFamily: FONT, fontWeight: W.heading, fontSize: TYPE.ui }}>{head}</b>
        {rest}
      </span>
      {children}
    </div>
  );
};

const Tag = ({ side, children }) => (
  <span style={{
    ...GLASS_SOLID, position: "absolute", bottom: SPACE[48],
    [side]: SPACE[24], padding: `${SPACE[4]}px ${SPACE[8]}px`,
    fontFamily: FONT, fontSize: TYPE.label, fontWeight: W.heading, color: GLASS_INK,
  }}>{children}</span>
);

// Step 2: before and after, split on one accent seam.
const SplitMedia = ({ media }) => (
  <>
    <img src={media.before} alt="" style={COVER} />
    <img src={media.after} alt="" style={{ ...COVER, clipPath: "inset(0 0 0 50%)" }} />
    <div style={SHADE} />
    <div style={{ position: "absolute", top: 0, bottom: 0, left: "50%", width: 2,
                  background: "var(--accent)", transform: "translateX(-1px)" }} />
    <div style={{
      position: "absolute", top: "50%", left: "50%", width: 28, height: 28,
      borderRadius: RADIUS.pill, background: "var(--accent)", color: "var(--accentInk)",
      transform: "translate(-50%,-50%)", display: "flex", alignItems: "center",
      justifyContent: "center",
    }}><ArrowsLeftRight size={14} weight="bold" /></div>
    <Tag side="left">Before</Tag>
    <Tag side="right">After</Tag>
    <Ask>{media.ask}</Ask>
    <Caption text={media.caption} />
  </>
);

// Step 3: the clip plays muted on a loop; a tap toggles its sound. React does
// not track the muted IDL attribute, so the toggle writes it straight.
const ClipMedia = ({ media }) => {
  const ref = useRef(null);
  const [muted, setMuted] = useState(true);
  const toggle = () => {
    setMuted((m) => {
      const next = !m;
      const el = ref.current;
      if (el) { el.muted = next; if (!next) el.play().catch(() => {}); }
      return next;
    });
  };
  return (
    <>
      <video ref={ref} src={media.src} autoPlay muted loop playsInline
             preload="metadata" style={COVER} />
      <div style={SHADE} />
      <Ask>{media.ask}</Ask>
      <Caption text={media.caption}>
        <span style={{ flex: 1 }} />
        <button type="button" onClick={toggle}
          aria-label={muted ? "Hear the clip's sound" : "Mute the clip"}
          style={{
            ...GLASS_SOLID, display: "inline-flex", alignItems: "center",
            gap: SPACE[6], height: SPACE[24], padding: `0 ${SPACE[8]}px`,
            border: "none", cursor: "pointer",
            fontFamily: FONT, fontSize: TYPE.label, color: GLASS_INK,
          }}>
          <SpeakerHigh size={12} weight={muted ? "regular" : "fill"} />
          {muted ? "Click to hear it" : "Sound on"}
        </button>
      </Caption>
    </>
  );
};

const MediaPane = ({ media }) => (
  <div className="px-tour-step"
       style={{ position: "relative", background: "#000", overflow: "hidden", minHeight: 0 }}>
    {media.kind === "split" ? <SplitMedia media={media} />
      : media.kind === "video" ? <ClipMedia media={media} />
      : <>
          <img src={media.src} alt="" style={COVER} />
          <div style={SHADE} />
          <Ask>{media.ask}</Ask>
          <Caption text={media.caption} />
        </>}
  </div>
);

// The app's GB register (VideoComposer, SettingsMenu): one decimal.
const gb = (bytes) => `${(bytes / 1e9).toFixed(1)} GB`;

// One readiness row's right rail. The state is only ever "Installed" (the
// dimmed accent register brief 10.0 reserves for state-satisfied badges), a
// Get with the lane's size, the download's own readout, or "Not installed" -
// a vram_note row names the card problem instead, verbatim. 11.9a: while its
// lane downloads the row IS the progress (the Settings → Models idiom: mono
// numbers, no new progress component), and a refused or failed run shows the
// server's own sentence.
const RowAction = ({ row, download, error, onGet, onCancel }) => {
  const active = !!download && ["starting", "downloading"].includes(download.status);
  if (row.note || row.state === "loading") return <span />;
  if (row.state === "installed") return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: SPACE[6],
                   paddingRight: SPACE[8], fontSize: TYPE.ui, color: "var(--accentDim)" }}>
      <Check size={14} weight="bold" />Installed
    </span>);
  if (active && download.lane === row.lane) return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: SPACE[8],
                   paddingRight: SPACE[8] }}>
      <span style={{ fontFamily: MONO, fontSize: TYPE.label, color: "var(--textSec)",
                     fontVariantNumeric: "tabular-nums" }}>
        {download.status === "starting" ||
         !Number.isFinite(download.got) || !download.total
          ? "Starting…"
          : `${(download.got / 1e9).toFixed(1)} of ${(download.total / 1e9).toFixed(1)} GB`}
      </span>
      <Btn size="sm" onClick={onCancel}>Cancel</Btn>
    </span>);
  const failure =
    (download && download.status === "error" && download.lane === row.lane && download.error) ||
    (error && error.lane === row.lane && error.message) || "";
  if (failure) return (
    <span role="alert" style={{ paddingRight: SPACE[8], fontSize: TYPE.label,
                                color: "var(--textTer)", overflowWrap: "anywhere" }}>
      {failure}
    </span>);
  if ((row.packs && row.packs.length) || row.setup) return (
    <span style={{ paddingRight: SPACE[8], fontSize: TYPE.label, color: "var(--textTer)" }}>
      {row.setup || `Needs ${row.packs.join(", ")} · re-run Setup`}
    </span>);
  if (row.lane) return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: SPACE[8],
                   paddingRight: SPACE[8] }}>
      <Btn size="sm" disabled={active}
           title={active ? "One download at a time" : undefined}
           onClick={() => onGet(row.lane)}>Get</Btn>
      <span style={{ fontFamily: MONO, fontSize: TYPE.label, color: "var(--textTer)",
                     fontVariantNumeric: "tabular-nums" }}>{gb(row.bytes)}</span>
    </span>);
  return (
    <span style={{ paddingRight: SPACE[8], fontSize: TYPE.ui,
                   color: "var(--textTer)" }}>Not installed</span>);
};

const ReadyRow = ({ row, download, error, onGet, onCancel }) => (
  <div className="px-tour-row" style={{
    minHeight: SPACE[48], display: "grid", alignItems: "center",
    gap: SPACE[12], padding: `0 ${SPACE[8]}px 0 ${SPACE[16]}px`,
    background: "var(--bg2)", border: "1px solid var(--border)",
    borderRadius: RADIUS.card, marginBottom: SPACE[8],
  }}>
    <span className="px-tour-k" style={{ fontSize: TYPE.ui, color: "var(--textTer)" }}>{row.k}</span>
    <span style={{
      fontSize: TYPE.body, whiteSpace: "nowrap", overflow: "hidden",
      textOverflow: "ellipsis",
      ...(row.note
        ? { fontStyle: "italic", fontWeight: W.body, color: "var(--textTer)" }
        : { fontWeight: W.nav, color: "var(--text)" }),
    }}>
      {row.state === "loading" ? <Bar w="55%" h={TYPE.ui} />
        : row.note ? `${row.v} · ${row.note}` : row.v}
      {!row.note && row.gloss && (
        <span style={{ fontWeight: W.body, color: "var(--textTer)" }}> · {row.gloss}</span>)}
    </span>
    <RowAction row={row} download={download} error={error}
               onGet={onGet} onCancel={onCancel} />
  </div>
);

const BootPulse = ({ up, boot }) => {
  const line = bootLine(up, boot);
  return (
    <span className="px-tour-boot" style={{ display: "inline-flex", alignItems: "center", gap: SPACE[8],
                   minWidth: 0, fontSize: TYPE.ui, color: "var(--textTer)" }}>
      <span style={{
        width: 6, height: 6, borderRadius: RADIUS.pill, flex: "none",
        background: line.ready ? "var(--success)" : "var(--accent)",
        boxShadow: `0 0 0 4px ${line.ready ? "var(--successMut)" : "var(--accentMut)"}`,
      }} />
      <b style={{ color: "var(--textSec)", fontWeight: W.nav }}>{line.title}</b>
      {line.phase && (
        <span style={{ overflow: "hidden", textOverflow: "ellipsis",
                       whiteSpace: "nowrap" }}>{line.phase}</span>)}
      {/* A warm boot has no wait to report; "0 s" reads like a broken timer. */}
      {line.seconds > 0 && (
        <span style={{ fontFamily: MONO, fontSize: TYPE.label }}>{line.seconds} s</span>)}
    </span>
  );
};

// The dialog. Hook-free by design: every piece of state lives in the
// connected Onboarding below or in ClipMedia, so tests can call this straight
// and walk the real element tree.
export const TourDialog = ({ step, steps, up, boot, onSkip, onLater, onGoto, onFinish,
                             laneDownload, laneError, onGetLane, onCancelLane }) => {
  const current = steps[step];
  const last = step === STEP_COUNT - 1;
  const cta = last ? finalButton(up, boot) : null;
  const onKeyDown = (e) => {
    if (e.key === "Tab") {
      // Focus has one scope while the tour owns the screen.
      const nodes = [...e.currentTarget.querySelectorAll(
        "button, [href], [tabindex]:not([tabindex='-1'])")]
        .filter((el) => !el.disabled);
      if (!nodes.length) return;
      const first = nodes[0], lastNode = nodes[nodes.length - 1];
      if (e.shiftKey && e.target === first) { e.preventDefault(); lastNode.focus(); }
      else if (!e.shiftKey && e.target === lastNode) { e.preventDefault(); first.focus(); }
      return;
    }
    const action = tourKey(e.key, step);
    if (!action) return;
    e.preventDefault();
    if (action.type === "skip") onSkip();
    else onGoto(action.step);
  };
  return (
    <div className="px-root" style={{ position: "fixed", inset: 0, zIndex: OVERLAY.tour,
                                      fontFamily: FONT }}>
      <style>{TOUR_CSS}</style>
      <SkeletonStyle />
      {/* Deeper than ModalShell's 0.5: at 0.5 the chat's own text read
          straight through beside the media pane and competed with the
          pitch (safe-proxy capture, 2026-09-25). Clicking it does nothing -
          Skip is the way out, an accidental click must not cost the one
          first run. */}
      <div style={{ position: "absolute", inset: 0, background: "rgba(6,7,8,0.78)" }} />
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center",
                    justifyContent: "center", padding: SPACE[20] }}>
        <div role="dialog" aria-modal="true" aria-labelledby="px-tour-headline"
          tabIndex={-1} onKeyDown={onKeyDown}
          ref={(el) => {
            if (el && !el.contains(el.ownerDocument.activeElement))
              el.focus({ preventScroll: true });
          }}
          className="px-tour-in px-tour-dlg"
          style={{
            width: "min(960px, 100%)", height: "min(600px, 100%)",
            background: "var(--bg1)", border: "1px solid var(--borderHov)",
            borderRadius: RADIUS.dialog, overflow: "hidden",
            boxShadow: SHADOW.xl, outline: "none",
          }}>
          <MediaPane key={`m${step}`} media={current.media} />
          <div key={`s${step}`} className="px-tour-step px-tour-side" aria-live="polite" style={{
            padding: `${SPACE[40]}px ${SPACE[40]}px 0`,
            display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0,
            overflowY: "auto",
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: SPACE[12],
                          height: SPACE[16] }}>
              <div style={{ display: "grid", gap: SPACE[4],
                            gridTemplateColumns: `repeat(${STEP_COUNT}, ${SPACE[32]}px)` }}>
                {steps.map((s, i) => (
                  <span key={s.key} style={{ height: 3, borderRadius: 2,
                    background: i <= step ? "var(--accent)" : "var(--bg4)" }} />))}
              </div>
              <span style={{ fontSize: TYPE.label, color: "var(--textTer)",
                             fontVariantNumeric: "tabular-nums" }}>
                {step + 1} of {STEP_COUNT}
              </span>
            </div>
            <h1 id="px-tour-headline" style={{
              margin: 0, marginTop: SPACE[32], fontSize: TYPE.hero,
              lineHeight: LH.heading, fontWeight: W.heading,
              letterSpacing: "-0.01em", color: "var(--text)",
            }}>{current.headline}</h1>
            {current.subline && (
              <h2 style={{ margin: 0, fontSize: TYPE.hero, lineHeight: LH.heading,
                           fontWeight: W.heading, letterSpacing: "-0.01em",
                           color: "var(--textTer)" }}>{current.subline}</h2>)}
            <p style={{ margin: 0, marginTop: SPACE[16], fontSize: TYPE.body,
                        lineHeight: LH.body, color: "var(--textSec)", maxWidth: 400 }}>
              {current.body}</p>
            {current.rows.length > 0 && (
              <div style={{ marginTop: SPACE[32] }}>
                <div style={{ fontSize: TYPE.label, color: "var(--textTer)",
                              marginBottom: SPACE[8] }}>On this PC</div>
                {current.rows.map((row, i) => (
                  <ReadyRow key={row.id || row.k || i} row={row}
                            download={laneDownload} error={laneError}
                            onGet={onGetLane} onCancel={onCancelLane} />))}
              </div>)}
            <div style={{ flex: 1, minHeight: SPACE[16] }} />
            <div className="px-tour-foot" style={{ display: "flex", alignItems: "center",
                          gap: SPACE[8], minHeight: HEIGHT.row, ...FOOT_STICKY }}>
              <BootPulse up={up} boot={boot} />
              <span style={{ flex: 1 }} />
              <Btn onClick={step === 0 ? onSkip : onLater}>
                {step === 0 ? "Skip" : "Later"}</Btn>
              {last ? (
                <Btn variant="primary" disabled={!cta.live} onClick={onFinish}
                     iconRight={<ArrowRight size={14} />}>{cta.label}</Btn>
              ) : (
                <Btn variant="primary" onClick={() => onGoto(step + 1)}
                     iconRight={<ArrowRight size={14} />}>Next</Btn>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const Onboarding = () => {
  const store = useStore();
  const { boot, up, fails } = useComfyStatus();
  const [open, setOpen] = useState(() => !isOnboarded());
  const [step, setStep] = useState(0);
  // Settings → "Show the tour" replays a finished tour from step 1.
  const requested = store.tourRequested;
  useEffect(() => {
    if (!requested) return;
    store.clearTourRequest();
    setStep(0);
    setOpen(true);
  }, [requested]);
  // The catalog lanes behind the rows' Get buttons; a sidecar older than
  // 11.6 answers 404 and the tour draws without Get, as before.
  const lanes = store.lanes;
  useEffect(() => { if (open) store.loadLanes(); }, [open]);
  const steps = useMemo(
    () => tourSteps(store.opts, store.options, store.brain, lanes ? lanes.lanes : undefined),
    [store.opts, store.options, store.brain, lanes]);
  const close = () => { markOnboarded(); setOpen(false); };
  const finish = () => {
    markOnboarded();
    setOpen(false);
    // The parting ask lands in the composer as a store request; it fills the
    // box and focuses it, and it NEVER submits - the person presses Go.
    store.prefillComposer(steps[0].media.ask);
  };
  // Esc skips even if focus has slipped out of the dialog.
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === "Escape" && !e.defaultPrevented) close(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  // The tour tells the truth about this PC, so it waits for the catalog
  // rather than flashing "Not installed" at a machine it has not asked yet.
  if (!open || !store.options || tourYieldsToBoot({ boot, fails })) return null;
  return <TourDialog step={step} steps={steps} up={up === true} boot={boot}
                     laneDownload={lanes && lanes.download} laneError={store.laneError}
                     onGetLane={(id) => store.getLane(id)}
                     onCancelLane={() => store.cancelLane()}
                     onSkip={close} onLater={close} onGoto={setStep} onFinish={finish} />;
};
