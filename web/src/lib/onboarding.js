// onboarding.js — everything the first-run tour shows, derived from what the
// client already has: the options catalog, the composer's lane, the brain
// badge, and the shared /api/status poll. Pure and node-tested;
// components/Onboarding.jsx only draws what this file decides. The tour sells
// the site's own four beats with the site's own public media, and its
// readiness rows never claim something is installed when it is not.
import { api, activeRecipeId, withRunnableLane } from "../store.js";
import { familyName } from "./names.js";
import { markNewsSeen, newsSeen } from "./news.js";

// Brief 11.8's server flag extends markOnboarded HERE, in the one place the
// flag is written, not at the callsites (11.9c did the wiring).
export const ONBOARDED_KEY = "pixal.onboarded.v1";

// Done when EITHER this device says so or the server's settings answer does
// (a second browser or device on the same install never sees the tour). The
// server half defaults to the store's snapshot of GET /api/settings — the
// fetch the store already makes at boot, never a second one.
export function isOnboarded(storage = globalThis.localStorage, server = api.onboarded) {
  try { if (storage?.getItem(ONBOARDED_KEY)) return true; } catch { /* fall through */ }
  return !!server;
}

// localStorage is written once: a re-opened tour (Settings → Show the tour)
// never rewrites it. The server POST is idempotent, so it fires on every
// finish/skip — that's also the backfill for flags set before 11.8 existed.
export function markOnboarded(storage = globalThis.localStorage, deps = {}) {
  const save = deps.save || (() => api.saveOnboarded());
  const version = deps.newsVersion !== undefined ? deps.newsVersion
    : (api.news && api.news.version);
  try {
    if (storage && !storage.getItem(ONBOARDED_KEY)) storage.setItem(ONBOARDED_KEY, "1");
  } catch { /* private mode / full storage */ }
  // A fresh install's welcome is the tour, not the update card: finishing or
  // skipping marks the RUNNING version seen, so the first update — not the
  // first run — is what shows news.
  if (version) markNewsSeen(version, storage);
  else {
    // Boot race: GET /api/news can still be in flight when the tour is
    // finished (a fast Esc beats a cold sidecar). Chain the mark onto the
    // fetch, or a fresh install sees the card the moment it lands — the
    // exact thing the mark exists to prevent. The re-check keeps a card the
    // user managed to close in the gap closed.
    let pending = deps.pendingVersion;
    if (pending === undefined) {
      try { pending = api.newsVersion ? api.newsVersion() : null; }
      catch { pending = null; }
    }
    if (pending && typeof pending.then === "function")
      pending
        .then((v) => { if (v && !newsSeen(storage)) markNewsSeen(v, storage); })
        .catch(() => {});
  }
  // Fire-and-forget: a lost POST costs nothing this device notices (its
  // localStorage still has the flag), and the next finish retries it.
  try {
    const p = save();
    if (p && typeof p.catch === "function") p.catch(() => {});
  } catch { /* offline */ }
}

const TOUR = "/tour/";

// Step 1's picture and ask follow the lane's family: a photoreal lane sells
// realism on the site's Krea 2 card, Anima sells anime on its kitsune. The
// captions are facts about the SHOWN frame (the render that made it), not
// this PC's settings — so they are fixed strings, not derivations.
const STILLS = {
  photoreal: { image: "k17_ninja.webp",
               ask: "a ninja praying under a cherry blossom tree",
               caption: "Krea 2 · realism · 5 steps · 1232×1648" },
  anima: { image: "a8_kitsune.webp",
           ask: "a nine-tailed fox spirit on a shrine roof at dusk",
           caption: "Anima · 30 steps · 896×1152" },
};

const recipeById = (id, options) =>
  (((options && options.recipes) || []).find((r) => r.id === id)) || null;

// Row states are the only two the tour can honestly make before 11.6 lands
// in-app downloads: it is on this PC, or it is not.
const rowState = (available) => (available ? "installed" : "missing");
// ── 11.9a: the row's Get ───────────────────────────────────────────────────
// The catalog lane a missing row's Get downloads. The first candidate IN the
// catalog decides; a lane already on disk is not a Get and never falls
// through to the next candidate, which would fetch a lane the row did not
// name (krea2 installed while the Pictures row is still missing means the
// lane is not the gap - zimage is no substitute answer for it).
const catalogLane = (lanes, ids) => {
  if (!Array.isArray(lanes)) return null;
  for (const id of ids) {
    const hit = lanes.find((l) => l && l.id === id);
    if (hit) return hit;
  }
  return null;
};

