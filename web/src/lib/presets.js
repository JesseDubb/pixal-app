import { finishText } from "./finish.js";
export { FINISH_KEYS, pickFinish, finishText } from "./finish.js";
// Presets: a saved style (recipes/<id>.json) that also carries the finish
// chain, the character it was made with and a cover render. Pure functions -
// the store applies and saves, PresetsPanel shows; both read their facts here.
import { prettyLora, prettyModel, prettyTemplate, tuningLine } from "./names.js";

// Presets file under the look their recipe is a mode of, which the server
// declares per lane (RECIPE_SPECS "look"): Realism II and Identity Edit are
// Realism, every H3 still lane is the H3 still. The tab is named after that
// look's own lane.
const LANE_ORDER = ["realism", "anime", "fantasy", "zimage", "h3_still",
                    "qwen_image", "klein_t2i", "anima", "moss_image"];

const recipeOf = (id, options) => ((options || {}).recipes || []).find((r) => r.id === id);
export const presetLane = (preset, options) =>
  recipeOf(preset?.base, options)?.look || preset?.base || "realism";
export const laneLabel = (lane, options) => recipeOf(lane, options)?.label || prettyTemplate(lane);

const rank = (lane) => {
  const i = LANE_ORDER.indexOf(lane);
  return i < 0 ? LANE_ORDER.length : i;
};

// What a search matches: the name, the model and every LoRA a preset runs.
const haystack = (preset, options) => [preset.name, preset.model,
  ...userLoras(preset, options).map((l) => l.name)].join(" ").toLowerCase();

// [{ id, label, items }] in lane order, names A-Z inside each lane. Empty
// lanes never appear, so a tab can never lead to nothing.
export function groupPresets(presets, query = "", options = null) {
  const words = String(query).trim().toLowerCase().split(/\s+/).filter(Boolean);
  const lanes = new Map();
  for (const preset of presets || []) {
    if (words.length && !words.every((w) => haystack(preset, options).includes(w))) continue;
    const id = presetLane(preset, options);
    if (!lanes.has(id)) lanes.set(id, { id, label: laneLabel(id, options), items: [] });
    lanes.get(id).items.push(preset);
  }
  return [...lanes.values()]
    .sort((a, b) => rank(a.id) - rank(b.id) || a.label.localeCompare(b.label))
    .map((lane) => ({ ...lane, items: lane.items.slice()
      .sort((a, b) => a.name.localeCompare(b.name)) }));
}

const fileStem = (file) => String(file || "").split(/[\\/]/).pop();

// The LoRAs a preset runs beyond its recipe's structure: the ones you added
// (a file name) and the recipe's own style stages (a slot in the editable
// zone). Structural stages belong to the recipe, not to the preset.
export function userLoras(preset, options) {
  const plan = preset?.lora_plan || {};
  const recipe = ((options || {}).recipes || []).find((r) => r.id === (plan.recipe || preset?.base));
  const stages = recipe?.lora_stages || [];
  const titles = Object.fromEntries(((options || {}).loras || [])
    .filter((l) => l && l.name && l.title).map((l) => [l.name, l.title]));
  return (plan.entries || []).flatMap((entry) => {
    if (entry.enabled === false) return [];
    const stage = entry.name ? null : stages.find((s) => s.slot === entry.slot);
    if (!entry.name && stage?.zone !== "editable") return [];
    const file = entry.name || stage?.name;
    // The catalog's title first: it carries a name given since the save.
    return [{ name: titles[file] || entry.title || prettyLora(fileStem(file)),
              strength: Number(entry.strength ?? 1) }];
  });
}

const aspectShort = (aspect) => String(aspect || "").split(" ")[0];

export const sizeText = (preset) => [aspectShort(preset?.aspect),
  preset?.mp ? `${preset.mp} MP` : ""].filter(Boolean).join(" · ");

// The server's style_slug, so a new preset's id is known before it is saved.
export const presetSlug = (text) => String(text || "").toLowerCase()
  .replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 64);

// An id no other preset holds: saving onto an existing id replaces that file.
export function uniquePresetId(name, presets) {
  const taken = new Set((presets || []).map((p) => p.id));
  const base = presetSlug(name) || "preset";
  if (!taken.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const id = `${base.slice(0, 60)}_${n}`;
    if (!taken.has(id)) return id;
  }
}

