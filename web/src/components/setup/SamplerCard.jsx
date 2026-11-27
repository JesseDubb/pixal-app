import { useEffect, useState } from "react";
import { CaretLeft, CaretRight, SlidersHorizontal, Star } from "@phosphor-icons/react";
import { FONT, W, TYPE, SPACE, RADIUS, MOTION, ICON } from "../../lib/design-tokens.js";
import { SegmentedControl } from "../../lib/SegmentedControl.jsx";
import { MiniSlider } from "../../lib/MiniSlider.jsx";
import { AccordionPanel, AccordionChevron } from "../../lib/Accordion.jsx";
import { Picker } from "../../lib/Picker.jsx";
import { InfoTip } from "../InfoTip.jsx";
import { tuningLine } from "../../lib/names.js";
import { Bar, PickerGhost, SegGhost, SkeletonStyle } from "../Skeleton.jsx";
import { forgetCombo, starCombo, styleSampler } from "../../transport.js";

// The rail's card geometry, on the 8-point grid. A full card's header is
// two CARD_LINE lines; a compact card's is one CARD_CONTROL line. The lead
// column (grip, load number or icon) is one width in every card, so every
// name in the column starts on the same x.
const CARD_PAD = SPACE[8];
const CARD_LINE = 16;
const CARD_HEAD = 2 * CARD_LINE;
const CARD_CONTROL = 24;
const CARD_LEAD = 24;
const CARD_ICON = 16;
// Borders eat layout; a hairline painted inside the box does not.
const HAIRLINE = "inset 0 0 0 1px var(--border)";
const DIVIDER = "inset 0 1px 0 0 var(--border)";
// A pinned card's parts (recipe, sampler): the icon centred in the lead
// column, a title line over one line of what the card does, the chevron.
const CardLead = ({ children }) => (
  <span style={{ width: CARD_LEAD, height: CARD_HEAD, flexShrink: 0, display: "inline-flex",
                 alignItems: "center", justifyContent: "center", color: "var(--accent)" }}>
    {children}
  </span>
);
const CARD_HEAD_ROW = { display: "flex", alignItems: "center", gap: SPACE[8], minWidth: 0,
                        minHeight: CARD_HEAD };
const CARD_TITLE = { display: "flex", alignItems: "center", gap: SPACE[6], height: CARD_LINE,
                     fontSize: TYPE.body, lineHeight: `${CARD_LINE}px`, fontWeight: W.nav,
                     color: "var(--text)", overflow: "hidden", whiteSpace: "nowrap" };
