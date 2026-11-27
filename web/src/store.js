// store.js — the chat brain. Keeps the store shape of the chat widget this
// was ported from (conversations / inflight / progressMsg / sendChatMessage /
// stopGeneration / addConversation / removeConversation), backed by
// transport.js instead of the original pipeline. One conversation
// ("local") — a DM, not a mailbox.
import { useCallback, useEffect, useReducer, useSyncExternalStore } from "react";
import * as transport from "./transport.js";
import { prettyTemplate } from "./lib/names.js";
import { latestStill } from "./lib/presets.js";
import { chainFromPlan, defaultChain, orderedStages, profileKeys, project, resyncLook, switchLane } from "./lib/chains.js";

const CONV = "local";
const OPTS_KEY = "pixal-opts-v2";
// The last catalog the server sent. Seeding state from it lets the whole app
// paint on open instead of sitting on an empty chat until /api/options
// answers (1.5 s warm, longer cold); the fresh one reconciles in behind it.
const OPTIONS_KEY = "pixal-options-v1";
let latestOptionsRefresh = null;
let finishLoad = null;
let newsLoad = null;
let finishWrites = Promise.resolve();
let finishRevision = 0;
let optionsRefreshSequence = 0, appliedOptionsSequence = 0;
let chatActionQueue = Promise.resolve();
let chatSequence = 0, laneLoadSequence = 0, laneSnapshotSeq = 0;
let chatSwitching = false, deferredChatEvents = [];
let lanePollTimer = 0, laneHandledDone = "";
// The model-asset download's poll interval (Settings → Models,
// ModelAssetSettings.jsx setTimeout(poll, 2000)) - one rhythm for every
// in-app download.
const LANE_POLL_MS = 2000;
const CHAT_EVENTS = new Set(["thinking", "thinkingdone", "text", "draft", "job",
  "jobinfo", "image", "jobdone", "review", "error"]);

function loadCachedOptions() {
  try {
    const o = JSON.parse(localStorage.getItem(OPTIONS_KEY));
    return o && Array.isArray(o.recipes) && Array.isArray(o.models) ? o : null;
  } catch { return null; }
}

const state = {
  conversations: { [CONV]: { id: CONV, messages: [] } },
  inflight: new Set(),
  thinkingMode: {},              // convId -> "thinking" | "working"
  progressMsg: {},               // convId -> string | null
  comfy: null,
  gpu: null,                     // { name, used, total, ram_used, ram_total }
  brain: null,                   // { mode, model, device, vision, nsfw }
  scan: null,                    // startup/rescan readout text while scanning
  history: [],
  options: loadCachedOptions(),
  finish: null,                 // GET /api/settings still snapshot, including availability
  finishError: null,
  opts: loadOpts(),
  // The one panel open beside the nav: "chats" | "history" | "presets" |
  // "productions" | "settings" | null. One value, so two docks can never be
  // open at once.
  dock: null,
  lb: null,                      // lightbox { images, idx, meta }
  settingsTab: null,             // a tab id Settings should land on when it next opens
  settingsTarget: null,
  composerPrefill: null,         // the tour's parting ask, consumed by Chat's composer
  tourRequested: false,          // Settings → "Show the tour" re-open request
  lanes: null,                   // last GET /api/lanes answer {lanes, download}; null = older sidecar / not asked
  laneError: null,               // { lane, message } - a refused Get (409) the poll cannot see
  news: null,                    // last GET /api/news answer {version, items, more, url}; null = older sidecar / not asked
  addons: false,                 // GET /api/extensions said enabled; off hides Productions and Licence
  onboarded: false,              // the tour's server flag (11.8), read off the GET /api/settings payload
  chats: [],                     // [{id,title,ts,n}] newest-activity first
  activeChat: null,
  themePref: loadTheme(),        // "dark" | "light" | "system"
  // Animate opens the video composer over the image one, and the LoRA
  // explorer goes with it. On by default: once the clip is queued, or its
  // frame is removed, the composer returns to the image setup it left.
  animateReturn: loadAnimateReturn(),
  // job_ids on the card right now, oldest first. Sampling is GLOBAL — ComfyUI
  // is busy no matter which conversation is on screen — so the render-quiet
  // switch keys off THIS, never off the visible messages (switching chats
  // mid-render used to un-calm the UI and fight CUDA for the compositor).
  liveJobs: [],
  // A drafted scene is waiting on a "go" (the server broadcasts this at
  // every turn end, off the same probe as its accept backstop). While true
  // the lane shows Generate / Something-else under the writer's invite.
  draftPending: false,
};

function loadTheme() {
  try {
    const t = localStorage.getItem("pixal-theme");
    return ["dark", "light", "system"].includes(t) ? t : "dark";
  } catch { return "dark"; }
}

export const ANIMATE_RETURN_KEY = "pixal-animate-return";
function loadAnimateReturn() {
  try { return localStorage.getItem(ANIMATE_RETURN_KEY) !== "off"; }
  catch { return true; }
}

function loadOpts() {
  const defaults = { engine: "auto", style: "realism", quality: "standard",
                     model: "", aspect: "", mp: null, cinematic: false,
                     loras: [], lora_plans: {}, lora_chains: {}, refs: [], character: "",
                     accessories: true,
                     saved_style: "", dials: {}, tuning: {}, style_slots: {} };
  try {
    const saved = JSON.parse(localStorage.getItem(OPTS_KEY)) || {};
    const o = { ...defaults, ...saved };
    o.loras = Array.isArray(o.loras) ? o.loras : [];
    o.lora_plans = o.lora_plans && typeof o.lora_plans === "object" ? o.lora_plans : {};
    o.lora_chains = o.lora_chains && typeof o.lora_chains === "object" &&
      !Array.isArray(o.lora_chains) ? o.lora_chains : {};
    o.dials = o.dials && typeof o.dials === "object" ? o.dials : {};
    o.tuning = o.tuning && typeof o.tuning === "object" ? o.tuning : {};
    o.refs = Array.isArray(o.refs) ? o.refs : [];
    o.cinematic = o.cinematic === true;
    // 9.83: the anchor's accessories wire by default; only an explicit off
    // survives a reload (absent/old bundles heal to on, never to a silent
    // suppression the user cannot see).
    o.accessories = o.accessories !== false;
    o.saved_style = typeof o.saved_style === "string" ? o.saved_style : "";
    o.style_slots = o.style_slots && typeof o.style_slots === "object"
      && !Array.isArray(o.style_slots) ? o.style_slots : {};
    if (!["realism", "anime", "fantasy"].includes(saved.style))
      o.style = o.engine === "anime" || o.engine === "fantasy" ? o.engine : "realism";
    if (!["standard", "refined"].includes(saved.quality))
      o.quality = o.engine === "realism_ii" ? "refined" : "standard";
    // Heal the doubled-prefix bug (the picker once re-prefixed an already
    // folder-relative path): "Krea 2\Krea 2\x" -> "Krea 2\x".
    while (o.model && o.model.startsWith("Krea 2\\Krea 2\\")) o.model = o.model.slice(7);
    return o;
  } catch {
    return defaults;
  }
}

function reconcileOpts(options) {
  const character = !state.opts.character || (options.characters || [])
    .some((c) => c.id === state.opts.character) ? (state.opts.character || "") : "";
  // A style deleted on disk (or in another tab) stops being a selection. Its
  // model and LoRA plan were already mirrored into opts, so letting go of the
  // label leaves the composer exactly as it looks - just no longer claiming a
  // preset that no longer exists.
  const savedStyle = savedStyleFor(state.opts, options) ? state.opts.saved_style : "";
  let healed = withExecutionRecipe({ ...state.opts, character, saved_style: savedStyle,
    loras: state.opts.loras || [], lora_plans: state.opts.lora_plans || {} }, options);
  // Belt to the transport's braces: only a payload that actually carries a
  // catalog may retire a pick. An empty model_meta means "not known yet", and
  // reading that as "unsupported" silently swaps the render to the recipe
  // default while the composer still looks right.
  const catalog = options.model_meta || {};
  const modelMeta = catalog[healed.model];
  if (healed.model && Object.keys(catalog).length && !modelMeta?.supported) {
    healed.model = "";
    healed = withExecutionRecipe(healed, options);
  }
  // The first catalog on a fresh install is where "nothing picked" meets a
  // machine without Krea 2.
  healed = withRunnableLane(healed, options);
  // The same 9.75 carry as setOpts: a heal that re-routes within one family
  // (h3_still_2x going unavailable drops Refined to h3_still) moves the
  // tuning with it instead of stranding it on the old recipe id.
  healed.tuning = carryTuning(state.opts, healed, options);
  // A heal can re-route the lane without passing through setOpts, and the
  // first catalog is when a family's chain is first seeded from its stored
  // plan - so the chain moves and projects here too.
  healed = syncActiveLoraPlan(healed, options, userExtrasFrom(state.opts, options));
  if (JSON.stringify(healed) !== JSON.stringify(state.opts)) {
    state.opts = healed;
    try { localStorage.setItem(OPTS_KEY, JSON.stringify(state.opts)); } catch { /* full */ }
  }
}

const hasIdentityRef = (opts = state.opts) =>
  (opts.refs || []).some((r) => r.kind === "identity" && r.file);

const recipeById = (id, options = state.options) =>
  ((options && options.recipes) || []).find((r) => r.id === id);

const modelSupportsRecipe = (name, recipeId, options = state.options) => {
  if (!name || !options) return false;
  const meta = (options.model_meta || {})[name];
  return !!meta?.supported && (meta.compatible_recipes || []).includes(recipeId);
};


const LORA_PLAN_VERSION = 1;

// A saved style the server currently agrees is runnable. `available` is the
// gate on purpose: a style whose model was deleted must not silently route a
// render to a graph that cannot load it - it stays visible and greyed instead.
export function savedStyleFor(opts, options) {
  const id = String(opts?.saved_style || "");
  if (!id) return null;
  return ((options || {}).saved_styles || [])
    .find((s) => s.id === id && s.available) || null;
}

// The opts patch that selects saved style `id`, or null when it cannot run.
// Selecting a style MIRRORS the file into ordinary opts - model, canvas, LoRA
// plan - so every pill and the LoRA rail state what will run without any of
// them learning about styles. Pure, so a preset can fold its character into
// the same patch and land in one setOpts.
function savedStylePatch(id, opts, options) {
  const style = ((options || {}).saved_styles || []).find((s) => s.id === id);
  if (!style?.available) return null;
  // A style no longer evicts a selected character when its model can carry
  // the identity patch (any Krea 2 build): the style contributes its model
  // and stack to the identity graph server-side. Incompatible bases
  // (Z-Image, Anima) keep the old rule - the click wins, the character goes.
  // MiniMax H3 keeps the character too, and for a different reason: it needs
  // no identity patch at all - the anchor's photo rides H3's own reference
  // input and activeRecipeId routes it to h3_ref_still (9.67). Testing only
  // for identity_edit support dropped the anchor the moment a MiniMax style
  // was picked, which is the ref lane's whole subject.
  const styleMeta = ((options || {}).model_meta || {})[style.model] || {};
  const keepCharacter = !!opts.character &&
    (styleMeta.family === "minimax_h3" ||
     modelSupportsRecipe(style.model, "identity_edit", options));
  const patch = { saved_style: id, model: style.model,
                  ...(keepCharacter ? {} : { character: "" }),
                  // A new style's slots are new questions: another style's
                  // fills must not ride into its frame (9.77).
                  style_slots: {} };
  // The style file owns the schedule: a quick-tuning override left on its
  // base would silently ride over the tuning the user just chose.
  const tuning = { ...(opts.tuning || {}) };
  delete tuning[style.base];
  patch.tuning = tuning;
  if (style.aspect) patch.aspect = style.aspect;
  if (style.mp) patch.mp = style.mp;
  // Always restate the base's stack, including when the style carries none.
  // The server now prefers the composer's plan, so a leftover free-mode stack
  // for this recipe would otherwise be adopted as if it were the style's.
  const plans = { ...(opts.lora_plans || {}) };
  if (style.lora_plan) plans[style.base] = style.lora_plan;
  else delete plans[style.base];
  patch.lora_plans = plans;
  // A style is a snapshot, so it replaces its family's chain outright: the
  // style's stack, or the base's defaults when it carries none. The next
  // sync moves it onto whichever lane runs (a character keeps it on Realism's
  // look, adding the likeness card).
  const baseRecipe = recipeById(style.base, options);
  if (baseRecipe && Array.isArray(baseRecipe.lora_stages))
    patch.lora_chains = { ...(opts.lora_chains || {}), [baseRecipe.family]: {
      lane: baseRecipe.id,
      cards: style.lora_plan ? chainFromPlan(style.lora_plan, baseRecipe) : defaultChain(baseRecipe) } };
  return patch;
}

