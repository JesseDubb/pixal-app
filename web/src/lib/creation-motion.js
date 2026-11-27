import { HEIGHT, RHYTHM, SPACE, TYPE, W } from "./design-tokens.js";

// Transition snippets from transitions-dev; shared by the creation controls.
export const CREATION_MOTION_CSS = `:root {
  --dropdown-open-dur: 250ms;
  --dropdown-close-dur: 150ms;
  --dropdown-pre-scale: 0.97;
  --dropdown-closing-scale: 0.99;
  --dropdown-ease: cubic-bezier(0.22, 1, 0.36, 1);
}

.t-dropdown {
  transform-origin: top left;
  transform: scale(var(--dropdown-pre-scale));
  opacity: 0;
  pointer-events: none;
  transition:
    transform var(--dropdown-open-dur) var(--dropdown-ease),
    opacity   var(--dropdown-open-dur) var(--dropdown-ease);
  will-change: transform, opacity;
}
.t-dropdown[data-origin="top-right"]     { transform-origin: top right; }
.t-dropdown[data-origin="top-center"]    { transform-origin: top center; }
.t-dropdown[data-origin="bottom-left"]   { transform-origin: bottom left; }
.t-dropdown[data-origin="bottom-center"] { transform-origin: bottom center; }
.t-dropdown[data-origin="bottom-right"]  { transform-origin: bottom right; }

.t-dropdown.is-open {
  transform: scale(1);
  opacity: 1;
  pointer-events: auto;
}
.t-dropdown.is-closing {
  transform: scale(var(--dropdown-closing-scale));
  opacity: 0;
  pointer-events: none;
  transition:
    transform var(--dropdown-close-dur) var(--dropdown-ease),
    opacity   var(--dropdown-close-dur) var(--dropdown-ease);
}

@media (prefers-reduced-motion: reduce) {
  .t-dropdown { transition: none !important; }
}

:root {
  --tabs-dur: 250ms;
  --tabs-ease: cubic-bezier(0.22, 1, 0.36, 1);
  --tabs-text-muted: rgba(15, 15, 15, 0.8);
  --tabs-text-active: #0f0f0f;
  --tabs-bar-bg: #f1f1f1;
  --tabs-pill-bg: #ffffff;
}

/* The bar is just a flex container with padding for the pill
   to sit inside. Tabs sit on z-index: 1, the pill on z-index: 0,
   so labels read above the pill background. */
.t-tabs {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 3px;
  border-radius: 48px;
  background: var(--tabs-bar-bg);
}
.t-tab {
  position: relative;
  appearance: none;
  border: 0;
  background: transparent;
  height: 30px;
  padding: 4px 12px;
  color: var(--tabs-text-muted);
  cursor: pointer;
  border-radius: 48px;
  z-index: 1;
  transition: color var(--tabs-dur) var(--tabs-ease);
}
.t-tab:not([aria-selected="true"]):hover,
.t-tab[aria-selected="true"] {
  color: var(--tabs-text-active);
}

/* The pill: width + transform are written inline by JS so
   the transition tweens between the previous and next
   measured positions. */
.t-tabs-pill {
  position: absolute;
  top: 3px;
  left: 0;
  height: 30px;
  width: 0;
  background: var(--tabs-pill-bg);
  border-radius: 48px;
  transform: translateX(0);
  transition:
    transform var(--tabs-dur) var(--tabs-ease),
    width     var(--tabs-dur) var(--tabs-ease);
  will-change: transform, width;
  z-index: 0;
  pointer-events: none;
}

@media (prefers-reduced-motion: reduce) {
  .t-tabs-pill, .t-tab { transition: none !important; }
}

.px-root .px-media-tabs {
 --tabs-text-muted: var(--textTer); --tabs-text-active: var(--text);
 --tabs-bar-bg: var(--surfaceInset); --tabs-pill-bg: var(--bg3);
 width: 360px; max-width: 100%; border: 1px solid var(--border); padding: 3px; gap: 3px;
}
.px-root .px-media-tabs .t-tab { display: flex; align-items: center; justify-content: center;
 gap: 8px; flex: 1; height: 34px; font-family: inherit; font-size: 13px; font-weight: 500; }
.px-root .px-media-tabs .t-tabs-pill { height: 34px; box-shadow: 0 1px 5px rgba(0,0,0,.12); }
.px-root .px-model-catalog, .px-root .px-creation-pop {
 --textTer: color-mix(in srgb, var(--text) 58%, transparent);
}
.px-creation-eyebrow { font-size: 10px; font-weight: 500; letter-spacing: .12em; text-transform: uppercase; color: var(--textTer); }
.px-model-heading { display: flex; justify-content: space-between; align-items: center; padding: 24px; color: var(--text); }
.px-model-footer { padding: 14px 24px; border-top: 1px solid var(--border); color: var(--textTer); font-size: 11px; }
.px-model-family { margin: 20px 0 8px; display: flex; align-items: center; gap: 8px; font-size: 11px; font-weight: 500; color: var(--textTer); }
.px-video-model { width: 100%; display: flex; gap: 14px; align-items: center; text-align: left;
 padding: 16px; border: 1px solid var(--border); border-radius: 14px; background: var(--surfaceInset);
 color: var(--text); font-family: inherit; cursor: pointer; transition: background 150ms, border-color 150ms; }
.px-video-model:hover { background: var(--bg3); border-color: var(--borderHov); }
.px-video-model[aria-pressed="true"] { border-color: var(--accent); background: var(--accentMut); }
.px-video-model:disabled { opacity: .48; cursor: default; }
.px-video-model-mark { width: 42px; height: 42px; border-radius: 12px; background: var(--bg3); display: grid; place-items: center; flex-shrink: 0; }
.px-video-model-copy { min-width: 0; flex: 1; }
.px-video-model-title { font-size: 14px; font-weight: 550; overflow-wrap: anywhere; }
.px-video-model-detail { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
 overflow: hidden; overflow-wrap: anywhere; margin-top: 6px; font-size: 12px; color: var(--textSec); line-height: 1.5; }
.px-video-model-group + .px-video-model-group { margin-top: ${RHYTHM.cluster}px; }
.px-video-model-group-title { display: flex; align-items: baseline; gap: ${RHYTHM.rows}px;
 margin-bottom: ${RHYTHM.rows}px; font-size: ${TYPE.body}px; font-weight: ${W.emphasis}; color: var(--text); }
.px-video-model-group-title > span { margin-left: auto; flex-shrink: 0; font-size: ${TYPE.ui}px; font-weight: ${W.body}; color: var(--textSec); }
.px-video-model-tags { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 8px; }
.px-video-model-tags span { border: 1px solid var(--border); border-radius: 6px; padding: 2px 6px; font-size: 10px; color: var(--textSec); }
.px-creation-pop h3 { font-size: 16px; font-weight: 550; letter-spacing: -.02em; margin: 0; }
.px-creation-sub { color: var(--textTer); font-size: 11px; line-height: 1.5; margin-top: 5px; }
.px-creation-group + .px-creation-group { margin-top: 24px; }
.px-creation-group-title { font-size: 11px; font-weight: 500; color: var(--textTer); margin-bottom: 10px; }
.px-creation-field { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 42px; }
.px-creation-field > span:first-child { font-size: 12px; color: var(--textSec); }
.px-creation-field > :last-child { max-width: 65%; }
/* Spacing expresses membership: comfortable rows inside named inset groups.
   Values are larger here for legibility, using the same shared controls. */
.px-video-settings {
 --control-font-size: ${TYPE.body}px;
 --control-detail-size: ${TYPE.ui}px;
 --textSec: color-mix(in srgb, var(--text) 84%, transparent);
 --textTer: color-mix(in srgb, var(--text) 72%, transparent);
 display: flex; flex-direction: column; gap: ${RHYTHM.run}px;
}
.px-video-settings-header { display: grid; gap: ${RHYTHM.control}px; padding: 0 ${SPACE[4]}px ${RHYTHM.rows}px; }
.px-video-settings-header h3 { font-size: ${TYPE.h1}px; line-height: 1.25; }
.px-video-settings .px-creation-sub { margin: 0; font-size: ${TYPE.ui}px; line-height: 1.5; }
.px-video-settings .px-creation-group {
 margin: 0; padding: ${SPACE[16]}px; border-radius: 16px;
 border: 1px solid var(--border); background: var(--surfaceInset);
}
.px-video-settings .px-creation-group-title {
 margin: 0; color: var(--text); font-size: ${TYPE.body}px; font-weight: ${W.emphasis}; line-height: 1.4;
}
.px-video-settings .px-creation-group-content { padding-top: ${RHYTHM.rows}px; }
.px-video-settings .px-creation-field { min-height: ${HEIGHT.row + RHYTHM.rows}px; gap: ${RHYTHM.run}px; }
.px-video-settings .px-creation-field > span:first-child { font-size: ${TYPE.body}px; line-height: 1.4; }
.px-video-settings .px-video-canvas { display: flex; justify-content: space-between; gap: ${RHYTHM.rows}px;
 padding-top: ${RHYTHM.rows}px; font-variant-numeric: tabular-nums; }
.px-video-canvas span { color: var(--textSec); white-space: nowrap; }
.px-video-settings .px-video-workload { padding: ${RHYTHM.control}px 0 ${RHYTHM.rows}px; }
.px-video-workload strong { color: var(--textSec); font-weight: ${W.nav}; }
.px-video-settings .px-video-recipe-detail { padding-top: ${RHYTHM.control}px; overflow-wrap: anywhere; }
.px-video-tuning + .px-video-seed-controls { margin-top: ${RHYTHM.run}px; }
.px-video-reset { margin-top: ${RHYTHM.run}px; }
.px-reference-attachments { display: flex; flex-wrap: wrap; gap: 8px; padding: 4px 8px 0; }
.px-reference-attachment { display: flex; align-items: center; gap: 10px; padding: 6px 10px; border: 1px solid var(--accentStr); border-radius: 12px; background: var(--surfaceInset); color: var(--accent); max-width: min(360px, 100%); min-width: 0; box-sizing: border-box; }
.px-reference-attachment img { width: 44px; height: 44px; border-radius: 8px; object-fit: cover; }
.px-reference-attachment-copy { min-width: 0; flex: 1; }
.px-reference-attachment-copy strong { display: block; font-size: 11px; font-weight: 500; }
.px-reference-attachment-copy span { display: block; font-size: 12px; color: var(--textSec); margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.px-video-source-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.px-video-source { display: flex; flex-direction: column; text-align: left; border: 1px solid var(--border); border-radius: 10px; padding: 4px; background: var(--surfaceInset); color: var(--textSec); cursor: pointer; min-width: 0; font-family: inherit; }
.px-video-source:hover { border-color: var(--accent); }
.px-video-source img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 7px; }
.px-video-source span { padding: 6px 3px 3px; font-size: 10px; width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.px-video-lora { padding: 12px; border-radius: 12px; border: 1px solid var(--border); background: var(--surfaceInset); }
.px-video-lora + .px-video-lora { margin-top: 8px; }
.px-video-lora-head { display: flex; align-items: center; gap: 8px; }
.px-video-lora-name { flex: 1; min-width: 0; font-size: 12px; line-height: 1.45; overflow-wrap: anywhere; }
.px-creation-pop :focus-visible, .px-media-tabs :focus-visible, .px-model-catalog :focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
.px-video-notice { margin: 0 10px; min-height: 18px; font-size: 11px; line-height: 1.5; color: var(--textTer); }
.px-video-notice[data-error="true"] { color: var(--error); }
.px-calm .px-creation-pop { backdrop-filter: none; }
@media (max-width: 540px) {
 .px-model-heading { padding: 20px; }
 .px-creation-field { gap: 8px; }
 .px-video-model { padding: 12px; gap: 10px; }
 .px-video-source-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

.px-root .t-dropdown.is-open { will-change: auto; }
.px-root .px-media-tabs .t-tabs-pill { will-change: auto; }
.px-root .px-creation-pop:focus { outline: none; }
.px-root .px-composer-pill { background: transparent !important; border-color: transparent !important; color: var(--textSec) !important; }
.px-root .px-composer-pill:hover, .px-root .px-composer-pill[aria-expanded="true"] {
 background: var(--bg3) !important; color: var(--text) !important;
}
.px-root .px-composer-pill[data-active="true"] { background: var(--accentMut) !important; color: var(--accent) !important; }
.px-composer-menu-heading { display: flex; align-items: center; justify-content: space-between; flex-shrink: 0;
 gap: 12px; margin-bottom: 20px; font-size: 16px; font-weight: 550; letter-spacing: -.02em; }
.px-composer-menu-body { padding: 0 3px 3px; margin: 0 -3px -3px; }
.px-composer-menu .px-composer-row {
 min-height: 40px; padding: 10px 12px !important; margin-bottom: 4px;
 border: 1px solid transparent !important; border-radius: 12px !important; box-shadow: none !important;
 color: var(--text) !important; line-height: 1.4; gap: 10px !important;
}
.px-composer-menu .px-composer-row > svg { flex-shrink: 0; width: 16px; height: 16px; color: var(--textSec); }
.px-composer-menu .px-composer-row[data-selected="true"] { border-color: var(--accent) !important; background: var(--accentMut) !important; }
.px-composer-menu .px-composer-row[data-selected="true"] > svg { color: var(--accent); }
.px-composer-menu .px-composer-row:not(:disabled):hover { border-color: var(--borderHov) !important; }
.px-composer-menu .px-composer-tag { font-family: inherit !important; font-size: 10px !important; max-width: 47%; }
.px-composer-menu .px-character-choice { border: 1px solid var(--border); border-radius: 14px; background: var(--surfaceInset); padding: 4px; margin-top: 8px; }
.px-composer-menu .px-character-choice .px-composer-row { margin: 0; padding: 6px !important; }
.px-character-thumb { width: 42px; height: 42px; border-radius: 10px; object-fit: cover; display: grid; place-items: center; background: var(--bg3); flex-shrink: 0; }
.px-character-name { display: block; font-size: 13px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.px-character-meta { display: block; font-size: 10px; color: var(--textTer); margin-top: 4px; }
.px-composer-menu [aria-label="Reference type"] button { border-radius: 12px !important; min-height: 54px; font-family: inherit; }
.px-composer-menu [aria-label="Reference type"] button > svg { width: 17px; height: 17px; }
.px-root .px-model-catalog .px-composer-row { border-radius: 12px !important; box-shadow: none !important; }
.px-root .px-composer-menu[data-rail="true"] { padding: 16px; }
.px-composer-menu .px-canvas-group + div { margin-top: 20px !important; margin-bottom: 20px !important; }
.px-root .px-model-footer, .px-root .px-model-heading { flex-shrink: 0; }
.px-root .px-video-source:disabled { opacity: .45; cursor: default; }
`;
