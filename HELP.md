# Pixal — the manual

Pixal is a chat window that drives a ComfyUI install on your own PC. You say
what you want to see; it picks the model, writes the prompt, builds the graph,
renders it, and puts the result in the conversation. Images and video happen
on your GPU, and the files land on your disk.

This manual walks the app the way you meet it: install, first render, the
buttons on a result, video, upscaling, every Settings control, the chat brain,
using it from another device, and what to do when something is wrong. Every
label and message quoted here is the text you will actually see on screen.

---

## 1. Quick start

### Install

1. Download the installer (`Pixal-Setup-…-win-x64.exe`) from getpixal.com and
   run it. You need Windows 10 (1809 or newer), 64-bit, and an NVIDIA GPU
   with driver 580 or newer. Setup checks the driver before it lets you
   continue; with no NVIDIA driver it stops with "No NVIDIA driver responded.
   Pixal renders on NVIDIA GPUs. If you have one, install its driver from
   nvidia.com and run Setup again."
2. The welcome page tells you what you are looking at: "Pixal is a studio for
   making images and video on your own machine. This installs Pixal itself,
   then downloads ComfyUI and the models you choose. Everything stays on this
   computer - nothing is uploaded."
3. Accept the license. It is a source-available license: you can run Pixal
   for any purpose and your renders are yours, but you cannot pass the
   software itself on. (The full text is in `LICENSE`; the FAQ at the bottom
   of this manual covers the commercial-use question.)
4. Choose where Pixal lives. The default is
   `C:\Users\<you>\AppData\Local\Programs\Pixal`. It never asks for admin.
