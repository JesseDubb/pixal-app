// transport.js — the wire between the chat store and the Pixal sidecar.
// REST for actions, one SSE stream for everything the server pushes
// (assistant text, thinking state, job lifecycle, progress, images).

const listeners = new Set();
let chatContext = null;
export function setChatContext(id) { chatContext = id || null; }
const chatHeaders = (id = chatContext) => id ? { "X-Pixal-Chat": id } : {};
let es = null;
let polling = false;          // switched on for good once SSE is judged dead
let pollSeq = 0;
let pollTimer = 0;
let sseWatchdog = 0;

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit(ev) {
  listeners.forEach((fn) => fn(ev));
}

// How long a silent SSE stream is given before we stop believing in it. The
// server seeds every new subscriber with a status frame immediately, so on a
// working connection the first message lands in milliseconds - local or LAN.
// Silence here does not mean "quiet studio", it means "nothing is arriving".
const SSE_FIRST_MESSAGE_MS = 6000;
const POLL_INTERVAL_MS = 1200;

// Polling exists because a never-ending HTTP response does not survive the free
// tunnels a remote session runs over: Cloudflare's edge buffers the stream and
// releases nothing, and localtunnel hands it the whole connection pool, so
// every image request alongside it fails. Short requests have neither problem.
async function pollOnce() {
  const r = await fetch("/api/poll?since=" + pollSeq, { cache: "no-store" });
  if (!r.ok) throw new Error("poll " + r.status);
  const d = await r.json();
  pollSeq = typeof d.seq === "number" ? d.seq : pollSeq;
  for (const ev of d.events || []) emit(ev);
  // The server lost our place in the ring. Tell the app to rebuild from
  // authoritative state rather than carry on with an invisible gap.
  if (d.resync) emit({ type: "resync" });
}

function startPolling() {
  if (polling) return;
  polling = true;
  if (es) { try { es.close(); } catch { /* already gone */ } es = null; }
  clearTimeout(sseWatchdog);
  const loop = async () => {
    try { await pollOnce(); } catch { /* server down - try again next tick */ }
    pollTimer = setTimeout(loop, POLL_INTERVAL_MS);
  };
  loop();
}

export function connect() {
  if (es || polling) return;
  es = new EventSource("/api/events");
  // If the stream opens but stays silent, it is being buffered by something in
  // the middle. Nothing will ever arrive on it, so stop waiting and poll.
  clearTimeout(sseWatchdog);
  sseWatchdog = setTimeout(startPolling, SSE_FIRST_MESSAGE_MS);
  es.onmessage = (e) => {
    clearTimeout(sseWatchdog);
    sseWatchdog = 0;
    try {
      const ev = JSON.parse(e.data);
      // Keep the poll cursor current while SSE is healthy, so a later fallback
      // resumes from here instead of replaying or skipping.
      if (typeof ev.seq === "number") pollSeq = ev.seq;
      emit(ev);
    } catch { /* malformed frame */ }
  };
  es.onerror = () => {
    // Disarm first: the pending watchdog would fire against a stream that no
    // longer exists and flip polling on - one-way by design - so the
    // reconnect below would no-op and the session would poll until reload.
    // connect() re-arms the watchdog itself.
    clearTimeout(sseWatchdog);
    sseWatchdog = 0;
    es.close();
    es = null;
    if (polling) return;
    setTimeout(connect, 3000);
  };
}

async function post(path, body, chatId = chatContext) {
  const r = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...chatHeaders(chatId) },
    body: JSON.stringify(body),
  });
  return r.json();
}

export const chat = (text, cid, opts) => post("/api/chat", { text, cid, opts });
export const generateAudio = (body) => post("/api/audio/generate", body);
export async function audioOptions(refresh = false) {
  const response = await fetch("/api/audio/options" + (refresh ? "?refresh=1" : ""));
  if (!response.ok) throw new Error("Could not check audio setup.");
  return response.json();
}
export async function uploadAudio(file) {
  if (file.size > 40 * 1024 * 1024) throw new Error("Audio exceeds the 40 MB upload limit.");
  const form = new FormData();
  form.append("audio", file);
  const response = await fetch("/api/audio/upload", { method: "POST", headers: chatHeaders(), body: form });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error(result.error || "Audio upload failed.");
  return result;
}
export const audioUrl = (audio) => "/api/audio/file?name=" +
  encodeURIComponent([audio.subfolder, audio.filename].filter(Boolean).join("/").replaceAll("\\", "/")) +
  "&type=" + encodeURIComponent(audio.type || "output");
