// One video draft for the composer and image-card handoffs. Render settings
// persist per engine/build; prompts, frame attachments and characters do not.
export const VIDEO_DRAFT_KEY = "pixal.video.settings.v1";
export const MEDIA_MODE_KEY = "pixal.composer.media.v1";
export const videoKey = (engine, model) => engine + ":" + model;
export const videoVariant = (model) => model?.variant || model?.base
  || (/ref2va/i.test(model?.id || "") ? "ref2va" : "fl2va");

// Whether this model can take the 2x. A reference model has it only where
// the server reports the two-stage pass (upscale_2x_ref, 2026-09-07); the
// first-frame lane has it wherever any 2x is installed.
export const videoCanUpscale = (model) => !!model?.engine?.upscale_2x
  && (videoVariant(model) !== "ref2va" || !!model.engine.upscale_2x_ref);

export function videoPacking(model) {
  const name = (model?.checkpoint || model?.id || "").replace(/\.(safetensors|gguf)$/i, "");
  return [/(?:^|[-_])int8(?:$|[-_])/i.test(name) ? "INT8" : /fp8/i.test(name) ? "FP8" : /bf16/i.test(name) ? "BF16" : "",
    /convrot/i.test(name) ? "ConvRot" : "", /\.gguf$/i.test(model?.checkpoint || model?.id || "") ? "GGUF" : ""].filter(Boolean);
}

export function videoBuildLabel(model) {
  const label = model?.build_label || model?.label || "Choose video model";
  return [label, ...(model?.build_label ? videoPacking(model).filter((p) => !label.toLowerCase().includes(p.toLowerCase())) : [])].join(" · ");
}

// An H3 hybrid is ONE kind of build, not a REF2VA build that also runs
// first-frame: "HYBRID" where a stock build says FL2VA or REF2VA.
const videoKind = (model) => model?.hybrid ? "HYBRID" : videoVariant(model).toUpperCase();

export const videoModelLabel = (model) => model?.build_label && model?.engine?.id === "h3"
  ? `${videoKind(model)} · ${videoBuildLabel(model)}` : videoBuildLabel(model);

// The composer names the model family and mode; exact weights live in its picker.
export const videoChipLabel = (model) => model?.engine?.id === "h3"
  ? `${model.engine.label || "MiniMax H3"} · ${videoKind(model)}`
  : model?.engine?.label || model?.label || "Choose video model";

// The server lists a hybrid fl2va/ref2va build once per mode (its first-frame
// row is "fl2va:<build>"); `hybrid` marks both rows, read off the build's lanes
// in model_meta - the same fact the still lanes route on.
export function videoModels(options) {
  const catalog = options?.model_meta || {};
  return (options?.video_engines || []).flatMap((engine) =>
    (engine.models || []).map((model) => ({ ...model, engine,
      key: videoKey(engine.id, model.id),
      hybrid: engine.id === "h3" && ["fl2va", "ref2va"]
        .every((lane) => (catalog[model.checkpoint]?.lanes || []).includes(lane)),
      available: engine.available !== false && model.available !== false,
    })));
}

// A hybrid is picked once and runs whichever mode the attachment asks for: a
// character rides the reference input, anything else is the first frame. The
// resolved row keeps the build's one key, so its LoRAs and settings do not
// change when the mode does.
export function resolveVideoMode(picked, source, options) {
  if (!picked?.hybrid) return picked;
  const variant = source?.kind === "character" ? "ref2va" : "fl2va";
  const row = videoModels(options).find((m) => m.hybrid &&
    m.build_id === picked.build_id && videoVariant(m) === variant);
  return row ? { ...row, key: videoKey(row.engine.id, row.build_id) } : picked;
}

