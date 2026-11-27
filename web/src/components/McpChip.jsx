// McpChip.jsx — the rail's MCP door: the protocol's mark with a small "MCP" tag
// that turns green while an assistant is calling Pixal (any call in the last 90 s,
// reported by the MCP server's own header; /api/mcp). Hover or tap opens the
// connect card: the filled-in `claude mcp add` line and the JSON block other
// clients take, one copy button each. Hidden until an MCP server has registered
// itself, so a fresh install shows no door that leads nowhere.
//
// Render-quiet like the compat card: opaque surface, transform/opacity entrance,
// and the only ambient motion is the same breathe the ComfyUI dot uses.
import { useEffect, useRef, useState } from "react";
import { Check, CopySimple } from "@phosphor-icons/react";
import { FONT, MOTION, RADIUS, SHADOW, SPACE, TYPE, W, Z } from "../lib/design-tokens.js";
import { mcpStatus } from "../transport.js";

const MONO = "ui-monospace, Consolas, monospace";
const GREEN = "#7BB495", GREEN_HI = "#A8E6C4";   // the ComfyUI dot's pair
const POLL_MS = 5000;

// The Model Context Protocol mark (modelcontextprotocol.io), stroked in currentColor.
const McpMark = ({ size }) => (
  <svg width={size} height={size} viewBox="0 0 180 180" fill="none" aria-hidden="true">
    <g stroke="currentColor" strokeWidth="14" strokeLinecap="round">
      <path d="M18 84.8528L85.8822 16.9706C95.2548 7.59798 110.451 7.59798 119.823 16.9706C129.196 26.3431 129.196 41.5391 119.823 50.9117L68.5581 102.177" />
      <path d="M69.2652 101.47L119.823 50.9117C129.196 41.5391 144.392 41.5391 153.765 50.9117L154.118 51.2652C163.491 60.6378 163.491 75.8338 154.118 85.2063L92.7248 146.6C89.6006 149.724 89.6006 154.789 92.7248 157.913L105.331 170.52" />
      <path d="M102.853 33.9411L52.6482 84.1457C43.2756 93.5183 43.2756 108.714 52.6482 118.087C62.0208 127.459 77.2167 127.459 86.5893 118.087L136.794 67.8822" />
    </g>
  </svg>
);

const ago = (s) => s < 60 ? `${s} s ago` : s < 3600 ? `${Math.round(s / 60)} min ago`
  : `${Math.round(s / 3600)} h ago`;

const Label = ({ children }) => (
  <span style={{
    fontSize: 9, letterSpacing: "0.09em", textTransform: "uppercase",
    fontWeight: W.nav, color: "var(--textMut)",
  }}>{children}</span>
);

// One pasteable block: label, the text itself in mono, a copy button.
const CopyRow = ({ label, text }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch { /* clipboard denied: the text is still there to select */ }
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: SPACE[4] }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between",
                    height: 24 }}>
        <span style={{ fontSize: TYPE.label, fontWeight: W.label, color: "var(--textSec)" }}>
          {label}
        </span>
        <button type="button" onClick={copy} aria-label={`Copy ${label}`} style={{
          display: "inline-flex", alignItems: "center", gap: SPACE[4],
          height: 24, padding: `0 ${SPACE[8]}px`, borderRadius: RADIUS.pill,
          border: "1px solid var(--border)", cursor: "pointer", fontFamily: FONT,
          background: copied ? "var(--accentMut)" : "var(--bg3)",
          color: copied ? "var(--accent)" : "var(--textSec)",
          fontSize: TYPE.label, fontWeight: W.nav,
          transition: `background ${MOTION.hover}, color ${MOTION.hover}`,
        }}>
          {copied ? <Check size={12} weight="bold" /> : <CopySimple size={12} weight="bold" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="px-scroll" style={{
        margin: 0, padding: SPACE[8], borderRadius: RADIUS.input,
        background: "var(--bg3)", border: "1px solid var(--border)",
        fontFamily: MONO, fontSize: 10, lineHeight: 1.45, color: "var(--textSec)",
        whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 132, overflowY: "auto",
        userSelect: "text",
      }}>{text}</pre>
    </div>
  );
};

