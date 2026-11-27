// SetupSurface.jsx - the right-hand surface: the LoRA chain, the recipe card and
// the sampler for whatever will render next. Its own card, beside the chat.
// It resizes from its left edge and folds to a 48px strip; it never
// disappears because a dock opened (lib/surfaces decides the room).
import { useState } from "react";
import { SidebarSimple } from "@phosphor-icons/react";
import { Btn } from "../lib/Btn.jsx";
import { FONT, RADIUS, SPACE, TYPE } from "../lib/design-tokens.js";
import { GUTTER } from "../lib/surfaces.js";

const FOLDED_KEY = "pixal.setup.folded";

export function useSetupFold() {
  const [folded, setFolded] = useState(() => {
    try { return localStorage.getItem(FOLDED_KEY) === "1"; } catch { return false; }
  });
  const set = (next) => {
    setFolded(next);
    try { localStorage.setItem(FOLDED_KEY, next ? "1" : "0"); } catch { /* private mode */ }
  };
  return [folded, set];
}

// The strip: the way back, and how many LoRAs the chain is running.
const Strip = ({ count, forced, onUnfold }) => (
  <div style={{ display: "flex", flexDirection: "column", alignItems: "center",
                gap: SPACE[8], paddingTop: SPACE[8] }}>
    <Btn iconOnly variant="ghost" disabled={forced} onClick={onUnfold}
      title={forced ? "Widen the window or close the panel on the left to open Setup"
                    : "Open Setup"}
      icon={<SidebarSimple size={16} weight="duotone" style={{ transform: "scaleX(-1)" }} />} />
    {count > 0 && (
      <span title={`${count} LoRA${count === 1 ? "" : "s"} in the chain`} style={{
        fontFamily: FONT, fontSize: TYPE.label, lineHeight: "16px",
        color: "var(--textTer)", fontVariantNumeric: "tabular-nums" }}>{count}</span>
    )}
  </div>
);

export const SetupSurface = ({ width, folded, forced, onUnfold, count, calm, handle, resizing,
                              children }) => (
  <div className={resizing ? undefined : "t-resize"} style={{
    flexShrink: 0, width: width + 2 * GUTTER, position: "relative", zIndex: 2,
  }}>
    {!folded && handle}
    <aside aria-label="Setup" style={{
      boxSizing: "border-box", width, height: `calc(100% - ${2 * GUTTER}px)`,
      margin: GUTTER, overflow: "hidden",
      display: "flex", flexDirection: "column",
      // Folded, the strip is only its button; open, the chain's Add lines up
      // with the composer pills: the composer's bottom gutter, its shell
      // inset and its border, plus the 1px this surface's own border used to
      // take before it became an inset hairline - so the Add has not moved.
      padding: folded ? 0 : SPACE[16],
      paddingBottom: folded ? 0 : SPACE[20] + SPACE[12] + 2,
      // Render-quiet, like the chat card: no live blur while ComfyUI samples.
      background: calm ? "var(--surfaceSolid)" : "var(--surface)",
      backdropFilter: calm ? "none" : "blur(18px)",
      WebkitBackdropFilter: calm ? "none" : "blur(18px)",
      // An inset hairline, not a border: a border put every card in the
      // column on an odd pixel (the section started at 12 + 1 + 16).
      boxShadow: "inset 0 0 0 1px var(--border)", borderRadius: RADIUS.surface,
    }}>
      {folded ? <Strip count={count} forced={forced} onUnfold={onUnfold} /> : children}
    </aside>
  </div>
);