// Mirrors server _h3_still_recipe: a ref2va build takes the reference still
// only when a character gives it a photo - a hybrid fl2va/ref2va build with no
// anchor switches to its fl2va still instead of refusing. Stock ref2va has no
// fl2va lane and keeps the refusal that names the need.
function h3StillRecipe(meta, refined, anchored) {
  const ref = meta.variant === "ref2va" &&
    (anchored || !(meta.lanes || []).includes("fl2va"));
  if (ref) return refined ? "h3_ref_still_2x" : "h3_ref_still";
  return refined ? "h3_still_2x" : "h3_still";
}

export function activeRecipeId(opts, options) {
  opts = opts || {};
  options = options || {};
  // Mirrors effective_recipe's precedence exactly: a character routes to
  // identity_edit UNLESS the picked model is MiniMax H3 (9.67) - the anchor's
  // photo rides H3's own reference input, so the ref2va build runs
  // h3_ref_still and an fl2va build keeps its still pair. This check has to
  // sit ABOVE the identity return: the LoRA plan the composer attaches is
  // keyed by this id, and an identity_edit plan sent to an H3 still was
  // refused by the server ("lora_plan is for identity_edit, not
  // h3_ref_still").
  if (opts.character) {
    const h3 = ((options.model_meta || {})[opts.model]) || {};
    if (h3.family === "minimax_h3")
      return h3StillRecipe(h3, opts.quality === "refined", true);
    return "identity_edit";
  }
  if ((opts.refs || []).some((r) => r.kind === "identity" && r.file))
    return "identity_edit";
  // Mirrors effective_recipe's precedence exactly - identity first, then a
  // saved style, then style/quality. These two functions duplicate each other's
  // routing and a disagreement means the pill lies about what will render.
  const saved = savedStyleFor(opts, options);
  if (saved) return saved.base;
  const style = ["realism", "anime", "fantasy"].includes(opts.style)
    ? opts.style : "realism";
  const meta = (options.model_meta || {})[opts.model];
  if (meta?.family === "zimage")
    return meta.variant === "base" && (style === "anime" || style === "fantasy")
      ? style : "zimage";
  if (meta?.family === "krea2")
    return style === "realism" && opts.quality === "refined" ? "realism_ii" : "realism";
  // Qwen-Image has one graph and no style or quality variants. Falling through
  // would route it to Realism, which the server rejects as a family mismatch.
  if (meta?.family === "qwen_image") return "qwen_image";
  // Anima IS the style - one graph, no style or quality variants.
  if (meta?.family === "anima") return "anima";
  // MOSS-Image: the same one-graph shape (server effective_recipe).
  if (meta?.family === "moss_image") return "moss_image";
  // Klein owns its own graph, no style or quality variants (the server has
  // routed it to klein_t2i since 9.29). Without this line a Klein pick fell
  // through to Realism HERE while the server ran klein_t2i: the LoRA chain
  // showed Krea 2's stages and the sampler card's custom tuning was keyed
  // to a recipe that never ran - "did 20 steps" at 4.
  if (meta?.family === "klein") return "klein_t2i";
  // An H3 build picked for a still renders one frame: the ref2va build runs
  // the reference still (9.67), an fl2va build runs h3_still, and on EITHER
  // lane the Refined quality adds that lane's in-family 2x latent refine
  // (9.84 - before it, refined was accepted and dropped on ref2va).
  if (meta?.family === "minimax_h3")
    return h3StillRecipe(meta, opts.quality === "refined", false);
  if (style === "anime" || style === "fantasy") return style;
  return opts.quality === "refined" ? "realism_ii" : "realism";
}

export function withExecutionRecipe(opts, options) {
  let style = ["realism", "anime", "fantasy"].includes(opts.style)
    ? opts.style : "realism";
  let quality = style === "realism" && opts.quality === "refined"
    ? "refined" : "standard";
  // Identity is a temporary execution mode. Its Krea-only model choice must
  // never rewrite the creative style that should return when the anchor/ref is
  // cleared.
  if (opts.character || (opts.refs || []).some((ref) =>
      ref.kind === "identity" && ref.file)) {
    // H3 carries the anchor's photo through its own reference input (9.67):
    // with one picked the anchor is NOT an identity_edit mode - the ref2va
    // build runs the reference still, fl2va keeps its still pair, and the
    // style pin is the non-identity path's (realism, refined gated on the
    // availability of whichever 2x recipe that lane refines through).
    const idMeta = ((options || {}).model_meta || {})[opts.model];
    if (opts.character && idMeta?.family === "minimax_h3") {
      // Each lane has its own 2x recipe since 9.84. Gating every H3 pick on
      // h3_still_2x while forcing ref2va to "standard" is what silently
      // stripped Refined from every anchored render.
      const refineId = idMeta.variant === "ref2va"
        ? "h3_ref_still_2x" : "h3_still_2x";
      const h3Quality = opts.quality === "refined" && (options?.recipes || [])
          .some((r) => r.id === refineId && r.available)
        ? "refined" : "standard";
      return { ...opts, style: "realism", quality: h3Quality,
               engine: activeRecipeId(
                 { ...opts, style: "realism", quality: h3Quality }, options) };
    }
    return { ...opts, style, quality, engine: "identity_edit" };
  }
  // A saved style owns the graph. style/quality are still carried, normalized,
  // so clearing the style returns the composer to a sane creative pick rather
  // than to whatever was in localStorage before.
  const saved = savedStyleFor(opts, options);
  if (saved) return { ...opts, style, quality, engine: saved.base };
  const meta = ((options || {}).model_meta || {})[opts.model];
  // Krea 2 has no anime or fantasy graph, but it can still be DIRECTED into
  // either - the server sends the register as craft direction on the photo
  // recipe. Forcing the selector back to Realism here made the choice look
  // available and then quietly discarded it.
  if (meta?.family === "zimage") {
    quality = "standard";
    if (meta.variant !== "base") style = "realism";
  }
  // Neither control reaches Qwen-Image's graph; pin them so the composer never
  // shows a style the render will not honour.
  if (meta?.family === "qwen_image") { style = "realism"; quality = "standard"; }
  // Klein: the same one-graph pin as Qwen-Image.
  if (meta?.family === "klein") { style = "realism"; quality = "standard"; }
  // MOSS-Image: the same one-graph pin.
  if (meta?.family === "moss_image") { style = "realism"; quality = "standard"; }
  // H3 stills have one style register: the pin is the qwen_image pattern, so
  // the pill never shows a style the render will not honour. Refined stays
  // possible - it is the in-family 2x latent refine, gated on h3_still_2x's
  // own availability rather than Realism II's.
  if (meta?.family === "minimax_h3") {
    style = "realism";
    quality = quality === "refined" && (options?.recipes || [])
      .some((recipe) => recipe.id === "h3_still_2x" && recipe.available)
      ? "refined" : "standard";
  }
  // Anima only draws anime. Pin the selector to it so the pill states what the
  // render will actually be, rather than leaving a stale Realism label on it.
  if (meta?.family === "anima") { style = "anime"; quality = "standard"; }
  // The H3 branch above already gated its Refined on h3_still_2x; this guard
  // is Realism II's and must not strip what that branch allowed.
  if (quality === "refined" && meta?.family !== "minimax_h3" &&
      !(options?.recipes || [])
      .some((recipe) => recipe.id === "realism_ii" && recipe.available))
    quality = "standard";
  const normalized = { ...opts, style, quality };
  return { ...normalized, engine: activeRecipeId(normalized, options) };
}

// With no model picked, the composer runs its look's default - and the default
// look, Realism, runs on Krea 2, which setup never downloads (it needs a
// Civitai login). A stranger's first prompt failed the moment the installer
// said Pixal was ready. "Let Pixal choose" has to choose
// something this machine can run: the first installed lane, in the order a
// first render should try them. Anime asks for the anime model first; Anima
// only draws anime, so every other look tries it last.
const FIRST_LANES = {
  anime: ["anima", "zimage", "qwen_image", "klein_t2i"],
  other: ["zimage", "qwen_image", "klein_t2i", "moss_image", "anima"],
};
export function withRunnableLane(opts, options) {
  if (opts.model || opts.saved_style || opts.character ||
      (opts.refs || []).some((ref) => ref.kind === "identity" && ref.file)) return opts;
  const recipes = options?.recipes || [];
  const active = recipes.find((recipe) => recipe.id === activeRecipeId(opts, options));
  if (!active || active.available) return opts;
  const catalog = options.model_meta || {};
  for (const id of FIRST_LANES[opts.style === "anime" ? "anime" : "other"]) {
    const lane = recipes.find((recipe) => recipe.id === id);
    if (lane?.available && catalog[lane.default_model]?.supported)
      return withExecutionRecipe({ ...opts, model: lane.default_model }, options);
  }
  return opts;
}

const planStrength = (value, fallback = 1) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : Number(fallback ?? 1);
};

function recipeLoraProfile(opts, options, recipe) {
  const picked = (options.model_meta || {})[opts.model];
  const fallback = (options.model_meta || {})[recipe?.default_model];
  return {
    family: picked?.family || recipe?.family || fallback?.family || "krea2",
    variant: picked?.variant || fallback?.variant || recipe?.variants?.[0] || "any",
  };
}

// The projection context for one recipe: the catalog, and the profile the
// picked model (or the recipe's default) runs - Base and Turbo share the
// zimage recipe and disagree about which LoRAs run, so the model is an input.
export const chainContext = (opts, options, recipe) => ({
  loras: options?.loras || [], profile: recipeLoraProfile(opts || {}, options || {}, recipe),
  keys: profileKeys(options),
});

// A chain as the plan the server receives for one recipe, in the versioned
// wire shape. The one way a plan is made: the composer's lane, a saved
// style's stack (StyleForm edits a recipe that may not be the active one) and
// a first-run seed all project through lib/chains.js.
export function buildLoraPlan(recipe, cards, options, opts) {
  const { plan } = project(cards, recipe, chainContext(opts, options, recipe));
  return { version: LORA_PLAN_VERSION, recipe: recipe.id,
           recipe_revision: recipe.lora_stack_revision, mode: "replace_editable",
           entries: plan.entries, ...(plan.core ? { core: plan.core } : {}) };
}

// The first chain a family gets. A current stored plan for the lane - one
// written before chains existed, or a style's - reads back as the chain. A
// stale one (the recipe's stack revision moved) keeps only what outlives a
// revision: its named picks and core overrides, after the recipe's defaults,
// plus any older free-mode picks.
// A family's chain is made once: on a new install, or from opts saved before
// chains existed. It starts from the active lane's saved plan, and the LoRAs
// the person added on the family's OTHER lanes join it switched off - one
// chain replaced a plan per lane, and nothing they chose may vanish, nor start
// rendering where it never did.
function seedChain(opts, recipe, legacyExtras, options) {
  const stored = (opts.lora_plans || {})[recipe.id];
  const current = stored?.version === LORA_PLAN_VERSION && stored.recipe === recipe.id &&
      stored.recipe_revision === recipe.lora_stack_revision
    ? chainFromPlan(stored, recipe)
    : chainFromPlan({
        entries: [
          ...orderedStages(recipe)
            .filter((stage) => stage.zone === "editable" && stage.active_by_default)
            .map((stage) => ({ slot: stage.slot, strength: stage.strength, enabled: true })),
          ...(stored?.entries || []).filter((entry) => entry.name), ...legacyExtras],
        core: stored?.core }, recipe);
  const have = new Set(current.map((card) => card.id));
  const kept = [];
  for (const [lane, plan] of Object.entries(opts.lora_plans || {})) {
    const other = lane !== recipe.id && recipeById(lane, options);
    if (!other || other.family !== recipe.family || !Array.isArray(plan?.entries)) continue;
    for (const card of chainFromPlan(plan, other)) {
      if (card.kind !== "lora" || card.owner !== "user" || have.has(card.id)) continue;
      have.add(card.id);
      kept.push({ ...card, enabled: false });
    }
  }
  return [...current, ...kept];
}

