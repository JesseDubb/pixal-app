// One LoRA chain per model family (docs/2026-09-23-modular-release-plan.md).
//
// The chain is what the composer INTENDS: an ordered list of cards the person
// reads and edits. project() turns it into the two things everything else
// consumes - the plan the server receives for one recipe, and the cards the
// screen shows, each with the state it will actually run in. Both come out of
// the same pass, so the screen cannot show one chain while the server renders
// another. Nothing else filters a plan's entries.
//
// Pure: no store, no React, no fetch. The recipe and the LoRA catalog are the
// /api/options payload; the compatibility verdict is the server's own
// (lora.incompatible, computed by the callable its graph builder enforces).
import { familyName, variantName } from "./names.js";

// Who put a card in the chain decides what may take it out again. A look's
// cards go when the look changes; the family's and the character's are the
// recipe's structural stages; everything else is the person's, and stays.
export const OWNERS = Object.freeze({ user: "user", look: "look", family: "family",
                                      character: "character" });

export const stageId = (slot) => `stage:${slot}`;
export const loraId = (name) => `lora:${name}`;

const finite = (value, fallback = 1) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : Number(fallback ?? 1);
};

// Stages in the order the recipe applies them. `order` wins where a stage
// declares one; otherwise the declaration order is the order.
export const orderedStages = (recipe) => (recipe?.lora_stages || [])
  .map((stage, index) => ({ stage, index }))
  .sort((a, b) => (a.stage.order ?? a.index) - (b.stage.order ?? b.index))
  .map(({ stage }) => stage);

// The lane a lane is a mode of: Refined and a character are modes of Realism.
export const recipeLook = (recipe) => recipe?.look || recipe?.id || "";

const coreStages = (recipe) => orderedStages(recipe).filter((s) => s.zone === "core");
const lookStages = (recipe) => orderedStages(recipe)
  .filter((s) => s.zone === "editable" && s.active_by_default);

const stageCard = (stage) => ({
  id: stageId(stage.slot), kind: "stage", slot: stage.slot,
  strength: finite(stage.strength), enabled: true,
  owner: stage.owner === OWNERS.character ? OWNERS.character : OWNERS.family,
});

const lookCard = (stage, look) => ({
  id: loraId(stage.name), kind: "lora", name: stage.name,
  strength: finite(stage.strength), enabled: true, owner: OWNERS.look, look,
});

// The server's verdict for one LoRA on one profile, as a reason ("" = runs).
// The catalog ships a sparse "family:variant" -> code map in which an absent
// key means compatible, for the profiles the server judged
// (options.lora_profile_keys, passed here as a Set). Only a profile it never
// judged falls back to the family's "any" - a Qwen Image 2.1 LoRA is refused
// on "qwen_image:any" and runs on "qwen_image:2.1", and reading the absence as
// "not judged" dropped it from the 2.1 model's own plan.
export const profileKeys = (options) =>
  Array.isArray(options?.lora_profile_keys) ? new Set(options.lora_profile_keys) : null;

export function loraIncompatible(lora, profile, keys = null) {
  const map = lora?.incompatible || {};
  const exact = `${profile?.family}:${profile?.variant}`;
  const judged = keys ? keys.has(exact) : exact in map;
  const code = judged ? map[exact] : map[`${profile?.family}:any`];
  return code === "unknown" ? "not identified yet"
    : code === "variant" ? `made for ${familyName(lora.family)} ${variantName(lora.variant)}`.trim()
    : code === "family" ? `made for ${familyName(lora.family)}`
    : code || "";
}