const CARD_SUMMARY = { fontSize: TYPE.label, lineHeight: `${CARD_LINE}px`, height: CARD_LINE,
                       overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
const CARD_CHEVRON = { height: CARD_CONTROL, width: CARD_CONTROL, display: "inline-flex",
                       alignItems: "center", justifyContent: "center", flexShrink: 0, padding: 0,
                       border: "none", boxShadow: HAIRLINE, borderRadius: RADIUS.control,
                       cursor: "pointer", background: "var(--bg2)", color: "var(--textTer)" };
// A card's drawer opens under its header behind a divider with 8 above and
// 8 below it; the card's own padding is the 8 under the last control.
const CARD_DRAWER = { display: "flex", flexDirection: "column", marginTop: SPACE[8],
                      paddingTop: SPACE[8], boxShadow: DIVIDER };

// ── quick tuning ─────────────────────────────────────────────────────────────
// Under the LoRA explorer: Sampler, Scheduler and Steps for advanced users,
// minimized by default. One card under the recipe card, closed to a single line stating the schedule
// the render will run at. Which boxes exist, their options and the model's
// own recommendation all come from /api/styles/sampler for the base+model
// pair - the same answer the style editor gets - so nothing here can offer a
// value the graph would refuse. Sparse overrides, like the dials: a key rides
// only while it deviates from what the recipe (or the selected style) runs at.
const TUNE_STEPS = { min: 1, max: 40, step: 1 };
const TUNE_CFG = { min: 1, max: 10, step: 0.5 };
const TUNE_ETA = { min: 0, max: 1, step: 0.05 };
// ModelSamplingAuraFlow accepts 0-100; nothing useful on Z-Image lives
// above 8, and a slider dead over 92% of its travel is not a control.
const TUNE_SHIFT = { min: 0.5, max: 8, step: 0.25 };
// The Picker's value must always name a row it holds, so a pair that is not on
// the shelf rides in under this id rather than falling back to a placeholder.
const COMBO_OFF_SHELF = "__pixal_off_shelf__";

// ── the combo shelf ──────────────────────────────────────────────────────────
// Save the sampler x scheduler combos you like right in the sampler card, have
// them loaded up, and step through the combo presets with left/right arrows.
//
// The bar is NOT a second selection state. It reads the pair that will actually
// render - the same two values the Pickers under it show - and the arrows walk a
// shelf to change it. So a community row, the recipe's own pair and two Pickers
// set by hand all read the same way, there is nothing to keep in sync, and the
// star keeps whichever one you are on. The counter reads "–" when the current
// pair is off the shelf, which is a state, not an error.
//
// MotionDirector's `Stepper` is the nearest shared control and does not fit: it
// walks an integer between a min and a max with dead ends at both, this walks a
// wrapping list of named rows and carries provenance and a keep action. Same
// family though - if a third arrow-stepper turns up, that is the one to lift
// into web/src/lib/ and delete both.
// The control family's VALUE PILL, square: 24px, bg3, pill radius - the same
// body as the Picker between them, so the bar reads as one control and not as
// two ghost buttons flanking a real one.
const COMBO_BTN = {
  width: 24, height: 24, padding: 0, flexShrink: 0,
  display: "inline-flex", alignItems: "center", justifyContent: "center",
  border: "1px solid var(--border)", borderRadius: RADIUS.pill,
  background: "var(--bg3)",
  // Colour only. A hover that resized this would move it out from under the
  // cursor at 239 Hz and oscillate (DESIGN.md).
  transition: `color ${MOTION.hover}, border-color ${MOTION.hover}, background ${MOTION.hover}`,
};
const ComboShelf = ({ options, value, note, error, saved, busy, canStar,
                      onStep, onPick, onStar }) => {
  const steppable = options.length > 1;
  const arrow = (dir, Icon, label) => (
    <button type="button" disabled={!steppable} onClick={() => onStep(dir)}
      aria-label={label}
      title={steppable ? label : "nothing to step through on this recipe yet"}
      style={{ ...COMBO_BTN, cursor: steppable ? "pointer" : "default",
               background: steppable ? "var(--bg3)" : "transparent",
               color: steppable ? "var(--textSec)" : "var(--textMut)" }}>
      <Icon size={ICON.disclosure} weight="bold" />
    </button>
  );
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: SPACE[6] }}>
      {/* Arrows adjacent rather than bracketing the value: auditioning is a lot
          of alternating clicks, and one spot to aim at beats two. Both stay the
          same 24px as the Picker beside them so the row has one rhythm. */}
      <div role="group" aria-label="sampler combos"
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();          // never let the arrows scroll the panel too
          if (steppable) onStep(e.key === "ArrowRight" ? 1 : -1);
        }}
        style={{ display: "flex", alignItems: "center", gap: SPACE[6] }}>
        {arrow(-1, CaretLeft, "previous combo")}
        {arrow(1, CaretRight, "next combo")}
        {/* The list under it is the whole shelf, grouped and searchable, so
            walking twenty rows one arrow at a time is a choice, not the only
            way through. No position counter: the group and the rank in the
            line below already say where this pair sits. */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <Picker label="combo" value={value} options={options} onChange={onPick} />
        </div>
        <button type="button" onClick={onStar} disabled={busy || !canStar}
          aria-pressed={saved}
          aria-label={saved ? "forget this combo" : "keep this combo"}
          title={!canStar ? "pick a sampler and a scheduler first"
                 : saved ? "Forget this combo" : "Keep this combo"}
          style={{ ...COMBO_BTN,
                   cursor: busy || !canStar ? "default" : "pointer",
                   borderColor: saved ? "var(--accent)" : "var(--border)",
                   background: saved ? "var(--accentMut)"
                             : canStar ? "var(--bg3)" : "transparent",
                   color: saved ? "var(--accent)"
                        : canStar ? "var(--textTer)" : "var(--textMut)" }}>
          <Star size={12} weight={saved ? "fill" : "regular"} />
        </button>
      </div>
      {/* One line, always present: where this pair came from, or why the last
          click did not take. Starring must not reflow the card. */}
      <span aria-live="polite" title={error || note} style={{
        fontSize: TYPE.micro, lineHeight: 1.4, minHeight: 14, overflow: "hidden",
        textOverflow: "ellipsis", whiteSpace: "nowrap",
        color: error ? "var(--error)" : "var(--textMut)" }}>
        {error || note}
      </span>
    </div>
  );
};
// One sampler seat per (recipe, model), shared by every mount of the card
// - a minimized card must not feel gone, and it must not load several times.
// Stale-while-revalidate: a mount paints the cached seat at once
// while the fetch refreshes it behind, and only an ok answer ever writes
// here - so a failed fetch can never evict a seat, or the skeleton's place.
// "|" cannot appear in a recipe id or a model rel (illegal in a filename).
const seatCache = new Map();
const seatKey = (recipeId, model) => recipeId + "|" + (model || "");
// One labelled control of a sampler card. `home` is the recipe's own value
// when the field is overridden - the way back, right-aligned on ONE line so a
// wrapped mark can never push the control down.
const TuneField = ({ label, tip, home, children }) => (
  <div style={{ display: "flex", flexDirection: "column", gap: SPACE[4], minWidth: 0 }}>
    <span style={{ fontSize: TYPE.label, fontWeight: W.label, color: "var(--textSec)",
                   display: "flex", alignItems: "center", gap: SPACE[6], minWidth: 0,
                   height: 16, whiteSpace: "nowrap", overflow: "hidden" }}>
      {label}{tip}
      {home !== undefined && (
        <span title={`back to ${home}`} style={{ marginLeft: "auto", minWidth: 0,
          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
          fontFamily: "ui-monospace, Consolas, monospace", fontSize: TYPE.micro,
          color: "var(--textMut)" }}>recipe {home}</span>
      )}
    </span>
    {children}
  </div>
);

