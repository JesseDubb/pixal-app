import { useEffect, useRef, useState } from "react";
import { DownloadSimple } from "@phosphor-icons/react";
import { Disclosure } from "../lib/Disclosure.jsx";
import { Picker } from "../lib/Picker.jsx";
import { Btn } from "../lib/Btn.jsx";
import { TYPE, SPACE } from "../lib/design-tokens.js";
import { RECIPE_DEFAULT, modelPreferences, assetChoices, assetSize, downloadableAssets } from "../lib/model-assets.js";

const LABELS = { vae_decode: "VAE decode", vae_encode: "Reference VAE encode",
  vae: "VAE encode / decode", text_encoder: "Text encoder" };
const fileSize = (bytes) => Number.isFinite(bytes) ? assetSize(bytes) : "";
const detailStyle = { color: "var(--textTer)", fontSize: TYPE.label, overflowWrap: "anywhere" };

export function ModelAssetSettings({ model, profile, options, preferences = {}, familyPreferences = {},
  family = false, visible = true, title = "Family defaults", onSave, onDownloaded }) {
  const [open, setOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState("");
  const downloaded = useRef("");
  const refresh = useRef(onDownloaded);
  refresh.current = onDownloaded;
  const inherited = modelPreferences(familyPreferences, profile);
  const selected = family ? inherited : modelPreferences(preferences, model);
  const hasOverrides = !family && Object.keys(options || {}).some((slot) => selected[slot]);
  const downloads = downloadableAssets(options);

  useEffect(() => {
    if (!family || !visible) return undefined;
    let alive = true;
    let timer;
    const poll = async () => {
      try {
        const response = await fetch("/api/model_assets/download");
        const data = await response.json();
        if (!response.ok || !data.ok) throw new Error(data.error || "Could not read download progress.");
        if (!alive) return;
        setProgress(data);
        if (data.status === "done" && downloaded.current !== data.asset) {
          await refresh.current();
          downloaded.current = data.asset;
        }
      } catch (failure) {
        if (alive) setError(failure.message);
      } finally {
        if (alive) timer = setTimeout(poll, 2000);
      }
    };
    poll();
    return () => { alive = false; clearTimeout(timer); };
  }, [family, visible]);

  const download = async (asset) => {
    setError("");
    setProgress({ asset, status: "starting" });
    try {
      const response = await fetch("/api/model_assets/download", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ asset }) });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || "Could not start download.");
      setProgress(data);
      if (data.status === "done") await refresh.current();
    } catch (failure) { setError(failure.message); setProgress(null); }
  };
  const active = ["starting", "downloading"].includes(progress?.status);
  const save = async (fields) => {
    if (saving) return;
    setSaving(true); setError("");
    try { if (!await onSave(fields)) setError("Could not save this choice."); }
    catch (failure) { setError(failure.message); }
    finally { setSaving(false); }
  };
  const content = (
    <div style={{ display: "grid", gap: SPACE[16], paddingTop: SPACE[16] }}>
      <span style={detailStyle}>{family
        ? "Used by every compatible build unless it has an override. Sizes are file sizes."
        : "Only changes this checkpoint. Other fields follow the family."}</span>
      {family && profile === "krea2" && <div style={detailStyle}>
        Normal is Krea 2’s official Qwen-Image VAE and every Krea 2 lane’s default.<br />
        A decode choice overrides Special decoder and PiD. Reference encoding is independent.
      </div>}
      {family && profile === "minimax_h3" && <div style={detailStyle}>
        VAE selection applies to video and five-frame stills. Direct single-frame stills use their dedicated image VAE.
      </div>}
      {Object.entries(options || {}).map(([slot, items]) => {
        const choice = selected[slot] || "";
        const choices = assetChoices(items, choice, saving, !family);
        const item = choices.find((option) => option.id === choice);
        const familyChoice = inherited[slot] || "";
        const familyItem = assetChoices(items, familyChoice).find((option) => option.id === familyChoice);
        if (!family && familyChoice) choices[0].meta = familyItem?.meta;
        return <div key={slot} style={{ display: "grid", gap: SPACE[8], minWidth: 0 }}>
          <span style={{ fontSize: TYPE.label, color: "var(--textSec)" }}>{LABELS[slot]}</span>
          <Picker label={`${LABELS[slot]} for ${family ? title : model}`} value={choice} options={choices}
            onChange={(value) => save({ [slot]: value })} />
          {choice === RECIPE_DEFAULT ? <span style={detailStyle}>Uses the recipe's original settings.</span>
            : choice ? <span style={detailStyle}>{item?.file || "Selected file is missing. Choose an installed file or restore the default."}</span>
            : !family && <span style={detailStyle}>Family: {familyChoice
              ? familyItem?.file || "Selected family file is missing."
              : "Recipe default"}</span>}
        </div>;
      })}
      {hasOverrides && <Btn size="sm" variant="link" disabled={saving}
        onClick={() => save(Object.fromEntries(Object.keys(options).map((slot) => [slot, ""])))}>
        Use family defaults
      </Btn>}
      {family && <Disclosure open={sourcesOpen} onToggle={() => setSourcesOpen(!sourcesOpen)}
        trigger="Get recommended files" triggerStyle={{ color: "var(--accent)", fontSize: TYPE.label }}>
        <div style={{ display: "grid", gap: SPACE[16], paddingTop: SPACE[16] }}>
          <span style={detailStyle}>Official files and compatible lighter weights. Sizes are downloads; peak VRAM varies.</span>
          {downloads.map((item) => <div key={item.download_id}
            style={{ display: "flex", alignItems: "center", gap: SPACE[12], flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 180px", minWidth: 0 }}>
              <div style={{ color: "var(--textSec)", fontSize: TYPE.label }}>{item.label}</div>
              <div style={detailStyle}>{item.group} · <a href={item.source} target="_blank" rel="noreferrer"
                style={{ color: "inherit" }}>{item.repo}</a></div>
            </div>
            {item.installed ? <span style={detailStyle}>Installed · {fileSize(item.size)}</span>
              : <Btn size="sm" disabled={active} onClick={() => download(item.download_id)}
                  icon={<DownloadSimple size={14} />}
                  title={`Download ${item.label} from Hugging Face`}>
                  {fileSize(item.size)}
                </Btn>}
          </div>)}
        </div>
      </Disclosure>}
      {active && <span role="status" style={detailStyle}>
        Downloading {downloads.find((item) => item.download_id === progress.asset)?.label || "model file"}
        {" · "}{fileSize(progress.got)} / {fileSize(progress.total)}
      </span>}
      {(error || progress?.status === "error") && <span role="alert" style={detailStyle}>
        {error || progress.error}
      </span>}
    </div>
  );
  if (family) return <section style={{ padding: `${SPACE[16]}px 0`, borderBottom: "1px solid var(--border)" }}>
    <div style={{ color: "var(--text)", fontSize: TYPE.ui }}>{title} · VAE & text encoder</div>
    {content}
  </section>;
  return <Disclosure open={open} onToggle={() => setOpen(!open)}
    trigger={hasOverrides ? "Model overrides" : "Override for this model"}
    triggerStyle={{ color: hasOverrides ? "var(--accent)" : "var(--textTer)", fontSize: TYPE.label }}
    style={{ marginTop: SPACE[8] }}>{content}</Disclosure>;
}