const McpCard = ({ data, horizontal }) => {
  const live = data.active;
  const line = live ? `In use · ${data.client}`
    : data.client ? `Idle · last call ${ago(data.idle_s)}` : "No calls yet";
  return (
    <div role="dialog" aria-label="MCP" style={{
      position: "absolute", zIndex: Z.dropdown, width: 296,
      ...(horizontal ? { top: "calc(100% + 10px)", right: -6 }
                     : { left: "calc(100% + 12px)", bottom: -8 }),
      background: "var(--surfaceSolid)", border: "1px solid var(--border)",
      borderRadius: RADIUS.dialog, boxShadow: SHADOW.lg,
      padding: SPACE[16], fontFamily: FONT, cursor: "default",
      display: "flex", flexDirection: "column", gap: SPACE[12],
      animation: `px-mcp-in ${MOTION.layout}`,
      transformOrigin: horizontal ? "top right" : "bottom left",
    }}>
      <style>{`@keyframes px-mcp-in {
        from { opacity: 0; transform: translateY(${horizontal ? -4 : 4}px) scale(0.98); }
        to   { opacity: 1; transform: none; }
      }`}</style>
      <div style={{ display: "flex", flexDirection: "column", gap: SPACE[4] }}>
        <div style={{ display: "flex", alignItems: "center", gap: SPACE[8] }}>
          <span style={{ color: live ? GREEN : "var(--textSec)", display: "flex" }}>
            <McpMark size={16} />
          </span>
          <span style={{ fontSize: TYPE.h3, fontWeight: W.heading, color: "var(--text)" }}>
            Assistants
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: SPACE[6] }}>
          <span style={{ width: 5, height: 5, borderRadius: RADIUS.pill, flexShrink: 0,
                         background: live ? GREEN : "var(--textTer)" }} />
          <span style={{ fontFamily: MONO, fontSize: 10, color: "var(--textTer)" }}>{line}</span>
        </div>
      </div>
      {data.servers.map((s) => (
        <div key={s.name} style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}>
          {data.servers.length > 1 && <Label>{s.name}</Label>}
          <CopyRow label="Claude Code" text={s.claude_code} />
          <CopyRow label="Claude Desktop, Cursor, Codex" text={s.json} />
        </div>
      ))}
      <span style={{ fontSize: TYPE.label, color: "var(--textTer)", lineHeight: 1.45 }}>
        Paste one into your assistant's MCP settings, then restart it.
      </span>
    </div>
  );
};

export const McpChip = ({ horizontal }) => {
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const closeTimer = useRef(null);

  useEffect(() => {
    let stop = false, timer = null;
    const tick = async () => {
      try {
        const d = await mcpStatus();
        if (!stop && d?.ok) setData(d);
      } catch { /* sidecar hiccup: keep the last answer */ }
      if (!stop) timer = setTimeout(tick, POLL_MS);
    };
    tick();
    return () => { stop = true; clearTimeout(timer); };
  }, []);

  useEffect(() => {                 // touch has no mouseleave: tap-away closes
    if (!open) return undefined;
    const away = (e) => {
      if (wrap.current && !wrap.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  if (!data || (!data.servers.length && !data.client)) return null;
  const live = data.active;
  const openNow = () => { clearTimeout(closeTimer.current); setOpen(true); };
  const closeSoon = () => {
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen(false), 160);
  };

  return (
    <div ref={wrap} onMouseEnter={openNow} onMouseLeave={closeSoon}
      style={{ position: "relative", display: "flex", flexShrink: 0 }}>
      <button type="button" onClick={openNow}
        aria-label={live ? `MCP in use by ${data.client}` : "MCP"}
        title={open ? undefined : live ? `MCP · in use by ${data.client}` : "MCP"}
        style={{
          position: "relative", display: "inline-flex", alignItems: "center",
          justifyContent: "center", width: 48, height: 40, padding: 0,
          border: "none", borderRadius: RADIUS.pill, cursor: "pointer",
          background: open ? "var(--bg3)" : "transparent",
          color: live ? GREEN : "var(--textTer)",
          transition: `color ${MOTION.hover}, background ${MOTION.hover}`,
        }}>
        <span style={{ display: "flex", transform: "translateY(-5px)" }}>
          <McpMark size={18} />
        </span>
        {/* the tag: a tiny pill under the mark, green while an assistant calls */}
        <span style={{
          position: "absolute", left: "50%", bottom: 3, transform: "translateX(-50%)",
          display: "inline-flex", alignItems: "center", gap: 3,
          height: 13, padding: "0 5px", borderRadius: RADIUS.pill,
          fontFamily: FONT, fontSize: 7.5, fontWeight: 700, letterSpacing: "0.08em",
          lineHeight: 1, overflow: "hidden",
          border: `1px solid ${live ? "rgba(123,180,149,0.55)" : "var(--border)"}`,
          background: live ? "rgba(123,180,149,0.16)" : "var(--bg2)",
          color: live ? GREEN_HI : "var(--textTer)",
          transition: `color ${MOTION.hover}, background ${MOTION.hover}, border-color ${MOTION.hover}`,
        }}>
          {live && (
            <span style={{ position: "relative", width: 4, height: 4, flexShrink: 0 }}>
              <span style={{ position: "absolute", inset: 0, borderRadius: RADIUS.pill,
                             background: GREEN }} />
              <span className="px-dot-breathe" style={{
                position: "absolute", inset: 0, borderRadius: RADIUS.pill,
                background: GREEN_HI, opacity: 0,
              }} />
            </span>
          )}
          MCP
        </span>
      </button>
      {open && <McpCard data={data} horizontal={horizontal} />}
    </div>
  );
};
