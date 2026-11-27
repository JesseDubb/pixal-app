import { useEffect, useRef, useState } from "react";
import { ArrowsLeftRight, DownloadSimple, MagnifyingGlassMinus, MagnifyingGlassPlus } from "@phosphor-icons/react";
import { FONT, TYPE, RADIUS, SPACE } from "../lib/design-tokens.js";
import { imgUrl } from "../transport.js";
import { finishChips } from "../lib/names.js";
import { originalImage, wipePosition, fitImage, visibleImageBounds, clampView, zoomAt,
  wipeTransforms, frameCoalescer, viewStream } from "../lib/image-compare.js";

// One fixed viewport, two identical content transforms, compositor-only wipe.
// Pointer movement records coordinates and schedules one frame; it never
// re-renders the chat and never forces layout.
const WIPE_LAYERS = wipeTransforms("var(--wipe, 50%)");
export function PostProcessCompare({ image, onDims, onZoom, onClose, maxWidth = "96vw" }) {
  const original = originalImage(image);
  const [compare, setCompare] = useState(true);
  const [status, setStatus] = useState("loading");
  const [view, setView] = useState({ s: 1, x: 0, y: 0 });
  const [keyboard, setKeyboard] = useState(false);
  const [fitted, setFitted] = useState({ width: 0, height: 0 });
  const viewport = useRef(null);
  const baseImage = useRef(null);
  const beforeImage = useRef(null);
  const range = useRef(null);
  const drag = useRef(null);
  const moved = useRef(false);
  const viewRef = useRef(view);
  const fittedRef = useRef(fitted);
  const position = useRef(50);
  const geom = useRef({ rect: null, bounds: null });
  const wipeFrame = useRef(null);
  const viewFrame = useRef(null);
  const show = compare && status === "ready";
  const chain = finishChips({ finish: image.finish }, { details: true });
  const checkPair = () => {
    const a = baseImage.current, b = beforeImage.current;
    if (!a?.naturalWidth || !b?.naturalWidth) return;
    setStatus(a.naturalWidth === b.naturalWidth && a.naturalHeight === b.naturalHeight
      ? "ready" : "missing");
  };

  // The ONLY writer of the geometry cache: viewport rect plus the visible
  // image bounds (which depend only on fitted/view). Refreshed by measure(),
  // pointerdown and window scroll/resize — never read fresh during a scrub.
  const cacheGeometry = () => {
    const el = viewport.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const bounds = visibleImageBounds(rect.width, rect.height, fittedRef.current, viewRef.current);
    geom.current = { rect, bounds };
    return geom.current;
  };
  // A scrub writes --wipe and nothing else; every per-frame consumer of
  // --wipe (clip layers, divider) is a compositor transform deriving from it.
  const syncWipe = () => {
    const el = viewport.current, { bounds: b } = geom.current;
    if (!el || !b) return;
    el.style.setProperty("--wipe", `${b.left + (b.right - b.left) * position.current / 100}px`);
  };
  // --image-* positions the labels and divider extent; it can only change
  // with fitted/view, so it is written from applyView/measure, never per scrub.
  const syncImageBox = () => {
    const el = viewport.current, { rect: r, bounds: b } = geom.current;
    if (!el || !r || !b) return;
    el.style.setProperty("--image-left", `${b.left}px`);
    el.style.setProperty("--image-right", `${r.width - b.right}px`);
    el.style.setProperty("--image-top", `${b.top}px`);
    el.style.setProperty("--image-bottom", `${r.height - b.bottom}px`);
  };
  const moveWipe = (value) => {
    position.current = value;
    syncWipe();
    if (range.current) range.current.value = value;
  };
  const pointWipe = (event) => {
    const { rect: r, bounds: b } = geom.current;
    if (!r || !b) return;
    moveWipe(wipePosition(event.clientX, r.left + b.left, b.right - b.left));
  };
  const overImage = (x, y) => {
    const { rect: r, bounds: b } = geom.current;
    if (!r || !b) return false;
    const vx = x - r.left, vy = y - r.top;
    return vx >= b.left && vx <= b.right && vy >= b.top && vy <= b.bottom;
  };
  // The single per-frame pass: hit-test (hover ignores the pointer outside
  // the image; a drag clamps to its edge, as before) and write once.
  const flushWipe = (p) => {
    const { rect: r, bounds: b } = geom.current;
    if (!r || !b) return;
    if (!p.clamp && !overImage(p.x, p.y)) return;
    moveWipe(wipePosition(p.x, r.left + b.left, b.right - b.left));
  };
  // The per-frame write for a view change: the transform on both promoted
  // layers, then the geometry that follows the view (hit-test bounds, the
  // --image-* box, --wipe). Nothing here touches React.
  const flushView = (next) => {
    const t = `translate(-50%, -50%) translate(${next.x}px, ${next.y}px) scale(${next.s})`;
    if (baseImage.current) baseImage.current.style.transform = t;
    if (beforeImage.current) beforeImage.current.style.transform = t;
    const g = geom.current;
    if (g.rect) {
      g.bounds = visibleImageBounds(g.rect.width, g.rect.height, fittedRef.current, next);
      syncImageBox();
      syncWipe();
    }
  };
  // The React-visible commit — readout, zoom buttons, cursor — happens once
  // per gesture (pointer up, or a debounce after the last wheel/key event),
  // never per event. Bails when the gesture changed nothing.
  const settleView = () => {
    const v = viewRef.current;
    setView((prev) => (prev.s === v.s && prev.x === v.x && prev.y === v.y ? prev : v));
    onZoom?.(v.s);
  };
  // Streams (wheel, drag pan, key repeat) move the ref and schedule ONE
  // frame; the stream settles React state when the gesture ends. Discrete
  // actions (toolbar buttons, double-click) cancel any pending stream frame
  // — its payload predates `next` — then draw and commit immediately.
  const applyView = (next, commit = false) => {
    viewRef.current = next;
    if (commit) {
      viewFrame.current?.cancel();
      flushView(next);
      settleView();
      return;
    }
    viewFrame.current?.schedule(next);
  };
  const measure = () => {
    const img = baseImage.current, g = cacheGeometry();
    if (!g || !img?.naturalWidth) return;
    const r = g.rect;
    const next = fitImage(r.width, r.height, img.naturalWidth, img.naturalHeight);
    fittedRef.current = next;
    setFitted(next);
    const v = viewRef.current;
    applyView(clampView(r.width, r.height, v.s, v.x, v.y, next.width, next.height));
  };
  // Zoom/pan math reads the CACHED viewport rect (kept honest by measure,
  // pointerdown and scroll/resize) — a wheel or pointer event reads no layout.
  const zoomTo = (scale, dx = 0, dy = 0, commit = false) => {
    const size = fittedRef.current;
    const g = geom.current.rect ? geom.current : cacheGeometry();
    if (!g || !size.width) return;
    const r = g.rect;
    applyView(zoomAt(viewRef.current, scale, dx, dy,
      r.width, r.height, size.width, size.height), commit);
  };
  const panBy = (dx, dy) => {
    const g = geom.current.rect ? geom.current : cacheGeometry();
    if (!g) return;
    const v = viewRef.current, size = fittedRef.current, r = g.rect;
    applyView(clampView(r.width, r.height, v.s, v.x + dx, v.y + dy,
      size.width, size.height));
  };
  useEffect(() => {
    const el = viewport.current;
    const frames = frameCoalescer(requestAnimationFrame, cancelAnimationFrame, flushWipe);
    wipeFrame.current = frames;
    const views = viewStream({ raf: requestAnimationFrame, cancelRaf: cancelAnimationFrame,
      setTimeout, clearTimeout, flush: flushView, settle: settleView });
    viewFrame.current = views;
    const wheel = (event) => {
      event.preventDefault();
      const g = geom.current.rect ? geom.current : cacheGeometry();
      if (!g) return;
      const r = g.rect;
      zoomTo(viewRef.current.s * Math.exp(-event.deltaY * 0.0015),
        event.clientX - r.left - r.width / 2, event.clientY - r.top - r.height / 2);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    const resize = new ResizeObserver(measure);
    resize.observe(el);
    // Scrolling does not resize the viewport (ResizeObserver stays silent)
    // but moves it on screen; keep the cached rect honest between gestures.
    const recache = () => cacheGeometry();
    window.addEventListener("scroll", recache, true);
    window.addEventListener("resize", recache);
    return () => {
      frames.cancel();
      views.cancel();
      el.removeEventListener("wheel", wheel);
      resize.disconnect();
      window.removeEventListener("scroll", recache, true);
      window.removeEventListener("resize", recache);
    };
  }, []);
  const endDrag = (event) => {
    if (event.type === "pointercancel") moved.current = true;
    drag.current = null;
    viewFrame.current?.end(); // gesture over: commit the readout/buttons/cursor
    event.currentTarget.style.cursor = viewRef.current.s > 1 ? "grab" : show ? "ew-resize" : "zoom-in";
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  };
  // The render-time transform mirrors the LIVE ref, not the settled state,
  // so an unrelated render mid-gesture (compare toggle, status, focus) can
  // never snap the image back to where the gesture started; per-frame the
  // stream's flush writes the same string imperatively.
  const live = viewRef.current;
  const imageStyle = {
    position: "absolute", left: "50%", top: "50%", display: "block",
    width: fitted.width, height: fitted.height, maxWidth: "none", maxHeight: "none",
    transform: `translate(-50%, -50%) translate(${live.x}px, ${live.y}px) scale(${live.s})`,
    userSelect: "none", WebkitUserDrag: "none", pointerEvents: "none",
    willChange: "transform",
  };
  const button = {
    display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
    minHeight: 40, padding: "8px 12px", border: "none", borderRadius: RADIUS.pill,
    background: "transparent", color: "var(--text)", fontFamily: FONT,
    fontSize: TYPE.body, cursor: "pointer", textDecoration: "none",
  };
  return <div className="px-post-compare" onClick={(e) => e.stopPropagation()}
    style={{ display: "flex", flexDirection: "column", alignItems: "stretch", gap: SPACE[12],
      "--bg3": "#1c2327", "--text": "#e8edf0", "--textSec": "#aab3b8",
      width: "100%", height: "calc(100dvh - 120px)", minHeight: 0, maxWidth }}>
    <div className="px-compare-toolbar" style={{ display: "flex", gap: SPACE[8], flexWrap: "wrap",
      alignItems: "center", justifyContent: "center", alignSelf: "center", flexShrink: 0,
      padding: 4, maxWidth: "100%", background: "var(--bg3)", borderRadius: RADIUS.pill,
      border: "1px solid rgba(232,237,240,.1)" }}>
      <button type="button" aria-pressed={compare} disabled={status === "missing"}
        onClick={() => { setCompare((v) => !v); drag.current = null; }}
        style={{ ...button, color: compare ? "var(--accent)" : "var(--text)" }}>
        <ArrowsLeftRight size={16} /> A/B
      </button>
      <div role="group" aria-label="Image zoom" style={{ display: "flex", alignItems: "center", gap: 4 }}>
        <button type="button" aria-label="Zoom out" disabled={view.s <= 1} onClick={() => zoomTo(viewRef.current.s / 1.25, 0, 0, true)}
          style={{ ...button, opacity: view.s <= 1 ? .4 : 1 }}><MagnifyingGlassMinus size={18} /></button>
        <span aria-live="polite" style={{ minWidth: 42, textAlign: "center", fontFamily: FONT,
          fontSize: TYPE.body, fontVariantNumeric: "tabular-nums", color: "var(--text)" }}>{view.s.toFixed(1)}×</span>
        <button type="button" aria-label="Zoom in" disabled={view.s >= 6} onClick={() => zoomTo(viewRef.current.s * 1.25, 0, 0, true)}
          style={{ ...button, opacity: view.s >= 6 ? .4 : 1 }}><MagnifyingGlassPlus size={18} /></button>
        <button type="button" aria-label="Fit image to view" onClick={() => zoomTo(1, 0, 0, true)} style={button}>Fit</button>
      </div>
      <div style={{ display: "flex", gap: 4 }}>
      {status !== "missing" && <a href={imgUrl(original)} download={original.filename}
        aria-label="Save original" style={button}><DownloadSimple size={15} /> Original</a>}
      <a href={imgUrl(image)} download={image.filename} aria-label="Save processed" style={button}>
        <DownloadSimple size={15} /> Processed
      </a>
      </div>
    </div>
    <div ref={viewport} className="px-compare-viewport" style={{
      position: "relative", overflow: "hidden", borderRadius: RADIUS.card, flex: "1 1 0", minHeight: 0,
      touchAction: "none", userSelect: "none", lineHeight: 0,
      cursor: drag.current?.pan ? "grabbing" : view.s > 1 ? "grab" : show ? "ew-resize" : "zoom-in",
      outline: keyboard ? "2px solid var(--accent)" : undefined, outlineOffset: 3,
    }} tabIndex={0} aria-label="Image comparison viewer" onDragStart={(e) => e.preventDefault()}
      onBlur={() => setKeyboard(false)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        const key = e.key;
        if (!["+", "=", "-", "_", "0", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(key)) return;
        if (key.startsWith("Arrow") && viewRef.current.s === 1) return;
        e.preventDefault(); e.stopPropagation(); setKeyboard(true);
        if (key === "0") zoomTo(1);
        else if (key === "+" || key === "=") zoomTo(viewRef.current.s * 1.25);
        else if (key === "-" || key === "_") zoomTo(viewRef.current.s / 1.25);
        else panBy(key === "ArrowLeft" ? 60 : key === "ArrowRight" ? -60 : 0,
          key === "ArrowUp" ? 60 : key === "ArrowDown" ? -60 : 0);
      }}
      onDoubleClick={(e) => {
        if (!show) return;
        const g = geom.current.rect ? geom.current : cacheGeometry();
        if (!g) return;
        const r = g.rect;
        zoomTo(viewRef.current.s > 1 ? 1 : 2.5, e.clientX - r.left - r.width / 2,
          e.clientY - r.top - r.height / 2, true);
      }}
      onClick={(e) => {
        if (moved.current) { moved.current = false; return; }
        if (!overImage(e.clientX, e.clientY)) { onClose?.(); return; }
        if (show) return;
        const g = geom.current.rect ? geom.current : cacheGeometry();
        if (!g) return;
        const r = g.rect;
        zoomTo(viewRef.current.s > 1 ? 1 : 2.5, e.clientX - r.left - r.width / 2,
          e.clientY - r.top - r.height / 2, true);
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        setKeyboard(false);
        moved.current = false;
        const g = cacheGeometry();
        if (!g || !overImage(e.clientX, e.clientY)) return;
        // Mouse hover owns comparison; a mouse drag ALWAYS pans the zoomed
        // pair, even when it starts on the line now following the pointer.
        // Touch has no hover, so the line retains a touch-only drag target.
        const { rect: r, bounds: b } = g;
        const lineX = r.left + b.left + (b.right - b.left) * position.current / 100;
        const touchDivider = show && e.pointerType === "touch" && Math.abs(e.clientX - lineX) <= 18;
        e.preventDefault();
        e.currentTarget.focus({ preventScroll: true });
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY,
          pan: viewRef.current.s > 1 && !touchDivider };
        e.currentTarget.style.cursor = drag.current.pan ? "grabbing" : "ew-resize";
        if (show && !drag.current.pan && !touchDivider) pointWipe(e);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d) {
          const dx = e.clientX - d.x, dy = e.clientY - d.y;
          if (Math.abs(e.clientX - d.startX) + Math.abs(e.clientY - d.startY) > 3)
            moved.current = true;
          d.x = e.clientX; d.y = e.clientY;
          if (d.pan) {
            panBy(dx, dy);
            return;
          }
        }
        // Record the latest coordinates and schedule one frame; the frame
        // callback (flushWipe) does the hit-test math and style writes once.
        // A second event before the frame replaces these, queueing nothing.
        if (show && (d || (e.pointerType !== "touch" && e.buttons === 0)))
          wipeFrame.current?.schedule({ x: e.clientX, y: e.clientY, clamp: Boolean(d) });
      }}
      onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}>
      <img ref={baseImage} src={imgUrl(image)} alt="Processed render" draggable={false}
        onLoad={(e) => { onDims?.(`${e.currentTarget.naturalWidth}×${e.currentTarget.naturalHeight}`); measure(); checkPair(); }}
        style={imageStyle} />
      {compare && status !== "missing" && <div className="px-compare-original" style={{
        position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none",
        visibility: show ? "visible" : "hidden",
        transform: WIPE_LAYERS.outer, willChange: "transform",
      }}>
        <div style={{ position: "absolute", inset: 0,
          transform: WIPE_LAYERS.inner, willChange: "transform" }}>
          <img ref={beforeImage} src={imgUrl(original)} alt="Original render before post processing" draggable={false}
            onLoad={checkPair} onError={() => setStatus("missing")}
            style={imageStyle} />
        </div>
      </div>}
      {show && <>
        <div aria-hidden="true" className="px-compare-divider" style={{ position: "absolute",
          top: "var(--image-top, 0px)", bottom: "var(--image-bottom, 0px)",
          left: 0, width: 1, transform: "translateX(var(--wipe, 50%))",
          willChange: "transform", background: "#fff", pointerEvents: "none",
          boxShadow: "0 0 3px rgba(0,0,0,.6)" }} />
        {["Original", "Processed"].map((label, i) => <span key={label} style={{
          position: "absolute", top: "calc(var(--image-top, 0px) + 12px)",
          [i ? "right" : "left"]: `calc(var(--image-${i ? "right" : "left"}, 0px) + 12px)`,
          padding: "6px 9px", background: "rgba(15,18,19,.82)", color: "#fff",
          borderRadius: RADIUS.pill, fontFamily: FONT, fontSize: TYPE.body, lineHeight: 1.2,
          pointerEvents: "none",
        }}>{label}</span>)}
      </>}
      {show && <input ref={range} type="range" min="0" max="100" step="1" defaultValue={position.current}
        aria-label="Original image reveal" onChange={(e) => moveWipe(Number(e.target.value))}
        onKeyDown={(e) => { if (e.key !== "Escape") e.stopPropagation(); }}
        onFocus={() => setKeyboard(true)} onBlur={() => setKeyboard(false)}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", margin: 0,
          opacity: 0, pointerEvents: "none" }} />}
    </div>
    <div style={{ display: "flex", justifyContent: "center", gap: 16, flexWrap: "wrap", textAlign: "center",
      fontFamily: FONT, fontSize: TYPE.body, color: "var(--textSec)", lineHeight: 1.5, flexShrink: 0 }}>
      <span role="status">{status === "missing" ? "Original unavailable — processed image is safe."
        : compare && status === "loading" ? "Loading original…" : chain.join(" · ")}</span>
      <span>{show ? "Hover to compare · " : ""}Scroll to zoom · Drag to pan</span>
    </div>
  </div>;
}
