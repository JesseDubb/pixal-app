// comfy-status.js — THE /api/status poll. ComfyBoot owned this loop alone
// until the first-run tour needed the same facts to fill the boot wait
// (brief 11.7); a second poller would double the sidecar's per-second status
// work for the whole session, so both overlays subscribe to the one tick
// below. The semantics are ComfyBoot's, unchanged:
//   - up starts null (not asked yet, never "assume fine"),
//   - a failed poll keeps the last boot state and counts consecutive fails,
//   - 1 s while ComfyUI has never answered (the boot meter's honesty), 4 s
//     after (a death watchdog; the tight poll made the sidecar do per-second
//     work for the whole session).
import { useSyncExternalStore } from "react";
import { status } from "../transport.js";

export const POLL_MS = 1000;

let snapshot = { boot: null, up: null, fails: 0 };
const listeners = new Set();
let timer = null;
let answered = false;                  // ComfyUI has answered at least once

const tick = async () => {
  try {
    const d = await status();
    if (d.comfy) answered = true;
    snapshot = { boot: d.boot || null, up: !!d.comfy, fails: 0 };
  } catch {
    // A dropped poll says nothing about ComfyUI itself - keep the last boot
    // state and let the fail counter speak (5 straight is a verdict).
    snapshot = { boot: snapshot.boot, up: false, fails: snapshot.fails + 1 };
  }
  listeners.forEach((fn) => fn());
  if (listeners.size)
    timer = setTimeout(tick, answered ? 4 * POLL_MS : POLL_MS);
};

const subscribe = (fn) => {
  const idle = !listeners.size;
  listeners.add(fn);
  if (idle) tick();
  return () => {
    listeners.delete(fn);
    if (!listeners.size) clearTimeout(timer);
  };
};

export const useComfyStatus = () =>
  useSyncExternalStore(subscribe, () => snapshot);