function planMirror(plan, recipe, options) {
  const stages = new Map(orderedStages(recipe).map((s) => [s.slot, s]));
  const metas = new Map((options.loras || []).map((l) => [l.name, l]));
  return (plan?.entries || []).flatMap((entry) => {
    if (entry.enabled === false) return [];
    const stage = entry.slot && stages.get(entry.slot);
    const name = stage?.name || entry.name;
    if (!name) return [];
    const meta = metas.get(name);
    return [{ name, title: entry.title || meta?.title,
              strength: planStrength(entry.strength, stage?.strength), enabled: true }];
  });
}

function userExtrasFrom(opts, options) {
  const id = activeRecipeId(opts, options);
  const plan = (opts.lora_plans || {})[id];
  const fromPlan = (plan?.entries || []).filter((entry) => entry.name);
  if (plan) return fromPlan;
  const recipeStageNames = new Set((options.recipes || []).flatMap((recipe) =>
    (recipe.lora_stages || []).map((stage) => stage.name)));
  return (opts.loras || []).filter((lora) => !recipeStageNames.has(lora.name))
    .map((lora) => ({ name: lora.name, title: lora.title, strength: lora.strength }));
}

function syncActiveLoraPlan(opts, options, legacyExtras = []) {
  const recipeId = activeRecipeId(opts, options);
  const recipe = recipeById(recipeId, options);
  if (!recipe || !Array.isArray(recipe.lora_stages)) {
    const seen = new Set();
    const loras = legacyExtras.flatMap((entry) => {
      if (entry?.enabled === false) return [];
      const name = String(entry?.name || "");
      if (!name || seen.has(name)) return [];
      seen.add(name);
      return [{ name, ...(entry.title ? { title: entry.title } : {}),
                strength: planStrength(entry.strength) }];
    });
    return { ...opts, loras };
  }
  // One chain per family (opts.lora_chains[family] = {lane, cards}) is what
  // the composer holds. Moving it onto the active lane keeps the person's
  // cards: Refined, a character or an H3 reference build is a switch within
  // a look and leaves the chain alone; a switch between looks swaps only the
  // look's own cards. lora_plans[lane] is the chain's projection, kept because
  // the send, the re-roll, saved styles and presets all read it.
  const chains = { ...(opts.lora_chains || {}) };
  const held = chains[recipe.family];
  // The lane's last plan carries the revision it was projected at; a moved
  // revision means the recipe's own defaults changed under the chain.
  const stale = (opts.lora_plans || {})[recipeId]?.recipe_revision !==
    recipe.lora_stack_revision;
  const cards = !Array.isArray(held?.cards) ? seedChain(opts, recipe, legacyExtras, options)
    : held.lane === recipeId ? (stale ? resyncLook(held.cards, recipe) : held.cards)
    : switchLane(held.cards, recipeById(held.lane, options), recipe);
  chains[recipe.family] = { lane: recipeId, cards };
  const plan = buildLoraPlan(recipe, cards, options, opts);
  return { ...opts, lora_chains: chains,
           lora_plans: { ...(opts.lora_plans || {}), [recipeId]: plan },
           loras: planMirror(plan, recipe, options) };
}

export function loraPlanFor(opts, options) {
  const id = activeRecipeId(opts, options);
  const recipe = recipeById(id, options);
  const plan = (opts?.lora_plans || {})[id];
  if (!recipe || !plan || plan.recipe_revision !== recipe.lora_stack_revision) return null;
  return plan;
}

// The recipe-card extender's dials are declared server-side per recipe
// (RECIPE_SPECS[..].dials) and ride /api/options exactly like lora_stages, so
// a later recipe gets its own extender by declaring it - no client change.
export function recipeDials(recipeId, options) {
  return recipeById(recipeId, options)?.dials || [];
}

// The composer's dial state is a sparse per-recipe override map, keyed exactly
// like lora_plans: a dial appears only while it deviates from the recipe's own
// number, so dragging back onto it clears the override - there is always a way
// home. Saved styles never carry dials (out of scope, brief 9.14): the composer
// sends them itself and the server applies them over the style's file, the same
// precedence the composer's LoRA stack already has.
export function dialOverrides(opts, options) {
  return ((opts?.dials || {})[activeRecipeId(opts, options)]) || {};
}

// Quick tuning (2026-08-26): the composer's sampler/steps/cfg override for the
// active recipe, sparse exactly like the dials - a key appears only while it
// deviates from what the recipe (or the selected style) already runs at.
// Keyed per recipe, so changing recipe leaves no hidden state behind.
export function tuningOverrides(opts, options) {
  return ((opts?.tuning || {})[activeRecipeId(opts, options)]) || {};
}

// 9.75 - custom tuning follows the family. The overrides are keyed per
// recipe (above), so a model or quality pick that re-routes the execution
// recipe used to strand them under the old id: the card read the new id's
// empty map and looked reset, e.g. after choosing a new MiniMax H3 version.
// When the new recipe's sampler
// seat is the old one's twin - same recipe family, same node class, same
// sampler/scheduler lists, per the /api/options signatures - the map MOVES
// across: one live copy follows the switch, so switching back carries back
// whatever the card shows then. A value the new seat cannot take (a key it
// lacks, a choice it does not list) drops alone; anything else leaves the
// map exactly where it was - cross-family switches still reset, and a saved
// style's base is never written (the style file owns its schedule).
export function carryTuning(prev, next, options) {
  const map = next?.tuning || {};
  const prevId = activeRecipeId(prev, options);
  const nextId = activeRecipeId(next, options);
  if (!prevId || !nextId || prevId === nextId) return map;
  const overrides = map[prevId];
  if (!overrides || !Object.keys(overrides).length) return map;
  if (savedStyleFor(next, options)) return map;
  const prevRecipe = recipeById(prevId, options);
  const nextRecipe = recipeById(nextId, options);
  const from = prevRecipe?.sampler, to = nextRecipe?.sampler;
  if (!from || !to || !prevRecipe?.family ||
      prevRecipe.family !== nextRecipe?.family || from.class !== to.class)
    return map;
  for (const k of ["sampler_name", "scheduler"])
    if (JSON.stringify(from.choices?.[k] || []) !==
        JSON.stringify(to.choices?.[k] || [])) return map;
  const carried = {};
  for (const [k, v] of Object.entries(overrides)) {
    if (!(to.keys || []).includes(k)) continue;
    const listed = (to.choices || {})[k];
    if (listed && listed.length && !listed.includes(v)) continue;
    carried[k] = v;
  }
  const out = { ...map };
  delete out[prevId];
  if (Object.keys(carried).length) out[nextId] = carried;
  else delete out[nextId];
  return out;
}

// What the composer is LOOKING at: the override where one is set, the recipe's
// own value where it is not. The re-roll sends these so it lands on the
// settings on screen rather than the ones the card was born with - the likeness
// dials and the identity Build alike.
export function resolvedDials(opts, options) {
  const id = activeRecipeId(opts, options);
  const overrides = ((opts?.dials || {})[id]) || {};
  const out = {};
  for (const dial of recipeDials(id, options))
    out[dial.key] = overrides[dial.key] ?? dial.default;
  return out;
}
// Prompt enhance is a writer switch, not a render pick, so it lives in its own
// localStorage key rather than opts. Both readers of renderIntent - the
// composer's send and the re-roll - read the same switch.
export const PROMPT_ENHANCE_KEY = "pixal-prompt-enhance";

export function loadPromptEnhance() {
  try {
    const saved = localStorage.getItem(PROMPT_ENHANCE_KEY);
    return saved == null ? true : saved !== "off";
  } catch { return true; }
}

// Keep disabled rows in localStorage/UI, but never transmit them as execution
// candidates. This is also safe during a rolling update: older Pixal servers
// understood version-1 plans but did not know the later `enabled` field.
const executableLoraPlan = (plan) => !plan ? null : ({
  ...plan,
  entries: (plan.entries || []).filter((entry) => entry.enabled !== false)
    .map(({ enabled: _enabled, ...entry }) => entry),
});

// The one render-intent builder, shared by chat and the re-roll (brief 9.42):
// what the composer is LOOKING at, as the opts body the server overlays. Chat
// sends it beside the prompt; a re-roll sends the SAME object, so a character,
// a preset or a style direction refines exactly like a LoRA does. When the
// composer is saying nothing, both callers send no opts at all - the
// stale-bundle contract the server keeps.
export function renderIntent(promptEnhance, o = state.opts) {
  const options = state.options;
  const character = o.character || "";
  const loraPlan = loraPlanFor(o, options);
  // The recipe-card extender's overrides for the active recipe (sparse: only
  // dials moved off the recipe's own number appear here).
  const dialSet = dialOverrides(o, options);
  const tuneSet = tuningOverrides(o, options);
  // A held seed counts as composer intent on its own: with no other pick set,
  // `active` stayed false, no body was built, and the frozen seed never left
  // the browser.
  const frozen = heldSeed ? heldSeed.seed : 0;
  const savedStyle = savedStyleFor(o, options);
  const active = o.style || o.quality || (o.engine !== "auto") || o.model || o.aspect || o.mp ||
                 o.loras.length || o.refs.length || character || loraPlan || !promptEnhance ||
                 o.editSource || o.cinematic || frozen || savedStyle ||
                 Object.keys(dialSet).length || Object.keys(tuneSet).length;
  if (!active) return { summary: null, body: null };
  const bits = [];
  // Leads the line: on an edit turn the rest of the picks are not consulted,
  // so saying so first stops "Realism · 2:3" reading as what just ran.
  if (o.editSource) bits.push("Editing " + o.editSource.split("/").pop());
  // Anime/Fantasy on a Krea 2 model is DIRECTED - it has no graph of its
  // own, it exists only as craft direction the brain writes into the scene.
  // With Prompt enhance off the scene is the user's words verbatim, so the
  // pick never lands; claiming it here made the render look like a bug.
  const styleLands = promptEnhance || !o.style || o.style === "realism" ||
    ((options?.model_meta || {})[o.model] || {}).family !== "krea2";
  // A saved style supersedes style/quality entirely, so it leads the line
  // and they are not mentioned - saying "Realism · Refined" beside a saved
  // style would name two things when only one of them runs.
  if (savedStyle) bits.push(savedStyle.name);
  else if (o.style && styleLands) bits.push(o.style[0].toUpperCase() + o.style.slice(1));
  else if (o.engine !== "auto") bits.push(prettyTemplate(o.engine));
  if (!savedStyle && o.quality === "refined") bits.push("Refined");
  // Cinematic is craft direction the brain writes into the scene, so with
  // Prompt enhance off it never reaches the render - don't claim it here.
  if (o.cinematic && promptEnhance) bits.push("Cinematic");
  if (character) bits.push((options && (options.characters || [])
    .find(c => c.id === character)?.name) || character);
  // The suppression is said out loud: a render that leaves the anchor's
  // accessories behind must not read as an ordinary anchored render.
  if (character && o.accessories === false) bits.push("accessories off");
  if (o.model) bits.push(o.model.split("\\").pop().replace(".safetensors", ""));
  if (o.aspect) bits.push(o.aspect.split(" ")[0] + (o.mp ? "@" + o.mp + "MP" : ""));
  else if (o.mp) bits.push(o.mp + "MP");
  // A moved dial is render-affecting, so the note names it like every other
  // pick - only overrides, never the recipe's own numbers.
  const liveDials = recipeDials(activeRecipeId(o, options), options)
    .filter((d) => dialSet[d.key] !== undefined);
  for (const d of liveDials)
    bits.push(`${d.label.toLowerCase()} ${dialSet[d.key]}`);
  if (Object.keys(tuneSet).length) bits.push("tuned");
  if (o.loras.length) bits.push("+" + o.loras.length + " lora");
  if (o.refs.length) bits.push(o.refs.length + " ref");
  if (frozen) bits.push("seed " + frozen + " locked");
  if (!promptEnhance) bits.push("Prompt enhance off");
  const summary = bits.join(" · ");
  const body = {};
  // `engine` is the normalized execution route; style/quality remain
  // creative intent. Send both during the persisted-options migration so
  // old and new servers queue the same proven graph.
  if (o.engine && o.engine !== "auto") body.engine = o.engine;
  // The style id is all the server needs: it reads the FILE for the model,
  // canvas, LoRA plan and sampler, so a stale mirror in this tab cannot
  // change what renders.
  if (savedStyle) body.saved_style = savedStyle.id;
  // The style frame's {slot} fills (9.77): sparse like the dials - an
  // untouched slot sends nothing and renders as its declared default, and a
  // fill for a slot the style does not declare never leaves this tab.
  const slotFills = {};
  for (const name of Object.keys((savedStyle && savedStyle.slots) || {})) {
    const v = String(((o.style_slots || {})[name]) || "").trim();
    if (v) slotFills[name] = v;
  }
  if (Object.keys(slotFills).length) body.style_slots = slotFills;
  if (o.style && styleLands) body.style = o.style;
  if (o.quality) body.quality = o.quality;
  if (o.cinematic && promptEnhance) body.cinematic = true;
  if (character) body.character = character;
  // 9.83: sparse like the dials - only the OFF rides the wire (an untouched
  // composer submits exactly what it did before accessories existed), and
  // only beside an anchor, the one thing it can mean anything to.
  if (character && o.accessories === false) body.accessories = false;
  if (o.model) body.model = o.model;
  if (o.aspect) body.aspect = o.aspect;
  if (o.mp) body.mp = o.mp;
  // The extender's dials ride as sparse overrides, keyed by builder
  // parameter exactly like the canvas: an untouched dial is absent, so an
  // untouched composer submits precisely what it did before the dials
  // became reachable (the byte-identical-graph rule, brief 9.14).
  for (const d of liveDials) body[d.key] = dialSet[d.key];
  if (Object.keys(tuneSet).length) body.tuning = tuneSet;
  if (o.loras.length) body.loras = o.loras;
  if (loraPlan) body.lora_plan = executableLoraPlan(loraPlan);
  if (o.refs.length) body.refs = o.refs;
  if (o.editSource) body.edit_source = o.editSource;
  // The held seed rides every render, not just the re-roll button.
  if (frozen) body.seed = frozen;
  body.prompt_enhance = promptEnhance;
  return { summary, body };
}

