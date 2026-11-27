import { cloneElement, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CaretDown, FilmStrip, ImageSquare, Waveform, X } from "@phosphor-icons/react";
import { Btn } from "./Btn.jsx";
import { ModalShell } from "./ModalShell.jsx";
import { FONT, ICON, SPACE, RADIUS, SHADOW, TYPE, W, OVERLAY } from "./design-tokens.js";
import { CREATION_MOTION_CSS } from "./creation-motion.js";

// Shared sizing also prevents long reference names from squeezing a glyph.
export const CreationIcon = ({ icon, disclosure = false }) => isValidElement(icon)
  ? cloneElement(icon, { size: disclosure ? ICON.disclosure : ICON.control,
      style: { ...icon.props.style, flexShrink: 0 } }) : icon;

export const ReferenceCount = ({ count }) => count > 0 ? <span aria-hidden="true" data-reference-count={count}
  style={{ position: "absolute", top: -1, right: -1, minWidth: 16, height: 16,
    padding: "0 3px", boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "center",
    borderRadius: RADIUS.pill, fontSize: TYPE.micro, fontWeight: W.heading, pointerEvents: "none",
    background: "var(--accent)", color: "var(--accentInk)" }}>{count}</span> : null;

// Shared by video frames and voice recordings: attached files stay visible.
export const ReferenceAttachment = ({ label, filename, image, Icon = ImageSquare, onRemove }) =>
  <div className="px-reference-attachment" role="listitem">
    {image ? <img src={image} alt="" /> : <CreationIcon icon={<Icon weight="duotone" />} />}
    <div className="px-reference-attachment-copy"><strong>{label}</strong><span title={filename}>{filename}</span></div>
    <Btn size="sm" iconOnly icon={<CreationIcon icon={<X />} />} title={`Remove ${label.toLowerCase()}`} onClick={onRemove} />
  </div>;

// One surface for the image, video and sound composer's anchored option menus.
export const CREATION_SURFACE = {
  background: "var(--bg1)", color: "var(--text)",
  border: "1px solid var(--borderHov)", borderRadius: 20,
  boxShadow: SHADOW.md, fontFamily: FONT, padding: 20,
};

