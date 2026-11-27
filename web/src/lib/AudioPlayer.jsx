import { useEffect, useRef, useState } from "react";
import { Play, Pause } from "@phosphor-icons/react";
import { Btn } from "./Btn.jsx";
import { Tooltip } from "./Tooltip.jsx";
import { FONT, TYPE, SPACE, RADIUS, HEIGHT, ICON } from "./design-tokens.js";
import { useWaveform } from "./audio-waveform.js";

// The waveform sits inline in result cards, with shared button/icon sizes and
// keyboard seeking (MiniSlider's native range over a painted track).
// Reference previews keep the compact pill.
const clock = (seconds) => {
  const value = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
};

function WaveScrubber({ src, current, duration, onSeek }) {
  const { bars } = useWaveform(src, 72);
  const progress = duration ? current / duration : 0;
  return <div className="px-audio-seek" style={{ position: "relative", flex: 1, minWidth: 0, height: HEIGHT.row }}>
    <div aria-hidden="true" style={{ height: "100%", display: "grid", gridTemplateColumns: "repeat(72, minmax(0, 1fr))", alignItems: "center" }}>
      {(bars || Array(72).fill(0.1)).map((height, i) => <span key={i} style={{
        width: 2, maxWidth: "100%", justifySelf: "center", height: `${Math.max(0.1, height) * 100}%`, borderRadius: RADIUS.pill,
        background: (i + 0.5) / 72 <= progress ? "var(--accent)" : "var(--bg4)",
      }} />)}
    </div>
    <input type="range" aria-label="Seek audio" aria-valuetext={`${clock(current)} of ${clock(duration)}`}
      min={0} max={duration || 1} step={0.1} value={Math.min(current, duration || 0)} disabled={!duration}
      onChange={(e) => onSeek(Number(e.target.value))}
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", margin: 0, opacity: 0,
        cursor: duration ? "pointer" : "default" }} />
  </div>;
}

function AudioPlayback({ src, label, waveform }) {
  const audio = useRef(null);
  const [playing, setPlaying] = useState(false), [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0), [error, setError] = useState("");

  useEffect(() => {
    const element = audio.current;
    return () => { element?.pause(); };
  }, []);

  const toggle = async () => {
    const element = audio.current;
    if (!element) return;
    if (!element.paused) { element.pause(); return; }
    setError("");
    try { await element.play(); }
    catch (failure) {
      if (failure.name !== "AbortError") setError("Couldn't play this recording. Try again or download the file.");
    }
  };
  const seek = (seconds) => {
    if (!audio.current || !duration) return;
    audio.current.currentTime = Math.min(duration, Math.max(0, seconds));
    setCurrent(audio.current.currentTime);
  };
  const timing = { fontFamily: FONT, fontSize: TYPE.label, color: "var(--textSec)",
    fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", flexShrink: 0 };

  return <div style={{ display: "grid", gap: SPACE[8], minWidth: 0, width: waveform ? "100%" : undefined }}>
    <style>{`.px-audio-seek:focus-within { outline: 2px solid var(--accent); outline-offset: 4px; border-radius: 4px; }`}</style>
    <div role="group" aria-label={label} style={{ display: "flex", alignItems: "center", gap: SPACE[12], minWidth: 0,
      padding: `${SPACE[8]}px ${SPACE[12]}px ${SPACE[8]}px ${SPACE[8]}px`, borderRadius: RADIUS.pill,
      background: "var(--bg2)", border: "1px solid var(--border)" }}>
      <Tooltip text={playing ? "Pause" : "Play"}>
        <Btn iconOnly aria-label={playing ? "Pause audio" : "Play audio"} onClick={toggle}
          icon={playing ? <Pause size={ICON.control} weight="fill" /> : <Play size={ICON.control} weight="fill" />} />
      </Tooltip>
      {waveform && <WaveScrubber src={src} current={current} duration={duration} onSeek={seek} />}
      <span style={timing}>{clock(current)} / {clock(duration)}</span>
      <audio ref={audio} src={src} preload="metadata" style={{ display: "none" }}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setCurrent(audio.current?.duration || 0); }}
        onLoadedMetadata={(e) => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
        onDurationChange={(e) => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
        onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime || 0)}
        onError={() => { setPlaying(false); setError("Couldn't load this recording."); }} />
    </div>
    {error && <span role="alert" style={{ fontSize: TYPE.ui, color: "var(--error)" }}>{error}</span>}
  </div>;
}

export function AudioPlayer({ src, label = "Audio player", waveform = false }) {
  // A new reference starts paused with its own metadata and playback state.
  return <AudioPlayback key={src} src={src} label={label} waveform={waveform} />;
}