function identityCompatibleSelections(options = state.options) {
  const identity = recipeById("identity_edit", options);
  if (!identity?.available) return null;
  const model = modelSupportsRecipe(state.opts.model, "identity_edit", options)
    ? state.opts.model : "";
  return { model };
}

const listeners = new Set();
const gpuSubs = new Set();       // the VRAM meter's own channel - see case "gpu"
const emit = () => listeners.forEach((fn) => fn());

const cid = () => Math.random().toString(16).slice(2, 10);
const conv = () => state.conversations[CONV];

// Every mutation REPLACES the conversation object - subscribers memo on its
// identity, so an in-place array push would render nothing.
function setMessages(next) {
  state.conversations[CONV] = { ...state.conversations[CONV], messages: next };
  emit();
}

function appendMsg(msg) {
  setMessages([...conv().messages, msg]);
}

function patchJob(jobId, patch) {
  setMessages(conv().messages.map((m) =>
    m.job && m.job.job_id === jobId ? { ...m, job: { ...m.job, ...patch } } : m));
}

// Sampling telemetry BYPASSES the message tree. progress fires every sampler
// step and preview ~8x/s; routing them through setMessages re-rendered the
// whole app 10-30x/s for the entire render - the composer, the LoRA rail,
// every message - which is exactly the stutter (2026-08-11: the UI has an
// 8.3ms frame budget at 120fps, and the GPU has nothing spare to composite
// with mid-render). Instead each live job has its own channel; only the one
// JobCard showing it subscribes, and notifications coalesce to one per frame.
const EMPTY_LIVE = { progress: {}, preview: null };
const live = new Map();          // jobId -> { progress, preview }
const liveSubs = new Map();      // jobId -> Set<fn>
const liveDirty = new Set();
// Jobs the chat must NOT show. A character's photo edit belongs to the modal
// the user is looking at, not to the conversation behind it - and two cards
// animating the same render is overhead nobody asked for. Correlation ids, registered before the request and consumed by
// the job event they come back on.
const silentCids = new Set();
let liveFlush = 0;

function touchLive(jobId, patch) {
  live.set(jobId, { ...(live.get(jobId) || EMPTY_LIVE), ...patch });
  liveDirty.add(jobId);
  if (liveFlush) return;
  liveFlush = requestAnimationFrame(() => {
    liveFlush = 0;
    for (const id of liveDirty) liveSubs.get(id)?.forEach((fn) => fn());
    liveDirty.clear();
  });
}

function dropLive(jobId) {
  live.delete(jobId);
  liveDirty.delete(jobId);
}

export function useJobLive(jobId) {
  const subscribe = useCallback((fn) => {
    if (!jobId) return () => {};
    let subs = liveSubs.get(jobId);
    if (!subs) liveSubs.set(jobId, (subs = new Set()));
    subs.add(fn);
    return () => { subs.delete(fn); if (!subs.size) liveSubs.delete(jobId); };
  }, [jobId]);
  const getSnapshot = useCallback(
    () => (jobId && live.get(jobId)) || EMPTY_LIVE, [jobId]);
  return useSyncExternalStore(subscribe, getSnapshot);
}

const thinkingActivities = new Map();
const activityKey = (owner) => owner.job_id ? `job:${owner.job_id}` : `turn:${owner.cid || ""}`;

function renderThinking() {
  const activities = [...thinkingActivities.values()];
  const current = activities.at(-1);
  if (current) state.inflight.add(CONV);
  else state.inflight.delete(CONV);
  state.thinkingMode[CONV] = current?.note ? "working" : "thinking";
  state.progressMsg[CONV] = current?.note ?? null;
  emit();
}

function setThinking(note, owner = {}) {
  // A direct render may have no brain turn. Hand its optimistic send indicator
  // to the real job, while preserving any actual chat work with the same cid.
  const turnKey = activityKey({ cid: owner.cid });
  if (owner.job_id && thinkingActivities.get(turnKey)?.optimistic)
    thinkingActivities.delete(turnKey);
  const key = activityKey(owner);
  thinkingActivities.delete(key);
  thinkingActivities.set(key, { ...owner, note });
  renderThinking();
}

function clearThinking(owner) {
  if (owner) {
    thinkingActivities.delete(activityKey(owner));
    const turnKey = activityKey({ cid: owner.cid });
    if (owner.job_id && thinkingActivities.get(turnKey)?.optimistic)
      thinkingActivities.delete(turnKey);
  } else thinkingActivities.clear();
  renderThinking();
}

function restoreThinking(snapshot, keepOptimistic = false) {
  const optimistic = keepOptimistic
    ? [...thinkingActivities.values()].filter(activity => activity.optimistic) : [];
  thinkingActivities.clear();
  const activities = snapshot.activities || (snapshot.thinking
    ? [{ note: snapshot.thinking_note }] : []);
  for (const activity of [...optimistic, ...activities]) {
    const turnKey = activityKey({ cid: activity.cid });
    if (activity.job_id && thinkingActivities.get(turnKey)?.optimistic)
      thinkingActivities.delete(turnKey);
    thinkingActivities.set(activityKey(activity), activity);
  }
  renderThinking();
}

function onEvent(d) {
  // Hold lane events until the selected transcript is installed. Its sequence
  // tells us which buffered events it already contains, so neither a late reply
  // nor a slow replay can replace the new chat or duplicate its messages.
  if (chatSwitching && CHAT_EVENTS.has(d.type)) {
    deferredChatEvents.push(d);
    return;
  }
  const inChat = (!d.chat_id || d.chat_id === state.activeChat) &&
    !(d.seq && d.seq <= laneSnapshotSeq);
  switch (d.type) {
    // The poll cursor fell off the back of the server's replay ring, so some
    // events are simply gone. Rebuild from the authoritative lists rather than
    // carry on with a hole the UI cannot see.
    case "resync":
      laneSnapshotSeq = 0;            // the restarted sidecar may have a new sequence
      api.loadHistory();
      api.loadOptions();
      break;
    case "status":
      if (!d.seq) laneSnapshotSeq = 0; // unnumbered status is a new connection snapshot
      if (d.activities_by_chat)
        restoreThinking({ activities: d.activities_by_chat[state.activeChat] || [] }, true);
      // The finish rail read DLSS 5 availability at startup, while ComfyUI was
      // still booting, so a fresh install showed it unavailable until Settings
      // and a refresh. ComfyUI arriving re-reads it.
      if (d.comfy && !state.comfy) api.loadFinish();
      state.comfy = d.comfy;
      emit();
      break;
    case "brain":
      state.brain = { mode: d.mode, model: d.model, device: d.device,
                      vision: !!d.vision, nsfw: !!d.nsfw,
                      // undefined from an older sidecar reads as ready: the
                      // notice must never appear because a field is absent
                      ready: d.ready !== false, why: d.why || "" };
      emit();
      break;
    case "gpu": {
      // Telemetry outside the message tree, like progress: the watcher posts
      // every 3 s for as long as VRAM moves, and routing it through emit()
      // re-rendered the whole app - composer, LoRA rail, every message - on
      // each tick of a render. Only the meter subscribes (useGpu); the first
      // reading still emits, because the header lays out around whether a
      // meter exists at all.
      const first = !state.gpu;
      state.gpu = { name: d.name, used: d.used, total: d.total,
                    ram_used: d.ram_used, ram_total: d.ram_total };
      gpuSubs.forEach((fn) => fn());
      if (first) emit();
      break;
    }
    case "scan":
      if (d.done) {
        state.scan = d.totals ? "catalog · " + d.totals : null;
        api.loadOptions();                    // fresh lists after a rescan
        emit();
        if (d.totals) setTimeout(() => { state.scan = null; emit(); }, 4500);
      } else {
        state.scan = d.text || "scanning…";
        emit();
      }
      break;
    case "chat_updated":
      // List metadata belongs to the named chat, including a background one.
      // Only update known rows: a late event cannot revive a deleted chat.
      if (d.chat?.id) {
        state.chats = state.chats.map((chat) => chat.id === d.chat.id && d.chat.ts >= chat.ts
          ? { ...chat, ...d.chat } : chat).sort((a, b) => b.ts - a.ts);
        emit();
      }
      break;
    case "chats_changed":
      // A chat made or deleted somewhere else - a batch, another device. The
      // list is re-read whole; the selection stays this window's. Held while a
      // switch is in flight so the switch's older list cannot land on top.
      if (chatSwitching) deferredChatEvents.push(d);
      else api.refreshChatList();
      break;
    case "thinking":
      if (inChat) setThinking(d.note, d);
      break;
    case "thinkingdone":
      if (inChat) clearThinking(d);
      break;
    case "text":
      if (inChat && d.text && d.text.trim())
        appendMsg({ id: cid(), role: "assistant", text: d.text, ts: d.ts });
      break;
    case "draft":
      if (!inChat) break;
      state.draftPending = !!d.pending;
      emit();
      break;
    case "job":
      // A job reports its submitted seed; it never changes the current lock.
      // In particular, a late event must not undo a mid-render unlock.
      if (!state.liveJobs.includes(d.job_id)) state.liveJobs = [...state.liveJobs, d.job_id];
      if (!inChat) { silentCids.delete(d.cid); emit(); break; }
      setThinking("queued", d);
      state.draftPending = false;      // the draft fired; the offer is spent
      // A silent job still samples, still calms the UI, still lands in the
      // ledger and still drives the render meter - it just writes no message.
      if (d.cid && silentCids.delete(d.cid)) { emit(); break; }
      appendMsg({
        id: cid(), role: "assistant", ts: d.ts,
        job: { job_id: d.job_id, template: d.template, scene: d.scene,
               seed: d.seed, count: d.count, images: [], progress: {},
               info: null, done: false, error: null, elapsed: null },
      });
      break;
    case "jobinfo": {
      if (!inChat) break;
      // The builder reports the model that was actually inserted into the
      // graph. Preserve its resolved family/profile; filenames are not a safe
      // architecture signal (some Z-Image finetunes contain "Krea2").
      const { type: _type, job_id: jobId, cid: _cid, chat_id: _chat, ...info } = d;
      patchJob(jobId, { info });
      break;
    }
    case "progress": {
      const prev = (live.get(d.job_id) || EMPTY_LIVE).progress;
      if (prev.value !== d.value || prev.max !== d.max || prev.node !== d.node)
        touchLive(d.job_id, { progress: { value: d.value, max: d.max, node: d.node } });
      break;
    }
    case "preview":
      // sampling preview reduced to a luminance grid — the dot-matrix feed
      touchLive(d.job_id, { preview: { cols: d.cols, rows: d.rows, data: d.data, ts: d.ts } });
      break;
    case "image":
      if (!inChat) break;
      setMessages(conv().messages.map((m) =>
        m.job && m.job.job_id === d.job_id
          ? { ...m, job: { ...m.job, images: [...m.job.images,
              { filename: d.filename, subfolder: d.subfolder,
                type: d.img_type || "output", media: d.media || "image",
                ...(d.original ? { original: d.original } : {}),
                ...(d.finish !== undefined ? { finish: d.finish } : {}) }] } }
          : m));
      break;
    case "jobdone":
      dropLive(d.job_id);
      state.liveJobs = state.liveJobs.filter((id) => id !== d.job_id);
      if (inChat) {
        patchJob(d.job_id, { done: true, elapsed: d.elapsed, error: d.error || null });
        clearThinking(d);
      } else emit();
      if ("entry" in d) {
        // The sidecar hands over the ledger row it just wrote (the lite
        // projection /api/history?lite=1 returns): upsert it instead of
        // refetching the whole gallery after every render. null means the
        // job wrote no row (a review, a failed render) - nothing to do.
        if (d.entry) {
          state.history = [d.entry,
                           ...(state.history || []).filter((e) => e.id !== d.entry.id)];
          emit();
        }
      } else {
        api.loadHistory();          // an older sidecar: no row on the event
      }
      break;
    case "ledger":
      // A row written after the job's done event (a picture whose finishers
      // outlived a Stop): same upsert as jobdone's entry.
      if (d.entry) {
        state.history = [d.entry,
                         ...(state.history || []).filter((e) => e.id !== d.entry.id)];
        emit();
      }
      break;
    case "review":
      if (!inChat) break;
      clearThinking(d);
      appendMsg({ id: cid(), role: "review", text: d.text, fix: d.fix || null,
                  parent: d.parent || null, ts: d.ts });
      break;
    case "error": {
      if (d.job_id) {
        dropLive(d.job_id);
        state.liveJobs = state.liveJobs.filter((id) => id !== d.job_id);
      }
      if (!inChat) { emit(); break; }
      const hasJob = d.job_id &&
        conv().messages.some((m) => m.job && m.job.job_id === d.job_id);
      if (hasJob) patchJob(d.job_id, { error: d.message, done: true });
      else appendMsg({ id: cid(), role: "error", text: d.message, ts: d.ts });
      clearThinking(d);
      break;
    }
  }
}