// A plan - the wire shape, or a saved style's - read back as a chain. A
// recipe default still at its authored setting belongs to the look; any
// other entry was somebody's choice.
export function chainFromPlan(plan, recipe) {
  const core = (plan && plan.core) || {};
  const cards = coreStages(recipe).map((stage) => {
    const override = core[stage.slot] || {};
    return { ...stageCard(stage), strength: finite(override.strength, stage.strength),
             enabled: override.enabled !== false };
  });
  const bySlot = new Map(orderedStages(recipe).map((s) => [s.slot, s]));
  const coreByName = new Map(coreStages(recipe).map((s) => [s.name, s]));
  const look = recipeLook(recipe);
  const seen = new Set(cards.map((c) => c.id));
  for (const entry of Array.isArray(plan?.entries) ? plan.entries : []) {
    if (!entry || typeof entry !== "object") continue;
    const stage = entry.slot ? bySlot.get(entry.slot) : null;
    if (entry.slot && stage?.zone !== "editable") continue;
    const name = stage ? stage.name : String(entry.name || "");
    // A bypassed core stage re-added by its file is that stage, back on.
    const coreStage = !stage && coreByName.get(name);
    if (coreStage) {
      const card = cards.find((c) => c.id === stageId(coreStage.slot));
      if (card && entry.enabled !== false) card.enabled = true;
      continue;
    }
    if (!name || seen.has(loraId(name))) continue;
    seen.add(loraId(name));
    const strength = finite(entry.strength, stage ? stage.strength : 1);
    const enabled = entry.enabled !== false;
    const untouched = !!stage?.active_by_default && enabled &&
      strength === finite(stage.strength);
    cards.push({ id: loraId(name), kind: "lora", name, strength, enabled,
                 owner: untouched ? OWNERS.look : OWNERS.user,
                 ...(untouched ? { look } : {}),
                 ...(entry.title ? { title: entry.title } : {}) });
  }
  return cards;
}

// What a recipe starts with: its structural stages and its look's cards.
export const defaultChain = (recipe) => [
  ...coreStages(recipe).map(stageCard),
  ...lookStages(recipe).map((stage) => lookCard(stage, recipeLook(recipe))),
];

// Moving the family's chain from one lane to another. Within a look the
// person's cards and the look's stay exactly as they are; between looks only
// the old look's untouched cards leave and the new look's arrive. Either way
// a structural stage the new lane declares and the chain lacks joins it (the
// identity stage, the first time a character is picked). `from` may be null
// when the chain was never on a lane of this family before.
export function switchLane(cards, from, to) {
  let out = Array.isArray(cards) ? cards : [];
  const toLook = recipeLook(to);
  if (!from || recipeLook(from) !== toLook) {
    out = out.filter((c) => !(c.owner === OWNERS.look && c.look !== toLook));
    const have = new Set(out.map((c) => c.id));
    const arriving = lookStages(to).filter((s) => !have.has(loraId(s.name)))
      .map((s) => lookCard(s, toLook));
    out = [...out.filter((c) => c.kind === "stage"), ...arriving,
           ...out.filter((c) => c.kind !== "stage")];
  }
  const have = new Set(out.map((c) => c.id));
  // A stage whose file the person already runs as a plain card (the identity
  // LoRA added by hand on Realism, then a character picked) arrives with that
  // card's strength and switch; the plain card stays for the way back.
  const joining = coreStages(to).filter((s) => !have.has(stageId(s.slot))).map((s) => {
    const plain = out.find((c) => c.kind === "lora" && c.name === s.name);
    return plain ? { ...stageCard(s), strength: plain.strength, enabled: plain.enabled }
                 : stageCard(s);
  });
  return joining.length ? [...joining, ...out] : out;
}