const packsMissing = (lane) =>
  (((lane && lane.packs) || []).filter((p) => p && !p.installed)).map((p) => p.name);

// What a missing row can do about itself: the missing-pack list whenever a
// node pack only Setup installs is absent (a Get would fetch files the lane
// still cannot run - the Edits Get was 26.5 GB before it said so), else a
// Get (the lane id and the bytes it still needs), or nothing - no lanes
// answer (a sidecar older than 11.6), an installed lane, or no catalog lane.
const rowGet = (lane) => {
  if (!lane) return {};
  const packs = packsMissing(lane);
  if (packs.length) return { packs };
  if (lane.installed) return {};
  return { lane: lane.id, bytes: Number(lane.bytes_missing) || 0 };
};

// The brain spawns lazily, so an installed writer is "Installed", never
// "Ready to write". brain is the store's badge (server brain_badge):
// { mode: "local" | "api", model, ready } — for an API brain `model` is the
// provider's model id, the only provider name the client has.
function brainRow(brain) {
  // The brain badge arrives on the event stream, after the options the tour
  // waits for. Until it does the row is a ghost: "not installed" is a claim,
  // and the tour only makes claims it has read.
  if (brain == null) return { k: "Writer", v: "", gloss: "", state: "loading" };
  if (!brain.model || brain.model === "not set")
    return { k: "Writer", v: "no writer", gloss: "", state: "missing" };
  return {
    k: "Writer", v: brain.model,
    gloss: brain.mode === "local" ? "local" : "API",
    state: rowState(brain.ready !== false),
  };
}

// Step 1 — "You ask in a sentence." The lane is the composer's own: whatever
// withRunnableLane settles on is what the first render will run, so the tour
// pitches the very model that will answer "Make your first image". A missing
// Pictures row Gets the catalog lane that fills it: krea2 (zimage only when
// the catalog has no krea2).
export function stepOne(opts, options, brain, lanes) {
  const lane = withRunnableLane({ ...(opts || {}) }, options);
  const recipe = recipeById(activeRecipeId(lane, options), options);
  const model = lane.model || recipe?.default_model || "";
  const meta = (((options && options.model_meta) || {})[model]) || {};
  const family = meta.family || recipe?.family || "";
  const still = family === "anima" ? STILLS.anima : STILLS.photoreal;
  const pictures = {
    // The family, never the checkpoint's own title: a Civitai name like
    // "FinePorn v4 - TURBO | FP8 | INT8 | BF16" is noise in a pitch, and the
    // media caption beside it already names the family.
    k: "Pictures",
    v: family ? familyName(family) : recipe?.label || "no image model",
    gloss: family === "krea2" ? "photoreal" : family === "anima" ? "anime" : "",
    state: rowState(!!recipe?.available),
  };
  if (pictures.state === "missing")
    Object.assign(pictures, rowGet(catalogLane(lanes, ["krea2", "zimage"])));
  // The Writer never Gets: Setup's brain lane also installs llama-cpp-python
  // and selects the model, and an in-app download does neither - 6.5 GB that
  // left the row "Not installed". With no writer picked,
  // the row says where one comes from instead.
  const writer = brainRow(brain);
  const brainLane = catalogLane(lanes, ["brain"]);
  if (writer.state === "missing" && brainLane && (!brain.model || brain.model === "not set"))
    writer.setup = brainLane.installed ? "Pick it in Settings → Chat"
      : "Re-run Setup · tick Local chat brain";
  return {
    key: "ask",
    media: { kind: "image", src: TOUR + still.image, ask: still.ask,
             caption: still.caption },
    headline: "You ask in a sentence.",
    subline: "The card lands finished.",
    body: "No graph, no nodes. Pixal writes the prompt, picks the settings and renders on your ComfyUI.",
    rows: [pictures, writer],
  };
}

