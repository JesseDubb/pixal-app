// One resize handle for every surface that has a width to give: the docks
// beside the nav drag from their right edge, Setup from its left. The width
// is remembered per surface and always lands on the 8px grid (lib/surfaces).
import { useRef, useState } from "react";
import { clampWidth } from "./surfaces.js";

const readWidth = (key) => {
  try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; }
};

// spec: { defaultWidth, minWidth, maxWidth }; room: the most the layout can
// spare right now. edge: the side the handle sits on.
export function useSurfaceWidth({ storageKey, spec, room, edge = "right", label }) {
  const [preferred, setPreferred] = useState(() => readWidth(storageKey) || spec.defaultWidth);
  const [resizing, setResizing] = useState(false);
  const drag = useRef(null);
  const width = clampWidth(preferred, spec, room);
  // Dragging toward the chat widens the surface: right for a dock, left for Setup.
  const sign = edge === "right" ? 1 : -1;
  const remember = (value) => {
    const next = clampWidth(value, spec, room);
    setPreferred(next);
    try { localStorage.setItem(storageKey, String(next)); } catch { /* private mode */ }
  };
  const handle = <div className={`px-surface-resize px-surface-resize-${edge}`}
    role="separator" tabIndex={0} aria-label={`Resize ${label}`} aria-orientation="vertical"
    aria-valuemin={spec.minWidth} aria-valuemax={clampWidth(spec.maxWidth, spec, room)}
    aria-valuenow={width} title="Drag to resize · Double-click to reset"
    onDoubleClick={() => remember(spec.defaultWidth)}
    onPointerDown={(e) => {
      if (e.button !== 0) return;
      e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { x: e.clientX, width }; setResizing(true);
    }}
    onPointerMove={(e) => {
      if (drag.current) setPreferred(clampWidth(
        drag.current.width + sign * (e.clientX - drag.current.x), spec, room));
    }}
    onPointerUp={(e) => {
      if (!drag.current) return;
      remember(drag.current.width + sign * (e.clientX - drag.current.x));
      drag.current = null; setResizing(false); e.currentTarget.releasePointerCapture(e.pointerId);
    }}
    onLostPointerCapture={() => { drag.current = null; setResizing(false); }}
    onKeyDown={(e) => {
      const grow = { ArrowRight: sign, ArrowLeft: -sign }[e.key];
      if (!grow && e.key !== "Home" && e.key !== "End") return;
      e.preventDefault();
      remember(e.key === "Home" ? spec.defaultWidth : e.key === "End" ? spec.maxWidth
        : width + grow * 24);
    }} />;
  return { width, resizing, handle };
}

// transitions-dev / 01-card-resize, with its own variables and reduced-motion
// guard; pointer dragging itself has no interpolation. The handle is a 12px
// target over the gutter, with a 2px grip centred in it.
export const SurfaceResizeStyle = () => <style>{`
:root {
  --resize-dur: 300ms;
  --resize-ease: cubic-bezier(0.22, 1, 0.36, 1);
}
.t-resize {
  transition:
    width  var(--resize-dur) var(--resize-ease),
    height var(--resize-dur) var(--resize-ease);
  will-change: width, height;
}
@media (prefers-reduced-motion: reduce) {
  .t-resize { transition: none !important; }
}
.px-surface-resize { position:absolute; top:28px; bottom:28px; width:12px; cursor:col-resize; touch-action:none; outline:none; z-index:1; }
.px-surface-resize-right { right:0; }
.px-surface-resize-left { left:0; }
.px-surface-resize::after { content:""; position:absolute; width:2px; height:44px; top:calc(50% - 22px); left:5px; background:var(--borderStr); border-radius:2px; }
.px-surface-resize:hover::after,.px-surface-resize:focus-visible::after { background:var(--accent); }
`}</style>;