// The recipe's stack revision moved under a chain already on its lane: the
// look's untouched cards are re-read from what the recipe authors now. One
// whose default the recipe dropped leaves (Krea 2's Snapshot, 2026-09-26) and
// one it newly authors arrives; a card the person touched is theirs and stays,
// and so does every stage card - a lane's structural stage waits in the chain
// for the way back, exactly as switchLane leaves it.
export function resyncLook(cards, recipe) {
  const chain = Array.isArray(cards) ? cards : [];
  const look = recipeLook(recipe);
  const authored = lookStages(recipe);
  const names = new Set(authored.map((s) => s.name));
  const kept = chain.filter((c) => !(c.owner === OWNERS.look && c.look === look &&
                                     !names.has(c.name)));
  const have = new Set(kept.map((c) => c.id));
  const arriving = authored.filter((s) => !have.has(loraId(s.name)))
    .map((s) => lookCard(s, look));
  if (!arriving.length && kept.length === chain.length) return cards;
  return [...kept.filter((c) => c.kind === "stage"), ...arriving,
          ...kept.filter((c) => c.kind !== "stage")];
}

// The chain, projected onto one recipe:
//   plan  - {entries, core}, exactly what the server is sent (the store wraps
//           it with version/recipe/revision/mode)
//   cards - what the screen shows, structural stages first because that is
//           where the server applies them, then the chain in order. Each card
//           carries `state`: "runs", "off" (switched off, kept), "skipped"
//           (cannot run on this recipe or model - `why` says so) or "missing"
//           (not installed); and `seq`, its place in the load order, for the
//           cards that run.
// ctx: {loras: the catalog array, profile: {family, variant}, keys: the judged
// profiles (profileKeys(options))}.
export function project(cards, recipe, ctx = {}) {
  const stages = orderedStages(recipe);
  const editableByName = new Map(stages.filter((s) => s.zone === "editable")
    .map((s) => [s.name, s]));
  const coreByName = new Map(coreStages(recipe).map((s) => [s.name, s]));
  const catalog = new Map((ctx.loras || []).map((lora) => [lora.name, lora]));
  const chain = Array.isArray(cards) ? cards : [];
  const plan = { entries: [], core: {} };
  const shown = [];
  let seq = 0;
  const place = (card, state, extra = {}) => shown.push({
    ...card, ...extra, state, seq: state === "runs" ? ++seq : null });

  for (const stage of coreStages(recipe)) {
    const card = chain.find((c) => c.id === stageId(stage.slot)) || stageCard(stage);
    const override = {};
    if (!card.enabled) override.enabled = false;
    if (card.strength !== finite(stage.strength)) override.strength = card.strength;
    if (Object.keys(override).length) plan.core[stage.slot] = override;
    place({ ...card, name: stage.name }, !card.enabled ? "off"
      : stage.installed === false ? "missing" : "runs",
      { stage, meta: catalog.get(stage.name), why: stage.installed === false ? "not installed" : "" });
  }

  for (const card of chain) {
    if (card.kind === "stage") continue;     // a stage this recipe lacks is not in it
    const meta = catalog.get(card.name);
    const stage = editableByName.get(card.name);
    // This recipe runs that file as one of its own stages, and the stage's
    // card stands for it: one file, one card. It shows again on a lane where
    // the file is not a stage.
    if (coreByName.has(card.name)) continue;
    if (stage) {
      // A recipe's own slot. Its file is the recipe's to name, so the server
      // resolves it; `installed` is the server's scan of that file.
      const enabled = card.enabled || stage.removable === false;
      plan.entries.push({ slot: stage.slot, strength: card.strength, enabled });
      place(card, stage.installed === false ? "missing" : enabled ? "runs" : "off",
            { stage, meta, why: stage.installed === false ? "not installed" : "" });
      continue;
    }
    if (!meta) {
      place(card, "missing", { why: "not installed" });
      continue;
    }
    const why = loraIncompatible(meta, ctx.profile || {}, ctx.keys || null);
    if (why) {
      place(card, "skipped", { meta, why });
      continue;
    }
    // The catalog's title is current (a LoRA renamed since it was added reads
    // by its new name); the card's own is what it was called when it came in.
    const title = meta.title || card.title;
    plan.entries.push({ name: card.name, strength: card.strength, enabled: card.enabled,
                        ...(title ? { title } : {}) });
    place(card, card.enabled ? "runs" : "off", { meta, why: "" });
  }
  if (!Object.keys(plan.core).length) delete plan.core;
  return { plan, cards: shown };
}

