// Global still finish. Ranges mirror pixal/config/values.py STILL_DIALS;
// defaults are the Settings fallbacks and pixal/config/rules.py defaults.
export const FINISH_DIALS = {
  film_grain_amount: { min: 0.1, max: 8, step: 0.1 },
  de_shine_strength: { min: 0.1, max: 1, step: 0.05 },
  dlss5_tone: { min: 0, max: 2, step: 0.05 },
  dlss5_mix: { min: 0, max: 1, step: 0.05 },
};
export const FINISH_DEFAULTS = {
  film_grain: false, film_grain_amount: 1.6, de_shine: false, de_shine_strength: 0.85,
  dlss5: false, dlss5_style: "default", dlss5_tone: 1.5, dlss5_mix: 1,
};
export const DLSS5_STYLES = [
  { id: "default", label: "Default" }, { id: "natural", label: "Natural" },
  { id: "cinematic", label: "Cinematic" },
];
export function dlss5Subline(still) {
  if (!still?.dlss5_available) return "Needs the DLSS DLL";
  const style = DLSS5_STYLES.find(({ id }) => id === still.dlss5_style) || DLSS5_STYLES[0];
  return `Tone ${still.dlss5_tone ?? FINISH_DEFAULTS.dlss5_tone} · ${style.label} style`;
}
export const FINISH_ROWS = [
  { key: "dlss5", label: "DLSS 5", subline: dlss5Subline,
    strengthKey: "dlss5_mix", switchKey: "dlss5" },
  { key: "film_grain", label: "Grain", subline: "Film texture",
    strengthKey: "film_grain_amount", switchKey: "film_grain" },
  { key: "de_shine", label: "Shine removal", subline: "Faces only",
    strengthKey: "de_shine_strength", switchKey: "de_shine" },
];

// The header's one switch over all three. On while any effect is on; off sends
// every switch off in one save, and on brings back the set that was on before
// (remembered by the caller), else every effect this PC can run. Strengths and
// the DLSS 5 style are never touched, so nothing is lost by switching off.
export const FINISH_SWITCHES = FINISH_ROWS.map((row) => row.switchKey);
export const anyFinishOn = (still) => FINISH_SWITCHES.some((key) => !!still?.[key]);
export const allFinishOff = () => Object.fromEntries(FINISH_SWITCHES.map((key) => [key, false]));
export function finishRestore(remembered, still) {
  const runnable = (key) => key !== "dlss5" || !!still?.dlss5_available;
  const pick = (keys) => (keys || []).filter((key) => FINISH_SWITCHES.includes(key) && runnable(key));
  const keys = pick(remembered).length ? pick(remembered) : pick(FINISH_SWITCHES);
  return Object.fromEntries(keys.map((key) => [key, true]));
}

// True when POST /api/finish would run a pass: plan_finish's three conditions
// (pixal/finish_plan.py). A card offers "finish" only then - with every effect
// off, the default, the click could only answer "turn one on first".
export const finishIsOn = (still) => !!still && (
  (!!still.dlss5 && Number(still.dlss5_mix ?? FINISH_DEFAULTS.dlss5_mix) > 0)
  || !!still.de_shine || !!still.film_grain);

// The finish keys a preset stores, as Settings names them (pixal/config/values.py).
export const FINISH_KEYS = ["film_grain", "film_grain_amount", "de_shine", "de_shine_strength",
                            "dlss5", "dlss5_style", "dlss5_tone", "dlss5_mix"];

export const pickFinish = (still) => still
  ? Object.fromEntries(FINISH_KEYS.filter((k) => k in still).map((k) => [k, still[k]]))
  : null;

// "DLSS 5 · Grain 1.6 · Shine 0.85", "Off" when the chain is off, "" when the
// preset does not carry a finish at all (it leaves yours alone).
export function finishText(finish) {
  if (!finish || !Object.keys(finish).length) return "";
  const parts = [];
  if (finish.dlss5) parts.push("DLSS 5");
  if (finish.film_grain) parts.push(`Grain ${finish.film_grain_amount ?? ""}`.trim());
  if (finish.de_shine) parts.push(`Shine ${finish.de_shine_strength ?? ""}`.trim());
  return parts.join(" · ") || "Off";
}