// A pill that opens a picker panel, on Pixal's portal/theme and viewport
// contract. Positioning inside the parent and clamping only horizontally is
// not enough: composer panels need a portal, vertical flipping and
// nested-picker dismissal.
export const PickerPill = ({ label, title, leading, children, width = 360,
  iconOnly = false, disabled = false, onOpen, className = "", referenceCount = 0 }) => {
  const [state, setState] = useState("closed");
  const [position, setPosition] = useState(null);
  const trigger = useRef(null), panel = useRef(null), timer = useRef(null);
  const stateRef = useRef(state), session = useRef(0);
  stateRef.current = state;
  const sessionId = session.current;
  const ident = useId();
  const active = state !== "closed";
  const close = (focus = false) => {
    if (stateRef.current === "closed" || stateRef.current === "closing") return;
    clearTimeout(timer.current);
    stateRef.current = "closing";
    setState("closing");
    timer.current = setTimeout(() => setState("closed"),
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 150);
    if (focus && (panel.current?.contains(document.activeElement) || trigger.current?.contains(document.activeElement)))
      trigger.current?.querySelector("button")?.focus();
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  useLayoutEffect(() => {
    if (!active) return;
    const place = () => {
      const r = trigger.current?.getBoundingClientRect();
      if (!r) return;
      const w = Math.min(width, window.innerWidth - 24);
      const above = r.top - 20, below = window.innerHeight - r.bottom - 20;
      const up = above >= Math.min(440, panel.current?.scrollHeight || 440) || above > below;
      setPosition({ left: Math.max(12, Math.min(r.left, window.innerWidth - w - 12)),
        width: w, maxHeight: Math.min(600, Math.max(100, up ? above : below)),
        ...(up ? { bottom: window.innerHeight - r.top + 8 } : { top: r.bottom + 8 }), up });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    const frame = requestAnimationFrame(() => {
      setState((s) => s === "opening" ? "open" : s);
      panel.current?.focus({ preventScroll: true });
    });
    return () => { cancelAnimationFrame(frame); window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true); };
  }, [active, width]);
  useEffect(() => {
    if (!active) return;
    const away = (e) => {
      if (trigger.current?.contains(e.target) || panel.current?.contains(e.target)
          || e.target.closest?.('[role="listbox"]')) return;
      close();
    };
    const key = (e) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        e.preventDefault(); e.stopPropagation(); close(true);
      }
    };
    const leave = (e) => {
      if (!panel.current?.contains(e.target) && !trigger.current?.contains(e.target)
          && !e.target.closest?.('[role="listbox"]')) close();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    document.addEventListener("focusin", leave);
    return () => { document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key); document.removeEventListener("focusin", leave); };
  }, [active]);
  return <span ref={trigger} className={className} style={{ position: "relative", display: "inline-flex", minWidth: 0 }}>
    <Btn size="md" icon={leading ? <CreationIcon icon={leading} /> : undefined} iconOnly={iconOnly} title={title || label}
      aria-label={referenceCount ? `${title || label} · ${referenceCount} attached` : title || label}
      aria-haspopup="dialog" aria-expanded={state === "open"} aria-controls={active ? ident : undefined}
      disabled={disabled} onClick={() => {
        if (active && state !== "closing") close();
        else { clearTimeout(timer.current); session.current++; onOpen?.(); setState("opening"); }
      }} style={{ background: state === "open" ? "var(--bg3)" : "transparent",
        borderColor: state === "open" ? "var(--borderHov)" : "transparent", maxWidth: "100%",
        padding: iconOnly ? 0 : "0 10px" }}>
      {!iconOnly && <><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</span>
        <CaretDown size={ICON.disclosure} style={{ flexShrink: 0, transform: state === "open" ? "rotate(180deg)" : "none",
          transition: "transform var(--dropdown-open-dur) var(--dropdown-ease)" }} /></>}
    </Btn>
    <ReferenceCount count={referenceCount} />
    {active && position && createPortal(<div className="px-root" data-creation-float="true"
      style={{ position: "fixed", zIndex: OVERLAY.globalMenu, left: position.left, width: position.width,
        top: position.top, bottom: position.bottom }}>
      <style>{CREATION_MOTION_CSS}</style>
      <div ref={panel} id={ident} role="dialog" tabIndex={-1} aria-label={title || label}
        className={"px-creation-pop px-scroll t-dropdown " + (state === "open" ? "is-open" : state === "closing" ? "is-closing" : "")}
        data-origin={position.up ? "bottom-left" : "top-left"}
        style={{ ...CREATION_SURFACE, maxHeight: position.maxHeight, overflowY: "auto" }}>
        {children({ close: () => { if (session.current === sessionId) close(true); } })}
      </div>
    </div>, document.body)}
  </span>;
};

// This is navigation between model catalogs. SegmentedControl's radio
// semantics describe stored values; this tablist browses without selecting.
export const MEDIA_TYPES = [{ id: "image", label: "Image", Icon: ImageSquare },
  { id: "video", label: "Video", Icon: FilmStrip }, { id: "sound", label: "Sound", Icon: Waveform }];
export const nextMediaTab = (value, key) => key === "Home" ? "image" : key === "End" ? "sound"
  : MEDIA_TYPES[(MEDIA_TYPES.findIndex((m) => m.id === value) + (key === "ArrowLeft" ? 2 : 1)) % 3].id;

