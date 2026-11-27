// The studio's surfaces, left to right: the nav, a dock (Chats, Past
// generations, Presets, Settings), the chat, and Setup - the LoRA chain and
// sampler - on the right. Widths land on the 8px grid, inside each surface's
// range and inside the room the chat leaves.
export const GRID = 8;
export const NAV_W = 76;
export const GUTTER = 12;
// Below this the chat starts to wrap its composer pills onto a second line.
export const CHAT_MIN = 560;
// Setup below 960px wide is not a surface: the chain renders in flow above
// the composer instead.
export const SETUP_MIN_VIEWPORT = 960;

// Every dock shares the Settings workspace's shell and its range.
export const DOCK = { defaultWidth: 600, minWidth: 480, maxWidth: 760 };
export const SETUP = { defaultWidth: 336, minWidth: 288, maxWidth: 480, strip: 48 };

const snap = (px) => Math.round(px / GRID) * GRID;

// A preferred width, snapped to the grid and held inside [min, max] and the
// room available. The minimum outranks the room: whether a surface without
// room folds instead is the caller's decision.
export function clampWidth(preferred, spec, room = Infinity) {
  const want = snap(Number(preferred) || spec.defaultWidth);
  const ceiling = Math.max(spec.minWidth, Math.floor(room / GRID) * GRID);
  return Math.min(Math.max(spec.minWidth, want), spec.maxWidth, ceiling);
}

// Left to right: nav | dock + gutter | chat | gutter + Setup + gutter. With no
// Setup the chat card keeps a gutter on its right instead.

// The room a dock may take. Setup counts as its folded strip: a dock opening
// folds Setup before it squeezes the chat.
export const dockRoom = (viewport, setup) => viewport - NAV_W - 2 * GUTTER - CHAT_MIN
  - (setup ? SETUP.strip + GUTTER : 0);

// The room Setup may take beside the nav, the open dock's lane and the chat.
// Less than its minimum and it folds to the strip - it never disappears.
export const setupRoom = (viewport, dockLane = 0) =>
  viewport - NAV_W - dockLane - 2 * GUTTER - CHAT_MIN;