export function readVideoSettings(storage) {
  try {
    const value = JSON.parse(storage?.getItem(VIDEO_DRAFT_KEY) || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? forgetParkedLoras(value) : {};
  } catch { return {}; }
}

// A video LoRA switched off is not remembered: the chain a model opens with
// is the chain that renders, and anything else is added by hand (a saved
// plan kept re-opening a switched-off LoRA on every H3 build). Within a
// session the toggle
// still parks a row; it is the next load that forgets it.
export function forgetParkedLoras(settings) {
  if (!settings?.profiles || typeof settings.profiles !== "object") return settings;
  const profiles = {};
  for (const [key, profile] of Object.entries(settings.profiles)) {
    const entries = profile?.lora_plan?.entries;
    profiles[key] = Array.isArray(entries)
      ? { ...profile, lora_plan: { ...profile.lora_plan, entries: entries.filter((r) => r?.enabled !== false) } }
      : profile;
  }
  return { ...settings, profiles };
}

export function selectedVideoModel(settings, options) {
  const models = videoModels(options);
  const selected = models.find((m) => m.key === settings.selected);
  if (selected) return selected;
  const stored = typeof settings.selected === "string" && settings.selected.match(/^([^:]+):(.+)$/);
  if (stored && options?.video_engines?.length) {
    // A removed checkpoint stays selected and blocks generation. A rescan must
    // never swap the user's chosen weights for the first available model.
    return { id: stored[2], key: settings.selected, label: stored[2], available: false,
      variant: stored[2].startsWith("fl2va:") ? "fl2va" : undefined,
      engine: options.video_engines.find((e) => e.id === stored[1]) || { id: stored[1], label: stored[1] } };
  }
  return models.find((m) => m.available && m.engine.default && m.default)
    || models.find((m) => m.available && m.engine.default)
    || models.find((m) => m.available && m.default)
    || models.find((m) => m.available) || models[0] || null;
}

export function videoSpeeds(model) {
  return (model?.engine.speed_modes || []).filter((mode) =>
    !mode.variants?.length || mode.variants.includes(videoVariant(model)));
}

export function videoResolutions(model) {
  return model?.engine.resolutions || model?.engine.h3_resolutions || [];
}

export function videoProfile(settings, model) {
  if (!model) return {};
  const e = model.engine;
  const raw = settings.profiles?.[model.key];
  // The old Animate popup's plans ("pixal.animate.videoLoraPlans.v1") are no
  // longer migrated: they were where a switched-off LoRA kept coming back
  // from. A model with no saved plan opens with only its own defaults.
  const saved = raw && typeof raw === "object" && !Array.isArray(raw) ? { ...raw } : {};
  if (!saved.tuning || typeof saved.tuning !== "object" || Array.isArray(saved.tuning)) saved.tuning = {};
  if (!saved.lora_plan || !Array.isArray(saved.lora_plan.entries)) delete saved.lora_plan;
  else saved.lora_plan = { ...saved.lora_plan,
    entries: saved.lora_plan.entries.filter((r) => r && typeof r === "object" && typeof r.name === "string") };
  for (const key of ["seconds", "shots"]) {
    if (key in saved && !Number.isFinite(Number(saved[key]))) delete saved[key];
  }
  for (const key of ["resolution", "speed", "seed"]) {
    if (key in saved && typeof saved[key] !== "string" && typeof saved[key] !== "number") delete saved[key];
  }
  return {
    seconds: e.lengths?.find((l) => l.s === 5)?.s || e.lengths?.[0]?.s || 5,
    resolution: e.resolution_default || "standard",
    speed: e.speed_default || "quality", shots: 1,
    sparse: e.sparse_default !== false,
    upscale: !!e.upscale_2x && !!e.upscale_2x_default && videoCanUpscale(model),
    tuning: {}, seed: "", ...saved,
    lora_plan: saved.lora_plan || { version: 1, mode: "replace",
      engine: e.id, model: model.id,
      entries: (model.loras || []).filter((l) => l.active_by_default).map((l) => ({
        name: l.name, strength: l.default_strength ?? 1, enabled: true,
      })),
    },
  };
}

export function updateVideoSettings(settings, model, patch) {
  if (!model) return settings;
  return { ...settings, selected: model.key, profiles: { ...settings.profiles,
    [model.key]: { ...(settings.profiles?.[model.key] || {}), ...patch },
  } };
}

export const videoIsScript = (prompt, model) =>
  model?.engine.id === "h3" && /^\s*-{3,}\s*$/m.test(prompt);

export const videoShotCount = (prompt, profile, model) =>
  videoIsScript(prompt, model)
    ? prompt.split(/^\s*-{3,}\s*$/m).filter((s) => s.trim()).length
    : Number(profile.shots || 1);

export function videoDraftProblem({ model, profile, source, endSource, prompt = "" }) {
  if (!model) return "Choose a video model to get started.";
  if (!model.available) return "This model needs its missing assets before it can generate.";
  if (!source) return videoVariant(model) === "ref2va"
    ? "Add a character or reference image to direct a new scene."
    : "Add a starting frame from your creations or upload an image.";
  if (source.kind === "character" && videoVariant(model) !== "ref2va")
    return "Choose an H3 reference model to use this character in a new scene.";
  if (endSource && (model.engine.id !== "h3" || videoVariant(model) === "ref2va"))
    return "This model cannot use an end frame. Remove it or choose H3 First frame.";
  const shots = videoShotCount(prompt, profile, model);
  if (!Number.isInteger(shots) || shots < 1 || shots > (videoVariant(model) === "ref2va" ? 1 : model.engine.shots_max || 1))
    return "The shot count exceeds what this model supports.";
  if (endSource && shots > 1) return "An end frame needs one continuous shot.";
  if (profile.upscale && (!videoCanUpscale(model) || shots > 1))
    return "Turn off 2× upscale for this model or shot count in Video settings.";
  const resolutions = videoResolutions(model);
  if (resolutions.length && !resolutions.some((r) => r.id === profile.resolution))
    return "Choose a supported video resolution.";
  if (!(model.engine.lengths || []).some((l) => l.s === Number(profile.seconds)))
    return "Choose a supported clip duration.";
  const speeds = videoSpeeds(model);
  if (speeds.length && !speeds.some((m) => m.id === profile.speed && m.available !== false))
    return "Choose an available sampling recipe for this model.";
  if (profile.seed && !/^[1-9]\d*$/.test(String(profile.seed)))
    return "Seed must be a positive whole number, or empty for random.";
  if (profile.seed && BigInt(profile.seed) >= 2n ** 62n)
    return "Seed must be below 4611686018427387904.";
  const missing = (profile.lora_plan?.entries || [])
    .find((r) => !(model.loras || []).some((l) => l.name === r.name && (r.enabled === false || l.available !== false)));
  if (missing) return "A selected LoRA is unavailable. Remove it or restore its file.";
  return "";
}

function sourceFields(source, end = false) {
  if (!source) return {};
  if (source.kind === "generation") return { [end ? "last_id" : "id"]: source.id };
  if (source.kind === "input") return { [end ? "last_input" : "input"]: source.file };
  if (!end && source.kind === "character") return { character: source.id };
  throw new Error("Unsupported video reference.");
}

export function videoRequest(draft, { verbatim = false } = {}) {
  const problem = videoDraftProblem(draft);
  if (problem) throw new Error(problem);
  const { model, profile: p, source, endSource, prompt = "" } = draft;
  const h3 = model.engine.id === "h3";
  const script = verbatim || videoIsScript(prompt, model);
  return {
    ...sourceFields(source), ...sourceFields(endSource, true),
    engine: model.engine.id, model: model.id, seconds: Number(p.seconds),
    ...(script && prompt.trim() ? { script: prompt.trim() } : { hint: prompt.trim() || null }),
    ...(videoResolutions(model).length ? { resolution: p.resolution } : {}),
    ...(p.seed ? { seed: String(p.seed) } : {}),
    // The plan names the request's own model: a hybrid shares one plan
    // across both modes, so a stored plan can name the other mode's id.
    ...(model.loras?.length ? { lora_plan: { ...p.lora_plan, engine: model.engine.id, model: model.id } } : {}),
    ...(h3 ? { speed: p.speed, sparse: p.sparse, upscale: p.upscale,
      shots: videoShotCount(prompt, p, model),
      ...(p.speed === "quality" && Object.keys(p.tuning || {}).length ? { tuning: p.tuning } : {}),
    } : {}),
  };
}

// ── the rail ─────────────────────────────────────────────────────────────────
// A video model rides the same right-side rail as every image model: people
// get used to adjusting render settings and LoRAs from that panel. The chain component speaks recipes - a recipe id,
// its stage list, a catalog keyed by file name and a plan of ordered entries -
// so a video model is presented to it AS a recipe with no core stages, and
// its per-model LoRA list AS the catalog. These helpers are that translation,
// in both directions, and nothing else learns about it.
const shortLoraName = (name = "") =>
  name.replaceAll("\\", "/").split("/").pop().replace(/\.(safetensors|gguf)$/i, "");

export const videoRailId = (model) => model ? "video:" + model.key : "";

export function videoRailRecipe(model) {
  if (!model) return null;
  return { id: videoRailId(model), label: videoChipLabel(model),
    family: model.engine?.id || "video", family_label: model.engine?.label || "Video",
    variants: ["any"],
    // No stack revision: that badge is the image recipe's, and a video
    // model's plan is not versioned against a stage list.
    default_model: model.id, lora_stages: [], dials: [] };
}

// The catalog rows the chain's picker and thumbnails read. `incompatible`
// is the chain's own verdict map ("family:variant" -> reason); a LoRA the
// server marks unavailable for this build carries its reason there, so the
// row dims with the same words the old video popup showed.
export function videoRailCatalog(model, loras = []) {
  const family = model?.engine?.id || "video";
  // A video build's rows carry no cover; the main LoRA catalog has it by file.
  const thumbs = new Map(loras.map((l) => [l.name, l.thumb]));
  return (model?.loras || []).map((l) => ({
    name: l.name, short: shortLoraName(l.name), title: l.title || shortLoraName(l.name),
    thumb: thumbs.get(l.name),
    family, base_model: model.engine?.label || "", supported: l.available !== false,
    default_strength: l.default_strength, trigger: l.trigger, description: l.description,
    incompatible: l.available === false
      ? { [family + ":any"]: l.disabled_reason || "not available for this build" } : {},
  }));
}

// The chain's plan for this model: ordered entries by file name.
export function videoRailPlan(model, profile) {
  if (!model) return null;
  const entries = (profile?.lora_plan?.entries || []).map((r) => ({
    name: r.name, strength: Number(r.strength ?? 1), enabled: r.enabled !== false,
    ...(r.title ? { title: r.title } : {}),
  }));
  return { recipe: videoRailId(model), mode: "replace_editable", entries, core: {} };
}

// Back from the chain: the same rows in the shape the request carries.
export const videoEntriesFromRail = (entries) => (entries || [])
  .filter((e) => e && typeof e.name === "string")
  .map((e) => ({ name: e.name, strength: Number(e.strength ?? 1), enabled: e.enabled !== false }));

// What the rail's sampler card has to know about this model: the recipe
// presets (H3's Quality / Turbo modes), the sampler and scheduler lists and
// the schedule that runs when nothing is overridden. Null where the engine
// has no schedule of its own to show (LTX runs its fixed two-pass schedule).
export function videoRailSeat(model, profile) {
  const e = model?.engine;
  const speeds = videoSpeeds(model).filter((s) => s.available !== false);
  if (!e || e.id !== "h3" || !speeds.length) return null;
  const speed = speeds.find((s) => s.id === profile?.speed) || speeds[0];
  const sampling = e.sampling || {};
  const home = { steps: speed.steps ?? sampling.defaults?.steps,
    sampler_name: speed.sampler ?? sampling.defaults?.sampler_name,
    scheduler: speed.scheduler ?? sampling.defaults?.scheduler };
  return { speed: speed.id, speeds, tunable: speed.id === "quality", home,
    samplers: sampling.samplers || [home.sampler_name].filter(Boolean),
    schedulers: sampling.schedulers || [home.scheduler].filter(Boolean),
    overrides: speed.id === "quality" ? { ...(profile?.tuning || {}) } : {} };
}

// Which frame the "+" picker opens on. With a start frame attached and no
// end frame yet, the next thing to add IS the end frame ("+" adds a last
// frame). Only a first-frame H3 build takes one:
// a reference build and LTX always open on the start.
export const videoFrameTarget = (model, source, endSource) =>
  model?.engine?.id === "h3" && videoVariant(model) !== "ref2va" && !!source && !endSource
    ? "end" : "start";
