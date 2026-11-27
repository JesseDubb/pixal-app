import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CREATION_SURFACE } from "./CreationControls.jsx";
import { CREATION_MOTION_CSS } from "./creation-motion.js";

// The image options and LoRA library share the video's surface and motion.
// The rail alone keeps its card bounds; composer menus portal to the viewport.
const Pop = ({ title, onClose, wide, xl, down = false, alignRight = false,
               rail = false, anchorRef, boundsRef, children }) => {
  const marker = useRef(null), panel = useRef(null), opener = useRef(null);
  const [position, setPosition] = useState(null), [phase, setPhase] = useState("opening");
  const latestClose = useRef(onClose), timer = useRef(null), closing = useRef(false);
  const pinnedLeft = useRef(null);
  latestClose.current = onClose;
  const dismiss = (restore = false) => {
    if (closing.current) return;
    closing.current = true; setPhase("closing");
    if (restore && panel.current?.contains(document.activeElement)) opener.current?.focus();
    timer.current = setTimeout(() => latestClose.current(),
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 150);
  };
  useLayoutEffect(() => {
    const anchor = anchorRef?.current || marker.current?.parentElement;
    opener.current = anchor?.querySelector("button");
    const place = () => {
      if (!anchor) return;
      const a = anchor.getBoundingClientRect(), bounds = rail ? boundsRef?.current?.getBoundingClientRect() : null;
      const inset = 12, gap = 8;
      const leftBound = bounds ? Math.max(inset, bounds.left + 8) : inset;
      const rightBound = bounds ? Math.min(innerWidth - inset, bounds.right - 8) : innerWidth - inset;
      const topBound = bounds ? Math.max(inset, bounds.top + 8) : inset;
      const bottomBound = bounds ? Math.min(innerHeight - inset, bounds.bottom - 8) : innerHeight - inset;
      const w = Math.max(0, Math.min(rail ? rightBound - leftBound : xl ? 430 : wide ? 380 : 360, rightBound - leftBound));
      const above = Math.max(0, a.top - gap - topBound), below = Math.max(0, bottomBound - a.bottom - gap);
      const up = down ? below < 240 && above > below : above >= 240 || above > below;
      const naturalLeft = rail ? leftBound : alignRight ? a.right - w : a.left;
      const left = Math.max(leftBound, Math.min(pinnedLeft.current ?? naturalLeft, rightBound - w));
      if (pinnedLeft.current === null) pinnedLeft.current = left;
      setPosition({ left, width: w, maxHeight: Math.min(rail ? 420 : 600, up ? above : below),
        ...(up ? { bottom: Math.max(inset, innerHeight - a.top + gap) } : { top: Math.max(inset, a.bottom + gap) }), up });
    };
    place();
    let raf = 0;
    const follow = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(place); };
    const ro = new ResizeObserver(follow);
    ro.observe(anchor);
    if (boundsRef?.current) ro.observe(boundsRef.current);
    window.addEventListener("resize", follow); window.addEventListener("scroll", follow, true);
    return () => { ro.disconnect(); cancelAnimationFrame(raf); clearTimeout(timer.current);
      if (panel.current?.contains(document.activeElement) && opener.current?.isConnected) opener.current.focus();
      window.removeEventListener("resize", follow); window.removeEventListener("scroll", follow, true); };
  }, [rail, wide, xl, down, alignRight, anchorRef, boundsRef]);
  useEffect(() => {
    if (!position) return;
    const frame = requestAnimationFrame(() => {
      if (closing.current) return;
      setPhase("open");
      if (!panel.current?.contains(document.activeElement)) panel.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [!!position]);
  // The dismiss listeners wait for the panel to exist. The portal renders only
  // once the anchor has been measured (`position`), so on the first commit
  // there is no panel yet - and a listener registered then treated EVERY
  // focus change as "outside", including the LoRA picker's own search box
  // autofocusing in the very commit that mounts the panel (a child focuses
  // before its parent's ref attaches). The picker closed the instant it
  // opened, from a real click only: a synthetic click in an unfocused
  // window fires no focusin, which is why it passed in headless (2026-09-07).
  useEffect(() => {
    if (!position) return;
    const outside = (e) => {
      if (!panel.current) return;
      const anchor = anchorRef?.current || marker.current?.parentElement;
      if (!panel.current.contains(e.target) && !anchor?.contains(e.target)
          && !e.target.closest?.('[role="listbox"]')) dismiss();
    };
    const key = (e) => {
      if (e.key === "Escape" && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); dismiss(true); }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside); document.removeEventListener("keydown", key); };
  }, [anchorRef, !!position]);
  return <><span ref={marker} hidden />
    {position && createPortal(<div className="px-root" data-creation-float="true"
      style={{ position: "fixed", zIndex: rail ? 45 : 40, left: position.left, width: position.width,
        top: position.top, bottom: position.bottom }}>
      <style>{CREATION_MOTION_CSS}</style>
      <div ref={panel} role="dialog" aria-label={typeof title === "string" ? title : "Add a LoRA"} tabIndex={-1}
        className={"px-creation-pop px-composer-menu t-dropdown " + (phase === "open" ? "is-open" : phase === "closing" ? "is-closing" : "")}
        data-origin={position.up ? "bottom-left" : "top-left"} data-rail={rail || undefined}
        style={{ ...CREATION_SURFACE, display: "flex", flexDirection: "column", maxHeight: position.maxHeight,
          overflow: "hidden", boxSizing: "border-box" }}>
        <div className="px-composer-menu-heading">{title}</div>
        <div className="px-scroll px-composer-menu-body" style={{ minHeight: 0, overflowY: "auto" }}>{children}</div>
      </div>
    </div>, document.body)}
  </>;
};

export { Pop };