// ── edits ────────────────────────────────────────────────────────────────────
// Each returns a new chain. Touching a look's card makes it the person's: it
// was a default, now it is a choice, and a look switch must not undo it.
const claimed = (card) => card.owner === OWNERS.look
  ? (({ look: _look, ...rest }) => ({ ...rest, owner: OWNERS.user }))(card) : card;

const edit = (cards, id, change) => cards.map((c) => c.id === id ? change(claimed(c)) : c);

export const setStrength = (cards, id, value) => {
  const n = Number(value);
  return Number.isFinite(n) ? edit(cards, id, (c) => ({ ...c, strength: n })) : cards;
};

export const setEnabled = (cards, id, enabled) => edit(cards, id,
  (c) => ({ ...c, enabled: !!enabled }));

// A structural stage is never removed: absent from a plan, the server
// restores it as authored. Its switch is how it goes off.
export const removeCard = (cards, id) => cards.filter((c) => c.id !== id || c.kind === "stage");

// Reorders the person's cards; structural stages hold the head, where the
// server applies them. A look's card that is moved is claimed like any other
// edit, or the next look switch would put it back where the look had it.
export function moveCard(cards, fromId, toId) {
  const from = cards.findIndex((c) => c.id === fromId);
  const to = cards.findIndex((c) => c.id === toId);
  if (from < 0 || to < 0 || from === to ||
      cards[from].kind === "stage" || cards[to].kind === "stage") return cards;
  const next = [...cards];
  const [moving] = next.splice(from, 1);
  next.splice(to, 0, claimed(moving));
  return next;
}

// Adds a LoRA from the catalog, or switches it back on when it is already in
// the chain. A structural stage's own file brings that stage back instead.
export function addLora(cards, lora, recipe, strength = 1) {
  const coreStage = coreStages(recipe).find((s) => s.name === lora.name);
  if (coreStage) return setEnabled(cards, stageId(coreStage.slot), true);
  const id = loraId(lora.name);
  if (cards.some((c) => c.id === id)) return setEnabled(cards, id, true);
  const stage = orderedStages(recipe).find((s) => s.zone === "editable" && s.name === lora.name);
  // The card remembers the LoRA's OWN title, for when the catalog no longer
  // lists it - never a name someone gave it, which lives in the catalog and
  // must go when they clear it.
  const own = lora.renamed ? lora.original_title : lora.title;
  return [...cards, { id, kind: "lora", name: lora.name,
                      strength: finite(stage ? stage.strength : strength),
                      enabled: true, owner: OWNERS.user,
                      ...(own ? { title: own } : {}) }];
}

// Why a card is in the chain, for its sub-line. Empty for the person's own.
export function ownerLine(card, { familyLabel = "", lookLabel = "", identityName = "" } = {}) {
  if (card.owner === OWNERS.family) return familyLabel ? `Added for ${familyLabel}` : "Added for this model";
  if (card.owner === OWNERS.character)
    return identityName ? `${identityName}'s likeness` : "Likeness from the reference";
  if (card.owner === OWNERS.look) return lookLabel ? `Part of ${lookLabel}` : "Part of this style";
  return "";
}

// How a picked character reaches a MiniMax H3 still, as a read-only card: the
// ref2va build takes the photo as its reference; an fl2va build has no
// reference input, so only the character's description reaches the prompt.
// null for every other family - Krea 2 carries the face as the identity stage.
export function characterSourceCard(recipe, character) {
  if (!character || recipe?.family !== "minimax_h3") return null;
  const photo = /^h3_ref_still/.test(recipe.id || "");
  return {
    id: "source:character", kind: "source", name: character.name || character.id || "",
    thumb: character.thumb || "", owner: OWNERS.character,
    state: photo ? "runs" : "skipped",
    why: photo ? "photo as reference" : "description only - this build can't take a photo",
    seq: null,
  };
}
