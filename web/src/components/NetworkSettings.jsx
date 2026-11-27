import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy } from "@phosphor-icons/react";
import { Btn } from "../lib/Btn.jsx";
import { FONT, TYPE, SPACE, RADIUS, HEIGHT } from "../lib/design-tokens.js";

export function useNetworkSettings(active, onNote) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [setupUrl, setSetupUrl] = useState(null);
  const controller = useRef(null);
  const refresh = useCallback(async (patch) => {
    if (controller.current) return;
    const pending = new AbortController();
    controller.current = pending;
    setBusy(true); setError(null); setSetupUrl(null);
    try {
      const response = await fetch("/api/network", {
        signal: pending.signal, cache: "no-store",
        ...(patch ? { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch) } : {}),
      });
      const next = await response.json();
      if (!response.ok || !next.ok) {
        setSetupUrl(next.setup_url || null);
        throw new Error(next.error || "Could not read sharing status.");
      }
      setData(next);
      if (patch) onNote({ ok: true, text: next.lan?.restart_required
        ? "Saved — restart Pixal to apply local network sharing" : "Sharing updated" });
    } catch (err) {
      if (err.name !== "AbortError") {
        setError(err.message); onNote({ ok: false, text: err.message });
      }
    } finally {
      if (controller.current === pending) {
        controller.current = null; setBusy(false);
      }
    }
  }, [onNote]);
  useEffect(() => { if (active) refresh(); }, [active, refresh]);
  useEffect(() => () => controller.current?.abort(), []);

  const restart = async () => {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      const response = await fetch("/api/sidecar/restart", { method: "POST" });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error || "Could not restart Pixal.");
      onNote({ ok: true, text: "Pixal is restarting. Refresh status once it is back." });
    } catch (err) {
      setError(err.message); onNote({ ok: false, text: err.message });
    } finally { setBusy(false); }
  };
  return { data, busy, error, setupUrl, refresh, restart };
}

export const NetworkLink = ({ url, label, onNote }) => {
  const input = useRef(null);
  const [copied, setCopied] = useState(false);
  const resetTimer = useRef(null);
  const attempt = useRef(0);
  useEffect(() => {
    setCopied(false);
    return () => { clearTimeout(resetTimer.current); attempt.current += 1; };
  }, [url]);
  const copy = async () => {
    const current = ++attempt.current;
    try {
      await navigator.clipboard.writeText(url);
      if (current !== attempt.current) return;
      clearTimeout(resetTimer.current);
      setCopied(true);
      resetTimer.current = setTimeout(() => setCopied(false), 2000);
      onNote({ ok: true, text: "Access link copied" });
    } catch {
      if (current !== attempt.current) return;
      clearTimeout(resetTimer.current); setCopied(false);
      input.current?.focus(); input.current?.select();
      onNote({ ok: true, text: "Link selected — copy it to share" });
    }
  };
  return <div style={{ padding: SPACE[12] }}>
    <div style={{ position: "relative" }}>
      <input ref={input} readOnly value={url} aria-label={label}
        onFocus={(event) => event.target.select()}
        style={{ width: "100%", minWidth: 0, boxSizing: "border-box", height: HEIGHT.row,
          padding: `0 calc(6ch + ${HEIGHT.rail + SPACE[16]}px) 0 ${SPACE[12]}px`,
          borderRadius: RADIUS.pill, border: "1px solid var(--border)",
          background: "var(--bg3)", color: "var(--text)", fontFamily: FONT, fontSize: TYPE.ui }} />
      <span className="px-network-copied" data-copied={copied} aria-hidden="true"
        style={{ position: "absolute", right: HEIGHT.rail + SPACE[12], top: "50%",
          transform: "translateY(-50%)", fontFamily: FONT, fontSize: TYPE.label,
          color: "var(--accent)", pointerEvents: "none" }}>Copied</span>
      <Btn variant="link" size="sm" iconOnly title={copied ? "Copied" : "Copy access link"}
        icon={<span className="t-icon-swap" data-state={copied ? "b" : "a"} aria-hidden="true">
          <span className="t-icon" data-icon="a" style={{ display: "flex" }}><Copy size={14} /></span>
          <span className="t-icon" data-icon="b" style={{ display: "flex" }}><Check size={14} weight="bold" /></span>
        </span>}
        onClick={copy} style={{ position: "absolute", right: SPACE[6], top: "50%",
          transform: "translateY(-50%)", height: HEIGHT.rail }} />
    </div>
  </div>;
};

// Installed once by SettingsWorkspace; icon-swap CSS from transitions-dev.
export const NETWORK_LINK_CSS = `
:root {
  --icon-swap-dur: 250ms;
  --icon-swap-blur: 2px;
  --icon-swap-start-scale: 0.25;
  --icon-swap-ease: ease-in-out;
}
.t-icon-swap {
  position: relative;
  display: inline-grid;
}
.t-icon-swap .t-icon {
  grid-area: 1 / 1;
  transition:
    opacity   var(--icon-swap-dur) var(--icon-swap-ease),
    filter    var(--icon-swap-dur) var(--icon-swap-ease),
    transform var(--icon-swap-dur) var(--icon-swap-ease);
  will-change: opacity, filter, transform;
}
.t-icon-swap[data-state="a"] .t-icon[data-icon="a"],
.t-icon-swap[data-state="b"] .t-icon[data-icon="b"] {
  opacity: 1;
  filter: blur(0);
  transform: scale(1);
}
.t-icon-swap[data-state="a"] .t-icon[data-icon="b"],
.t-icon-swap[data-state="b"] .t-icon[data-icon="a"] {
  opacity: 0;
  filter: blur(var(--icon-swap-blur));
  transform: scale(var(--icon-swap-start-scale));
}

@media (prefers-reduced-motion: reduce) {
  .t-icon-swap .t-icon { transition: none !important; }
}
.px-network-copied {
  opacity: 0;
  transition: opacity var(--icon-swap-dur) var(--icon-swap-ease);
}
.px-network-copied[data-copied="true"] { opacity: 1; }
@media (prefers-reduced-motion: reduce) {
  .px-network-copied { transition: none !important; }
}
`;