5. Choose what to download. The setup type "Everything (recommended)" ticks
   all five components; "Choose what to download" lets you untick. The wizard
   lists each with its size: **Anima — anime** (5.2 GB), **Anima Turbo**
   (3.9 GB), **Z-Image Turbo — general** (19.3 GB), **Qwen Image Edit —
   editing** (24.7 GB), and **Local chat brain — Qwen3.5 9B VL (uncensored)**
   (6.1 GB, the HauhauCS Aggressive Q4_K_M build with its vision projector:
   https://huggingface.co/HauhauCS/Qwen3.5-9B-Uncensored-HauhauCS-Aggressive).
   Re-running **Pixal Setup** later describes them in its own
   words — "The whole anime lane. Stock ComfyUI nodes only, nothing to
   install but the weights.", "The everything-else model: photographic,
   painterly, fast, 8 steps.", "Type a change in plain words and the frame
   comes back changed." — and adds one model family the wizard cannot fetch:
   **Krea 2 — photoreal** lives on Civitai behind a login. "Civitai, and
   behind a login. The installer will not pretend it can fetch these." Pixal
   works without it; add it later if you want the photoreal model.
6. Tell it where ComfyUI is. "If you already have ComfyUI, point Pixal at
   it - nothing inside it is changed except the node packs Pixal needs. If
   you do not have it, Pixal will install its own copy at this location."
   A fresh ComfyUI is about 9 GB before models.
7. Decide whether you want a desktop shortcut ("Create a desktop shortcut")
   and let it run. The progress page is headed "Setting up" and says
   "Downloading ComfyUI and the models you chose. This resumes if it is
   interrupted - you can close Setup and run it again without losing work."
   That is literal: every interrupted download picks up where it stopped.
8. When it finishes you get "Pixal is ready" with "Open Pixal now" ticked.
   Finish opens the app.

Setup leaves three things on your machine: Pixal itself, a ComfyUI (yours or
a fresh portable one), and the model weights inside that ComfyUI's `models`
folders. Start Menu gets **Pixal**, **Pixal Setup** ("Add or repair ComfyUI
and models" — run it again to add components later) and **Uninstall Pixal**.

### First launch

1. Open Pixal from the shortcut. There is no console window; after a moment
   an app window opens at `http://127.0.0.1:8190` (a Chrome app window if
   Chrome is installed, otherwise your default browser).
2. Starting Pixal starts ComfyUI. While it boots you see a full-screen card
   headed **"Starting ComfyUI"** with a progress bar and a note naming the
   real stage it is in — "waking Python", "prestart hooks", "loading node
   packs", "final checks", then "starting the web server". The right end of
   the bar shows elapsed versus expected, like `12s / ~45s`. The expected
   number is calibrated: Pixal remembers how long the last boot actually took
   on this machine and uses that. Until it has measured one, it estimates 45
   seconds; a cold start is typically in the 30–60 second range.
3. If the estimate passes and ComfyUI is still loading, the note changes to
   "cold cache — still loading". Nothing is wrong; big models simply take a
   while the first time.
4. When ComfyUI answers, the boot screen lifts and you are in the chat.

If you installed Pixal by hand rather than through the installer, the very
first screen is a one-step setup instead: "Point me at your ComfyUI install."
Type or paste the folder (the placeholder shows the shape:
`D:\ComfyUI_windows_portable`) and press **allow scan**. The line under it
tells you exactly what happens next: "pixal reads model filenames from that
install's models folder (plus anything in its extra_model_paths.yaml) —
nothing else is touched, nothing leaves this machine." It scans ("scanning
models…"), reports "SUCCESS" or "scan complete", and drops you into the
chat.

### First render

1. You are looking at the chat. The empty conversation opens with a short
   greeting (it varies — something like "Give me one sentence. I'll give you
   a frame.") and a few quick-start chips such as "A place with a story" or
   "Surprise me". The chips are prompts; clicking one sends it.
2. Type your own sentence in the box at the bottom — the placeholder reads
   "Message pixal" — and press Enter. (Enter sends; Shift+Enter makes a new
   line.) Describe the picture, not the settings: *a woman closing a bookshop
   at night, rain on the window, warm lamp light* is a fine first prompt.
3. While the brain writes, the status row above the box says "pixal is
   thinking" and then names what it is doing ("writing the workflow", stage
   by stage: "loading the model", "encoding the prompt", "sampling"…).
4. A card appears in the conversation. While it renders you see a dot-matrix
   preview breathe into shape and a thin progress bar with a counter like
   "sampling 6/8".
5. Done. The image lands in the card with its recipe chips across the top —
   the style or recipe name, the model, "seed" and its number — and a row of
   buttons underneath: **animate**, **edit**, **review**, **upscale**,
   **re-roll**, **iterate**. The next sections walk each one.

Everything you make also lands on disk, under
`<ComfyUI>\output\pixal_dm\…`, and in the **Past generations** panel (the
history icon in the left rail).

---

## 2. Rendering from chat

### How asking works

Every message you send goes to the chat brain, which writes the actual scene
text the model renders. Two switches on the composer change how literally it
takes you:

- **Prompt enhance** (the sparkle beside the send button) defaults to on.
  With it on, the brain keeps your subject, action, setting and constraints
  and fills in the visual craft — composition, light, lens language. The
  tooltip reads "Prompt enhance on" / "Prompt enhance off". With it off, your
  words go to the model verbatim: Pixal does not rewrite, polish or expand
  them, and it does not ask the brain whether they look like a render
  request — a question, a "can you do her…" opener or a caption with product
  words in it renders as typed. A bare "go" or "show me" re-renders the last
  prompt you typed. The composer says so on the message itself: a "Prompt
  enhance off" note rides under your turn.
- With enhance on and a local brain, the server also hands the brain the
  light, pose and outfit direction your ask left open, as facts for that
  shot, and a place too when the ask is open, so a bare ask does not
  collapse to a studio pose. Explicit asks keep their own pose and state
  of dress. A caption that still lands on the stock catalogue pose gets
  one rewrite. The brief the brain writes under is a file beside Pixal,
  `prompts/writer/local.txt` (`api.txt` for an API brain), re-read when
  you save it.
- When the brain drafts a scene and invites you to say go, two pills sit
  under its message: **Generate** fires that draft as written, **Something
  else** asks for a different take. Typing "go" yourself does the same
  thing; the pills are the same two answers, one tap away.
- The **style** pill (next section) steers the look; the **model** pill pins
  which checkpoint renders it. Leave the model on "Let Pixal choose" — its
  own words for what it does: "Reads what you asked for and matches it to the
  model that renders it best, at that model's measured high-fidelity
  settings."

### Small corrections keep the seed

Ask for a small change in plain words — *same shot, but make her jacket
red* — and Pixal treats it as a correction, not a new picture:

1. The brain is told what the newest render in the chat was, its scene, and
   its seed.
2. For a small change it reuses that scene almost word for word with only
   your change edited in, and passes the same seed, so the composition
   survives and only the named thing moves.
3. If your change restages the picture — new pose, new camera, new light —
   it deliberately drops the seed, because keeping it would fight the change.
4. A genuinely new idea gets a fresh scene and a fresh seed; nothing carries
   over.

You do not have to manage any of this; it follows from how you phrase the
ask. The visible tell is the seed number on the card: a correction keeps it,
a restage changes it.

### Re-roll vs iterate

They are different buttons on purpose:

- **re-roll** renders the same scene again with a new seed. Same words, new
  dice — use it when the description was right and the draw was wrong. It
  keeps the card's scene and takes everything else from the composer — LoRAs,
  model, canvas, preset, character — so "turn a character on and re-roll"
  puts their face on the shot you liked.
- **iterate** does not render anything. It drops a pre-filled line into your
  message box — `iterate on #42: ` — and waits for you to type the change.
  You are telling the brain what to move; it does the small-correction dance
  above.

### Freezing the seed

Every card shows "seed" and its number, with a small padlock beside it.

1. Click the padlock on a card you like. Its tooltip, before you click, says
   "freeze this seed — every render keeps it until you unlock".
2. While frozen, the composer carries a "seed · 1042" chip; hovering it tells
   you "click to unfreeze — every render reuses this seed while locked", and
   each message you send is annotated "seed 1042 locked".
3. Every render from now on — chat prompts, re-rolls, whichever card you
   throw them from — uses that seed until you unlock it. A frozen seed
   freezes re-rolls too; that is what "frozen" has to mean.
4. Click the padlock again (or the chip) to let go. Cards made while frozen
   show the lock in the history grid's hover line as 🔒.

### Styles and the style picker

Click the **style** pill in the composer. The popup is headed "style" and
lists the built-ins — **Realism**, **Anime**, **Fantasy** — each tagged with
its honest state: "ready", "directed", "assets missing", "not for this
model", or "needs prompt enhance". The tags matter:

- "directed" means there is no dedicated graph for that style on the selected
  model, so the look is written into the scene as direction instead. Anime
  and Fantasy on a Krea 2 model work this way. With Prompt enhance on, the
  selected medium also reaches the sampler as an opening clause, even when
  the writer omits it. The selected checkpoint still determines how well it
  can produce that look.
- "needs prompt enhance" means the style only exists as direction, and with
  Prompt enhance off nothing would write it into the scene — so the row is
  greyed until you turn the sparkle back on.
- "assets missing" lists what to install when you hover.

Under the built-ins is **frame**: "Straight" (tagged "deep focus") or
"Cinematic" ("shallow focus · graded"). Cinematic's tooltip says what you are
asking for: "Anamorphic lens, a shallow plane of focus, motivated practical
light and a graded palette." It is scene direction too, so it also needs
Prompt enhance.

With Realism selected you also get **realism quality**: "Standard" ("single
pass") or "Refined" ("two-pass finish"). Refined runs the two-pass workflow
and is tagged "Krea 2 only" — hovering a greyed row tells you "Refined is
available with Krea 2 models".

**Saved styles.** When a render comes back exactly right, you can keep its
whole setup:

1. Open the style popup and press **save current** (tooltip: "Save the
   current model, LoRA stack and sampler as a style").
2. The "new style" dialog opens pre-filled from the composer: name it
   ("name your style…"), check the **runs on** rows (base recipe and model),
   and open the tuning fold if you want to override steps, cfg, sampler or
   scheduler. Leave a field blank and it "follows the recipe" — the dialog's
   own footnote: "Blank follows the recipe, so the style keeps improving when
   the recipe does — only what you change is saved."
   Under the sampler sit two optional text fields: **Negative** — what the
   sampler steers away from, and it only does anything above cfg 1 — and
   **Prompt tail**, a clause appended after the caption (after the wardrobe
   lock, so it is always the closing clause).
3. If you had a canvas pinned in the composer, it is saved too ("canvas 3:2
   @ 2MP — saved with the style"); otherwise "no canvas pinned — the recipe's
   default is used".
4. **save style**. It now sits in the popup under "saved styles" and selects
   like a built-in. The pencil reopens the editor; the dialog warns you if a
   name collides ("saving replaces the existing “…” style").

A saved style is a plain JSON file in the Pixal folder under `recipes\` — you
can read it, back it up, or hand it to someone. If its model or a LoRA is
later deleted, its row greys out with the reason instead of failing at render
time. Changing the model, style, quality or LoRA stack after picking a saved
style releases it, because the composer no longer matches what was saved.

### Presets

The **Presets** panel (the stack icon in the left rail) keeps whole setups:
the model, the sampler, the LoRA chain, the canvas, the finish (DLSS 5, film
grain, shine removal) and, if you choose, the character. Every saved style is
a preset; Presets files them under the style they run on (Realism, which also
holds Refined and character presets, Z-Image, MiniMax H3 and so on), with a
tab and a count for each and a search that also matches models and LoRAs.

- **Current setup** at the top states what the next render runs with. When it
  came from a preset and you have changed something since, it says what
  changed and offers **Update**.
- **Save preset** names the setup and lets you switch off what it should not
  carry. The newest still becomes its cover.
- **Apply** puts a preset back: model, LoRAs, sampler, canvas and finish. The
  finish is a global setting, so applying a preset changes it in Settings too.
  A preset saved without a finish or a character leaves yours as they are.
- Open a row for its details, **Update from current**, **Duplicate**,
  **Rename** and **Delete**. A preset whose model, LoRA or character is gone
  says which and offers no Apply.

### Three surfaces

The left panel (Chats, Past generations, Presets, Settings), the chat, and the
LoRA chain on the right sit side by side. Drag the edge of Settings, Presets or
the LoRA chain to resize it; double-click the edge to reset. Each width is
remembered. The LoRA chain stays in view when a panel opens: when the window is
too narrow for both, it folds to a slim strip instead, and the fold button in
its header does the same whenever you want the room.

### The LoRA chain

Each model family keeps one LoRA chain. Moving between the ways of rendering
one model — Realism and Refined, or picking a character — keeps it as it is.
Switching to a different style swaps only that style's own starting LoRAs;
anything you added or changed stays.

Every card states what will run. The small number is its place in the load
order; a card that will not run says why instead: switched off, not installed,
or made for another model (it stays in the chain, dimmed, for when you switch
back). A LoRA a model needs sits at the top and says who put it there: the
card that reads with your character's name — "…'s likeness" — is their
identity LoRA, which leaves when you clear the character. Nothing else is
added for you. Drag the rest by their grip to reorder.

- **Compact** (the button beside Reset) shrinks every card to one line: name,
  strength, switch. Click a name to open that card.
- **Rename** a LoRA from its card: hover and click the pencil, or double-click
  the name. Pixal remembers the name and uses it everywhere, including the
  picker and preset summaries; the file is never renamed. Clear the name to go
  back to the original.
- **Reset** puts the style's own starting chain back.

On MiniMax H3 stills, a picked character shows as a card saying how it is used:
**photo as reference** on a reference build, **description only** on a build
that cannot take a photo.

### The sampler card

Under the LoRA chain sits **Sampler**. Closed, it states the schedule the next
render runs at; open, it offers sampler, scheduler, steps, CFG and — on
RES4LYF's samplers, where that pack is installed — eta, for this render only. The segmented row at the top says
where those numbers come from: **recipe** (the lane's own, the default and
almost always right), **model** (the settings the model's own page recommends),
or **custom** (yours). **model** is greyed on most builds because most publish
no such line — three of the models here do, and all three are Z-Image.

Under it, **known good** — a row of pills that set sampler, scheduler, steps and
eta together in one click. Which ones appear depends on the model you are on:

- **MiniMax H3, reference stills** — **Detail** (`dpmpp_sde_gpu` / `beta`),
  which measured about 74% more fine detail than the control across six frames
  and is what the lane ships on; **Speed** (`res_multistep` / `simple`), about
  35% quicker; and **Community #1** (`seeds_2` / `ddim_uniform`), the top pair
  in a 3,504-vote community table. Its tip carries the catch: in both of the
  A/B rounds run here it ignored a position the caption was explicit about.
  H3's video lane gets its own pair, `er_sde` / `sgm_uniform`, which won on
  detail and was the fastest of four arms by a third.
- **Krea 2** — no curated pills: the recipe runs Krea's own schedule (euler /
  simple, 8 steps), and **Developer** below restores it after any change.
- **Developer** — last on the row wherever ComfyUI ships an official workflow
  for the model: that workflow's sampler, scheduler and steps, read from the
  file ComfyUI installed. It appears only when those numbers mean the same thing
  in Pixal — the same CFG, and no speed LoRA the workflow depends on — and on
  Z-Image it brings the workflow's shift along. Today: Krea 2 Turbo, Z-Image
  Turbo and base, Anima Base and Qwen Image 2.1.

Hover any pill for where its numbers came from. One lights up when the card
already matches it, and a pill is only offered when the current sampler node can
actually run it — H3's node has no eta, so no preset writes one there.

### Characters

Pixal ships with no people in it; you invent them. A **character anchor** is
a named person with one reference photo; once one exists, renders can keep
that person consistent across scenes.

Make one:

1. Open the composer's character popup and pick **New character** (or use
   the "Invent a character" chip in an empty chat). The dialog is headed
   "new character anchor".
2. The dialog leads with the sentence: the "every caption will carry" card
   at the top previews the exact clause future prompts will inject, live as
   you type. Everything below it is a way to change that sentence. The
   wardrobe lock travels with the card — open "customize the wardrobe lock"
   to write your own; it closes every caption because, in the dialog's
   words, "the last clause is the strongest one — leave it blank for the
   generic lock. An explicit NSFW ask lifts it."
3. **identity** — "the photo decides the face — nothing typed here changes
   it". **name** ("Mia"), **age** ("24"), **race** ("Korean"), **sex**
   (female / male / other). Age is the honest exception: renders that wire
   the reference take face and age from the photo itself, so the number is
   for scenes written without one.
4. **always true** — "only what is true in every picture — what changes shot
   to shot belongs in the prompt". One field, **look**, with a placeholder
   that models a good answer: "long platinum hair to her lower back,
   manicured nails, always wears earrings".
5. **for the writer** — "look and identity only, not jobs or lifestyle".
   Guidance the scene writer reads, not backstory: the writer is told to
   honour look and identity and drop jobs, homes and lifestyle unless asked.
6. Set the **identity reference** — marked "(required)", and the dialog is
   blunt about why: "The identity source — the anchor becomes selectable
   once a face is set." Pick any image from the `ComfyUI/input` grid, or
   **upload** one. Two tools fix the photo first: **edit** ("change
   accessories, clothing or background — Identity Edit carries over
   everything in this photo, so fix it here") and **crop** ("keep only a
   region — Identity Edit sees just what you crop to").
7. **save anchor**. Naming someone whose name is taken warns first: "saving
   replaces the existing “…” anchor".

Use one:

1. Type `@` in the message box and pick them from the "character" popup — or
   just type their @Name anywhere in the message — or pick them from the
   composer's **character** pill. In the popup, **space**, Tab or Enter all
   accept the highlighted name once you have typed a letter of it; arrows move
   the highlight and Escape dismisses it.
2. The composer shows an "identity · Mia" chip, and selecting an anchor
   switches the render to Identity Edit automatically (it runs on Krea 2;
   the model picker tells you "Identity Edit runs on Krea 2…" while one is
   selected).
3. Write the scene as usual. The reference carries the face; the caption
   carries the rest. Rows in the picker that cannot run say why —
   "reference required" or "identity edit unavailable".

Deleting an anchor (trash icon in the character popup) asks first: "Delete
the "Mia" character anchor? This removes only the anchor. Its source image
stays in ComfyUI/input."

### Attaching reference images

The round attach button beside the composer ("Attach a reference image")
opens your `ComfyUI/input` library as thumbnails. Each image gets a type —
**identity**, **style**, **clothing**, **object**, or **edit photo**:

- **identity** is a person's face, for Identity Edit (same engine the
  characters use).
- **style**, **clothing** and **object** are shown to a vision-capable chat
  brain, which describes their salient traits into the scene — garment cut
  and colour, palette, material.
- **edit photo** arms the whole frame for editing: the button turns into
  "Next message edits photo.png" and your next message is treated as an
  instruction edit of that picture.

"upload from device" adds a file (images up to 40 MB; bigger files are
refused with "image is larger than the 40 MB upload limit"). Attachments show
as chips beside the composer — "style · photo.png" — and clicking a chip
detaches it. Nothing is deleted from disk either way.

### The size pill

The **size** pill opens "canvas": **Aspect ratio** chips (the ratio with its
name in the tooltip), **Megapixels** chips ("auto" lets the recipe choose),
and a "renders at" readout showing the exact pixel dimensions your pick
implies, or "the recipe’s own canvas" when you leave it automatic.

---

## 3. The buttons on a render

A finished card carries up to six buttons. Most of them ride every tile in
**Past generations** too, joined there by a seed-freeze toggle, **open** and
a two-step **delete** ("delete" arms to "sure?"; the tooltip warns "click
again - gone for good"). Hovering a finished still fades in a row of
small chips over the frame — DLSS 5, Matte skin, Upscaled, Film grain —
one for each finishing pass that actually touched those pixels, in the
order it ran (Section 5). Clicking the picture itself opens the lightbox:
full size, its recipe readout in the lower left (model, dimensions, seed,
the sampler schedule — sampler, scheduler, steps, cfg — elapsed, LoRAs;
the schedule rides every still card, tuned or not)
with the same finish chips above it, a save button, and arrow keys to move
through the set.

**compare** — new stills with successful post processing keep two files: the
untouched output from this render and a separate processed version. Click
**Compare** on the image (or open the picture), then move left/right to wipe
between **Original** and **Processed**. Both occupy the same canvas: this is a
mask, not a crossfade. The labels below show only the effects that ran on that
image, including the DLSS 5 style. Save either version with its own download
button. Wheel to zoom; mouse-drag to pan both together. On touch, drag to wipe;
with the comparison slider focused, arrow keys adjust the reveal. Escape closes
the viewer. Turn Compare off to inspect the processed image alone.

Original means before this render's delivery-time finishing, not camera RAW
and not before earlier edits/upscales. Failed or skipped effects never replace
that original. If every effect is skipped, only the original is delivered.
Comparison uses no additional model run, but preserving two versions uses more
disk space. Older processed images were overwritten in place and cannot gain
an original retroactively; they keep the normal viewer and download behavior.

**animate** — prepares this frame in the shared video composer. Review the
model and settings, then generate. Section 4 walks it. (Stills only.)

**edit** — opens "Edit this image": type a change in plain words and the
frame comes back changed. Section 3.1 below walks it.

**review** — asks the image reviewer to compare the render with its saved
generation brief, respecting the intended medium, light and composition. It
suggests a minimal correction only when needed; it does not regenerate anything
automatically. Missing or incomplete answers are reported as failed reviews.
A "critic" chip appears in the chat ("reading the shot…", then "review
posted below · 12s"), followed by the review itself: what works, what does
not, and a concrete fix. When the review names a fix, an **apply the fix**
pill appears under it; clicking pre-fills your message box with
`iterate on #42: apply the review fix - …` so you send the correction in one
tap. Which brain does the looking depends on your setup: when the chat brain
has vision it reviews directly, and the ComfyUI reviewer model from Settings
is the fallback for brains without eyes. First-ever use takes about 30
seconds while the reviewer warms up.

**upscale** — enlarges the frame or the clip with whatever Settings has
configured (Section 5). No dialog; it just runs and lands as a new card.

**re-roll** — same scene, new seed, rendered immediately. See Section 2.

**iterate** — pre-fills `iterate on #42: ` in the message box and waits for
your correction. See Section 2.

### 3.1 The edit dialog

"Edit this image" is an instruction editor. The words you type go to the
editor model exactly as typed — the placeholder says so: "What should change?
Say it plainly - the words go to the editor exactly as typed. “make her
jacket red”". Enter submits; Shift+Enter makes a new line.

**Whole-frame edit (no mask):**

1. Click **edit** on a card.
2. Type the change. The "for example" chips are clickable starters: "make
   her jacket red", "remove the text", "change the background to a snowy
   street", "make it night time".
3. The footer states what will happen: "keeps the frame, changes what you
   name".
4. Press **edit**. The dialog closes and the result arrives in the chat as a
   new render.

**Masked edit (repaint one area):**

1. Click **edit**, then choose **paint** ("paint the area to redraw") and
   scrub over the thing you want changed. The painted area shows as a red
   tint; **brush** sets the stroke size, **erase** unpaints, **reset**
   ("clear mask and crop") starts over.
2. The placeholder changes to match: "What should appear where you painted?
   “clean hoodie sleeve”" — and the footer to "only the painted area redraws
   · Klein inpaint".
3. Describe what goes *in the painted area*, press **edit**. Everything
   outside the mask is kept.

With Qwen Image 2.1 picked in Settings → Image → masked area, the footer
reads "only the painted area redraws · Qwen Image 2.1" instead, and a
transparent source keeps its transparency. The painted area is drawn fresh, so
describe what goes there ("a full moon"). To recolour something and keep its
shape, use a whole-frame edit instead.

**Extend (add canvas):** shown when Qwen Image 2.1 is installed.

1. Click **edit**, then **Extend**. Bottom is picked to start; toggle
   **Top**, **Right**, **Bottom** and **Left**, and slide the amount (pixels
   added on each chosen side). The added canvas shows as a dashed area around
   the picture, and the footer names the new size.
2. Say what goes in the new area ("complete the feet and shoes", "open sky
   above"), or leave it empty to continue the picture.
3. Press **edit**. Qwen Image 2.1 draws the new area; the original pixels
   come back unchanged, and a transparent cut-out stays transparent around
   the subject. Extend and crop clear each other.

**Crop first:** the **crop** tool ("drag a crop rectangle") cuts the working
frame to a region before editing; with no mask the footer reads "edits just
the cropped region". Cropping is how you give the editor more pixels to work
with on one detail.

**Reference image ("image 2"):** press **add logo / reference** ("attach a
logo or reference the words can point at") and pick an image. Your words can
now point at it as "image 2" — the example chips change to show the idiom:
"put the logo from image 2 on her shirt", "paint image 2 on the wall as a
mural", "print the logo from image 2 on the billboard". One rule the footer
enforces ahead of time: paint a mask and the reference is not sent —
"painted mask wins - the attached image is not sent · Klein inpaint".

If the edit models are not installed, the dialog says so up front — "Qwen
Image Edit is unavailable.", "Klein inpaint is unavailable." or "Qwen Image
2.1 is unavailable." — with the
list of what is missing. The Qwen editor ships with the editing component of
**Pixal Setup** (Start Menu). Klein's weights are a gated download on
Hugging Face — fetching them there means accepting their license — so those
you add yourself.

---

## 4. Video

Images and videos use the same chat composer. Open the model pill and use
**Image / Video** to browse your installed models. Browsing leaves your
prompt and active model intact; selecting a model applies that choice and
shows the controls it supports.

The selected pill names the family and mode, such as **MiniMax H3 · FL2VA**
or **LTX 2.5**. Inside the picker, H3 builds are grouped into **FL2VA · First /
last frame** and **REF2VA · Character reference**. Each build shows its checkpoint
name and quantization. A compatible hybrid appears in both groups; choose the
group for the kind of reference you want to use. That exact choice is kept
through drafting and rendering. If a selected build disappears from the library,
restore it or choose another build before generating.

**Animate** on a finished still prepares that image as a starting frame in
the composer. It does not render immediately. The same flow also starts
from **+**: choose a creation, an uploaded image, or **Upload image**.

### Directing the clip

Describe movement, camera, pacing, and sound in the prompt. With **Prompt
enhance** on, Pixal turns that direction into a filmable brief. You can also
leave the prompt empty and let it direct the attached frame. Press the arrow
(**Generate video**) when the source and settings are ready. Enter generates;
Shift+Enter adds a line.

**Draft direction** writes the brief into the prompt for you to review and
edit before generating a clip. It turns Prompt enhance off so the reviewed
text is used as written. Editing the draft or changing its source while a
new brief is being written prevents the older response from replacing it.
After the draft is sent, your earlier Prompt enhance preference returns.
Drafting may use the configured chat brain and local vision model; it does
not run the video sampler.

**2× upscale** doubles both output dimensions, giving four times as many pixels
per frame. It adds a separate refinement pass over overlapping sections of the
video. The Turbo step count applies to the base render; the finish can take
much longer. The settings show the extra work before you generate.

On H3, separate shots with a line of three or more dashes (`---`) to send a
script. The script sets the shot count and is used as written. The composer
shows **Script mode** and disables redrafting while that structure is present.
Multiple shots use the duration per shot; the settings pill shows the total.
A script with too many shots is refused before generation.

### Models and references

- **LTX 2.5** animates a starting frame with synchronized sound, using its
  authored two-pass sampling schedule. Durations are 3, 5, 8, 12, or 15 seconds.
- **MiniMax H3 first-frame builds** animate a still. Durations are 5, 10, or
  15 seconds per shot, with multiple shots when the node pack is installed.
  Under **+**, **End frame** can add a creation or upload to end one continuous
  take on that image.
- **H3 reference builds** carry a character or subject into a new scene.
  Under **+ → Character**, choose an existing character or create one.
  Choosing a character selects an available H3 reference build if needed.
  Its identity photo and enabled accessories accompany the render. Character
  autocomplete (`@`) works in Video mode too. A reference render has one
  continuous shot and no end-frame anchor.

Attached frames and characters remain visible beside the prompt, with a
remove button on each. Framing follows the reference image. Switching to an
incompatible model keeps the attachment visible and explains what needs to
change before generation.

Both engines generate audio with the clip. Describe ambience and dialogue
in the prompt; spoken lines need to fit the chosen duration. Separate audio
models are not yet part of the composer.

### Video settings

The settings pill shows resolution, total duration, and active changes such
as multiple shots, 2× upscale, a Turbo recipe, or custom sampling.
The panel groups Output, Sampling, and Advanced controls separately. Output
shows the final H3 pixel dimensions when a source is attached. Expand Advanced
controls for the sampler, seed, and supported memory options.

- **Resolution:** H3 offers Draft (up to about 0.46 MP), Standard (about 1 MP),
  High (about 1.8 MP), and Max (about 3.1 MP). LTX offers Draft (about 0.45 MP)
  and Standard (about 0.9 MP). Actual dimensions follow the source aspect and
  the model's canvas grid. Draft reduces the pixel workload; it does not
  guarantee that a model fits a particular GPU.
- **Duration / Shots:** choose a supported duration and, for H3 first-frame
  models, the shot count. A pasted script supplies its own count.
- **Sampling recipe:** H3 Quality keeps the full recipe. Installed Turbo
  recipes combine their required distillation LoRA, sampler, scheduler, and
  step count. Reference builds offer only compatible recipes.
- **Advanced controls:** H3 Quality exposes sampler, scheduler, and steps
  from the installed node capabilities. Turbo and LTX keep their authored
  schedules. Sparse attention appears when supported. Seed can be fixed or
  left empty for random; a held seed lock in the composer takes precedence.
- **2× upscale:** available for a single H3 first-frame shot when its assets
  are installed. This adds a second render pass and increases memory and time.
- **LoRAs:** a separate compact pill opens the selected model's compatible
  chain. Enable, tune strength, reorder, remove, or search and add a LoRA.
  H3 and LTX use the installed model scan. H3 keeps explicit FL2VA/REF2VA
  restrictions; Turbo adapters remain in the sampling recipes. LTX creative
  LoRAs apply to both passes. Control, finishing, and distillation adapters
  that need their own workflow stay visible with an explanation.
  Chain order is the order sent to the renderer.

Render settings and LoRA chains are remembered separately for each model in
this browser. Sources and prompts stay in the current draft. **Reset model
settings** under Advanced controls restores the model's initial settings.
Settings → Video supplies the initial preferences; subsequent composer
choices are remembered without changing those global defaults.

### Smaller GPUs

Start with a shorter clip, Draft resolution, and 2× upscale off. Model size
still matters: the model browser includes **Find a lighter build** for
families with curated downloads. It lists file size and the estimated memory
budget; the download button fetches the selected file. Changing render size
and choosing a smaller model are independent controls.

---

## 5. Finishing

**upscale** on a card runs whatever the Settings upscaler has
configured — Still frames under Settings → Image, Video clips under
Settings → Video. The result lands in the chat as a new card, in Past
generations
(marked with a "4×" chip), and on disk under `ComfyUI\output\pixal_dm\…`
beside everything else.

### Still frames

Two modes, named exactly as Settings names them:

- **Model** — an ESRGAN-style enlarger model repaints nothing: it enlarges
  the frame it already made. Pick the model from the installed list (each row
  shows its scale as a chip, like "4×"). The footnote does the arithmetic:
  "The model's own factor decides the size — a 4× model on a 1024-wide frame
  gives 4096."
- **PiD** (its 4× rides in the little scale chip) — "NVIDIA PiD v1.5, INT8 ConvRot. 4-step diffusion in 1024px
  tiles at 4× — any aspect ratio; invents texture instead of sharpening.
  Models auto-download on first use. Non-commercial license." Where Model
  mode sharpens what exists, PiD hallucinates new fine detail. It needs the
  ComfyUI-PiD node pack; without it the option is greyed ("Install the
  ComfyUI-PiD node pack for PiD.").

### Video clips

The "Video clips" control lists the clip upscalers:

- **VSR Low / Medium / High / Ultra** — RTX Video Super Resolution, a
  Windows driver feature. The hint states the deal: "Doubled at 2× with
  audio kept." (The scale figure follows your setting.) Without the Deno RTX
  VFX node pack the row is greyed: "Install the Deno RTX VFX node pack."
- **LTX 2.5** (its 2× rides in the scale chip) — a generative re-render:
  "Re-rendered at 2× — real new detail, audio untouched." Slower than
  VSR, and it invents detail rather than interpolating it.

### PiD finish

A separate switch, "PiD finish", changes how Identity Edit renders decode at
all; the tip beside it explains: "Identity Edit renders decode through NVIDIA
PiD instead of the VAE — the finished latent is repainted at 4× in a
4-step diffusion pass. A 2:3 canvas comes back 2688×4032." The trade-off is
stated where you flip it: "Experimental: canvas snaps to 1024-class presets,
returns 4×."

---

## 6. Settings reference

Open Settings from the rail's gear. Seven tabs — **General**, **Image**,
**Video**, **Models**, **Chat**, **Network**, **About** — and every control saves the moment you
change it; the strip at the bottom confirms ("saved", "upscaler applied", …).
The tab you used last is remembered. Search at the top finds settings across
all seven tabs and installed models; choosing a result takes you to it. `/`
focuses search. Escape closes an open picker first, clears an active search
next, then closes Settings. On desktop, drag the panel's right edge to resize;
double-click the edge to restore its default width.

### General

**Appearance** — Light, Dark, or System. "System follows Windows."

**Explicit content** — three positions: "Auto", "Allow", "Never". The
footnote reads "auto reads your words; never keeps subjects dressed." The
tip adds that allow leaves your prompt exactly as written, and that the
switch only bites with Prompt enhance off — with it on, the chat brain
still decides.

**Compute** — the ComfyUI box that renders. The address field's placeholder
shows the default, `http://127.0.0.1:8188 (this PC)`; point it at another
machine's ComfyUI to render there — "Another rig's address borrows its
GPU." **Restart** restarts ComfyUI itself ("ComfyUI restarting - the boot
meter takes it from here"): the fix for a wedged sampler or a node that
will not let go.

**Memory** — live video-memory and system-memory readings, the local brain's
idle timeout, and the VRAM profile. "A full card is a slow render." Pixal can
release idle models automatically when a render needs room.

**Maintenance** — release cached memory immediately. Each button says what it freed:

- **Video memory → Free** — drops the models ComfyUI has cached on the card.
- **Chat brain → Free** — unloads the chat model; the next message brings it back.
- **System RAM → Free** — resets ComfyUI's node cache and trims Pixal's and
  ComfyUI's working sets; the next render reloads the cache.
- **Desktop → Reset** — restarts Explorer and the Windows compositor, which
  hoard video memory: one screen flash, Explorer windows close, admin prompt.
- **Free all** — the four in order, one toast with the total.

All five sleep while a render is in flight. Freeing is manual while you work:
the 21 GB video stack staying resident is exactly why a second render is
fast. **Models idle after** sets when the local brain and ComfyUI's render
models unload themselves (5 min, 10 min, 30 min, Never) — idle, they hand
back RAM and VRAM, and the next message or render reloads them in seconds.

**On startup** — "Quiet" or "Open editor". The tip:
ComfyUI likes to pop its node editor in a browser tab when it starts; quiet
keeps that from interrupting, and the editor is always at the compute
address above.

**Console window** — "Meters" or "Plain console". The tip: meters
wrap the launcher in a boot dashboard and keep an errors-only log at
logs\comfy-errors.log; plain console is the raw ComfyUI output. Either way,
closing that window stops ComfyUI. The Meters console has keys: `E` opens
the errors log, `L` the full transcript, `V` toggles the raw output, `Q`
stops ComfyUI.

**VRAM profile** — once ComfyUI has booted, the line under the title tells
you what it found ("The card reads as 16 GB."); before that, "Card not read
yet — auto follows it." "Auto" follows the detected card; pin 32, 24 or 16
GB to preview what that tier honestly gets. The tip: what the machine can
hold resident is advisory — pickers flag what a tier holds poorly; the card
itself is still managed at render time.

**H3 text encoder** — in Image → Model defaults → MiniMax H3. "Automatic — Qwen3-VL 32B"
is the encoder MiniMax H3 was measured with, and the option names what it
weighs, because the row is a VRAM control. A 4B or 8B encoder with a
ClipProj projection stands in for the 32B: several GB freed and a faster
render, with likeness slightly less reliable. An option appears only when
its encoder and its projection are both on disk — the 4B carries two
projections, the 8B one, and which of them renders best is your eye's
call. A pick whose files leave shows as missing and runs Automatic until
they return; every H3 lane (stills, refined, and the Animate side) loads
the same answer.

**Model folders** — "Where checkpoints and LoRAs live." plus the count
it indexed ("Found 412 files."). The list is every folder Pixal scans: your
ComfyUI's `models` tree plus anything you add. Add a folder ("add a folder,
e.g. D:\models"), remove one with its ×, then **Rescan** — the note
says "rescanning - watch the status row" and the status row above the message
box narrates the scan. This is how your existing checkpoint and LoRA library
joins Pixal without moving a file.

### Image

Family VAE and text encoder defaults, plus optional checkpoint overrides, live
under **Models**. An explicit decode choice takes precedence over the global decoder
controls below.

**Z-Image decoder** — "Sharper drop-in; can over-sharpen on one pass."
Default is "stock Z-Image VAE (recommended)". The tip: Z-Image and Flux
share a VAE, so sharper drop-ins exist; it applies to Z-Image renders only,
and the clear-anime profile keeps its own matched VAE either way.

**Special decoders** — two rows. **Decoder** (default Off) replaces the
last step of a render, the VAE decode, with a drop-in decoder for the
Wan 2.1 / Qwen-Image latent. The one shipped is the **Wan 2.1 2× VAE**
(spacepxl's Wan2.1-VAE-upscale2x): it decodes twice the pixels straight
from the sampler's latent, so the decode is the upscale — one pass,
nothing repainted, and the render lands at double its canvas. It needs
the `ComfyUI-VAE-Utils` node pack and the VAE file under
`models\vae\Wan`; the picker says which is missing. By default it applies
to the Krea 2 still recipes only. **Force compatible models** widens it
to every lane whose VAE lives in that latent — Qwen Image, the edit and
identity lanes. Anima is left out: the 2× decoder cannot read its latent,
and every Anima frame came back as dots until 1.6.0b. The job card
records the decoder it ran.

**Edit model** — two lanes, two pickers. "Runs instruction edits." plus both
counts ("3 whole-frame, 2 masked compatible installed."). **Whole frame**
runs when there is no mask; **Masked area** runs when a mask is painted.
Each option names the build and what it weighs on disk ("Qwen Image Edit
2511 · 10.4 GB"); a build heavier than your card says so under its name —
it will offload and run slowly, nothing is blocked. Both default to the
recipe's own. The tip: a painted mask routes the edit to the masked lane;
no mask runs the whole-frame lane. Whole-frame releases differ in encoder
node, not just weights — the graph switches on the filename, so any
compatible generation works.

**H3 models** — two pickers, one per H3 lane. **Reference model** covers
renders that carry a character's photo (MiniMax H3 Ref and Ref 2x);
**First/last-frame model** covers renders that start from a frame (MiniMax
H3 and H3 2x, and the Animate side's first/last-frame clips). Both default
to "Automatic — <build>", and the option names the build Automatic actually
resolves to, so the row never hides what will render: one build of a kind
on disk is the default outright; with several, Automatic keeps the app's
standing preference (the b30-49 hybrid for reference, stock FL2VA for
first/last-frame). A hybrid FL2VA/REF2VA build appears in both lists
because it carries both. Picking a build makes it the default everywhere a
render names none — the Animate popup's own chip still wins per clip, and
naming a model on any render wins over the slot. A pick whose file leaves
the catalog shows as missing in the row and Automatic runs until the file
returns. The tip explains the two lanes.

**Text encoder** — H3 only, under the two model slots. H3's stock encoder
weighs 14.6 GB, and on a 32 GB card it cannot sit beside the 20 GB diffusion
model, so ComfyUI evicts one to load the other on every render — you can watch
it happen in the ComfyUI window. The smaller Qwen3-VL 4B and 8B encoders stand
in through a projection file at roughly 5 GB, which is several gigabytes back
and faster to load, at some cost to how reliably a face comes back: three of
four rather than four of four in the comparison that measured it.
**Automatic** is the 14.6 GB one and renders exactly what it rendered before.
An option appears only when both of its files are on disk, and a pick whose
files later go missing quietly runs Automatic.

**Edit speed** — there is no Settings control for this one; it lives only
in `config.json` in the Pixal folder. `"edit": {"speed": "turbo"}` is the
default; the other value is `"full"`. Turbo runs the edit model's own
distilled fast schedule — "Qwen-Image Lightning 4-step V2" on the Qwen
line, "FireRed 8-step Lightning" on FireRed — and only when that LoRA is
actually in the loras folder; `"full"`, or a missing LoRA, runs the model's
un-accelerated schedule instead. The pairing is deliberate: a distillation
is trained against one set of weights, so the wrong accelerator does not
error — it quietly ruins the edit. `config.json` is re-read on every edit,
so the next one picks the change up; no restart.

**Post processing** — one group for what happens to a finished still.
Three rows, all off by default; with everything on, the chain runs
DLSS 5 first, then shine removal, then film grain (grain after any
upscale):

- **DLSS 5** (the row wears NVIDIA's mark) — runs the finished still
  through NVIDIA's DLSS 5 neural re-render: relights materials and tames
  glare at the same resolution, about a second per frame. With the toggle
  on, a style select (default / natural / cinematic) and a tone
  dial (1.5 is the shipped default) ride inline on the row. Two things
  make the row light up, and Pixal ships neither: the ComfyUI-DLSS5-NR
  node pack, and the DLSS DLL itself — NVIDIA has not released DLSS 5
  publicly, so Pixal can neither bundle the runtime nor download it for
  you. **Bring your own** `nvngx_dlssnr.dll` (about 158 MB) and press
  **Add DLL** on the row: Pixal copies it into the node's runtime folder
  and checks it by SHA-256 — the known 310.8.0.0 build toasts "verified",
  anything else is seated with an honest "unrecognized build, may not
  run". Placing the file yourself at
  `ComfyUI\custom_nodes\ComfyUI-DLSS5-NR\runtime\nvngx_dlssnr.dll` works
  identically. Until both halves are in place the switch is greyed, and
  the subline names whichever half is missing.
- **Film grain** — a fine monochrome grain, strongest in the midtones the
  way negative film behaves. Seeded from the render, so a re-render lands
  identically. One dial when on; 1.6 is the judged default. Always the
  last touch.
- **Shine removal** — pulls specular highlights on the face toward the
  tone around them: the hot spots on foreheads, cheeks and noses. A face
  detector (the `Face.pt` under `ComfyUI\models\ultralytics\bbox`, run
  through ComfyUI's own Python) keeps the pass inside the face, so arms,
  hands and chests keep their light, and a frame with no face in it is
  left alone. Without that model file the pass falls back to every patch
  of skin in the frame, the way it first shipped. It only darkens, eyes
  and teeth fall outside the skin range, and it runs on the finished
  frame before any upscale. One dial when on: how far the highlights are
  pulled toward the skin around them, 0.1 to 1; 0.85 is the judged
  default.

**Upscaler** — "Model enlarges; PiD repaints." plus the installed count. The
still-frame mode (Model / PiD, the 4× as a chip) and the upscale model picker are walked in
Section 5; the tip holds the size math (the model's own factor decides — a
4× model on a 1024-wide frame gives 4096). The clip side sits on the Video
tab.

**PiD finish** — the Identity Edit decode switch; walked in Section 5.

### Video


**Video engine** — "Which engine the popup opens on." **Video
model** — "Which model the popup opens on." The Animate dialog's defaults
(see Section 4); each tip notes the popup still switches freely per clip.

**Dialogue format** — "How H3 briefs write speech." **quotes** is the
default — `(S1) says "…"`, the MiniMax-H3 discussion #76 form; it won the
same-seed A/B with no opening blip and no cue read aloud. **tags** is
MiniMax's trained `(S1) says: <d>[English] …</d>`, which some seeds open
with a half-second of gibberish.

**Upscaler** — "The upscale button on finished clips." The "video
clips" engine (VSR, or LTX 2.5 2x); walked in Section 5.

**H3 upscale** — in MiniMax H3 render defaults, alongside H3 resolution,
before Post processing. "The popup still decides per clip — this sets the
default." The MiniMax 2× pass runs inside the render — it re-samples the
render's own latent, so it can never be a button on a finished clip — and
costs roughly 3× the render time. Greyed until the MMH3 Ultimate Upscale
pack and its 659 MB weights are installed.
**H3 resolution** — "The popup still decides per clip — this sets the
default." The canvas H3 renders at natively: **Standard** (1.0 MP, the fast
default), **High** (1.8 MP, ~2x the render time) or **Max** (3.1 MP, ~3x the
render time). Detail comes from the model, not an upscaler; a bigger canvas
re-frames the shot, and a 10 s Max clip is about 20 minutes on a 5090 and
fills the card. The 2× row stays the budget option — render small, then
upscale.

### Models

The installed-model library also holds family VAE and text encoder defaults.
Choosing the generation model per lane stays on the Image and Video tabs.
Three summary values count models, LoRAs and LoRAs without a profile.
The tip explains that a LoRA with no profile is skipped at render time rather
than stacked blindly. Below it, every build you own is
grouped by family — Krea 2, Z-Image, Klein, Qwen Image Edit, Qwen Image,
Anima, MiniMax H3, Video, then Other. Expand a family to see complete product
names and filenames; a Civitai-matched name links out. Shared compatible lanes
appear once per family, with each build's weight at the right. A build heavier than the card says so in its
tooltip — it will offload and run slowly; nothing is blocked. A model
nothing here can run says why ("a Flux model — no lane here runs it yet"),
and video models point at the Animate lanes.

At the top of each expanded family, **Family defaults · VAE & text encoder**
sets compatible installed files for every build, including models added later.
Changes auto-save. Klein 4B and 9B have separate defaults because they use
different text encoders. **Recipe default** keeps the original recipe settings.
File choices show their size in GB beside the name, including the selected value.
These are file sizes, not peak VRAM estimates.

Each checkpoint has a smaller **Override for this model** section. Fields start
on **Use family default**, with the inherited filename shown below. Existing
checkpoint choices remain overrides. **Use family defaults** clears all of that
checkpoint's overrides; **Recipe default** on one field bypasses the family choice
for that field. A missing selected file stays visible and blocks generation
until replaced or reset; Pixal does not silently substitute different weights.

**Get recommended files**, in the family section, lists official VAEs and text encoders, plus compatible
lower-memory weights where verified. Each row links to the actual Hugging Face
file and shows its download size. Downloading installs it into the correct
ComfyUI model folder, checks its size and SHA-256, then refreshes the choices.
Select the installed file to use it. Gated repositories use an existing
`HF_TOKEN` or Hugging Face login token; access must already be granted on HF.
Download sizes are not peak VRAM estimates. Some families already use small VAEs
and have no verified smaller VAE to offer.

Krea 2 has independent **VAE decode** and **Reference VAE encode** choices:

- **Normal · Qwen-Image** is the stock VAE from
  [Krea's official inference](https://github.com/krea-ai/krea-2/blob/main/autoencoder.py).
- **Sharp · Krea 2** is the community Sharp FP32 VAE.
- **Wan 2.1 · FP32** is the alternative used by some Pixal recipes.
- **Recipe default** uses Sharp for Realism / New Face and Wan 2.1 for
  Realism II / Identity Edit, allowing global Special decoder and PiD settings.

An explicit decode selection overrides those global decoders; reference encoding
is independent. Refinement uses the decode VAE. New render cards name the decoder
that actually ran. H3's video VAE setting also applies to five-frame stills;
direct single-frame stills retain their dedicated image VAE.

The LTX 2.5 video menu discovers installed distilled transformers, including
`LTX25dist-echoVid-070T30-v2-DiT-comfy-int8.safetensors`, and loads the selected
checkpoint in both passes. Its model settings also recognize the compatible
projected Gemma 4 encoder `gemma412bWithProjLtx25_v10.safetensors`.

### Chat

**Chat brain** — two tabs: **API** and **Local**. The tip: the AI you talk
to — it writes the prompts and drives ComfyUI; local runs entirely on this
PC, and Pixal starts and stops it for you. Section 7 covers both in depth.
In short:

- API: the Kimi, DeepSeek and OpenRouter buttons prefill the two fields
  ("server address (e.g. https://api.deepseek.com/v1)", "model name (e.g.
  deepseek-chat)"); the key field shows "API key (sk-…)" until one is saved,
  then "API key saved (ends …XXXX) - blank keeps it". The lock note: "Only
  your provider sees the key — never the PNG metadata." **Test connection**
  answers "connected - <model>" or the provider's error.
- Local: a dropdown of the .gguf chat models found in your model folders,
  each with its quant, size, and VISION / NSFW tags. To add one, put the
  .gguf in its own folder under your model root's LLM directory; drop its
  mmproj file beside it and the VISION tag lights up on the next spawn. The lock note: "Runs
  entirely on this PC — nothing leaves the machine." "Keep in memory" vs
  "Unload after reply" — the tip holds the trade-off (loaded: instant
  replies, but a few GB of VRAM held next to your renders; unloaded: the
  card is free, but the next reply waits for a reload). **Brain runs on** —
  GPU or CPU; the tip: GPU replies fast but holds VRAM next to the render,
  CPU chat is slow but frees the card.

**Image reviewer** — "Suggests fixes for what you made." Pick from the
reviewer models you have installed (NSFW-capable ones are badged). The tip:
when the chat brain has vision it reviews directly — this ComfyUI model is
the fallback for brains without eyes; bigger models read hands and text
better, and first use takes ~30s to warm up.

### Network

Open this tab on the PC running Pixal to manage sharing and copy access links.
Each link includes the studio access key; share it only with trusted people.
Keep the PC awake with Pixal running while using another device.
Opening a link signs that device in and removes the key from the address bar.
HTTPS sign-in cookies are encrypted in transit and inaccessible to page scripts.

**Local network** — turn on **Share on Wi-Fi / LAN**, then use **Restart Pixal**
to apply the change. The restart preserves the GPU stack and waits until the
studio is idle. Refresh status when Pixal is back, then copy a link to a device
on the same network. Turning sharing off also takes effect after restarting.
LAN links use unencrypted HTTP; choose Tailscale HTTPS for encrypted access.
If another device cannot connect, allow Pixal's Python server through Windows
Firewall on Private networks.

**Tailscale HTTPS** — Pixal checks whether Tailscale is installed and connected.
If it is missing, **Download Tailscale** opens the official download page.
Install it and connect this PC and your other devices to your Tailscale network,
then click **Refresh**. Turn on **Private HTTPS access** to share Pixal through
Tailscale Serve. If Tailscale needs HTTPS authorization, follow **Finish setup**
and retry. The **Setup guide** is available for connection problems.

HTTPS sharing works with LAN sharing off and persists across restarts until
you switch it off. Pixal manages only its root route on HTTPS port 443; it
reports a conflict if another service or public Funnel already uses that
address. It never resets your Tailscale configuration.
This uses each user's own Tailscale account. Disconnecting Tailscale pauses
access; the saved route can resume when it reconnects, so use the HTTPS switch
to turn sharing off. Anyone given a working access link can control the studio;
there are no separate viewer accounts.

### About

The credits card: version and channel chip, the one-line pitch ("Chat with
your GPU. Images and video on your own ComfyUI — no graphs, no node soup."),
"Developed by Jesse" with a mail link (hello@getpixal.com, "Questions?
Looking for dev or design?"), and the projects Pixal stands on — NVIDIA
(PiD upscaling, RTX video super resolution), LTX (the fast animate engine),
MiniMax (video with native audio) — and a thank-you to the ComfyUI team,
"Every render here runs on it."

---

## 7. The local brain

The chat brain is the model that reads your messages, writes the prompts,
and decides which recipe renders them. Settings → Brain → **Chat brain**
gives you two ways to have one.

**API** means any OpenAI-compatible chat-completions endpoint. The Kimi,
DeepSeek and OpenRouter buttons only prefill the address and model fields;
point it at whatever provider you like. Your messages — and, for reference
images, the images themselves — go to that provider under your key and their
policies.

**Local** is a GGUF model on your own disk that Pixal starts
and stops for you (a llama.cpp server on `127.0.0.1:8191`). The installer's
brain component is a 4.8 GB vision-capable build; its own pitch is "Chat,
prompt writing and routing run on your own GPU. No API key, no account."
and the in-app note completes the promise: "runs entirely on this PC - no
key, nothing leaves the machine." Rows badged VISION can read the images
you attach; a brain without vision gets a placeholder instead of your
picture, and reference types like style and clothing have nothing to look
at.

Three local behaviors to know:

- **Keep in memory** vs **Unload after reply**. Kept: instant replies, but
  the model holds a few GB of VRAM next to your renders. Unloaded: the card
  is free for rendering, but the first message after a render waits for the
  model to load again ("waking the local brain - …"). The "Free brain"
  button in Settings → General → Compute unloads it on demand.
- **Brain runs on** — GPU or CPU. The hint is the whole trade: "GPU replies
  fast but holds VRAM next to the render; CPU chat is slow but frees the
  card for rendering."
- On a 16 GB card the local brain is the component that crowds VRAM — the
  image models themselves run fine quantized. If renders start running out
  of room, the honest options are: switch the brain to "Unload after reply",
  run it on CPU, or point chat at an API brain (one Settings field) and take
  the headroom back.

If no local model is picked, chat tells you what it needs: "pick a local
chat model in settings first". With an API brain and no key: "no API key set
- add one in settings or switch to Local".

---

## 8. Remote use

Out of the box Pixal listens on loopback only — `127.0.0.1:8190` — which
means only this PC can reach it. Two keys in `config.json` (in the Pixal
folder) open it up:

1. Set `"lan_access": true`. Pixal then binds every interface, so a phone,
   tablet or laptop on the same network can open the studio.
2. Find `"access_key"`. If it is empty, a random key is minted at first
   boot, so there is always one.
3. On the other device, open `http://<this machine>:8190/?key=<access_key>`
   once. The key sets a `pixal_key` cookie good for 30 days, so the daily
   URL is just `http://<this machine>:8190`.
4. Anything arriving over the network without the key gets "pixal: key
   required" and nothing else — there is no login page to guess at.
   Requests from the PC itself pass free.

Two cautions, both deliberate design:

- That single shared key is the entire lock, and the app can write files and
  drive a GPU on the host. Put Pixal on networks you trust, and do not
  port-forward it to the public internet.
- By default the studio exists to be looked at: when no window has been
  connected for 30 seconds, Pixal closes itself (and the ComfyUI it
  started), so an idle GPU stack never outlives its UI. A phone tab that
  backgrounds trips that timer. Set `"stay_up": true` in `config.json` to
  keep the studio running with no window connected.

On the phone, the browser's add-to-home-screen gives you the standalone
app window (the manifest's own description: "A DM with this ComfyUI box -
chat in, images out.").

---

## 9. Troubleshooting

Each entry: what you see, what it means, what to do.

**"Starting ComfyUI" that never ends.**
The bar holds at the end and the note reads "cold cache — still loading".
Meaning: boot is taking longer than the calibrated estimate, usually a cold
model cache. Give it a few minutes the first time. If ComfyUI stops
responding for two minutes, or runs far past its estimate, two buttons
appear on their own: **retry** reloads the page, **continue without
ComfyUI** lets you into the app anyway.

**"ComfyUI is busy — loading a large model".**
ComfyUI holds its port but is not answering yet. That is a load, not a
wedge — wait. Past two minutes the note escalates: "ComfyUI holds port 8188
but isn't answering — it may still be loading a large model, or it may be
wedged. Restart ComfyUI from Settings → General → Compute if this doesn't clear."

**"ComfyUI didn’t start".**
The boot gave up, and the message under the heading is the specific reason:

- "ComfyUI exited during boot - …" / "ComfyUI did not come up within 6
  minutes" — open `logs\comfy-errors.log` in the Pixal folder: errors only,
  each with its boot phase. `logs\comfy.log` has the whole transcript of the
  last boot; `logs\comfy.prev.log` has the one before (what you want when it
  is crash-looping).
- "no ComfyUI launcher (.bat) found beside the ComfyUI folder - start it
  yourself" — Pixal looked next to your ComfyUI for its launcher and found
  nothing it can run. Check the ComfyUI path (Settings → General →
  Compute shows where
  it renders; the installer wrote the root into `config.json`), or start
  ComfyUI yourself — Pixal adopts whatever is already answering on its
  address.

**"ComfyUI is closed".**
"you closed the ComfyUI window — start it again when you want to render".
Closing ComfyUI's console window stops ComfyUI (that is also what `Q` does
in the meters console). The **start ComfyUI** button on the boot screen
brings it back.

**"Pixal isn’t answering".**
"the Pixal server (port 8190) stopped answering — restart Pixal (run.bat);
this screen reconnects on its own." The app lost its own server. Start
Pixal again from the shortcut; the open window rejoins by itself. If the
window never opened at all and you got a "Pixal couldn't start." message box
instead, the detail is in `logs\sidecar.log`.

**Double-clicking Pixal does nothing.**
Almost always: it is already running. Started from a console it tells you
plainly — "Pixal is ALREADY RUNNING at http://127.0.0.1:8190 - use that one;
this window can close." Open the address in a browser. A stale dead process
holding the port is called out with the exact `taskkill` line to free it.

**"pick a local chat model in settings first" / "local model file is gone:
…".** The brain is set to Local but no model is chosen (or the chosen file
was moved). Settings → Brain → Chat brain → pick one of the listed .gguf
files.

**"the local brain crashed loading … - inspect llama_server.log"** (also:
"the local brain didn't come up with … (2 min timeout)").
The model file failed to load — usually a damaged download or a backend
problem; `llama_server.log` in the Pixal folder has the load transcript.
Re-running **Pixal Setup** re-fetches the brain component.

**"the local brain started without vision - attached images will not be
read".** The model loaded but its vision projector did not, so chat is
text-only this session and your attachments flatten to placeholders. The
cause is logged in `llama_server.log`; a reinstall of the brain component
(Pixal Setup) replaces both files. Workaround with zero waiting: switch Chat
brain to API — a vision-capable API model reads attachments directly.

**Chat is suddenly slow.**
Three honest causes, in the order to check:
1. "Unload after reply" is on — every first reply pays the model-load time.
   "Keep in memory" trades a few GB of VRAM for instant replies.
2. **Brain runs on** is set to CPU. The setting's own words: "CPU chat is
   slow but frees the card for rendering."
3. Neither, and it is still slow: the local brain may have silently fallen
   back to running on the CPU because its CUDA pieces failed to load. That
   failure is visible in `llama_server.log`; a broken llama.cpp install is
   the usual cause, and Pixal Setup's brain component reinstalls it.

**"no API key set - add one in settings or switch to Local".** Chat brain is
set to API and the key field is empty. Paste a key (it saves on blur) or
flip to Local.

**"something is still rendering - try again when idle".** Pixal refuses to
restart itself while work is in flight — a queue with renders left, a chat
turn still running, or ComfyUI still booting. Wait for the studio to go
quiet and ask again.

**A render dies with "ran out of VRAM - clearing the card and retrying",
then an italic note in the chat.**
Pixal watches the card and manages it in the open. The notes you can meet:

- "*making room - this render stages ~21GB: cleared cached models; rested
  the chat brain - it returns on your next message*" — it freed what it
  could before starting. Sometimes: ". Still tight (…GB free) - … so this
  one may crawl".
- "*that render ran out of VRAM. Cleared the card and trying again at 5s
  instead of 10s. Ask for it again if you want the full-size version.*" —
  it retried smaller on its own (shorter clip, smaller canvas, cleared
  card). Or, when nothing smaller exists: "*…ran out of VRAM and there is
  nothing smaller to try automatically. The card is clear now, so running
  it again may well land.*"
- "*this render is crawling - … The model is being streamed from system
  memory rather than sitting on the card. … It will finish and it will look
  right … If it is unbearable, restarting ComfyUI is the quick way out.*"

What to do, in escalating order: let it finish (it will be right, just
slow); **Video memory → Free** and **Chat brain → Free** in Settings → General → Maintenance;
set the chat
brain to "Unload after reply" or CPU; drop the megapixels or the clip
length; use the Animate dialog's "find a lighter build".

**The status dot says packs are missing.**
The dot in the rail (green when connected) opens the ComfyUI compatibility
card. Healthy: "Everything Pixal renders is installed". Otherwise it names
the count — "2 packs missing — 3 nodes Pixal can't queue" — and which packs
and nodes. Run **Pixal Setup** and tick the components that pull those node
packs. The card's **copy report** button puts the whole inventory on the
clipboard for a bug report.

**"Klein inpaint is unavailable." / "Qwen Image Edit is unavailable."**
The edit dialog found its models missing; the bullet list names the exact
files. The Qwen editor comes with the editing component in **Pixal Setup**;
Klein's weights are a gated Hugging Face download you add yourself (accepting
their license there), in the folders the list names.

**"image is larger than the 40 MB upload limit".** Uploads cap at 40 MB.
Downscale or recompress the image and attach again.

**After an update the app looks old or half-loaded.**
The app shell is cached by your browser (that is what makes it start
instantly and work as a home-screen app). Hard-refresh once — Ctrl+F5 — to
force the new shell in.

**A video opens with a stray sound fragment, or a spoken line cuts off
mid-word.** The line did not fit the clip: speech runs about two and a half
words per second and must complete before the final second. Shorten the
spoken line in your note and render again. See Section 4.

---

## 10. Linux

There is no Linux installer and no packages: on Linux you assemble the
pieces by hand (git, a venv, ComfyUI beside the repo) and keep them working
yourself — manual and unsupported today. `LINUX.md` in the Pixal folder is
the runbook, including what works (rendering, editing, video, the local
brain, LAN) and what honestly does not (RTX VSR, the installer, the meters
console). Windows remains the supported target.

---

## 11. FAQ

**Is Pixal free? Is anything metered?**
Pixal itself costs nothing and has no accounts, subscriptions, or meters —
the license is royalty-free to install and run. Downloads go to your machine
and stay there. The one thing that can cost money is optional: if you point
the chat brain at an API provider, that provider meters your key under your
account with them. The local brain has no key and no account.

**Does anything leave my machine?**
By default, nothing: Pixal listens on 127.0.0.1, chats, characters, settings
and history stay in the Pixal folder, and renders stay under
`ComfyUI\output\pixal_dm`. The installer's welcome says it flatly:
"Everything stays on this computer - nothing is uploaded." Two deliberate
exceptions: an API chat brain receives your messages (and attached images)
under that provider's policies, and turning on LAN access (Section 8) puts
the app on your local network behind its access key.

**What GPU do I need?**
An NVIDIA GPU with driver 580 or newer — Setup checks and refuses without
one ("Pixal renders on NVIDIA GPUs"). How much VRAM decides what is
comfortable, in the installer's own words: 24 GB and up is "everything,
video included"; 16 GB is "everything but H3 video"; 8–16 GB should "use
quantized builds — GGUF, INT8, NVFP4"; below 8 GB is "tight — Anima only,
quantized". H3 video wants 24 GB. Below the comfortable tier things still run — they
stream weights and slow down rather than refuse.

**What actually works on 16 GB?**
Every still-image model (Anima, Z-Image, Krea 2, the editors) and LTX 2.5
video, with the local brain set to "Unload after reply" or CPU when things
get tight. MiniMax H3 video runs but streams weights — the dialog warns "about
5x slower". The local brain is the piece that crowds a 16 GB card; the image
models run fine quantized.

**Can it use the models and LoRAs I already have?**
Yes — that is the point of Model folders in Settings. Point Pixal at your
existing ComfyUI (or add any extra folder) and **Rescan folders**; nothing
is moved or copied. Your checkpoints appear in the **model** pill as long as
they belong to a family Pixal has a profile for (Krea 2, Z-Image and Anima
today; the picker says "No installed model has a supported Pixal profile
yet." when none match), and your LoRAs join the LoRA chain filtered to the
ones compatible with the selected model ("Showing only Z-Image LoRAs
compatible with the current model profile.").

**Do I need to know ComfyUI?**
No. Pixal builds and queues the graphs; you never see a node. If you are
curious, the full editor is one setting away ("Open the graph editor" in
Settings → General) or at the ComfyUI address any time — but nothing in the
normal flow asks for it.

**Can Pixal break my existing ComfyUI install?**
The installer changes nothing inside an existing ComfyUI except adding the
node packs Pixal needs, in its own words. It will not update a ComfyUI that
has local edits ("local changes - left alone"), it never overwrites a model
file when tidying (the undo list of what moved is written to `install\_work`),
and it refuses to install over an existing folder. At run time Pixal reads
your models and writes only to its own corner: `output\pixal_dm` for renders,
`input` for your uploads.

**Why is chat suddenly slow?**
Usually the local brain is unloading after each reply (Settings → Brain →
"keep in memory" fixes it) or running on CPU on purpose ("Brain runs on").
If neither is set, its CUDA backend may have failed to load and silently
dropped it to the CPU — `llama_server.log` says which. Section 9 walks all
three.

**Why did my video come out silent, or with weird speech?**
Both engines generate the soundtrack as part of the render — there is no
separate audio step — and the sound follows your note: if speech or music
matters, write it in. Spoken lines have a budget of about two and a half
words per second and must finish before the final second; an over-long line
ends mid-word, and the overflow can surface as a stray fragment over the
opening frames. Shorten the line and re-render.

**Can I use it from my phone?**
Yes, on the same network: set `lan_access` in `config.json`, open
`http://<the PC>:8190/?key=<access key>` once, and optionally add it to your
home screen for the standalone window. Set `stay_up` too, or a backgrounded
phone tab lets the studio close itself after 30 seconds. Section 8 has the
whole flow and the trust warning — the access key is the only lock, so keep
it to networks you trust.

**Can I use my renders commercially?**
The license is plain: "Images, video and other output You create with the
Software are Yours." and you may run Pixal itself "for any purpose including
commercial purposes". What you may not do is pass the *software* on.
Model licenses ride on top, and three components in the box carry
non-commercial terms — the license on the checkpoint, not on your pictures:
the Anima anime model ("CircleStone Labs Non-Commercial v1.2. The images are
yours; the checkpoint is not for commercial use."), FLUX.2 Klein (the masked
inpaint editor and the Klein whole-frame editor; FLUX Non-Commercial License
v2.1), and the PiD upscaler
("Non-commercial license"). Everything else follows its own authors' terms;
`THIRD_PARTY_NOTICES.md` lists what Pixal is aware of.

**How do I update?**
Download the newer installer and run it over the same install — it refreshes
the code and keeps your `config.json`, history, chats, characters, styles and
logs untouched. Interrupted or partial runs resume: "Nothing is lost. Open
Pixal Setup from the Start Menu and it picks up where it stopped."

**How do I uninstall?**
"Uninstall Pixal" in the Start Menu (or Apps & features, "Pixal 2.1.6b").
It removes the app itself. It does not remove ComfyUI or any downloaded
models — those live outside the app folder — and your renders stay under
`ComfyUI\output\pixal_dm`. Your characters and saved styles are left behind
in the install folder rather than deleted; remove that folder by hand if you
want them gone too.

**Mac? Linux?**
Windows is the supported target today. Linux has a manual, unsupported path
— `LINUX.md` is the runbook and makes no promises. There is no Mac build.

**Where are my images on disk?**
Everything Pixal renders lands under `<ComfyUI>\output\pixal_dm\`, named
after the scene. Videos and upscales land there too. Images you uploaded or
attached live in `<ComfyUI>\input`. The reviews the critic writes sit beside
the renders as `review_….txt` files.

**Where are my chats, characters and styles saved?**
In the Pixal folder: `history.jsonl` and `chats\` for conversations (a chat
is titled from your first message), `characters\` for anchors, `recipes\`
for saved styles, `config.json` for every setting. All plain JSON you can
read, back up, or copy to another machine.

**What does the padlock on a card do?**
Freezes that render's seed. While it is locked, every render — chat, re-roll,
anything — reuses the seed until you unlock it. See Section 2.

**Can two copies of Pixal run at once?**
No — the port is the single instance. The second one tells you "Pixal is
ALREADY RUNNING at http://127.0.0.1:8190 - use that one; this window can
close."

**What happens when a render runs out of memory?**
The memory butler prepares one workload at a time, keeping warm caches when they
fit. It checks system RAM and Windows commit headroom as well as GPU memory.
When cleanup cannot leave enough working space, the job stops with guidance
instead of blindly proceeding.

An allocation failure gets at most one automatic retry. Supported still-image
recipes reduce the actual sampling canvas or batch; source-image edits reduce
their working resolution. Video recipes reduce duration or tiled decode chunks
where supported. Fixed-size decoders cannot always be reduced safely. Changes
apply to that retry, not your saved settings. These safeguards cannot guarantee
that every model, resolution or custom workflow fits your hardware.
Stop also cancels a pending recovery and its retry, even if the original render
has already failed. Stopping a queued retry does not intentionally interrupt an
unrelated render that is currently running.

**Where do I report a problem or ask for help?**
hello@getpixal.com — the address is on the Settings → About card. The
compatibility card's **copy report** button (hover the status dot in the
rail) puts a full ComfyUI/node-pack inventory on your clipboard, which is
the right thing to paste into the mail.

## Driving Pixal from a script or an AI assistant

Everything the window does is an HTTP call on port 8190, and an assistant
such as Claude or a local model can drive it for you: render one image,
queue fifty game assets in one call, upscale the keepers, build a character.
`API.md` beside this file is the one-page cheat sheet written for that
assistant; hand it the file and ask for what you want.