// `seed` is the held lock (0 = free dice). `lock_seed` stays on the wire for a
// server that predates it, where it means "replay this card's own seed".
export const reroll = (id, cid, seed, loraPlans, model, aspect, mp, dials, opts) =>
  post("/api/reroll", { id, cid, seed: seed || 0, lock_seed: !!seed,
                        lora_plans: loraPlans || {}, model: model || "",
                        // absent, never "" - an empty canvas must not read as
                        // "the user asked for empty" server-side
                        ...(aspect ? { aspect } : {}),
                        ...(mp ? { mp } : {}),
                        // The recipe dials ride resolved (the override, or the
                        // recipe's own value), keyed by builder parameter just
                        // like the canvas; a recipe declaring none sends none.
                        // Choice dials (the identity Build) ride the same
                        // spread.
                        ...(dials || {}),
                        // The composer's whole intent - the same body /api/chat
                        // gets - so the re-roll is the card's scene under the
                        // stack the user is LOOKING at (brief 9.42). A server
                        // that predates it ignores the key and the legacy
                        // fields above still say their piece.
                        ...(opts ? { opts } : {}) });
export const stop = (jobId) => post("/api/stop", { job_id: jobId });
// The composer and Animate handoff share a structured video request.
export const generateVideo = (body) => post("/api/animate", body);
export const videoBrief = (body) => post("/api/animate/brief", body);
export const animate = (id, cid, hint, seconds, engine, model, loraPlan, fps,
                        shots, script, speed, lastId, sparse, upscale, resolution) =>
  post("/api/animate", { id, cid, hint, seconds, engine, model,
    ...(loraPlan ? { lora_plan: loraPlan } : {}),
    ...(fps ? { fps } : {}),
    ...(shots > 1 ? { shots } : {}),
    ...(script ? { script } : {}),
    // a named recipe (steps + sampler + scheduler + distill LoRA); the server
    // still honours the old boolean `turbo`, which now means the 8-step one
    ...(speed ? { speed } : {}),
    // FL2VA bridge: a second render pinned as the clip's exact final frame
    ...(lastId ? { last_id: lastId } : {}),
    // Sparse attention is the server's default wherever the pack is on disk,
    // so the only thing worth sending is a refusal of it.
    ...(sparse === false ? { sparse: false } : {}),
    // 2x upscale is the opposite default: opt-in, because it ~triples the
    // render's time. It rides INSIDE the render job (it re-samples the
    // latent the sampler just produced), never an action on a finished clip.
    ...(upscale ? { upscale: true } : {}),
    // 9.55: the canvas tier H3 renders at natively. "standard" is the
    // server's own default, so only a real pick rides - an absent key renders
    // today's 1 MP canvas.
    ...(resolution ? { resolution } : {}) });
// 9.36: the brief WITHOUT the render. The body is animate's minus `script`
// and `cid` (the thinking notes are cid-agnostic in the lane), so the
// director writes for exactly the configuration the commit would send.
export const animateBrief = (id, hint, seconds, engine, model, loraPlan, fps,
                             shots, speed, lastId, sparse, upscale, resolution) =>
  post("/api/animate/brief", { id, hint, seconds, engine, model,
    ...(loraPlan ? { lora_plan: loraPlan } : {}),
    ...(fps ? { fps } : {}),
    ...(shots > 1 ? { shots } : {}),
    ...(speed ? { speed } : {}),
    ...(lastId ? { last_id: lastId } : {}),
    ...(sparse === false ? { sparse: false } : {}),
    ...(upscale ? { upscale: true } : {}),
    ...(resolution ? { resolution } : {}) });