// The sampler card's frame: icon, title, the one-line schedule that will run
// (accent while overridden), the chevron, and the fold. The recipe card and
// the video card render the same frame so the rail reads the same whatever
// the model is.
const TuneCardFrame = ({ rowBase, open, onToggle, summary, prefix, emphasis, tip, children }) => (
  <div style={{ ...rowBase, display: "flex", flexDirection: "column",
                alignItems: "stretch", gap: 0, marginBottom: SPACE[8] }}>
    <div style={CARD_HEAD_ROW}>
      <CardLead><SlidersHorizontal size={CARD_ICON} weight="duotone" /></CardLead>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={CARD_TITLE}>
          Sampler
          <InfoTip text={tip} />
        </div>
        <div title={summary}
             style={{ ...CARD_SUMMARY, fontFamily: "ui-monospace, Consolas, monospace",
                      color: emphasis ? "var(--accent)" : "var(--textTer)" }}>
          {prefix}{summary}
        </div>
      </div>
      <button type="button" onClick={onToggle} aria-expanded={open}
        aria-label="sampler settings" title={open ? "collapse sampler settings" : "expand sampler settings"}
        style={CARD_CHEVRON}>
        <AccordionChevron open={open} />
      </button>
    </div>
    <AccordionPanel open={open}>
      <div style={{ ...CARD_DRAWER, gap: SPACE[16] }}>
        {children}
      </div>
    </AccordionPanel>
  </div>
);

// Every sampler Reset - the card's own "recipe" segment and the Setup rail's
// Render tab - is this: null written for each override that is set.
const clearTuning = (keys, overrides, onTuning) =>
  keys.forEach((k) => { if (overrides[k] !== undefined) onTuning(k, null); });

