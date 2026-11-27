// Switch — THE PIXAL TOGGLE (brief 10.0): a wide, low 42×16 pill with the
// signature dark-ink knob on chartreuse — the inverse of every white-knob
// toggle out there: a wider, lower pill toggle that is unique to Pixal. Lifted
// out of Composer's LoraToggle and MotionDirector's Switch (brief 9.83) as a
// 30×17 accentMut-wash control; 10.0 gave it the control family's geometry:
// OFF is a bg4 track with a hairline border and a bg1 knob, ON is the full
// accent track with the accentInk knob. One recipe now: `on`,
// `onChange(next)`, `disabled`, `label` (the accessible name -
// aria-checked announces the state), `title`. DESIGN.md: never hand-roll a
// control a second time.
//
// The knob rides left:2 + translateX(26px) rather than swapping left/right,
// so the slide is one transform on MOTION.state and never repaints the
// track. The ON track keeps its 1px border (accent on accent, invisible) so
// the padding box - and the knob's 2px inset - is identical in both states.
import { MOTION, RADIUS } from "./design-tokens.js";

// The track's width, for a layout that reserves the switch's column.
export const SWITCH_W = 42;
// The knob sits 2px inside the track's border on every side: the padding box
// is 40x14, so the knob is 10. It was 11 until 2026-09-23, which cannot
// centre in 14 - measured 3px above it and 2px below.
const KNOB = 10;

export const Switch = ({ on, onChange, disabled = false, label, title, className }) => (
  <button type="button" role="switch" aria-checked={!!on} aria-label={label}
    className={className}
    disabled={disabled} title={title} onClick={() => !disabled && onChange(!on)}
    style={{ position: "relative", width: SWITCH_W, height: 16, padding: 0, flex: "none",
             boxSizing: "border-box",
             cursor: disabled ? "default" : "pointer",
             border: `1px solid ${on ? "var(--accent)" : "var(--borderStr)"}`,
             borderRadius: RADIUS.pill, opacity: disabled ? 0.5 : 1,
             background: on ? "var(--accent)" : "var(--bg4)",
             transition: `background ${MOTION.state}, border-color ${MOTION.state}` }}>
    <span aria-hidden="true" style={{ position: "absolute", top: 2, left: 2,
      width: KNOB, height: KNOB, borderRadius: "50%", boxSizing: "border-box",
      background: on ? "var(--accentInk)" : "var(--bg1)",
      border: `1px solid ${on ? "transparent" : "var(--borderStr)"}`,
      transform: on ? `translateX(${SWITCH_W - 2 - 2 * 2 - KNOB}px)` : "none",
      transition: `transform ${MOTION.state}, background ${MOTION.state}, ` +
                  `border-color ${MOTION.state}` }} />
  </button>
);