export const review = (id, cid) => post("/api/review", { id, cid });

// Saved styles — user-authored recipes in recipes/*.json. A preset is a saved
// style that also carries a finish, a character and a cover.
export const saveStyle = (style) => post("/api/styles", { style });
// Settings the composer reads and writes outside the Settings panel: the
// finish chain a preset shows and applies.
export const getSettings = async () => (await fetch("/api/settings")).json();
export const saveSettings = (patch) => post("/api/settings", patch);
// 11.9c: the running version's changelog headlines, served since 11.8. A
// sidecar older than that has no route — 404 reads as "no news", not an error.
export const news = async () => {
  const r = await fetch("/api/news");
  if (r.status === 404) return null;
  if (!r.ok) throw new Error("news " + r.status);
  return r.json();
};
// 9.66: draft a style from an image's embedded ComfyUI metadata. The answer
// is a draft for review (style + mapped/unmapped + scene), never a save -
// the user still presses save in the editor, which is saveStyle above.
export const styleFromImage = async (file) => {
  const fd = new FormData();
  fd.append("image", file, file.name || "render.png");
  const r = await fetch("/api/styles/from-image", { method: "POST", body: fd });
  return r.json();
};
export const deleteStyle = async (id) =>
  (await fetch("/api/styles/" + encodeURIComponent(id), { method: "DELETE" })).json();
// Whether this base+model pairing has a tunable sampler at all, what values it
// accepts, and what it runs at today. One call because the answers depend on
// each other: a Z-Image seat exists only for models that keep the KSampler.
export const styleSampler = async (base, model) =>
  (await fetch("/api/styles/sampler?base=" + encodeURIComponent(base) +
               "&model=" + encodeURIComponent(model || ""))).json();
// Star / forget one sampler x scheduler pair on the sampler card. Both take the
// PAIR, never a row id: a RES4LYF name carries a slash (multistep/res_2m) and
// that does not survive a URL path. Both answer with the seat's whole shelf, so
// the card never has to guess where the new row landed in the order.
export const starCombo = (base, model, sampler_name, scheduler) =>
  post("/api/sampler/combos/star", { base, model: model || "", sampler_name, scheduler });
export const forgetCombo = (base, model, sampler_name, scheduler) =>
  post("/api/sampler/combos/forget", { base, model: model || "", sampler_name, scheduler });
// The name Pixal shows for a LoRA; "" gives it back its own. The file is untouched.
export const renameLora = (name, title) => post("/api/loras/name", { name, title });
// `input` names a photo already in ComfyUI/input (an attached one); `id` names a
// finished render. Exactly one is needed - the server stages the render, the
// attachment is already where the graph reads from.
// `mask` is a white-on-black PNG data URL (white = edit here); the server
// routes it to the masked lane Settings picks (Klein inpaint or Qwen 2.1).
// `reference` names a second image in ComfyUI/input (a logo, a product shot)
// that the whole-frame and masked Klein lanes can follow. `anchor` chooses how
// the masked lane seats its full-frame source latent beside that reference.
// `extend` adds canvas, {top, right, bottom, left} in px, on Qwen Image 2.1.
export const edit = (id, cid, instruction, input, mask, reference, anchor, chatId, extend) =>
  post("/api/edit", { id, cid, instruction, ...(input ? { input } : {}),
                      ...(mask ? { mask } : {}),
                      ...(reference ? { reference } : {}),
                      ...(anchor ? { anchor } : {}),
                      ...(extend ? { extend } : {}) }, chatId);
// Stage a finished render's still into ComfyUI/input (no edit queued) so it
// can be picked like an upload — the character form adopts edit results this way.
export const stageInput = (id) => post("/api/input/stage", { id });
// fps (9.53) rides only when a caller sets one; omitted it falls to the
// Settings default, same as mode/scale which no caller sends today.
export const upscale = (id, cid, model, fps) =>
  post("/api/upscale", { id, cid, model, ...(fps ? { fps } : {}) });