const TuningCard = ({ recipeId, model, styleTuning, overrides, onTuning, rowBase,
                      open, onToggle, onSeat = null }) => {
  // The cache IS the seat state; the tick only asks React to read it again.
  // A keyed read swaps seats in the SAME render a recipe change happens in -
  // no frame of the old recipe's numbers, no flash of skeleton over a seat
  // already fetched.
  const [, setSeatTick] = useState(0);
  const seat = recipeId ? seatCache.get(seatKey(recipeId, model)) : null;
  // Both belong to the combo shelf's star and both must be declared BEFORE the
  // early returns below - a hook after a conditional return is a hook that
  // stops being called the moment the seat goes away.
  // The star a click asked for, until the server answers: {pair, saved}.
  const [comboPending, setComboPending] = useState(null);
  const [comboErr, setComboErr] = useState(null);
  useEffect(() => {
    let live = true;
    if (!recipeId) return undefined;
    const key = seatKey(recipeId, model);
    styleSampler(recipeId, model || "")
      .then((d) => {
        if (!d?.ok) return;       // error answer: the stale seat (or skeleton) holds
        seatCache.set(key, d);    // cache even if unmounted - the next mount is free
        if (live) {
          setSeatTick((t) => t + 1);
          // The owner reads the same cache (the rail's Render tab greys on an
          // untunable seat), so it re-reads too.
          onSeat?.();
        }
      })
      .catch(() => {});           // sidecar away: the skeleton keeps the card's place
    return () => { live = false; };
  }, [recipeId, model]);
  // A stale "could not save that" must not outlive the recipe it was about.
  useEffect(() => { setComboErr(null); }, [recipeId, model]);
  if (!recipeId) return null;
  // Three states, and only a LOADED seat may hide the card: while the seat is
  // still unknown, a skeleton shell holds the card's real geometry - header,
  // ghost summary line, working chevron - so minimizing the composer mid-load
  // never reads as the sampler panel being gone.
  if (!seat) return (
    <div style={{ ...rowBase, display: "flex", flexDirection: "column",
                  alignItems: "stretch", gap: 0, marginBottom: SPACE[8] }}>
      <SkeletonStyle />
      <div style={CARD_HEAD_ROW}>
        <CardLead><SlidersHorizontal size={CARD_ICON} weight="duotone" /></CardLead>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={CARD_TITLE}>
            Sampler
          </div>
          {/* The summary line's own metrics, so the swap to real text is
              opacity-only - nothing below this card moves when it lands. */}
          <div style={{ ...CARD_SUMMARY, display: "flex", alignItems: "center" }}>
            <Bar w="55%" h={10} />
          </div>
        </div>
        <button type="button" onClick={onToggle} aria-expanded={open}
          aria-label="sampler settings" title={open ? "collapse sampler settings" : "expand sampler settings"}
          style={CARD_CHEVRON}>
          <AccordionChevron open={open} />
        </button>
      </div>
      <AccordionPanel open={open}>
        <div style={{ ...CARD_DRAWER, gap: SPACE[16] }}>
          <SegGhost segments={3} />
          {["sampler", "scheduler"].map((k) => (
            <div key={k} style={{ display: "flex", flexDirection: "column",
                                  gap: SPACE[4], minWidth: 0 }}>
              <span style={{ height: 16, display: "flex", alignItems: "center" }}>
                <Bar w={64} h={11} />
              </span>
              <PickerGhost />
            </div>
          ))}
        </div>
      </AccordionPanel>
    </div>
  );
  if (!seat.tunable) return null;
  const keys = seat.keys || [];
  const has = (k) => keys.includes(k);
  const choices = seat.options || {};
  // Home = what runs untouched: the recipe's authored numbers under the
  // selected style's saved tuning. An override equal to home is no override.
  const home = { ...(seat.defaults || {}), ...(styleTuning || {}) };
  const resolved = { ...home, ...overrides };
  // A stock name on a RES4LYF seat swaps to a KSampler, which has no eta, so
  // the value is dropped at build (2026-09-14: two renders asked for 0.6 and
  // ran without it). The server names those samplers; Eta greys on them and
  // stays off the line that says what will render.
  const etaIdle = (seat.eta_ignored || []).includes(resolved.sampler_name);
  const shown = etaIdle ? { ...resolved, eta: 0 } : resolved;
  const isSet = (k) => overrides[k] !== undefined;
  const any = keys.some(isSet);
  const change = (k, v) => onTuning(k, v === home[k] ? null : v);
  const reset = () => clearTuning(keys, overrides, onTuning);
  const reco = seat.recommended;
  const applyReco = () => {
    if (!reco) return;
    for (const k of keys)
      if (reco[k] !== undefined && !(k === "cfg" && seat.cfg_locked)) change(k, reco[k]);
  };
  const recoLine = reco ? tuningLine(reco) : "";
  // The curated pairs (2026-08-31). "model" reads the model page's own
  // "Recommended settings" line, which 3 of 51 models here carry and none of
  // them are Krea 2 or MiniMax H3 - so that segment has never been clickable
  // on the two families in daily use, and a hundred and eighty-two RES4LYF
  // sampler names is not a list anyone picks a good one out of. These are.
  const presets = seat.presets || [];
  const presetOn = (p) => Object.entries(p.tuning)
    .every(([k, v]) => resolved[k] === v);
  const applyPreset = (p) => {
    for (const [k, v] of Object.entries(p.tuning))
      if (keys.includes(k)) change(k, v);
  };
  // The shelf (2026-09-02). Its position is DERIVED from the pair that will
  // render, never stored: whatever set sampler_name and scheduler - an arrow, a
  // preset pill, a Picker, the recipe itself - the bar says the same thing.
  const shelf = seat.combos || [];
  const canShelf = has("sampler_name") && has("scheduler");
  const samePair = (t) => !!t && t.sampler_name === resolved.sampler_name
                          && t.scheduler === resolved.scheduler;
  const comboIndex = shelf.findIndex((c) => samePair(c.tuning));
  const onShelf = comboIndex >= 0 ? shelf[comboIndex] : null;
  const comboSaved = onShelf?.source === "saved";
  const canStar = !!(resolved.sampler_name && resolved.scheduler);
  const comboPairKey = `${resolved.sampler_name || ""} ${resolved.scheduler || ""}`;
  const stepCombo = (dir) => {
    if (!shelf.length) return;
    // Off the shelf, forward opens at the top and back opens at the end; on it,
    // both wrap. Yours are first, so one step back from the top is never a dead
    // end and the ones you kept are always two clicks away.
    setComboErr(null);
    applyPreset(shelf[comboIndex < 0 ? (dir > 0 ? 0 : shelf.length - 1)
                                     : (comboIndex + dir + shelf.length) % shelf.length]);
  };
  const toggleCombo = async () => {
    if (!canStar || comboPending) return;
    // The star flips on the click and the server's shelf confirms it; a dimmed
    // star waiting on the answer read as a freeze. A
    // refusal puts it back and says why on the line below.
    setComboPending({ pair: comboPairKey, saved: !comboSaved });
    setComboErr(null);
    try {
      const call = comboSaved ? forgetCombo : starCombo;
      const d = await call(recipeId, model || "", resolved.sampler_name, resolved.scheduler);
      // The server answers with the whole shelf rather than the one row, so the
      // card never has to guess where a new pair landed in the order.
      if (d?.ok) {
        const key = seatKey(recipeId, model);
        const cur = seatCache.get(key);
        if (cur) seatCache.set(key, { ...cur, combos: d.combos || [] });
        setSeatTick((t) => t + 1);
      }
      else setComboErr({ pair: comboPairKey, message: d?.error || "That pair could not be saved." });
    } catch {
      setComboErr({ pair: comboPairKey, message: "Pixal did not answer - the pair was not saved." });
    } finally {
      setComboPending(null);
    }
  };
  const starShown = comboPending?.pair === comboPairKey ? comboPending.saved : comboSaved;
  // One line under the bar, always present so a star cannot reflow the card.
  const comboNote = onShelf ? onShelf.note
    : !canStar ? "Pick a sampler and a scheduler."
    : !isSet("sampler_name") && !isSet("scheduler") ? "The recipe's own pair."
    : shelf.length ? "Not on the shelf. The star keeps it."
    : "Nothing kept yet. The star keeps this pair.";
  // An error belongs to the pair it was about, so moving off that pair retires
  // it. Cheaper and more honest than a timer, and it cannot outlive its subject.
  const comboError = comboErr?.pair === comboPairKey ? comboErr.message : "";
  // The whole shelf as a list, with the current pair carried in its own group
  // when it is not on the shelf - the Picker's value must always name a row, or
  // the trigger falls back to a placeholder and stops saying what will render.
  const comboOptions = [
    ...(onShelf || !canStar ? [] : [{
      id: COMBO_OFF_SHELF, group: "This render", description: comboNote,
      label: tuningLine({ sampler_name: resolved.sampler_name,
                          scheduler: resolved.scheduler }) }]),
    ...shelf.map((c) => ({
      id: c.id, label: tuningLine(c.tuning), description: c.detail || c.note,
      group: c.source === "saved" ? "Yours" : "Community" })),
  ];
  const pickCombo = (id) => {
    const row = shelf.find((c) => c.id === id);
    if (!row) return;                    // "This render" is where you already are
    setComboErr(null);
    applyPreset(row);
  };
  const recoActive = !!reco && keys.every((k) => reco[k] === undefined || resolved[k] === reco[k]);
  const field = (label, k, control, tip) => (
    <TuneField label={label} tip={tip} home={isSet(k) ? home[k] : undefined}>{control}</TuneField>
  );
  // Grouped when the seat offers two families (RES4LYF's own list, then the
  // stock KSampler's - a pick from the second swaps the node at render time).
  const groupOf = (k) => {
    const map = new Map();
    for (const g of (seat.groups || {})[k] || [])
      for (const id of g.ids || []) map.set(id, g.label);
    return map;
  };
  const select = (k) => (choices[k] || []).length ? (
    <Picker label={k} value={resolved[k]}
      options={(() => { const gm = groupOf(k);
        return choices[k].map((v) => ({ id: v, label: v, group: gm.get(v) })); })()}
      onChange={(v) => change(k, v)} />
  ) : (
    <span style={{ fontSize: TYPE.label, color: "var(--textMut)" }}>{resolved[k]}</span>
  );
  return (
    <TuneCardFrame rowBase={rowBase} open={open} onToggle={onToggle}
      summary={tuningLine(shown)} prefix={!any && "follows the recipe · "} emphasis={any}
      tip={"Sampler, scheduler and step overrides for this render, on "
        + "this recipe. “model” applies the settings from the model's own page. Save "
        + "the composer as a style to keep them; another recipe or style starts clean."}>
          <SegmentedControl variant="flex" size="sm" ariaLabel="tuning preset"
            value={!any ? "recipe" : recoActive ? "model" : "custom"}
            onChange={(v) => { if (v === "recipe") reset(); else if (v === "model") applyReco(); }}
            options={[
              { v: "recipe", label: "recipe", title: "the recipe's own schedule" },
              { v: "model", label: "model", disabled: !reco,
                title: reco ? `the model page recommends ${recoLine}`
                            : presets.length
                              ? "this model's page lists no settings - the "
                                + "presets below are measured instead"
                              : "no recommendation on the model page" },
              { v: "custom", label: "custom", disabled: !any || recoActive,
                title: "your own settings" },
            ]} />
          {!!presets.length && (
            <div style={{ display: "flex", flexDirection: "column", gap: SPACE[6] }}>
              <span style={{ fontSize: TYPE.micro, fontWeight: W.heading,
                             color: "var(--textTer)" }}>
                Presets
              </span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: SPACE[4] }}>
                {presets.map((p) => {
                  const on = presetOn(p);
                  return (
                    <button key={p.id} type="button" onClick={() => applyPreset(p)}
                      title={`${tuningLine(p.tuning)}\n\n${p.note}`}
                      style={{
                        height: 22, padding: `0 ${SPACE[10]}px`,
                        borderRadius: RADIUS.pill,
                        border: `1px solid ${on ? "var(--accent)" : "var(--border)"}`,
                        background: on ? "var(--accentMut)" : "transparent",
                        color: on ? "var(--accent)" : "var(--textSec)",
                        fontFamily: FONT, fontSize: TYPE.label,
                        fontWeight: on ? W.nav : W.body,
                        cursor: "pointer", whiteSpace: "nowrap",
                      }}>
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {reco && (
            <div title={reco._text}
                 style={{ fontSize: TYPE.micro, color: "var(--textMut)",
                          fontFamily: "ui-monospace, Consolas, monospace",
                          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              model page · {recoLine}
            </div>
          )}
          {/* Directly above the two Pickers it drives, so pressing an arrow and
              watching both fields change is one glance, not two. */}
          {canShelf && (
            <div style={{ display: "flex", flexDirection: "column", gap: SPACE[6] }}>
              <span style={{ display: "flex", alignItems: "center", gap: SPACE[6],
                             fontSize: TYPE.micro, fontWeight: W.heading,
                             color: "var(--textTer)" }}>
                Combos
                <InfoTip text={"Sampler and scheduler pairs to try, stepped with the "
                  + "arrows. Yours come first, then the MiniMax H3 community table ranked on "
                  + "graphic quality - two to five votes a row, so read those as leads to "
                  + "render, not as measurements. The star keeps the pair you are on, "
                  + "whatever set it, and keeps it for every recipe on this model family."} />
              </span>
              <ComboShelf options={comboOptions} saved={starShown}
                value={onShelf ? onShelf.id : COMBO_OFF_SHELF}
                note={comboNote} error={comboError} busy={!!comboPending} canStar={canStar}
                onStep={stepCombo} onPick={pickCombo} onStar={toggleCombo} />
            </div>
          )}
          {/* Full width each: RES4LYF's names ("exponential/res_3s_non-monotonic")
              need the whole rail, and so does the list that opens under them. */}
          <div style={{ display: "grid", gap: SPACE[8], gridTemplateColumns: "1fr" }}>
            {has("sampler_name") && field("Sampler", "sampler_name", select("sampler_name"))}
            {has("scheduler") && field("Scheduler", "scheduler", select("scheduler"))}
          </div>
          {has("steps") && field("Steps", "steps",
            <MiniSlider value={resolved.steps} {...TUNE_STEPS} resetTo={home.steps}
              emphasis={isSet("steps")} ariaLabel="steps"
              format={(v) => String(Math.round(v))}
              onChange={(v) => change("steps", Math.round(v))} />)}
          {has("cfg") && (
            <div style={{ opacity: seat.cfg_locked ? 0.55 : 1 }}>
              {field("CFG", "cfg",
                <MiniSlider value={resolved.cfg} {...TUNE_CFG} resetTo={home.cfg}
                  disabled={!!seat.cfg_locked} emphasis={isSet("cfg")} ariaLabel="cfg"
                  format={(v) => Number(v).toFixed(1)}
                  onChange={(v) => change("cfg", Math.round(v * 2) / 2)} />,
                seat.cfg_locked && (
                  <InfoTip text={"Distilled build - guidance is baked in at cfg 1. "
                    + "Above 1 doubles the render time and burns the image, so it stays put."} />
                ))}
            </div>
          )}
          {has("shift") && field("Shift", "shift",
            <MiniSlider value={resolved.shift} {...TUNE_SHIFT} resetTo={home.shift}
              emphasis={isSet("shift")} ariaLabel="shift"
              format={(v) => Number(v).toFixed(2)}
              onChange={(v) => change("shift", Math.round(v * 4) / 4)} />,
            <InfoTip text={"How much of the schedule is spent on "
              + "composition rather than detail. Lower locks the layout early "
              + "and sharpens texture; higher rearranges more and comes out "
              + "softer. Raise it as you raise resolution."} />)}
          {has("eta") && (
            <div style={{ opacity: etaIdle ? 0.55 : 1 }}>
              {field("Eta", "eta",
                <MiniSlider value={resolved.eta || 0} {...TUNE_ETA} resetTo={home.eta || 0}
                  disabled={etaIdle} emphasis={isSet("eta")} ariaLabel="eta"
                  format={(v) => Number(v).toFixed(2)}
                  onChange={(v) => change("eta", Math.round(v * 20) / 20)} />,
                <InfoTip text={etaIdle
                  ? `${resolved.sampler_name} runs on ComfyUI's KSampler, which has no eta. `
                    + "Pick a RES4LYF sampler to use it."
                  : "How much fresh noise an SDE sampler re-injects each step "
                    + "(0 = none). Only SDE samplers read it."} />)}
            </div>
          )}
    </TuneCardFrame>
  );
};

// The video rail's sampler card (2026-09-16). The same frame as the recipe
// card, fed by lib/video-draft's videoRailSeat instead of a fetched recipe
// seat. H3's Quality and Turbo modes are its presets: a Turbo mode carries
// its own sampler and schedule, so the card states them and keeps them;
// Quality opens the pickers. LTX has no schedule of its own to show, and the
// seat is null there, so the card stays away rather than showing a blank.
export const VideoTuningCard = ({ seat, onSpeed, onTuning, rowBase, open, onToggle }) => {
  if (!seat) return null;
  const keys = ["sampler_name", "scheduler", "steps"];
  const overrides = seat.tunable ? (seat.overrides || {}) : {};
  const resolved = { ...seat.home, ...overrides };
  const isSet = (k) => overrides[k] !== undefined;
  const any = keys.some(isSet);
  const change = (k, v) => onTuning(k, v === seat.home[k] ? null : v);
  const mode = seat.speeds.find((s) => s.id === seat.speed) || { label: seat.speed };
  const choices = { sampler_name: seat.samplers, scheduler: seat.schedulers };
  const select = (k) => seat.tunable && (choices[k] || []).length > 1 ? (
    <Picker label={k} value={resolved[k]}
      options={choices[k].map((v) => ({ id: v, label: v }))}
      onChange={(v) => change(k, v)} />
  ) : (
    <span style={{ fontSize: TYPE.label, color: "var(--textMut)" }}>{resolved[k]}</span>
  );
  const field = (label, k, control) => (
    <TuneField label={label} home={isSet(k) ? seat.home[k] : undefined}>{control}</TuneField>
  );
  return (
    <TuneCardFrame rowBase={rowBase} open={open} onToggle={onToggle}
      summary={`${mode.label} · ${tuningLine(resolved)}`}
      prefix={!any && "follows the recipe · "} emphasis={any}
      tip={"The schedule this clip renders on. Quality opens the sampler, scheduler "
        + "and steps; a Turbo mode brings its own and keeps them. Remembered per "
        + "video model in this browser."}>
      {seat.speeds.length > 1 && (
        <SegmentedControl variant="flex" size="sm" ariaLabel="video recipe"
          value={seat.speed} onChange={onSpeed}
          // Four segments share the rail's width: a parenthesised qualifier
          // ("Turbo v4 (old)") clips, so it moves to the title with the gloss.
          options={seat.speeds.map((s) => ({ v: s.id,
            label: String(s.label || s.id).replace(/\s*\(.*\)\s*$/, ""),
            title: [s.label, s.gloss].filter(Boolean).join(" — ") }))} />
      )}
      <div style={{ display: "grid", gap: SPACE[8], gridTemplateColumns: "1fr" }}>
        {field("Sampler", "sampler_name", select("sampler_name"))}
        {field("Scheduler", "scheduler", select("scheduler"))}
      </div>
      {field("Steps", "steps", seat.tunable ? (
        <MiniSlider value={resolved.steps} {...TUNE_STEPS} resetTo={seat.home.steps}
          emphasis={isSet("steps")} ariaLabel="steps"
          format={(v) => String(Math.round(v))}
          onChange={(v) => change("steps", Math.round(v))} />
      ) : (
        <span style={{ fontSize: TYPE.label, color: "var(--textMut)" }}>{resolved.steps}</span>
      ))}
      {!seat.tunable && (
        <div style={{ fontSize: TYPE.micro, color: "var(--textMut)",
                      fontFamily: "ui-monospace, Consolas, monospace" }}>
          {mode.label} sets its sampler and schedule
        </div>
      )}
    </TuneCardFrame>
  );
};

export { CARD_PAD, CARD_LINE, CARD_HEAD, CARD_CONTROL, CARD_LEAD, CARD_ICON, HAIRLINE, DIVIDER, CardLead, CARD_HEAD_ROW, CARD_TITLE, CARD_SUMMARY, CARD_CHEVRON, CARD_DRAWER, TUNE_STEPS, TUNE_CFG, TUNE_ETA, TUNE_SHIFT, COMBO_OFF_SHELF, COMBO_BTN, ComboShelf, seatCache, seatKey, TuneField, TuneCardFrame, clearTuning, TuningCard };