// Step 2 — "Correct it in words." edit_routes.whole_frame NAMES the recipe a
// mask-less edit takes (server Hub._options_build); its available/missing are
// the readiness. A missing edit model Gets the qwen_edit catalog lane.
export function stepTwo(options, lanes) {
  const route = (options && options.edit_routes?.whole_frame) || "";
  const recipe = recipeById(route, options);
  const state = rowState(!!recipe?.available);
  return {
    key: "edit",
    media: { kind: "split",
             before: TOUR + "k17_ninja.webp",
             after: TOUR + "k17_ninja_blonde.webp",
             ask: "change her hair to platinum blonde",
             caption: "Qwen Image Edit" },
    headline: "Correct it in words.",
    subline: "Same scene, one change.",
    body: "Edits run a dedicated image-edit model, not a re-roll.",
    rows: [{ k: "Edits",
             v: recipe?.label || route || "image edit",
             gloss: "",
             state,
             missing: recipe?.missing || [],
             ...(state === "missing" ? rowGet(catalogLane(lanes, ["qwen_edit"])) : {}) }],
  };
}

// Step 3 — "Then ask for motion." One row per engine the server lists.
// vram_note only exists when the card is too small (server
// video_engine_options), and shows verbatim. The server tags every engine
// that generates sound ("… · audio" — "Both engines generate sound"), so
// "Sound baked in." is honest exactly when an AVAILABLE engine carries it.
export function stepThree(options) {
  const engines = (((options && options.video_engines) || [])).map((e, i) => ({
    k: i === 0 ? "Video" : "",
    id: e.id,
    v: e.label || e.id,
    gloss: "",
    state: rowState(!!e.available),
    missing: e.missing || [],
    note: e.vram_note || "",
    audio: /audio/i.test(e.tag || ""),
  }));
  const sound = engines.some((e) => e.state === "installed" && e.audio);
  return {
    key: "motion",
    media: { kind: "video", src: TOUR + "ninja-blonde-h3.mp4",
             ask: "a petal lands, she opens her eyes and speaks",
             caption: "MiniMax H3 · 5 s" },
    headline: "Then ask for motion.",
    subline: sound ? "Sound baked in." : "",
    body: "Animate hands the frame to a video model. The clip lands in the same chat.",
    rows: engines,
  };
}

export const STEP_COUNT = 3;

// `lanes` is the last GET /api/lanes list; step 3's video rows never see it -
// no catalog lane exists for a video engine, so they keep "Not installed".
export function tourSteps(opts, options, brain, lanes) {
  return [stepOne(opts, options, brain, lanes), stepTwo(options, lanes), stepThree(options)];
}

// ── Boot ───────────────────────────────────────────────────────────────────
// The tour fills the boot wait but NEVER covers a boot problem: it yields in
// exactly the states where ComfyBoot shows failure copy or its rescue buttons
// (retry / "continue without ComfyUI"). Mirrors ComfyBoot's derivations one
// for one — both read the same shared poll (lib/comfy-status.js).
export function tourYieldsToBoot({ boot, fails = 0 } = {}) {
  if (fails >= 5) return true;                       // the sidecar itself is down
  if (!boot) return false;
  if (boot.error || boot.closed) return true;
  if (Number(boot.stalled || 0) > 120) return true;
  const expected = Math.max(5, Number(boot.expected) || 45);
  return Number(boot.elapsed || 0) > Math.max(expected * 3, 180);
}

// The last button: live the moment ComfyUI answers, and while it boots the
// button IS the boot readout — the same words the footer line carries.
export function finalButton(up, boot) {
  if (up) return { live: true, label: "Make your first image" };
  const phase = String((boot && boot.phase) || "").trim();
  return { live: false, label: "Starting ComfyUI…" + (phase ? " " + phase : "") };
}

// The footer's boot pulse, in the mock's shape: a bold verdict, the live
// phase, and the seconds this boot has taken.
export function bootLine(up, boot) {
  const seconds = Math.max(0, Math.round(Number(boot && boot.elapsed) || 0));
  return up
    ? { ready: true, title: "ComfyUI ready", phase: "", seconds }
    : { ready: false, title: "Starting ComfyUI",
        phase: String((boot && boot.phase) || ""), seconds };
}

// ── Keyboard ───────────────────────────────────────────────────────────────
// Esc skips wherever it lands; Left/Right walk the steps and stop at the
// ends. Right on the last step does NOT finish — finishing is the button's
// alone, so an arrow-happy user never skips the pitch.
export function tourKey(key, step) {
  if (key === "Escape") return { type: "skip" };
  if (key === "ArrowLeft") return { type: "goto", step: Math.max(0, step - 1) };
  if (key === "ArrowRight")
    return { type: "goto", step: Math.min(STEP_COUNT - 1, step + 1) };
  return null;
}
