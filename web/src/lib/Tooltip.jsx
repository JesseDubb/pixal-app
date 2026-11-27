import { cloneElement, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FONT, TYPE, RADIUS, SHADOW, OVERLAY } from "./design-tokens.js";
import { TOOLTIP_CSS } from "./tooltip-motion.js";

// Tooltip trigger/portal pattern, with vertical flipping, portal theme scope
// and transitions-dev's brief hover/focus entrance.
export function Tooltip({ text, children }) {
  const [active, setActive] = useState(false), [position, setPosition] = useState(null);
  const trigger = useRef(null), tip = useRef(null), id = useId();
  useLayoutEffect(() => {
    if (!active) return;
    const measure = () => {
      const rect = trigger.current?.getBoundingClientRect(), node = tip.current;
      if (!rect || !node) return;
      const pad = 12, gap = 8, width = node.offsetWidth, height = node.offsetHeight;
      const above = rect.top >= height + gap + pad;
      setPosition({ left: Math.max(pad + width / 2, Math.min(rect.left + rect.width / 2,
          window.innerWidth - pad - width / 2)),
        top: Math.max(pad, Math.min(above ? rect.top - gap - height : rect.bottom + gap,
          window.innerHeight - pad - height)) });
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => { window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure, true); };
  }, [active, text]);
  return <>
    <span ref={trigger} onMouseEnter={() => setActive(true)} onMouseLeave={() => setActive(false)}
      onFocus={() => setActive(true)} onBlur={() => setActive(false)} onClick={() => setActive(false)}
      onKeyDown={(e) => { if (e.key === "Escape") setActive(false); }} style={{ display: "inline-flex" }}>
      {cloneElement(children, { "aria-describedby": active ? id : undefined })}
    </span>
    {typeof document !== "undefined" && createPortal(<span className="px-root px-hover-label"
      data-open={active && !!position} style={{ position: "fixed", left: position?.left ?? -9999,
        top: position?.top ?? -9999, zIndex: OVERLAY.globalMenu, pointerEvents: "none",
        "--tt-bg": "var(--bg1)", "--tt-fg": "var(--text)" }}>
      <style>{TOOLTIP_CSS}</style>
      <span ref={tip} id={id} role="tooltip" aria-hidden={!active} className="t-tt" style={{
        left: 0, top: 0, bottom: "auto", maxWidth: "min(240px, calc(100vw - 24px))", width: "max-content",
        boxSizing: "border-box", whiteSpace: "normal", overflowWrap: "anywhere", fontFamily: FONT,
        fontSize: TYPE.ui, border: "1px solid var(--borderHov)", borderRadius: RADIUS.card,
        boxShadow: SHADOW.sm, lineHeight: 1.4 }}>{text}</span>
    </span>, document.body)}
  </>;
}
