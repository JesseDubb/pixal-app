// productions.js - the Productions dock's rules, kept out of the panel so
// they can be tested without a DOM: licence wording, form defaults, the
// required-field check and a run's overall progress. Prices are manifest
// data (licence.price); nothing here may name one.

export const unlocked = (licence) => licence?.state === "active" || licence?.state === "free";

export const unlockLabel = (licence) => (licence?.price ? `Unlock - ${licence.price}` : "Unlock");

// One line for Settings and the dock's group heading.
export const licenceLine = (licence) => {
  switch (licence?.state) {
    case "free": return licence.message || "Free";
    case "active": return licence.key_tail ? `Active · key ending ${licence.key_tail}` : "Active";
    case "invalid": return licence.message || "This key no longer works";
    default: return "Locked";
  }
};

// Secret fields hold no form value: they are saved to the server on their own
// and never travel with a run.
export const initialFields = (production) => Object.fromEntries(
  (production?.fields || []).filter((field) => field.type !== "secret")
    .map((field) => [field.id, "default" in field ? field.default
      : field.type === "toggle" ? false : field.type === "number" ? (field.min ?? 0) : ""]));

const blank = (value) => value === undefined || value === null
  || (typeof value === "string" && !value.trim());

// The label of the first required field still empty, or null. A secret
// counts as filled when the server says one is saved (`secrets[id].set`).
export const missingRequired = (production, values, secrets) =>
  (production?.fields || []).find((field) => field.required && (field.type === "secret"
    ? !secrets?.[field.id]?.set : blank(values?.[field.id])))?.label || null;

// "Saved (ends …1a2b)", as Settings words its API key, or plain "Saved" when the key is
// too short to show a tail.
export const secretLine = (state) => (state?.set
  ? (state.tail ? `Saved (ends …${state.tail})` : "Saved") : "Not saved");

// What the server receives: blanks dropped, so defaults stay the pack's.
export const runBody = (production, values, target) => ({
  production: production.id,
  fields: Object.fromEntries(Object.entries(values || {}).filter(([, value]) => !blank(value))),
  ...(production.targets && target ? { target } : {}),
});

// The field the dock gives the pitch box: the production's first text area.
// A production without one is all rows.
export const pitchField = (production) =>
  (production?.fields || []).find((field) => field.type === "textarea") || null;

// Selects of up to four short options read as a segmented pill; longer lists
// get the picker (DESIGN.md: a segmented control is for 2-4 known options).
export const selectControl = (field) => ((field.options || []).length <= 4
  && field.options.every((option) => option.length <= 12) ? "segmented" : "picker");

// Stage i of n plus that stage's own progress, as one 0..1 number.
export const overallProgress = (run) => {
  if (!run) return 0;
  if (run.state === "done") return 1;
  const value = Math.min(1, Math.max(0, Number(run.progress) || 0));
  const { index, of } = run.stage || {};
  if (!of || !index) return value;
  return Math.min(1, Math.max(0, (index - 1 + value) / of));
};

export const stageLine = (run) => {
  const stage = run?.stage;
  if (!stage) return run?.state === "running" ? "Starting" : "";
  const count = stage.index && stage.of ? `Stage ${stage.index} of ${stage.of}` : "";
  return [count, stage.label].filter(Boolean).join(" · ");
};

export const runTitle = (run) => run?.fields?.title?.trim?.() || run?.production_label || run?.production || "Run";

export const STATE_LABEL = { running: "Running", done: "Done", error: "Failed", stopped: "Stopped" };

export const runImages = (run) => (run?.files || []).filter((file) => file.kind === "image");

export const minutesLine = (production) => (production?.minutes ? `${production.minutes} min` : "");