export const MediaTabs = ({ value, onChange }) => {
  const root = useRef(null), pill = useRef(null), previous = useRef(value);
  useLayoutEffect(() => {
    const move = (animate) => {
      const tab = root.current?.querySelector('[aria-selected="true"]');
      if (!tab || !pill.current) return;
      const p = pill.current;
      if (!animate) p.style.transition = "none";
      p.style.transform = "translateX(" + tab.offsetLeft + "px)";
      p.style.width = tab.offsetWidth + "px";
      if (!animate) { void p.offsetWidth; p.style.transition = ""; }
    };
    move(previous.current !== value); previous.current = value;
    const ro = new ResizeObserver(() => move(false));
    ro.observe(root.current);
    return () => ro.disconnect();
  }, [value]);
  return <div ref={root} className="t-tabs px-media-tabs" role="tablist" aria-label="Model media type">
    <span ref={pill} className="t-tabs-pill" aria-hidden="true" />
    {MEDIA_TYPES.map(({ id, label, Icon }) =>
      <button type="button" key={id} role="tab" className="t-tab" aria-selected={value === id}
        aria-controls="px-model-catalog" tabIndex={value === id ? 0 : -1}
        onClick={() => onChange(id)} onKeyDown={(e) => {
          if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
            e.preventDefault(); const next = nextMediaTab(id, e.key);
            onChange(next);
            root.current?.querySelectorAll('[role="tab"]')[MEDIA_TYPES.findIndex((m) => m.id === next)]?.focus();
          }
        }}><CreationIcon icon={<Icon weight="duotone" />} />{label}</button>)}
  </div>;
};

export const ModelBrowser = ({ media, onMediaChange, onClose, children }) => {
  const root = useRef(null);
  useEffect(() => {
    const before = document.activeElement;
    root.current?.querySelector('[role="tab"][aria-selected="true"]')?.focus();
    const key = (e) => {
      if (e.defaultPrevented) return;
      if (e.key === "Escape") { e.preventDefault(); onClose(); }
      if (e.key === "Tab") {
        const els = [...(root.current?.querySelectorAll('button:not(:disabled), input, [tabindex="0"]') || [])]
          .filter((el) => el.getClientRects().length && el.tabIndex >= 0);
        if (!els.length) return;
        if (e.shiftKey && document.activeElement === els[0]) { e.preventDefault(); els.at(-1).focus(); }
        else if (!e.shiftKey && document.activeElement === els.at(-1)) { e.preventDefault(); els[0].focus(); }
      }
    };
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); if (before?.isConnected) before.focus(); };
  }, []);
  return createPortal(<div className="px-root">
    <style>{CREATION_MOTION_CSS}</style>
    <ModalShell onClose={onClose} boxProps={{ role: "dialog", "aria-modal": true, "aria-label": "Choose a model" }}
      boxStyle={{ width: 760, maxWidth: "calc(100vw - 32px)", height: 720, maxHeight: "calc(100dvh - 48px)",
        background: "var(--bg1)", border: "1px solid var(--borderHov)",
        borderRadius: 24, boxShadow: SHADOW.xl, overflow: "hidden", fontFamily: FONT }}>
      <div ref={root} style={{ display: "flex", flexDirection: "column", height: "100%" }}>
        <div className="px-model-heading">
          <div><div className="px-creation-eyebrow">Your studio</div>
            <h2 style={{ margin: "6px 0 0", fontSize: 24, fontWeight: W.heading, letterSpacing: "-0.035em" }}>Choose a model</h2></div>
          <Btn iconOnly icon={<CreationIcon icon={<X />} />} title="Close model chooser" onClick={onClose} />
        </div>
        <div style={{ padding: "0 24px 20px" }}><MediaTabs value={media} onChange={onMediaChange} /></div>
        <div id="px-model-catalog" role="tabpanel" aria-label={`${MEDIA_TYPES.find((m) => m.id === media)?.label || "Image"} models`}
          className="px-scroll px-model-catalog" style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "0 24px 24px" }}>
          {children}
        </div>
        <div className="px-model-footer">Settings follow the model you choose.</div>
      </div>
    </ModalShell>
  </div>, document.body);
};