export function presetSummary(preset, options) {
  const meta = ((options || {}).model_meta || {})[preset.model] || {};
  const character = preset.character
    ? (((options || {}).characters || []).find((c) => c.id === preset.character)?.name
       || preset.character)
    : "";
  return {
    // The catalog's title first, as the composer's model pill shows it.
    model: meta.title || prettyModel(preset.model, meta.family || preset.family) || "Pixal's pick",
    sampler: tuningLine(preset.tuning) || "Recipe schedule",
    loras: userLoras(preset, options),
    size: sizeText(preset),
    finish: finishText(preset.finish),
    character,
  };
}

const sameJson = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
// Everything in a plan that changes the render: the ordered LoRA files, and
// the structural stages switched off or retuned in `core` (bypass, identity).
// A slot reads as its stage's file, because one chain rides every lane of a
// family: Realistic Snapshot is a slot on Realism and a named entry once it
// has carried into Identity Edit, and it is the same LoRA either way.
const planKey = (plan, options) => {
  const recipe = ((options || {}).recipes || []).find((r) => r.id === (plan || {}).recipe);
  const stageName = (slot) => (recipe?.lora_stages || []).find((s) => s.slot === slot)?.name || slot;
  return {
    entries: ((plan || {}).entries || [])
      .map((e) => [e.slot ? stageName(e.slot) : e.name, e.enabled !== false,
                   Number(e.strength ?? 1)]),
    core: Object.keys((plan || {}).core || {}).sort().map((slot) => {
      const override = plan.core[slot] || {};
      return [slot, override.enabled !== false,
              override.strength === undefined ? null : Number(override.strength)];
    }),
  };
};
const sortedTuning = (tuning) => Object.fromEntries(Object.entries(tuning || {}).sort());

// Which parts of the setup on screen differ from the preset, in the order the
// Setup panel lists them. Finish and character count only when the preset
// carries them: a preset without a finish has no opinion about yours.
// `options` resolves a plan's slots to files (planKey).
export function presetChanges(preset, current, options) {
  if (!preset || !current) return [];
  const changes = [];
  if (preset.model !== current.model) changes.push("Model");
  if (!sameJson(sortedTuning(preset.tuning), sortedTuning(current.tuning))) changes.push("Sampler");
  if (!sameJson(planKey(preset.lora_plan, options), planKey(current.lora_plan, options)))
    changes.push("LoRAs");
  if ((preset.aspect || "") !== (current.aspect || "") ||
      Number(preset.mp || 0) !== Number(current.mp || 0)) changes.push("Size");
  if (preset.finish && Object.keys(preset.finish)
      .some((key) => preset.finish[key] !== (current.finish || {})[key])) changes.push("Finish");
  if (preset.character && preset.character !== current.character) changes.push("Character");
  return changes;
}

// What Save offers to include, and the draft field each one owns. Style (the
// recipe, its model and prompt frame) is not optional - it is what a preset is.
export const INCLUDES = [
  { key: "sampler", label: "Sampler", fields: ["tuning"] },
  { key: "loras", label: "LoRAs", fields: ["lora_plan"] },
  { key: "size", label: "Size", fields: ["aspect", "mp"] },
  { key: "finish", label: "Finish", fields: ["finish"] },
  { key: "character", label: "Character", fields: ["character"] },
];

// The record Save sends: the composer's draft, minus what the user left out.
export function presetRecord(draft, { name, include = {}, cover } = {}) {
  const record = { ...draft, name: String(name || "").trim() };
  for (const { key, fields } of INCLUDES)
    if (include[key] === false) for (const field of fields) delete record[field];
  delete record.lora_stack_dropped;
  if (cover) record.cover = { filename: cover.filename, subfolder: cover.subfolder || "",
                              type: cover.type || "output" };
  return record;
}

// A preset as its file holds it. What /api/options adds for display
// (availability, labels, the family) stays behind.
const FILE_FIELDS = ["id", "name", "base", "model", "tuning", "aspect", "mp", "lora_plan",
                     "negative", "prompt_prefix", "prompt_tail", "slots", "finish", "character",
                     "cover", "provenance"];
export const presetFile = (preset) => Object.fromEntries(FILE_FIELDS
  .filter((key) => preset?.[key] !== undefined).map((key) => [key, preset[key]]));

// The newest still a render delivered, as a cover: the conversation on screen
// first, then the whole ledger. Videos never cover a preset.
export function latestStill(messages, history) {
  const still = (im) => im && im.filename && (im.media || "image") === "image";
  for (let i = (messages || []).length - 1; i >= 0; i -= 1) {
    const images = messages[i]?.job?.images || [];
    const found = [...images].reverse().find(still);
    if (found) return found;
  }
  for (const entry of history || []) {
    const found = (entry?.images || []).find(still);
    if (found) return found;
  }
  return null;
}