// 11.2: the Render tab's finish chain (DLSS 5, shine removal, grain, at the
// tab's global strengths) run on any finished still, delivered as a new card.
export const finish = (id, cid) => post("/api/finish", { id, cid });
export const histDelete = (id) => post("/api/history/delete", { id });

// The full anchor record (style, notes, wardrobe_lock, identity_ref) — more
// than /api/options carries, and what the edit form fills itself from.
export async function characterRecord(id) {
  const r = await fetch("/api/characters/" + encodeURIComponent(id));
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.ok)
    throw new Error(data.error || `that anchor could not be loaded (${r.status})`);
  return data.character;
}

// What this anchor will actually bake into a caption. Rendered server-side
// through the same functions the builders call, so the form cannot drift from
// the render. Best-effort: a failed preview must never block editing.
export async function characterPreview(character) {
  const data = await post("/api/characters/preview", { character });
  return data?.ok ? { subject: data.subject, subject_ref: data.subject_ref,
                      wardrobe: data.wardrobe } : null;
}

export async function deleteCharacter(id) {
  const r = await fetch("/api/characters/" + encodeURIComponent(id), { method: "DELETE" });
  let data = {};
  try { data = await r.json(); } catch { /* non-JSON proxy/server failure */ }
  if (!r.ok || !data.ok)
    throw new Error(data.error || `character deletion failed (${r.status})`);
  return data;
}

export async function lane() {
  const r = await fetch("/api/lane", { headers: chatHeaders() });
  if (!r.ok) throw new Error(`lane ${r.status}`);
  const data = await r.json();
  return { ...data, lane: data.lane || [] };
}

export async function history() {
  // lite drops the caption/spec/telemetry fields the UI never reads - 45%
  // of a 4.8 MB body at 1630 entries. The full row stays the default for
  // terminal scripts matching on scene/ts/info.
  const r = await fetch("/api/history?lite=1");
  return (await r.json()).entries || [];
}

export async function options() {
  const r = await fetch("/api/options");
  // A 403 from the access gate (expired key cookie) or a 500 still parses as
  // JSON, and adopting that body as the options payload is destructive: it has
  // no model_meta, so the store reads every saved pick as "unsupported" and
  // erases the model, the identity reference and the LoRA plan - into
  // localStorage. Throw instead, and the caller keeps the options it had.
  if (!r.ok) throw new Error(`options ${r.status}`);
  const data = await r.json();
  if (!data || typeof data !== "object" || !data.model_meta)
    throw new Error("options payload has no model catalog");
  return data;
}

// 11.9a: the installer catalog's lanes, behind the tour's Get buttons (the
// routes are brief 11.6's). A 404 is a sidecar older than the routes: no
// lanes, never an error the UI should report.
export async function lanes() {
  const r = await fetch("/api/lanes");
  if (r.status === 404) return null;
  return r.json();
}
export const laneDownload = (lane) => post("/api/lanes/download", { lane });
export const laneCancel = () => post("/api/lanes/download/cancel", {});

export async function status() {
  const r = await fetch("/api/status");
  return r.json();
}

// The green dot's hover card: Pixal's node needs checked against this ComfyUI.
export async function comfyCompat() {
  const r = await fetch("/api/comfy/compat");
  return r.json();
}

// The rail's MCP chip: is an assistant calling, and the connect line for each server.
export async function mcpStatus() {
  const r = await fetch("/api/mcp");
  return r.json();
}

export async function upload(file, kind = "") {
  const fd = new FormData();
  fd.append("image", file);
  if (kind) fd.append("kind", kind);
  const r = await fetch("/api/upload", { method: "POST", body: fd });
  const raw = await r.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { /* handled below */ }
  if (!r.ok || data?.ok === false) {
    const detail = data?.error || raw.trim() || `upload failed (${r.status})`;
    throw new Error(detail);
  }
  if (!data?.name) throw new Error("upload finished without an input image name");
  return data;
}

// Re-label an image already in ComfyUI/input. The saved type is durable and
// independent of whichever picker tab happens to be active.
export async function setInputRefType(name, kind) {
  const data = await post("/api/input-ref-type", { name, kind });
  if (!data?.ok) throw new Error(data?.error || "the reference type could not be saved");
  return data;
}