// THE seed lock. One card holds it at a time, and while it is held the dice are
// frozen for EVERYTHING - the next chat render as much as a re-roll - until it
// is clicked off. It was previously a set of card ids consulted only by the
// re-roll endpoint, so locking a card and then typing a new prompt still rolled
// fresh, which is indistinguishable from the lock not working.
//
// The seed VALUE is the lock: every card with that number shows it. The source
// id is retained only for compatibility with existing saved preferences.
// Persisted, because "I got a good render, now let me work on it" outlives a
// page load.
const SEEDLOCK_KEY = "pixal-seed-lock";
let heldSeed = (() => {
  try {
    const raw = JSON.parse(localStorage.getItem(SEEDLOCK_KEY));
    return raw && typeof raw.id === "string" && raw.id
      && Number.isSafeInteger(raw.seed) && raw.seed > 0 ? { id: raw.id, seed: raw.seed } : null;
  } catch { return null; }
})();
const saveSeedLock = () => {
  try {
    if (heldSeed) localStorage.setItem(SEEDLOCK_KEY, JSON.stringify(heldSeed));
    else localStorage.removeItem(SEEDLOCK_KEY);
  } catch { /* full */ }
};

export const api = {
  get finish() { return state.finish; },
  get finishError() { return state.finishError; },
  loadFinish() {
    if (finishLoad) return finishLoad;
    const revision = finishRevision;
    finishLoad = (async () => {
      try {
        const settings = await transport.getSettings();
        if (!settings?.still) throw new Error(settings?.error || "server unreachable");
        // A refresh that began before a successful save cannot undo it.
        state.finish = revision === finishRevision ? settings.still
          : { ...settings.still, ...state.finish };
        state.finishError = null;
        // The tour's done flag rides the same payload (11.8) — the one
        // settings fetch the store already makes, never a second one.
        state.onboarded = !!settings.onboarded;
      } catch (error) {
        state.finishError = error?.message || "server unreachable";
      } finally { finishLoad = null; emit(); }
    })();
    return finishLoad;
  },
  get news() { return state.news; },
  // 11.9c: the running version's what's-new headlines. A sidecar older than
  // 11.8 answers 404, transport resolves that to null, and the card simply
  // never shows.
  loadNews() {
    if (newsLoad) return newsLoad;
    newsLoad = (async () => {
      try { state.news = await transport.news(); } catch { state.news = null; }
      finally { newsLoad = null; }
      emit();
    })();
    return newsLoad;
  },
  // The version the fresh-install seen-mark needs, even when the tour is
  // finished while the boot fetch is still in flight (11.9c review): rides
  // the one load, never starts a second.
  async newsVersion() {
    if (!state.news && newsLoad) await newsLoad;
    return (state.news && state.news.version) || null;
  },
  get addonsEnabled() { return state.addons; },
  // The add-on switch lives on the server (pixal/extensions/__init__.py);
  // until it answers, and whenever it says off, there is no add-on surface.
  async loadAddons() {
    try {
      const r = await transport.extensions();
      state.addons = r?.ok === true && r.enabled === true;
    } catch { state.addons = false; }
    if (!state.addons && state.dock === "productions") state.dock = null;
    emit();
  },
  get onboarded() { return state.onboarded; },
  // The tour's done flag, posted so a second device on this install never
  // sees the tour (11.8's settings key). This device's localStorage already
  // has it, so a lost POST costs nothing the user notices.
  async saveOnboarded() {
    try {
      const r = await transport.saveSettings({ onboarded: true });
      if (r?.ok) { state.onboarded = true; emit(); }
    } catch { /* offline */ }
  },
  // Serialize saves (including presets) so an older response never wins.
  // Numbers reach here only when their local draft commits.
  saveFinish(patch) {
    const save = async () => {
      if (!state.finish || finishLoad) await (finishLoad || this.loadFinish());
      try {
        const result = await transport.saveSettings({ still: patch });
        if (!result?.ok) throw new Error(result?.error || "the finish could not be applied");
        state.finish = { ...state.finish, ...patch };
        finishRevision++;
        state.finishError = null;
        emit();
        return { ok: true };
      } catch (error) {
        state.finishError = error?.message || "server unreachable";
        emit();
        return { ok: false, error: state.finishError };
      }
    };
    finishWrites = finishWrites.then(save, save);
    return finishWrites;
  },
  get state() { return state; },
  get conversations() { return state.conversations; },
  get inflight() { return state.inflight; },
  get progressMsg() { return state.progressMsg; },
  get thinkingMode() { return state.thinkingMode; },
  get comfy() { return state.comfy; },
  get gpu() { return state.gpu; },
  get brain() { return state.brain; },
  get liveJobs() { return state.liveJobs; },
  // The lane reads the store through these getters, never state directly -
  // the draft flag shipped without one and the strip read undefined forever
  // while the server was broadcasting true (2026-09-01, seq 690).
  get draftPending() { return state.draftPending; },
  get scan() { return state.scan; },
  get history() { return state.history; },
  get options() { return state.options; },
  get opts() { return state.opts; },
  get activeRecipeId() { return activeRecipeId(state.opts, state.options); },
  get activeLoraPlan() { return loraPlanFor(state.opts, state.options); },
  get dock() { return state.dock; },
  // Open a dock, or close it when it is already the one open.
  setDock(name, open = true) {
    state.dock = open ? name : state.dock === name ? null : state.dock;
    emit();
  },
  get railOpen() { return state.dock === "history"; },
  get lb() { return state.lb; },

  setOpts(patch) {
    const legacyExtras = state.options ? userExtrasFrom(state.opts, state.options) : [];
    let next = { ...state.opts, ...patch };
    // Picking a model, a style or a quality by hand means you have LEFT the
    // saved style: those re-route the graph, so the label would name a preset
    // the render no longer follows.
    //
    // Editing the LoRA stack does NOT. A preset is a base to work from - you
    // keep it and try LoRAs against it - and the server takes the composer's
    // stack over the style's file precisely so that edit renders. Dropping the
    // label here was also silently reverting the SAMPLER: tuning lives only in
    // the style file and only applies while saved_style is set, so adding a
    // LoRA quietly took Ultra Realism's 5 steps back to Realism's 8 with every
    // visible pill unchanged.
    if (next.saved_style && !("saved_style" in patch) &&
        ["model", "style", "quality"].some((k) => k in patch))
      { next.saved_style = ""; next.style_slots = {}; }
    if (state.options) {
      next = withExecutionRecipe(next, state.options);
      const catalog = state.options.model_meta || {};
      const meta = catalog[next.model];
      if (next.model && Object.keys(catalog).length && !meta?.supported) {
        next = withExecutionRecipe({ ...next, model: "" }, state.options);
      }
      next = withRunnableLane(next, state.options);
      next.tuning = carryTuning(state.opts, next, state.options);
      next = syncActiveLoraPlan(next, state.options, legacyExtras);
    }
    state.opts = next;
    try { localStorage.setItem(OPTS_KEY, JSON.stringify(state.opts)); } catch { /* full */ }
    emit();
  },

  // The active family's chain, as the LoRA rail edits it. Only while it is on
  // the active lane - setOpts moves it there on every change, so a null here
  // means there is no LoRA lane at all (no recipe, or a video/sound mode).
  get activeChain() {
    const recipe = recipeById(activeRecipeId(state.opts, state.options), state.options);
    const held = recipe && (state.opts.lora_chains || {})[recipe.family];
    return held && held.lane === recipe.id && Array.isArray(held.cards) ? held.cards : null;
  },

  // Every rail edit - a strength, a switch, a drag, an add, a remove - is a
  // new chain from lib/chains.js. setOpts projects it into the lane's plan.
  setActiveChain(cards) {
    const recipe = recipeById(activeRecipeId(state.opts, state.options), state.options);
    if (!recipe || !Array.isArray(recipe.lora_stages) || !Array.isArray(cards)) return false;
    this.setOpts({ lora_chains: { ...(state.opts.lora_chains || {}),
                                  [recipe.family]: { lane: recipe.id, cards } } });
    return true;
  },

  resetActiveChain() {
    const recipe = recipeById(activeRecipeId(state.opts, state.options), state.options);
    return !!recipe && this.setActiveChain(defaultChain(recipe));
  },

  // One dial on the recipe-card extender. Shape-checked only - the server owns
  // the range (and the installed choice set, brief 9.15) and degrades a bad
  // value to the recipe constant. A value back on the recipe's own setting
  // DELETES the override instead of storing it: the same way home the core
  // strength boxes have, where a retune that lands on the authored strength
  // serialises exactly as before. A blanked box clears too (the style dialog's
  // "blank follows the recipe" gesture) - Number("") is 0, and 0 is a real
  // likeness value, not "unset".
  setRecipeDial(key, value) {
    const options = state.options;
    const recipeId = activeRecipeId(state.opts, options);
    const spec = recipeDials(recipeId, options).find((d) => d.key === key);
    if (!spec) return false;
    // A choice dial's value is whatever the server keyed its options on: the
    // identity Build is a STRING ("full"/"r128"/"r64"), where the retired
    // bypass variant was an int. Coercing every dial through Number() rejected
    // the Build dial outright - Number("full") is NaN - so every click was
    // silently dropped and the control read as locked.
    // A choice passes only when it names an offered option, by strict
    // equality, exactly as the server's own _recipe_choice_value gates it.
    let n;
    if (spec.kind === "choice") {
      const cleared = value === null || value === undefined || value === "";
      if (!cleared && !(spec.choices || []).some((c) => c.value === value))
        return false;
      n = cleared ? null : value;
    } else {
      const raw = value === null || value === undefined ? "" : String(value).trim();
      n = raw === "" ? null : Number(raw);
      if (raw !== "" && !Number.isFinite(n)) return false;
    }
    const map = { ...(state.opts.dials || {}) };
    const current = { ...(map[recipeId] || {}) };
    if (n === null || n === spec.default) delete current[key];
    else current[key] = n;
    if (Object.keys(current).length) map[recipeId] = current;
    else delete map[recipeId];
    this.setOpts({ dials: map });
    return true;
  },

  // Quick tuning: null (or the home value, which the card sends as null)
  // clears the key; an empty map for the recipe is removed outright.
  setTuning(key, value) {
    const recipeId = activeRecipeId(state.opts, state.options);
    const map = { ...(state.opts.tuning || {}) };
    const current = { ...(map[recipeId] || {}) };
    if (value === null || value === undefined || value === "") delete current[key];
    else current[key] = value;
    if (Object.keys(current).length) map[recipeId] = current;
    else delete map[recipeId];
    this.setOpts({ tuning: map });
  },

  get savedStyle() { return savedStyleFor(state.opts, state.options); },

  // Selecting a saved style MIRRORS the file into ordinary opts - model,
  // canvas, LoRA plan - so every pill and the LoRA rail state what will run
  // without any of them learning about styles. The server still reads the file
  // at render time; this is display, and display is allowed to be a copy.
  selectSavedStyle(id) {
    if (!id) { this.setOpts({ saved_style: "", style_slots: {} }); return true; }
    const patch = savedStylePatch(id, state.opts, state.options);
    if (!patch) return false;
    this.setOpts(patch);
    return true;
  },

  // Snapshot of what the composer is set to right now, as a style record the
  // editor can open pre-filled. This is the "save what I am looking at" path -
  // the one that makes authoring a style cost nothing.
  styleDraftFromComposer() {
    // The base is the recipe actually running - never a stand-in. (The old
    // bases[0] fallback quietly rewrote an Identity Edit draft into "Anime",
    // which was a reported bug.) If the composer state is
    // somehow unset, the most recent render's recipe is the honest fallback:
    // it is the look the user is looking at.
    const recipeId = activeRecipeId(state.opts, state.options);
    const plan = loraPlanFor(state.opts, state.options);
    const lastRendered = (state.history || []).find((e) => e && e.template);
    // loraPlanFor also returns null when the stored stack's revision predates
    // the recipe's current one. That must be SAID, not silently swapped for
    // the default chain - the flag lets the form name what happened.
    const stackDropped = !plan && !!((state.opts.lora_plans || {})[recipeId]);
    // With a style selected, the schedule and prompt frame on screen are the
    // style file's plus any quick-tuning override on top. Snapshotting only
    // the overrides saved a copy that silently lost the style's own sampler,
    // negative, prompt clauses and slots.
    const saved = savedStyleFor(state.opts, state.options);
    const own = saved && saved.base === recipeId ? saved : null;
    const frame = {};
    for (const key of ["negative", "prompt_prefix", "prompt_tail", "slots"])
      if (own?.[key]) frame[key] = own[key];
    return {
      schema_version: 1,
      name: "",
      base: recipeId || (lastRendered || {}).template || "realism",
      model: state.opts.model || "",
      ...(state.opts.aspect ? { aspect: state.opts.aspect } : {}),
      ...(state.opts.mp ? { mp: state.opts.mp } : {}),
      ...(plan ? { lora_plan: plan } : {}),
      ...(stackDropped ? { lora_stack_dropped: true } : {}),
      ...frame,
      // A quick-tuning override graduates into the style: "save what I am
      // looking at" includes the schedule on screen.
      tuning: { ...(own?.tuning || {}), ...tuningOverrides(state.opts, state.options) },
    };
  },

  // The whole setup on screen as a preset draft: the style draft above plus
  // the finish chain (global Settings, passed in by the caller that loaded
  // it) and the character in the composer.
  presetDraft(finish) {
    return {
      ...this.styleDraftFromComposer(),
      ...(finish ? { finish } : {}),
      ...(state.opts.character ? { character: state.opts.character } : {}),
    };
  },

  get latestStill() {
    return latestStill(conv().messages, state.history);
  },

  // Apply puts everything a preset carries back on screen. A preset without
  // a finish or a character leaves yours as it is. The finish is global, so
  // it goes through Settings like any other finish change.
  async applyPreset(id) {
    const preset = ((state.options || {}).saved_styles || []).find((s) => s.id === id);
    if (!preset?.available) return { ok: false, error: (preset?.missing || []).join("; ") || "not found" };
    // One patch, one render: the preset's character and its style land
    // together, so no intermediate state (character set, old style still on)
    // is ever normalized, synced or shown.
    const opts = preset.character ? { ...state.opts, character: preset.character } : state.opts;
    const patch = savedStylePatch(id, opts, state.options);
    if (!patch) return { ok: false, error: "not found" };
    this.setOpts(preset.character ? { character: preset.character, ...patch } : patch);
    if (preset.finish) {
      try {
        const r = await this.saveFinish(preset.finish);
        if (!r?.ok) return { ok: false, error: r?.error || "the finish could not be applied" };
      } catch (e) {
        return { ok: false, error: e?.message || "server unreachable" };
      }
    }
    return { ok: true };
  },

  async saveStyle(style) {
    try {
      const r = await transport.saveStyle(style);
      if (!r?.ok) return { ok: false, error: r?.error || "the style could not be saved" };
      // The star flips from the save's own answer. Waiting on a full options
      // reload first (about a second of server work plus a whole-composer
      // render) is what read as "the app freezes". The
      // roster still refreshes behind; loadOptions' sequencing keeps a late
      // answer from clobbering a newer one.
      //
      // The answer is the FILE; /api/options adds what every reader leans on
      // (available, missing, base_label, family). Painting the bare file gave
      // the Presets row a style with no `missing`, its .join threw on render
      // and the whole app went blank. styles_post refuses
      // a style its model cannot run, so it paints runnable until the reload
      // below brings the server's own verdict.
      if (r.style && state.options) {
        const rest = (state.options.saved_styles || []).filter((s) => s.id !== r.id);
        const recipe = recipeById(r.style.base);
        const painted = { base_label: recipe?.label || r.style.base, family: recipe?.family,
                          ...r.style, available: true, missing: [] };
        state.options = { ...state.options, saved_styles: [...rest, painted] };
      }
      this.loadOptions();
      return { ok: true, id: r.id };
    } catch (e) {
      return { ok: false, error: e?.message || "server unreachable" };
    }
  },

  // A LoRA's name, as Pixal shows it everywhere. Painted at once from the
  // catalog already in hand - a rename that waits on a full options reload
  // reads as a freeze - then the server's catalog follows behind.
  async renameLora(name, title) {
    const text = String(title || "").trim();
    if (state.options?.loras) {
      const renamed = (lora) => {
        if (lora.name !== name) return lora;
        const { renamed: _was, original_title: original, ...rest } = lora;
        const own = lora.renamed ? (original || null) : lora.title;
        return text ? { ...rest, title: text, renamed: true, original_title: own || "" }
                    : { ...rest, title: own };
      };
      state.options = { ...state.options, loras: state.options.loras.map(renamed) };
      emit();
    }
    try {
      const r = await transport.renameLora(name, text);
      this.loadOptions();
      return r?.ok ? { ok: true, title: r.title }
                   : { ok: false, error: r?.error || "the name could not be saved" };
    } catch (e) {
      this.loadOptions();
      return { ok: false, error: e?.message || "server unreachable" };
    }
  },

  async deleteStyle(id) {
    try {
      const r = await transport.deleteStyle(id);
      if (!r?.ok) return { ok: false, error: r?.error || "the style could not be deleted" };
      if (state.opts.saved_style === id) this.setOpts({ saved_style: "" });
      await this.loadOptions();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e?.message || "server unreachable" };
    }
  },

  clearIdentitySources() {
    this.setOpts({
      character: "",
      refs: (state.opts.refs || []).filter((ref) => ref.kind !== "identity"),
      engine: state.opts.engine === "identity_edit" ? "auto" : state.opts.engine,
    });
  },

  // One authority for character state. A referenced anchor is an Identity Edit
  // choice, not merely extra caption text: it switches the recipe, removes a
  // stale manual face reference, and heals model/LoRA picks to that graph.
  // Returns false when the requested anchor cannot safely run Identity Edit.
  selectCharacter(id) {
    const refs = state.opts.refs || [];
    if (!id) {
      this.setOpts({
        character: "",
        engine: state.opts.engine === "identity_edit" && !hasIdentityRef()
          ? "auto" : state.opts.engine,
      });
      return true;
    }

    const options = state.options;
    const character = ((options && options.characters) || []).find((c) => c.id === id);
    // 9.67, taught to selection (9.97): a picked MiniMax H3 build is itself
    // an identity carrier - the anchor's photo rides H3's own reference
    // input, never identity_edit. The pick survives the anchor and the
    // identity_edit availability gate does not apply; every other model
    // keeps the heal.
    const h3Meta = ((options && options.model_meta) || {})[state.opts.model];
    const compatible = h3Meta?.family === "minimax_h3"
      ? { model: state.opts.model }
      : identityCompatibleSelections(options);
    if (!character?.has_ref || !compatible) return false;

    // A selected saved style survives the character when its model can carry
    // the identity patch. Naming saved_style in the patch is what keeps the
    // model-change heal from clearing it; the style's model wins the spread.
    const style = savedStyleFor(state.opts, options);
    const styleOk = style &&
      modelSupportsRecipe(style.model, "identity_edit", options);
    this.setOpts({
      character: id,
      ...compatible,
      ...(styleOk ? { saved_style: state.opts.saved_style,
                      model: style.model } : {}),
      refs: refs.filter((r) => r.kind !== "identity"),
    });
    return true;
  },

  // The other valid Identity Edit source mode: one manually selected image,
  // with no character canon. It uses the same compatibility healing as an
  // anchor, and removal cannot strand Identity Edit without a source.
  selectIdentityReference(file) {
    if (!file) {
      const refs = (state.opts.refs || []).filter((r) => r.kind !== "identity");
      this.setOpts({
        refs,
        engine: !state.opts.character && state.opts.engine === "identity_edit"
          ? "auto" : state.opts.engine,
      });
      return true;
    }
    const compatible = identityCompatibleSelections();
    if (!compatible) return false;
    if (state.opts.character) this.selectCharacter("");
    this.setOpts({
      character: "",
      engine: "identity_edit",
      ...compatible,
      refs: [...(state.opts.refs || []).filter((r) => r.kind !== "identity"),
             { kind: "identity", file }],
    });
    return true;
  },

  addReference(kind, file) {
    if (!file) return false;
    if (kind === "identity") return this.selectIdentityReference(file);
    if (!["style", "clothing", "object"].includes(kind)) return false;
    const refs = state.opts.refs || [];
    if (!refs.some((ref) => ref.kind === kind && ref.file === file))
      this.setOpts({ refs: [...refs, { kind, file }] });
    return true;
  },

  removeReference(kind, file) {
    if (kind === "identity") return this.selectIdentityReference("");
    const refs = (state.opts.refs || [])
      .filter((ref) => !(ref.kind === kind && ref.file === file));
    this.setOpts({ refs });
    return true;
  },
  // History, settings and chats share the dock lane — opening one closes the others.
  setRailOpen(v) { this.setDock("history", v); },
  setChatsOpen(v) { this.setDock("chats", v); },
  get chatsOpen() { return state.dock === "chats"; },
  setPresetsOpen(v) { this.setDock("presets", v); },
  get presetsOpen() { return state.dock === "presets"; },
  setProductionsOpen(v) { if (state.addons || !v) this.setDock("productions", v); },
  get productionsOpen() { return state.dock === "productions"; },
  get chats() { return state.chats; },
  get activeChat() { return state.activeChat; },

  async loadChats() {
    const sequence = chatSequence;
    try {
      const r = await (await fetch("/api/chats")).json();
      if (sequence !== chatSequence) return;
      state.chats = r.chats || []; state.activeChat = r.active;
      transport.setChatContext(r.active);
      emit();
    } catch { /* server down */ }
  },

  // The list alone. loadChats also adopts the server's active chat, which is
  // right at boot and wrong mid-session: another device's New moves that.
  async refreshChatList() {
    const sequence = chatSequence;
    try {
      const r = await (await fetch("/api/chats")).json();
      if (sequence !== chatSequence) return;
      state.chats = r.chats || [];
      emit();
    } catch { /* server down */ }
  },

  // new / select / delete — the server owns the active chat; after any change
  // the lane re-seeds from the newly active chat's transcript.
  chatAction(action, id) {
    const run = async () => {
      chatSwitching = true;
      chatSequence++;
      laneLoadSequence++;              // invalidate a previous chat's slow replay
      state.draftPending = false;
      clearThinking();
      try {
        const response = await fetch("/api/chats", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, id }),
        });
        if (!response.ok) throw new Error(`chats ${response.status}`);
        const r = await response.json();
        state.chats = r.chats || []; state.activeChat = r.active;
        transport.setChatContext(r.active);
        laneSnapshotSeq = 0;
        setMessages([]);
        await this.loadLane();
      } catch { /* keep the last confirmed selection */ }
      finally {
        chatSwitching = false;
        const events = deferredChatEvents;
        deferredChatEvents = [];
        events.forEach(onEvent);
        emit();
      }
    };
    // Selection writes reach the server in click order, including rapid clicks.
    const pending = chatActionQueue.then(run);
    chatActionQueue = pending.catch(() => {});
    return pending;
  },
  setLb(v) { state.lb = v; emit(); },

  addLocalNotice(text) {
    appendMsg({ id: cid(), role: "assistant", text, ts: Date.now() / 1000 });
  },
  addConversation(id, c) { state.conversations[id] = c; emit(); },
  removeConversation(id) { delete state.conversations[id]; emit(); },

  async sendChatMessage(convId, text, opts) {
    await chatActionQueue;
    const origin = state.activeChat;
    const t = (text || "").trim();
    if (!t) return;
    // Optimistic: the buttons leave the moment either is pressed (or the
    // user types their own turn); the server re-broadcasts the real state
    // at turn end, so a still-pending draft brings them back honestly.
    state.draftPending = false;
    appendMsg({ id: cid(), role: "user", text: t, ts: Date.now() / 1000 });
    if (opts) appendMsg({ id: cid(), role: "optsnote",
                          text: opts.summary || String(opts), ts: Date.now() / 1000 });
    const requestCid = cid();
    setThinking(null, { cid: requestCid, optimistic: true });
    // An armed edit source turns this message into the edit instruction itself:
    // straight to Qwen Image Edit, the user's words verbatim, no brain in
    // between (it is trained on direct commands). One-shot, so the message after
    // it is an ordinary chat turn again.
    const editSource = opts?.body?.edit_source;
    try {
      const r = editSource
        ? await transport.edit(null, requestCid, t, editSource)
        : await transport.chat(t, requestCid, opts ? opts.body : undefined);
      if (editSource) this.setOpts({ editSource: "" });
      if (!r.ok) {
        if (state.activeChat !== origin) return;
        appendMsg({ id: cid(), role: "error", text: r.error || "send failed", ts: Date.now() / 1000 });
        clearThinking({ cid: requestCid });
      }
    } catch (e) {
      if (state.activeChat !== origin) return;
      appendMsg({ id: cid(), role: "error", text: "server unreachable: " + e.message, ts: Date.now() / 1000 });
      clearThinking({ cid: requestCid });
    }
  },

  async stopGeneration() {
    clearThinking();
    try { await transport.stop(null); } catch { /* server down */ }
  },

  // Locking affects future requests. A submitted job owns its seed permanently.
  seedLocked(seed) { return !!heldSeed && heldSeed.seed === seed; },
  get heldSeed() { return heldSeed ? heldSeed.seed : 0; },
  toggleSeedLock(id, seed) {
    if (!id) return;
    heldSeed = (heldSeed && heldSeed.seed === seed) || !Number.isSafeInteger(seed) || !(seed > 0)
      ? null : { id, seed };
    saveSeedLock();
    emit();               // the composer's frozen-seed chip lives on this
  },
  clearSeedLock() {
    if (!heldSeed) return;
    heldSeed = null;
    saveSeedLock();
    emit();
  },

  // The composer is the truth: a re-roll carries the stack the user is looking
  // at right now. `opts` is the SAME body chat sends (renderIntent), so a
  // character, a preset or a style direction refines exactly like a LoRA does;
  // the legacy fields stay for a server that predates the overlay. Only the
  // ACTIVE recipe's plan is sent - the lora_plans map also holds every recipe
  // that was ever active, and only the active one is kept in sync, so shipping
  // the whole map let a card from another recipe be re-rolled against a stale
  // plan the user was not looking at. The server takes what it is sent only if
  // it fits the card's own graph, so a mismatch falls through to the card's
  // stored plan instead.
  async reroll(jobId) {
    const origin = state.activeChat;
    const c = cid();
    // Snapshot the seed at submission; later lock changes affect future work.
    const frozen = heldSeed ? heldSeed.seed : 0;
    try {
      const rid = activeRecipeId(state.opts, state.options);
      const plan = rid && (state.opts.lora_plans || {})[rid];
      // The recipe dials ride resolved - the override, or the recipe's own
      // number - so the re-roll lands on the likeness the composer SHOWS. An
      // untouched dial reads "follows the recipe" on screen; keeping the card's
      // stored value instead would silently roll a likeness nobody is looking
      // at. A recipe declaring no dials sends none, and the stored ones win.
      const { body: intent } = renderIntent(loadPromptEnhance());
      const result = await transport.reroll(jobId, c, frozen,
                             plan ? { [rid]: plan } : {}, state.opts.model || "",
                             state.opts.aspect || "", state.opts.mp || 0,
                             resolvedDials(state.opts, state.options),
                             intent || undefined);
      // A refused re-roll belongs to the conversation that requested it.
      if (!result?.ok) {
        if (state.activeChat === origin) appendMsg({ id: cid(), role: "error",
                    text: result?.error || "the re-roll could not be started",
                    ts: Date.now() / 1000 });
      }
    } catch { /* server down */ }
  },

  async generateVideo(body, text, summary) {
    await chatActionQueue;
    const origin = state.activeChat;
    const requestCid = cid();
    appendMsg({ id: cid(), role: "user", text: text || "Animate this frame", ts: Date.now() / 1000 });
    appendMsg({ id: cid(), role: "optsnote", text: summary, ts: Date.now() / 1000 });
    setThinking(null, { cid: requestCid, optimistic: true });
    try {
      const result = await transport.generateVideo({ ...body, cid: requestCid });
      if (!result?.ok) throw new Error(result?.error || "The video could not be started.");
      return result;
    } catch (e) {
      if (state.activeChat === origin) {
        appendMsg({ id: cid(), role: "error", text: e.message, ts: Date.now() / 1000 });
        clearThinking({ cid: requestCid });
      }
      return { ok: false, error: e.message };
    }
  },

  async generateAudio(body, text, summary) {
    await chatActionQueue;
    const origin = state.activeChat;
    const requestCid = cid();
    appendMsg({ id: cid(), role: "user", text: text || "Create this sound", ts: Date.now() / 1000 });
    appendMsg({ id: cid(), role: "optsnote", text: summary, ts: Date.now() / 1000 });
    setThinking(null, { cid: requestCid, optimistic: true });
    try {
      const result = await transport.generateAudio({ ...body, cid: requestCid });
      if (!result?.ok) throw new Error(result?.error || "The sound could not be started.");
      return result;
    } catch (e) {
      if (state.activeChat === origin) {
        appendMsg({ id: cid(), role: "error", text: e.message, ts: Date.now() / 1000 });
        clearThinking({ cid: requestCid });
      }
      return { ok: false, error: e.message };
    }
  },

  async animate(entryId, hint, seconds, engine, model, loraPlan, fps, shots, script,
                speed, lastId, sparse, upscale, resolution) {
    const origin = state.activeChat;
    try {
      const result = await transport.animate(
        entryId, cid(), hint, seconds, engine, model, loraPlan, fps, shots, script,
        speed, lastId, sparse, upscale, resolution);
      if (!result?.ok && state.activeChat === origin)
        appendMsg({ id: cid(), role: "error",
                    text: result?.error || "animation could not be started",
                    ts: Date.now() / 1000 });
    } catch (e) {
      if (state.activeChat === origin) appendMsg({ id: cid(), role: "error", text: "server unreachable: " + e.message,
                  ts: Date.now() / 1000 });
    }
  },

  async review(entryId) {
    const origin = state.activeChat;
    try {
      const result = await transport.review(entryId, cid());
      // The server refuses with {ok:false} when the ledger entry is already
      // gone - surface it like every sibling does, not a click into silence.
      if (!result?.ok && state.activeChat === origin)
        appendMsg({ id: cid(), role: "error",
                    text: result?.error || "the review could not be started",
                    ts: Date.now() / 1000 });
    } catch { /* server down */ }
  },

  async upscale(entryId, model) {
    const origin = state.activeChat;
    try {
      const result = await transport.upscale(entryId, cid(), model);
      if (!result?.ok && state.activeChat === origin)
        appendMsg({ id: cid(), role: "error",
                    text: result?.error || "the upscale could not be started",
                    ts: Date.now() / 1000 });
    } catch (e) {
      if (state.activeChat === origin) appendMsg({ id: cid(), role: "error", text: "server unreachable: " + e.message,
                  ts: Date.now() / 1000 });
    }
  },
  async finishImage(entryId) {
    const origin = state.activeChat;
    try {
      const result = await transport.finish(entryId, cid());
      // The all-off refusal names no remedy; point at where the effects live.
      if (!result?.ok && state.activeChat === origin)
        appendMsg({ id: cid(), role: "error",
                    text: result?.error === "Turn on a finish effect first"
                      ? "Turn on a finish effect in the Render tab first."
                      : result?.error || "the finish could not be started",
                    ts: Date.now() / 1000 });
    } catch (e) {
      if (state.activeChat === origin) appendMsg({ id: cid(), role: "error", text: "server unreachable: " + e.message,
                  ts: Date.now() / 1000 });
    }
  },

  async edit(entryId, instruction, extra = {}) {
    const origin = state.activeChat;
    try {
      // A crop is cut client-side and uploaded like an attached photo; the
      // upload name then replaces the ledger id as the edit source, and any
      // painted mask (already cut to the same crop) rides along.
      let input = null, id = entryId;
      if (extra.cropBlob) {
        const file = new File([extra.cropBlob], "pixal_crop.png",
                             { type: "image/png" });
        input = (await transport.upload(file)).name;
        id = null;
      }
      const result = await transport.edit(id, cid(), instruction, input,
                                          extra.mask || null,
                                          extra.reference || null,
                                          extra.anchor || null, origin,
                                          extra.extend || null);
      if (!result?.ok && state.activeChat === origin)
        appendMsg({ id: cid(), role: "error",
                    text: result?.error || "the edit could not be started",
                    ts: Date.now() / 1000 });
    } catch (e) {
      if (state.activeChat === origin) appendMsg({ id: cid(), role: "error", text: "server unreachable: " + e.message,
                  ts: Date.now() / 1000 });
    }
  },

  // Same lanes as edit(), sourced from an image already in ComfyUI/input
  // (the character form edits its reference this way). A crop replaces the
  // source the same way it does for a ledger entry.
  async editInput(inputName, instruction, extra = {}) {
    const origin = state.activeChat;
    const correlate = cid();
    try {
      let input = inputName;
      if (extra.cropBlob) {
        const file = new File([extra.cropBlob], "pixal_crop.png",
                             { type: "image/png" });
        input = (await transport.upload(file)).name;
      }
      // The character form is this path's only caller, and its edit shows its
      // progress on the portrait itself - so the job is silent in the lane.
      silentCids.add(correlate);
      const result = await transport.edit(null, correlate, instruction, input,
                                          extra.mask || null,
                                          extra.reference || null,
                                          extra.anchor || null, origin);
      if (!result?.ok) {
        silentCids.delete(correlate);
        if (state.activeChat === origin) appendMsg({ id: cid(), role: "error",
                    text: result?.error || "the edit could not be started",
                    ts: Date.now() / 1000 });
      }
      return !!result?.ok;
    } catch (e) {
      silentCids.delete(correlate);
      if (state.activeChat === origin) appendMsg({ id: cid(), role: "error", text: "server unreachable: " + e.message,
                  ts: Date.now() / 1000 });
      return false;
    }
  },

  async deleteEntry(entryId) {
    state.history = state.history.filter((e) => e.id !== entryId);   // optimistic
    emit();
    try { await transport.histDelete(entryId); } catch { /* server down */ }
    this.loadHistory();
  },

  async deleteCharacter(characterId) {
    try {
      await transport.deleteCharacter(characterId);
      if (state.options) {
        state.options = {
          ...state.options,
          characters: (state.options.characters || [])
            .filter((c) => c.id !== characterId),
        };
      }
      if (state.opts.character === characterId) this.selectCharacter("");
      else emit();
      // Keep the optimistic roster removal if refresh is temporarily offline;
      // otherwise reconcile against the server's canonical character list.
      await this.loadOptions();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e?.message || "could not delete the character anchor" };
    }
  },

  setSettingsOpen(v) { this.setDock("settings", v); },
  get settingsOpen() { return state.dock === "settings"; },
  // Open Settings on a given tab ("brain" is the Chat tab). SettingsMenu
  // consumes the request and clears it, so a later manual open keeps the
  // remembered tab.
  openSettings(tab, target) {
    state.settingsTab = tab || null;
    state.settingsTarget = target || null;
    this.setSettingsOpen(true);
  },
  get settingsTarget() { return state.settingsTarget; },
  clearSettingsTarget() { state.settingsTarget = null; },
  get settingsTab() { return state.settingsTab; },
  clearSettingsTab() { state.settingsTab = null; },
  // "Make your first image" closes the tour with its ask already in the
  // composer - a request (like openSettings), not a write, so it lands
  // whether the composer mounted before the tour closed or a beat after.
  // It never submits; the person presses Go.
  prefillComposer(text) { state.composerPrefill = text || null; emit(); },
  get composerPrefill() { return state.composerPrefill; },
  clearComposerPrefill() { state.composerPrefill = null; },
  // Settings → "Show the tour" replays a finished tour from step 1.
  // Onboarding consumes the request and clears it.
  showTour() { state.tourRequested = true; emit(); },
  get tourRequested() { return state.tourRequested; },
  clearTourRequest() { state.tourRequested = false; },

  get themePref() { return state.themePref; },
  setTheme(v) {
    state.themePref = v;
    try { localStorage.setItem("pixal-theme", v); } catch { /* full */ }
    emit();
  },
  get animateReturn() { return state.animateReturn; },
  setAnimateReturn(v) {
    state.animateReturn = !!v;
    try { localStorage.setItem(ANIMATE_RETURN_KEY, v ? "on" : "off"); } catch { /* full */ }
    emit();
  },
  bump() { emit(); },            // re-render hook (OS theme change in system mode)

  async loadHistory() {
    try { state.history = await transport.history(); emit(); } catch { /* keep stale */ }
  },

  loadOptions({ strict = false } = {}) {
    const sequence = ++optionsRefreshSequence;
    const run = async () => {
      try {
        const options = await transport.options();
        // A response begun before a crop/save must never restore the old roster.
        // Older callers wait for the newer result too, including save's callback.
        while (latestOptionsRefresh !== pending) {
          const newer = latestOptionsRefresh;
          try { return await newer; }
          catch (error) {
            if (newer !== latestOptionsRefresh) continue;
            if (sequence < appliedOptionsSequence) throw error;
            break; // A failed newer request must not discard this good save refresh.
          }
        }
        state.options = options;
        appliedOptionsSequence = sequence;
        try { localStorage.setItem(OPTIONS_KEY, JSON.stringify(state.options)); } catch { /* full */ }
        // Remember what localStorage asked for before general reconciliation can
        // erase an anchor that is no longer in the server roster. A saved manual
        // face must never silently take over from that formerly-authoritative
        // character.
        const requestedCharacter = state.opts.character;
        const legacyExtras = userExtrasFrom(state.opts, state.options);
        reconcileOpts(state.options);
        state.opts = syncActiveLoraPlan(state.opts, state.options, legacyExtras);
        try { localStorage.setItem(OPTS_KEY, JSON.stringify(state.opts)); } catch { /* full */ }
        if (requestedCharacter) {
          // Rehydrate old localStorage through the same path as a fresh pick.
          if (!this.selectCharacter(requestedCharacter)) {
            const refs = (state.opts.refs || []).filter((r) => r.kind !== "identity");
            this.setOpts({
              character: "",
              refs,
              engine: state.opts.engine === "identity_edit" ? "auto" : state.opts.engine,
            });
          }
        } else if (hasIdentityRef()) {
          // Older saved settings may contain a face reference while still saying
          // Auto (or another recipe). Reapply it through the canonical action so
          // the visible recipe and compatibility cleanup match what will queue.
          const identity = (state.opts.refs || [])
            .find((r) => r.kind === "identity" && r.file);
          const inputExists = (state.options.inputs || []).includes(identity.file);
          if (!inputExists || !this.selectIdentityReference(identity.file)) {
            this.selectIdentityReference("");
          }
        } else if (state.opts.engine === "identity_edit" && !hasIdentityRef()) {
          // A stale Identity Edit choice with no source would be doomed on send.
          this.setOpts({ engine: "auto" });
        } else {
          emit();
        }
        return state.options;
      } catch (error) {
        if (latestOptionsRefresh !== pending) return latestOptionsRefresh;
        throw error;
      }
    };
    const pending = run();
    latestOptionsRefresh = pending;
    // Background refresh keeps the last usable catalog. An explicit save needs
    // to know if its refresh failed before reporting completion.
    return strict ? pending : pending.catch(() => undefined);
  },

  async rescan() {
    try { await fetch("/api/settings/rescan", { method: "POST" }); } catch { /* down */ }
  },

  // ── 11.9a: catalog lanes, behind the tour's Get buttons ─────────────────
  get lanes() { return state.lanes; },
  get laneError() { return state.laneError; },

  // The last GET /api/lanes answer. A 404 or a not-ok body (a sidecar older
  // than the 11.6 routes) leaves the slice empty: the tour draws its rows
  // with no Get, exactly as before. While a lane downloads this re-asks at
  // the model-asset poll interval until the run settles.
  async loadLanes() {
    let answer;
    try { answer = await transport.lanes(); } catch { return state.lanes; }
    if (!answer || answer.ok === false || !Array.isArray(answer.lanes)) return state.lanes;
    state.lanes = answer;
    this._afterLaneDownload(answer.download || {});
    emit();
    return state.lanes;
  },

  _afterLaneDownload(download) {
    const key = download.lane || "";
    if (download.status === "done" && key && laneHandledDone !== key) {
      // The catalog, not this slice, says the lane is now installed: every
      // readiness row re-derives off the fresh options. Handled once - a
      // re-opened tour must not re-trigger the refresh forever.
      laneHandledDone = key;
      this.loadOptions();
    }
    if (download.status === "downloading" && !lanePollTimer)
      lanePollTimer = setTimeout(() => { lanePollTimer = 0; return this.loadLanes(); },
                                 LANE_POLL_MS);
  },

  async getLane(id) {
    const list = (state.lanes && state.lanes.lanes) || [];
    state.lanes = { lanes: list, download: { lane: id, status: "starting" } };
    state.laneError = null;
    emit();
    let answer;
    try { answer = await transport.laneDownload(id); }
    catch (error) { answer = { ok: false, error: error?.message || "server unreachable" }; }
    if (!answer || answer.ok === false) {
      // A refusal (409: one download at a time, or low disk) names no lane
      // in its body - the row that asked keeps the sentence.
      state.lanes = { lanes: list, download: {} };
      state.laneError = { lane: id,
        message: (answer && answer.error) || "Could not start the download." };
      emit();
      return state.laneError;
    }
    state.lanes = { lanes: list, download: answer };
    this._afterLaneDownload(answer);
    emit();
    return answer;
  },

  async cancelLane() {
    let answer;
    try { answer = await transport.laneCancel(); } catch { answer = null; }
    if (lanePollTimer) { clearTimeout(lanePollTimer); lanePollTimer = 0; }
    const list = (state.lanes && state.lanes.lanes) || [];
    state.lanes = { lanes: list,
      download: answer && answer.ok !== false
        // The task observes the cancel a beat after the response; the row
        // must not sit on a stale "downloading" it can no longer watch.
        ? { ...answer, status: answer.status === "downloading" ? "cancelled" : answer.status }
        : {} };
    emit();
    return answer;
  },

  // Replay the server-side lane transcript so a refresh resumes the chat
  // instead of losing it. Runs once at boot, before live events land.
  async loadLane() {
    const sequence = ++laneLoadSequence;
    const origin = state.activeChat;
    try {
      const snapshot = await transport.lane();
      if (sequence !== laneLoadSequence || (origin && state.activeChat !== origin)) return;
      if (snapshot.chat_id && state.activeChat && snapshot.chat_id !== state.activeChat) return;
      const entries = snapshot.lane;
      // the lobby greeting may have landed first — replay replaces it, but a
      // lane that already holds real messages is never clobbered
      if (conv().messages.some((m) => m.id !== "greet")) return;
      if (snapshot.chat_id) state.activeChat = snapshot.chat_id;
      transport.setChatContext(state.activeChat);
      laneSnapshotSeq = snapshot.seq || 0;
      state.draftPending = !!snapshot.draft_pending;
      restoreThinking(snapshot);
      setMessages(entries.map((e) => {
        if (e.role === "job")
          return { id: cid(), role: "assistant", ts: e.ts,
                   job: { ...e.job, progress: {}, preview: null } };
        if (e.role === "review")
          return { id: cid(), role: "review", text: e.text,
                   fix: e.fix || null, parent: e.parent || null, ts: e.ts };
        return { id: cid(), role: e.role, text: e.text, ts: e.ts };
      }));
    } catch { /* server down - lane stays empty */ }
  },

  init() {
    transport.subscribe(onEvent);
    this.loadLane().finally(() => transport.connect());
    this.loadChats();
    this.loadHistory();
    this.loadFinish();
    this.loadNews();
    this.loadAddons();
    this.loadOptions();
  },
};

let booted = false;

// useStore — same shape as the ported widget's useStore: subscribe, re-render
// on any mutation, return the action surface + state getters.
export function useStore() {
  const [, force] = useReducer((x) => x + 1, 0);
  useEffect(() => {
    if (!booted) { booted = true; api.init(); }
    listeners.add(force);
    return () => listeners.delete(force);
  }, []);
  return api;
}

// Reactive read of the GPU meter, for the one component that draws it.
export function useGpu() {
  const subscribe = useCallback(
    (fn) => { gpuSubs.add(fn); return () => gpuSubs.delete(fn); }, []);
  return useSyncExternalStore(subscribe, () => state.gpu);
}

// Reactive read of THE seed lock for one card. JobCards sit behind Message's
// msg-identity memo, so a plain api.seedLocked() read latches: the lock moves,
// no prop changes, and the card that lost it keeps wearing a closed padlock.
export function useSeedLocked(seed) {
  const subscribe = useCallback(
    (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, []);
  const getSnapshot = useCallback(
    () => !!heldSeed && heldSeed.seed === seed, [seed]);
  return useSyncExternalStore(subscribe, getSnapshot);
}
