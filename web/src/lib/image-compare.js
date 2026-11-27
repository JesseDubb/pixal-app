// Per-image provenance wins over batch summaries; old history stays readable.
export function originalImage(image) {
  const original = image?.original;
  if (!original?.filename || image.media === "video" || original.media === "video") return null;
  if (original.filename === image.filename &&
      (original.subfolder || "") === (image.subfolder || "")) return null;
  return original;
}

export function imageFinishInfo(image, info) {
  return { ...info, ...(typeof image?.finish === "string" ? { finish: image.finish } : {}) };
}

export function wipePosition(clientX, left, width) {
  return width > 0 ? Math.min(100, Math.max(0, (clientX - left) / width * 100)) : 50;
}

export function fitImage(width, height, naturalWidth, naturalHeight) {
  if (width <= 0 || height <= 0 || naturalWidth <= 0 || naturalHeight <= 0)
    return { width: 0, height: 0 };
  const scale = Math.min(width / naturalWidth, height / naturalHeight, 1);
  return { width: naturalWidth * scale, height: naturalHeight * scale };
}

export function visibleImageBounds(width, height, fitted, view) {
  const left = (width - fitted.width * view.s) / 2 + view.x;
  const top = (height - fitted.height * view.s) / 2 + view.y;
  return {
    left: Math.max(0, left), top: Math.max(0, top),
    right: Math.min(width, left + fitted.width * view.s),
    bottom: Math.min(height, top + fitted.height * view.s),
  };
}

export function clampView(width, height, s, x, y, imageWidth = width, imageHeight = height) {
  const scale = Math.min(6, Math.max(1, s));
  // The canvas fills the window; a fitted portrait can be much narrower.
  // Clamp against the scaled image's edges, not a scaled copy of the canvas.
  const mx = Math.max(0, (imageWidth * scale - width) / 2);
  const my = Math.max(0, (imageHeight * scale - height) / 2);
  return { s: scale, x: mx ? Math.max(-mx, Math.min(mx, x)) : 0,
    y: my ? Math.max(-my, Math.min(my, y)) : 0 };
}

export function zoomAt(view, nextScale, dx, dy, width, height, imageWidth = width, imageHeight = height) {
  const s = Math.min(6, Math.max(1, nextScale));
  const k = s / view.s;
  return clampView(width, height, s, dx - (dx - view.x) * k, dy - (dy - view.y) * k,
    imageWidth, imageHeight);
}
// The wipe without clip-path: an overflow-hidden clip box translated by the
// wipe and a counter-translated content box, so only compositor transforms
// move. Both derive from the same CSS length; their offsets are exact
// additive inverses, so the content stays put while the clip window moves.
export function wipeTransforms(wipe) {
  return {
    outer: `translateX(calc(${wipe} - 100%))`,
    inner: `translateX(calc(100% - ${wipe}))`,
  };
}

// Coalesce high-frequency updates to one flush per animation frame: the
// latest payload wins, a scheduled frame is never doubled, and cancel drops
// a pending flush. Timing functions are injected so tests can drive it.
export function frameCoalescer(raf, cancel, flush) {
  let id = null, latest;
  const tick = () => {
    id = null;
    const value = latest;
    latest = undefined;
    flush(value);
  };
  return {
    schedule(payload) {
      latest = payload;
      if (id === null) id = raf(tick);
    },
    cancel() {
      if (id !== null) { cancel(id); id = null; }
      latest = undefined;
    },
  };
}
// The plain lightbox's pan clamp as a pure function: with the canvas equal
// to the image's own layout box, clampView's edge math reduces to "the
// scaled edge can sit exactly on the unzoomed footprint's edge, never
// inside it" — at s=1 every offset collapses to 0.
export function clampPan(width, height, s, tx, ty) {
  return clampView(width, height, s, tx, ty, width, height);
}

// High-frequency view changes (wheel zoom, drag pan) get the scrub's
// treatment: an event only moves a ref and schedules ONE frame that writes
// the transform; the React-visible settle (readout, buttons, cursor) fires
// once per gesture — at end() (pointer up) or after `debounce` ms of quiet
// — never per event. Clocks are injected so tests drive frames and timers.
export function viewStream({ raf, cancelRaf, setTimeout, clearTimeout, flush, settle, debounce = 160 }) {
  const frames = frameCoalescer(raf, cancelRaf, flush);
  let timer = null;
  const disarm = () => { if (timer !== null) { clearTimeout(timer); timer = null; } };
  return {
    schedule(payload) {
      frames.schedule(payload);
      disarm();
      timer = setTimeout(() => { timer = null; settle(); }, debounce);
    },
    end() {
      disarm();
      settle();
    },
    cancel() {
      frames.cancel();
      disarm();
    },
  };
}