export const imgUrl = (im) =>
  "/api/image?filename=" + encodeURIComponent(im.filename) +
  "&subfolder=" + encodeURIComponent(im.subfolder || "") +
  "&type=" + (im.type || "output");

// Lane/tile previews ride a bounded WebP (the same recipe the input
// thumbs already use) - a PiD 4x render is a 50MB PNG, and decoding those in
// the chat lane is what ate the framerate. The RAW file in output/ never
// moves: the lightbox and download always read imgUrl. Videos pass through.
// v= is the encode generation, not a cache key: previews are served immutable,
// so a quality change server-side needs a new URL or the old crush never heals.
export const thumbUrl = (im) => im.media === "video" ? imgUrl(im)
  : "/api/thumb?filename=" + encodeURIComponent(im.filename) +
    "&subfolder=" + encodeURIComponent(im.subfolder || "") +
    "&type=" + (im.type || "output") + "&v=2";

const inputRecord = (name) => {
  const canonical = String(name || "").replaceAll("\\", "/");
  const parts = canonical.split("/");
  return {
    name: canonical,
    filename: parts.pop() || "",
    subfolder: parts.join("/"),
    type: "input",
    mtime: 0,
  };
};

export const inputImages = (options) => {
  const records = Array.isArray(options?.input_images) && options.input_images.length
    ? options.input_images : (options?.inputs || []).map(inputRecord);
  return records.map((record) => ({ ...inputRecord(record.name), ...record, type: "input" }));
};

export const inputImgUrl = (record) => {
  const image = { ...inputRecord(record?.name), ...record };
  return "/api/input-thumb?name=" + encodeURIComponent(image.name) +
    (image.mtime ? "&v=" + encodeURIComponent(image.mtime) : "");
};

// Full-resolution input image through the /view proxy — the 192px input thumb
// is for tiles; cropping and mask painting need the real pixels.
export const inputFullUrl = (name) => imgUrl(inputRecord(name));

// Add-ons (2026-10-18): productions run by a pack under DATA_DIR/extensions.
// Each call answers the server's JSON, refusals included ({ok:false, error}).
async function answer(response) {
  try { return await response.json(); }
  catch { return { ok: false, error: `Pixal answered ${response.status}` }; }
}
const extensionPath = (id) => "/api/extensions/" + encodeURIComponent(id);
const runPath = (runId) => "/api/extensions/runs/" + encodeURIComponent(runId);
export const extensions = async () => answer(await fetch("/api/extensions", { cache: "no-store" }));
export const extensionRuns = async () => answer(await fetch("/api/extensions/runs", { cache: "no-store" }));
export const extensionRun = async (runId) => answer(await fetch(runPath(runId), { cache: "no-store" }));
export const startProduction = async (id, body) => answer(await fetch(extensionPath(id) + "/run", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
export const stopProduction = async (runId) => answer(await fetch(runPath(runId) + "/stop", { method: "POST" }));
export const openRunFolder = async (runId) => answer(await fetch(runPath(runId) + "/open", { method: "POST" }));
export const activateLicence = async (id, key) => answer(await fetch(extensionPath(id) + "/licence", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) }));
export const deactivateLicence = async (id) => answer(await fetch(extensionPath(id) + "/licence", { method: "DELETE" }));
// A pack's secret (an API key): saved once on this PC, never read back.
export const saveExtensionSecret = async (id, field, value) => answer(await fetch(extensionPath(id) + "/secrets", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ field, value }) }));
export const removeExtensionSecret = async (id, field) => answer(await fetch(
  extensionPath(id) + "/secrets/" + encodeURIComponent(field), { method: "DELETE" }));
// Run-relative paths use the path form, so a kit's preview.html loads its
// sibling files by relative URL; an absolute path keeps the query form.
export const runFileUrl = (runId, path) => /^([a-zA-Z]:)?[\\/]/.test(path)
  ? runPath(runId) + "/file?path=" + encodeURIComponent(path)
  : runPath(runId) + "/files/" + String(path).split(/[\\/]/).map(encodeURIComponent).join("/");
