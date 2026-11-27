import { useLayoutEffect, useRef } from "react";
import { ChatCircle, SquaresFour } from "@phosphor-icons/react";
import { Tooltip } from "../lib/Tooltip.jsx";
import { FONT, TYPE, ICON, HEIGHT } from "../lib/design-tokens.js";

// A small sliding selection; the surrounding controls keep their layout slots.
const CSS = `
.t-tabs {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 3px;
  border-radius: 48px;
  background: var(--tabs-bar-bg);
}
.t-tab {
  position: relative;
  appearance: none;
  border: 0;
  background: transparent;
  height: 30px;
  padding: 4px 12px;
  color: var(--tabs-text-muted);
  cursor: pointer;
  border-radius: 48px;
  z-index: 1;
  transition: color var(--tabs-dur) var(--tabs-ease);
}
.t-tab:not([aria-pressed="true"]):hover,
.t-tab[aria-pressed="true"] {
  color: var(--tabs-text-active);
}
.t-tabs-pill {
  position: absolute;
  top: 3px;
  left: 0;
  height: 30px;
  width: 0;
  background: var(--tabs-pill-bg);
  border-radius: 48px;
  transform: translateX(0);
  transition:
    transform var(--tabs-dur) var(--tabs-ease),
    width     var(--tabs-dur) var(--tabs-ease);
  will-change: transform, width;
  z-index: 0;
  pointer-events: none;
}
@media (prefers-reduced-motion: reduce) {
  .t-tabs-pill, .t-tab { transition: none !important; }
}
`;

export function ChatModeSwitch({ isChat, onChange }) {
  const bar = useRef(null);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    const el = bar.current;
    const pill = el.querySelector(".t-tabs-pill");
    const move = (animate) => {
      const tab = el.querySelector('[aria-pressed="true"]');
      const previous = pill.style.transition;
      if (!animate) pill.style.transition = "none";
      pill.style.transform = `translateX(${tab.offsetLeft}px)`;
      pill.style.width = `${tab.offsetWidth}px`;
      if (!animate) { void pill.offsetWidth; pill.style.transition = previous; }
    };
    move(mounted.current);
    mounted.current = true;
  }, [isChat]);
  useLayoutEffect(() => {
    const el = bar.current;
    const observer = new ResizeObserver(() => {
      const tab = el.querySelector('[aria-pressed="true"]');
      const pill = el.querySelector(".t-tabs-pill");
      pill.style.transition = "none";
      pill.style.transform = `translateX(${tab.offsetLeft}px)`;
      pill.style.width = `${tab.offsetWidth}px`;
      void pill.offsetWidth;
      pill.style.transition = "";
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return <>
    <style>{CSS}</style>
    <div ref={bar} className="t-tabs" role="group" aria-label="Message mode"
      style={{ flexShrink: 0, marginRight: 6,
        "--tabs-dur": "180ms", "--tabs-ease": "cubic-bezier(0.22, 1, 0.36, 1)",
        "--tabs-text-muted": "var(--textSec)", "--tabs-text-active": "var(--accent)",
        "--tabs-bar-bg": "var(--bg3)", "--tabs-pill-bg": "var(--accentMut)" }}>
      <span className="t-tabs-pill" aria-hidden="true" style={{ height: HEIGHT.rail }} />
      {[false, true].map((chat) => <Tooltip key={String(chat)} text={chat ? "Chat" : "Create"}><button type="button" className="t-tab"
        aria-pressed={isChat === chat}
        aria-label={chat ? "Chat" : "Create"}
        onClick={() => onChange(chat)}
        style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", height: HEIGHT.rail, width: HEIGHT.cta, padding: 0, fontFamily: FONT, fontSize: TYPE.micro,
          color: isChat === chat ? "var(--accent)" : undefined }}>
        {chat ? <ChatCircle size={ICON.control} /> : <SquaresFour size={ICON.control} />}
      </button></Tooltip>)}
    </div>
  </>;
}
