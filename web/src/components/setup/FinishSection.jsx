import { useState } from "react";
import { FONT, HEIGHT, SPACE, TYPE, W } from "../../lib/design-tokens.js";
import {
  FINISH_ROWS, FINISH_DIALS, FINISH_DEFAULTS, DLSS5_STYLES, FINISH_SWITCHES, allFinishOff,
  anyFinishOn, finishRestore,
} from "../../lib/finish.js";
import { Switch } from "../../lib/Switch.jsx";
import { Picker } from "../../lib/Picker.jsx";
import { NumberField } from "../../lib/NumberField.jsx";
import { AccordionPanel, AccordionChevron } from "../../lib/Accordion.jsx";
import { StrengthInput } from "../Composer.jsx";
import { InfoTip } from "../InfoTip.jsx";
import { Bar, SkeletonStyle, SwitchGhost } from "../Skeleton.jsx";

const line = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
  lineHeight: `${SPACE[16]}px` };
const drawerField = { display: "inline-flex", alignItems: "center", gap: SPACE[8],
  fontSize: TYPE.label, color: "var(--textTer)" };

// Which effects the header switch turned off, so switching it back on restores
// them. A per-browser convenience: without it, on brings back every effect.
const REMEMBER_KEY = "pixal.finish.lastOn";
const remember = (keys) => {
  if (!keys.length) return;
  try { localStorage.setItem(REMEMBER_KEY, JSON.stringify(keys)); } catch { /* private mode */ }
};
const remembered = () => {
  try { return JSON.parse(localStorage.getItem(REMEMBER_KEY) || "[]"); } catch { return []; }
};

export const FinishSection = ({ finish, error, onChange, onSettings, rowStyle }) => {
  const [open, setOpen] = useState(false);
  const loading = !finish && !error;
  const values = { ...FINISH_DEFAULTS, ...finish };
  const disabled = !finish || !onChange;
  const anyOn = anyFinishOn(values);
  return (
    <section aria-label="Finish" aria-busy={loading} style={{ marginTop: SPACE[24] }}>
      <SkeletonStyle />
      <div style={{ display: "flex", alignItems: "center", gap: SPACE[6],
        marginBottom: SPACE[8], padding: `0 ${SPACE[8]}px`, height: HEIGHT.rail,
        fontSize: TYPE.ui, fontWeight: W.nav, color: "var(--textSec)" }}>
        Finish <InfoTip text={"Applies to every still you render. Order: DLSS 5, shine removal, grain. "
          + "Switch Finish off for game art and clean plates: grain and DLSS 5 dirty a flat background."} />
        <span style={{ marginLeft: "auto", marginRight: SPACE[2],
          fontSize: TYPE.label, fontWeight: W.body, color: "var(--textTer)" }}>Strength</span>
        {/* The one switch over all three, in the rows' switch column. Off is a
            single save; on brings back the effects that were on before. */}
        {loading ? <SwitchGhost /> : <Switch label="Finish" on={anyOn} disabled={disabled}
          title={anyOn ? "Turn every finish effect off" : "Turn the finish effects back on"}
          onChange={(value) => {
            if (!value) {
              remember(FINISH_SWITCHES.filter((key) => values[key]));
              onChange(allFinishOff());
            } else onChange(finishRestore(remembered(), values));
          }} />}
      </div>
      {error && <div role="status" style={{ fontSize: TYPE.label, color: "var(--textTer)",
        marginBottom: SPACE[8] }}>{error}</div>}
      <div style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}>
        {FINISH_ROWS.map((row) => {
          const dlss = row.key === "dlss5";
          const unavailable = dlss && !values.dlss5_available;
          const subline = typeof row.subline === "function" ? row.subline(values) : row.subline;
          const clickable = dlss && !loading && (unavailable ? !!onSettings : true);
          const toggle = () => unavailable ? onSettings?.() : setOpen((v) => !v);
          return (
            <div key={row.key} data-finish-row={row.key} style={{ ...rowStyle, display: "block",
              padding: `0 ${SPACE[8]}px` }}>
              <div onClick={(event) => {
                if (clickable && !event.target.closest('button,input')) toggle();
              }} style={{ display: "grid", gridTemplateColumns: rowStyle.gridTemplateColumns,
                alignItems: "center", gap: SPACE[8], height: HEIGHT.cta,
                cursor: clickable ? "pointer" : undefined }}>
                {loading ? <div style={{ gridColumn: "span 2" }}><Bar w="65%" h={TYPE.ui} /></div> : (
                  <button type="button" disabled={!clickable} onClick={toggle}
                    aria-label={row.label} aria-expanded={dlss && !unavailable ? open : undefined}
                    style={{ gridColumn: "span 2", minWidth: 0, padding: 0, border: "none",
                      background: "transparent", textAlign: "left", fontFamily: FONT,
                      cursor: clickable ? "pointer" : "default", color: "var(--text)" }}>
                    <span style={{ ...line, display: "flex", alignItems: "center", gap: SPACE[4],
                      fontSize: TYPE.ui }}>
                      {row.label}{dlss && !unavailable && <AccordionChevron open={open} />}
                    </span>
                    <span style={{ ...line, display: "block", fontSize: TYPE.micro,
                      color: "var(--textTer)" }}>{subline}</span>
                  </button>
                )}
                {loading ? <Bar w={SPACE[48]} h={HEIGHT.rail} /> : (
                  <StrengthInput compact label={`${row.label} strength`}
                    value={values[row.strengthKey]} {...FINISH_DIALS[row.strengthKey]}
                    disabled={disabled || unavailable || !values[row.switchKey]}
                    onCommit={(value) => onChange({ [row.strengthKey]: value })} />
                )}
                {loading ? <SwitchGhost /> : <Switch label={row.label} on={values[row.switchKey]}
                  disabled={disabled || unavailable}
                  onChange={(value) => onChange({ [row.switchKey]: value })} />}
              </div>
              {dlss && !loading && !unavailable && (
                <AccordionPanel open={open}>
                  <div inert={!open} aria-hidden={!open}
                    style={{ display: "flex", alignItems: "center", justifyContent: "space-between",
                    gap: SPACE[8], padding: `${SPACE[8]}px 0`,
                    boxShadow: "inset 0 1px 0 0 var(--border)" }}>
                    {/* Each control names itself: the drawer is one click from the
                        row, so it must read without the row's subline beside it. */}
                    <span style={drawerField}>
                      Style
                      <Picker hug label="DLSS 5 style" value={values.dlss5_style}
                        options={DLSS5_STYLES}
                        onChange={(value) => onChange?.({ dlss5_style: value })} />
                    </span>
                    <span style={drawerField}>
                      Tone
                      <NumberField label="DLSS 5 tone" value={values.dlss5_tone}
                        {...FINISH_DIALS.dlss5_tone} disabled={disabled || !values.dlss5}
                        title="Contrast and saturation of the re-render. 1.5 is the default."
                        onCommit={(value) => onChange({ dlss5_tone: value })} />
                    </span>
                  </div>
                </AccordionPanel>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
