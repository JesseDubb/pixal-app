import { ArrowClockwise, DownloadSimple, Waveform, Stop } from "@phosphor-icons/react";
import { Btn } from "../lib/Btn.jsx";
import { AudioPlayer } from "../lib/AudioPlayer.jsx";
import { Tooltip } from "../lib/Tooltip.jsx";
import { RADIUS, SPACE, TYPE, ICON } from "../lib/design-tokens.js";
import { useJobLive } from "../store.js";
import { audioUrl, stop } from "../transport.js";

export const AUDIO_LABELS = { voice_qwen: "Voice · Qwen3-TTS",
  ace_step: "ACE-Step 1.5", stable_audio: "Stable Audio 3", sound_effect: "Sound effect · Stable Audio 3",
  voice_clone: "Voice cloning", voice_convert: "Voice conversion",
};
export const isAudioJob = (item) => !!AUDIO_LABELS[item?.template];

export function AudioCard({ item, onReuse, onReroll }) {
  const id = item.job_id || item.id;
  const live = useJobLive(id);
  const progress = live?.progress || item.progress || {};
  const active = !!item.job_id && !item.done && !item.error;
  // Voice token totals are estimates, so they cannot report a percentage.
  const percent = !item.template.startsWith("voice_") && progress.max
    ? Math.min(100, Math.max(0, Math.round(progress.value / progress.max * 100))) : null;
  return <article aria-label={AUDIO_LABELS[item.template] || "Audio"} style={{
    padding: SPACE[16], border: "1px solid var(--border)", borderRadius: RADIUS.card,
    background: "var(--bg1)", minWidth: 0, display: "grid", gap: SPACE[12],
  }}>
    <div style={{ display: "flex", alignItems: "center", gap: SPACE[8], color: "var(--textSec)", fontSize: TYPE.label }}>
      <Waveform size={ICON.control} />
      <span>{AUDIO_LABELS[item.template] || "Audio"}</span>
      {item.info?.seconds && <span>· {item.info.seconds}s</span>}
      <span style={{ marginLeft: "auto", color: "var(--textTer)" }}>Seed {item.seed}</span>
    </div>
    <p style={{ margin: 0, fontSize: TYPE.ui, lineHeight: 1.6, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
      {item.scene}
    </p>
    {active && <div style={{ display: "flex", alignItems: "center", gap: SPACE[12] }}>
      <span role="status" style={{ flex: 1, color: "var(--textSec)", fontSize: TYPE.ui }}>
        {percent === null ? "Generating audio…" : `Generating audio · ${percent}%`}
      </span>
      <Btn size="sm" icon={<Stop />} onClick={() => stop(id)}>Stop</Btn>
    </div>}
    {item.error && <p role="alert" style={{ margin: 0, color: "var(--error)", overflowWrap: "anywhere" }}>{item.error}</p>}
    {(item.images || []).filter((audio) => audio.media === "audio").map((audio) => <div key={audio.filename} style={{ display: "grid", gap: SPACE[8] }}>
      <div style={{ display: "flex", alignItems: "center", gap: SPACE[8], minWidth: 0 }}>
        <AudioPlayer src={audioUrl(audio)} label="Generated audio" waveform />
        <Tooltip text="Download MP3">
          <a href={audioUrl(audio)} download={audio.filename} aria-label="Download MP3" className="px-audio-download"
            style={{ display: "inline-flex", padding: SPACE[8], color: "var(--textSec)", flexShrink: 0 }}>
            <DownloadSimple size={ICON.control} weight="duotone" />
          </a>
        </Tooltip>
      </div>
    </div>)}
    <style>{`.px-audio-download:hover, .px-audio-download:focus-visible { color: var(--text) !important; }`}</style>
    {(onReuse || onReroll) && <div style={{ display: "flex", alignItems: "center", gap: SPACE[12], justifySelf: "start" }}>
      {onReroll && !active && !item.error && <Tooltip text="Generate another take with the same text and settings. A locked seed is kept.">
        <Btn size="sm" icon={<ArrowClockwise size={ICON.control} weight="duotone" />} onClick={() => onReroll(item)}>Reroll</Btn>
      </Tooltip>}
      {onReuse && <Tooltip text="Load this text, voice reference and settings into the composer.">
        <Btn variant="link" aria-label="Reuse text, voice reference and settings" onClick={() => onReuse(item)}>Reuse</Btn>
      </Tooltip>}
    </div>}
  </article>;
}
