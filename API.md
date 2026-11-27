# Pixal API cheat sheet for LLMs

Everything the Pixal window can do is an HTTP call on the sidecar at
`http://127.0.0.1:8190`. This page is for an AI assistant (Claude, another
agent, a local brain, a script) driving Pixal on the user's behalf. It is short on
purpose: read it once, then read `GET /api/options` for the live ids.

## Sixty seconds of orientation

| call | what it tells you |
|---|---|
| `GET /api/status` | `{comfy, queue, history, boot, version}`. Any HTTP answer means Pixal is up; there is no `/api/health`. `comfy: true` means the renderer is ready. `version` is this Pixal's release (from 2.1.6b); check features by it. |
| `GET /api/options` | The map: every recipe (`recipes[].id`, its `label`, `family`, `lora_stages`, `lora_stack_revision`), installed `models`, `loras`, exact `aspects` labels, `characters`, `saved_styles`, per-recipe `defaults` (model, aspect, mp). Read it before guessing an id. |
| `GET /api/history?lite=1` | The ledger, newest last: one row per render with `id`, `template`, `scene`, `seed`, `images[]`, `info`, `error`, `elapsed`. |
| `GET /api/chats` | Chats and which one is active. `POST /api/chats {"action": "new" \| "select" \| "delete", "id"}`. |

Send `X-Pixal-Chat: <chat id>` on any request to work in a chat other than
the active one, so the user's open chat is never touched.

An MCP server that drives Pixal can show up in Pixal's sidebar (from 2.1.6b). Send
`X-Pixal-MCP: <server name>` on every call, and the sidebar's MCP tag turns green while
calls keep arriving (any in the last 90 s). Register once with `POST /api/mcp/register
{"name", "command", "args"}`, where `command` is the absolute path of the program that
starts the server. The tag's card then gives the user a filled-in `claude mcp add` line
and an `mcpServers` JSON block to copy. `GET /api/mcp` returns both.

## Render one image

```
POST /api/chat
{"text": "<the caption>", "opts": {"engine": "realism", "aspect": "1:1 (Square)", "mp": 1.0, "seed": 11, "prompt_enhance": false}}
-> {"ok": true, "cid": "<turn id>"}
```

- `prompt_enhance: false` sends your words to the sampler exactly as typed.
  Leave it on and the chat brain rewrites the caption first.
- The answer is `ok` before anything renders. The job id arrives as a
  `{"type": "job", "cid", "job_id"}` event on `GET /api/poll?since=<seq>`
  (read `seq` from `/api/poll?since=0` BEFORE posting); a refusal arrives as
  `{"type": "error", "cid", "message"}`. Then the ledger row with that `id`
  appears when the render finalizes.
- Files live at `<comfy_root>/ComfyUI/output/<subfolder>/<filename>`. A still
  gets a second, finished copy after its finishers run (its `images[]` entry
  carries `finish`); deliver that one. A render sent with `finish: false` gets
  no second copy: the sampled frame is the delivery.
- `tools/pixal_jobs.py` does all of this correctly: `submit`, `wait`,
  `finished_path`, `wait_idle`.
- From a terminal, the same file is a command line. Its renders go through the
  batch route, so the open chat never moves, and print what ran (`info.loras`,
  `info.tuning`), not what was asked:

  ```
  python tools/pixal_jobs.py idle                 # busy or not; never boots ComfyUI
  python tools/pixal_jobs.py recipes              # lane ids, looks, LoRA revisions
  python tools/pixal_jobs.py loras grain          # installed LoRAs matching "grain"
  python tools/pixal_jobs.py presets zimage --model "ZiT\\turbo.safetensors"
  python tools/pixal_jobs.py render "A teapot on a windowsill." --lane zimage \
      --aspect "1:1 (Square)" --mp 1 --seed 7 --tuning steps=8 --copy-to out
  python tools/pixal_jobs.py batch shots.json --copy-to out
  python tools/pixal_jobs.py name-lora "Krea 2\\zx_v3.safetensors" "Film grain"
  python tools/pixal_jobs.py restart              # only when idle
  ```

  `--copy-to` names each file by what ran: lane, model, sampler, steps, seed
  and LoRAs.

## Render many: `POST /api/batch`

One call for up to 200 captions. Use it for anything past a handful of jobs;
never loop `/api/chat`.

```
POST /api/batch
{"name": "moonmarket assets", "order": "grouped",
 "jobs": [{"name": "coin_gold", "text": "<caption>", "opts": {"engine": "realism", "aspect": "1:1 (Square)", "mp": 1.0, "seed": 11}}, ...]}
-> 202 {"ok": true, "batch": "<id>", "chat": "<id>", "jobs": [{"index", "name", "template", "state", "job_id"}]}
GET  /api/batch/<id>        -> {"state", "counts", "jobs": [{"index", "name", "job_id", "state", "error", "seed", "elapsed", "images": [{"filename", "subfolder", "finish", "path"}], "finished"}]}
POST /api/batch/<id>/stop   -> cancels the jobs not yet started
GET  /api/batch             -> every batch this sidecar has seen since it started
```

- Every job is verbatim. The whole list is validated first: a bad job answers
  400 with its `job` index and nothing renders.
- The batch renders in its own chat titled `name`; the user's chat does not
  move. `grouped` keeps jobs on the same model together so the card is not
  reloading a checkpoint per asset.
- `job_id` is null until the runner reaches a job; states are `pending`,
  `queued`, `running`, `done`, `error`, `cancelled`. `finished` is the
  absolute path to deliver. Poll every 5-10 s.
- Batch `state: "done"` means all jobs are terminal, including the last render;
  inspect each job for success or error. `stopped` and `failed` describe the
  batch runner; already-submitted jobs may still be rendering.
- A cold renderer is booted and waited for. A memory squeeze is waited out
  (up to three minutes) and a job refused anyway is retried once. While that
  retry waits or enters admission, the job reports `queued`; the first refusal
  is not a final error. Stopping the batch cancels that waiting retry.
- From Python: `tools.pixal_jobs.run_batch([(name, text, opts), ...], name=..., on_done=lambda name, job, path: ...)`.

## The `opts` you can set

| key | value | notes |
|---|---|---|
| `engine` | a `recipes[].id` from options | `realism` (Krea 2 photo), `realism_ii`, `anime`, `anima`, `fantasy`, `zimage`, `klein_t2i`, the `h3_*` still lanes. A character or identity reference outranks it. |
| `model` | a filename from `models` | Must be compatible with the recipe; the default is in `defaults[recipe].model`. |
| `aspect` | an exact label from `aspects` | `1:1 (Square)`, `2:3 (Portrait Photo)`, `3:2 (Photo)`, `3:4 (Portrait Standard)`, `4:3 (Standard)`, `9:16 (Portrait Widescreen)`... A near miss is a 400. |
| `mp` | megapixels, number | `1.0` for assets and drafts, `2` is the photo default, `mp_cap` per recipe in options. Identity likeness drifts above 1.5. |
| `seed` | integer, 1 or more | Pin it to iterate on one composition. Omit it for a fresh roll; `0` also means a fresh roll. |
| `character` | a `characters[].id` | A saved person: their photo rides the graph on lanes that take a reference. |
| `refs` | `[{"kind": "identity" \| "style" \| "clothing" \| "object", "file": "<name in ComfyUI/input>"}]` | Attach after `POST /api/upload`. |
| `finish` | `false` | No finish for this render: DLSS 5, shine removal and grain are skipped whatever Settings says. Use it for game art, sprites, icons and anything keyed off a flat plate, which the finishers dirty. A reroll keeps it. Absent or `true` follows Settings. |
| `lora_plan` | `{"version": 1, "recipe": "<id>", "recipe_revision": <lora_stack_revision>, "mode": "replace_editable", "entries": [{"slot", "strength", "enabled"} \| {"name": "<file in loras>", "strength", "enabled"}], "core": {"<slot>": {"enabled", "strength"}}}` | Slots come from the recipe's `lora_stages`; any installed LoRA rides by `name`. `core` switches off or retunes a structural stage (Identity Edit's `identity_edit`); omit it to run them as authored. A stale revision is refused on purpose. Read `info.loras` back. |
| `tuning` | `{"sampler_name", "scheduler", "steps", "eta", "shift"}` | Or pick a preset from `GET /api/styles/sampler`; its `developer` preset, where present, is the model's official ComfyUI workflow. |
| `style` / `saved_style` | a style id | From `saved_styles`. |
| `prompt_enhance` | `true` \| `false` | Chat only; batches are always verbatim. |

## Act on a finished render (`id` is the ledger row id)

| call | body | does |
|---|---|---|
| `POST /api/reroll` | `{"id", "lock_seed": true\|false, "opts": {...}}` | Same scene again; `lock_seed` keeps the dice. |
| `POST /api/upscale` | `{"id", "mode": "model" \| "pid" \| "vsr", "model"?}` | A larger version of the same frame. |
| `POST /api/finish` | `{"id" \| "input": "<name in ComfyUI/input>", "finish"?: {...still keys}, "upscale"?: true \| {"model"?, "mode"?}}` | The finish passes (DLSS 5, shine removal, grain) on any still. `finish` overrides the Settings values for this one job; every effect off without `upscale` is a 400. With `upscale`, the doctrine runs around the enlarger: DLSS 5 and shine removal on the staged source first, then the upscale (`mode`: `model` \| `pid` \| `vsr`, default from Settings; a bad `mode` is a 400), then grain last on the enlarged pixels. Every effect off plus `upscale` is a plain upscale that went through `/api/finish`, not a 400. |
| `POST /api/edit` | `{"id" \| "input": "<name in ComfyUI/input>", "instruction": "<plain words>", "mask"?: "<PNG data URL, white = edit here>", "extend"?: {"top", "right", "bottom", "left"}, "model"?, "reference"?: "<name>" \| ["<name>", ...], "seed"?}` | Instruction-led edit. No mask edits the whole frame on the Settings whole-frame model. A mask edits only the painted area on the Settings masked-area model: Klein 9B, or Qwen Image 2.1. `extend` adds that many pixels per side (0–2048) and Qwen Image 2.1 draws the new area; the instruction may then be empty. With Qwen 2.1, every unpainted pixel comes back byte-identical, alpha included. `model` picks the build for this edit instead of Settings. Qwen 2.1 takes up to nine references. |
| `POST /api/review` | `{"id"}` | The local vision model critiques the render into the chat. |
| `POST /api/animate` | `{"id", "engine"?, "model"?, "seconds"?, "fps"?, "script"?, "character"?, "lora_plan"?}` | Still to video on the selected video engine. `POST /api/animate/brief` drafts the motion without rendering. |
| `POST /api/input/stage` | `{"id"}` | Copies a render into `ComfyUI/input` to use as a reference. |
| `POST /api/history/delete` | `{"id"}` | Removes the row and its files for good. |
| `POST /api/stop` | `{"job_id"}` or `{}` | One job, or everything running and queued. |
| `GET /api/image?filename=&subfolder=` | | Preview bytes for a ledger image. |

Edits that keep a series consistent (storyboards, a comic, a game's cast):

- Edit an approved image, and keep the change local: a new pose or expression, a prop, a zoom
  in, a character added from their own image as a `reference`. A whole-frame redraw can come
  back in another art style. Render a new composition from its caption instead.
- With two characters, make the base the image of the one whose likeness is harder to keep and
  pass the other as a reference. Reference traits leak onto the wrong person (a crown, a
  monocle, a hood); check each face and outfit and re-roll the seed.
- Fix a character who drifted between images with an edit of their own approved image, not a
  fresh render from a description.

## Voice, music and sound effects

The full reference is [AUDIO.md](AUDIO.md). The calls:

| call | body | does |
|---|---|---|
| `GET /api/audio/options` | | Modes, detected models and uploaded input audio. |
| `POST /api/audio/upload` | multipart field `audio` | Stores a clip; returns its ComfyUI input name. |
| `POST /api/audio/generate` | `{"mode", "text", "seed"?, ...}` | 202 with a `cid`; the job arrives on the same event stream as images. Modes: `voice_qwen`, `voice_clone`, `voice_convert`, `ace_step`, `stable_audio`, `sound_effect`. Voices take `voice` (an uploaded clip). |
| `GET /api/audio/file?name=&type=output` | | The rendered audio. |

`POST /api/batch` renders stills only; queue audio one `generate` call at a time.

## References, characters, styles

- `POST /api/upload` is multipart: field `image` (the file) and field `kind`
  (`identity`, `style`, `clothing`, `object`). The file lands in
  `ComfyUI/input`; use its name in `opts.refs`.
- `POST /api/characters {"character": {"name", "identity_ref": "<name in ComfyUI/input>", "hair", "build", "grooming", "accessories", "neutral_wardrobe"}}`
  creates or updates a saved person; `GET /api/characters/<id>`,
  `DELETE /api/characters/<id>`. Edit cards only through this route.
- `POST /api/styles {"style": {...}}` saves a style; `POST /api/styles/from-image`
  drafts one from a render's embedded graph.
- `POST /api/loras/name {"name": "<file in loras>", "title": "Film grain"}` gives
  a LoRA the name Pixal shows everywhere; `"title": ""` gives it back its own.
  The file is not renamed. Only an installed file is accepted.

## Add-ons and productions

An add-on is a folder in `<data>/extensions/<id>/` with an `extension.json`.
Each production runs as one process; its files land in `<data>/kits/<run_id>/`.

Add-ons are switched off in this build. `GET /api/extensions` answers
`{"enabled": false, "extensions": []}`, the runs list is empty, and every
other route below answers 404. The sidecar started with `PIXAL_ADDONS=1`
turns them on.

```
GET    /api/extensions                    -> {"enabled": true, "extensions": [{"id", "name", "version", "productions", "targets", "licence": {"state", "key_tail", "buy_url", "price", "message"}}]}
POST   /api/extensions/<id>/licence       {"key"} -> activates; DELETE frees this PC's seat
POST   /api/extensions/<id>/secrets       {"field", "value"} -> {"secrets": {"<field>": {"set", "tail"}}}
DELETE /api/extensions/<id>/secrets/<field>
POST   /api/extensions/<id>/run           {"production", "fields", "target"} -> {"run_id"}
GET    /api/extensions/runs               -> {"runs": [...], "running": "<run_id>" | null}
GET    /api/extensions/runs/<run_id>      -> {"state": "running|done|error|stopped", "stage", "progress", "files", "gates", "receipt", "preview", "error", "log_tail", ...}
POST   /api/extensions/runs/<run_id>/stop
GET    /api/extensions/runs/<run_id>/file?path=<relative path>
POST   /api/extensions/runs/<run_id>/open  (opens the run folder; this PC only)
```

- `licence.state` is `none`, `active`, `invalid` or `free`. A run answers 402
  until the add-on is unlocked, 409 while another production runs (one at a
  time), 400 on a bad field or target.
- The key is never returned; only its last four characters.
- A `secret` field (an API key) is saved once with `/secrets` and reused for
  every run; never put it in `fields`. A run whose required secret is not
  saved answers 400 naming the field. `GET /api/extensions` shows
  `secrets: {"<field>": {"set", "tail"}}`, never the value.
- `file` serves only files inside that run's folder.

## VAE and text encoder settings

`GET /api/settings` returns compatible files under `vae.model_assets.profiles`,
checkpoint-to-profile mappings under `vae.model_assets.models`, and saved
`model_family_settings` / `model_settings`. File options include `id`, `installed`,
`file`, `size` in bytes, and reviewed download sources where available.

- `POST /api/settings {"model_family_settings": {"krea2": {"vae_decode": "normal"}}}`
  sets a family default. Send only changed fields, using installed option IDs.
- `model_settings` uses the checkpoint's relative filename as its key. A field
  set to `""` inherits the family; `"recipe_default"` explicitly uses the recipe.
  Family fields set to `""` use recipe defaults. Other fields stay intact.
- `POST /api/model_assets/download {"asset": "<download_id>"}` starts a reviewed
  Hugging Face download. `GET /api/model_assets/download` reports `asset`,
  `status`, `got` and `total` bytes. Completion verifies size and SHA-256;
  downloading does not change the selected file.
- `GET /api/lanes` lists the installer catalog's model lanes with per-file and
  per-pack install state (`bytes_missing`, `packs`), plus the running download's
  `status`, `file`, `index`, `count`, `got` and `total`.
  `POST /api/lanes/download {"lane": "<lane_id>"}` downloads the lane's missing
  files one after another through the same verified downloader; it answers 409
  while any download holds the single slot or when the models drive lacks the
  bytes plus 2 GiB, and reports `packs_missing` for node packs only Setup can
  install. `POST /api/lanes/download/cancel` stops the run; the partial file is
  removed.

## Writing captions that render

- Short sentences, about fifteen words each. Adherence is per sentence, so
  anything that must land gets its own sentence.
- The last sentence is the strongest position. Close on the thing that
  matters most (for a person: what they are wearing).
- Pixal strips negations: "no background" does nothing, "plain dark grey
  background" works. State what IS there.
- Spell any sign or text, or leave it out.
- Verbs are literal. Write the moment, not the expression.
- For assets (icons, items, sprites, textures): one object, centered, plain
  single-colour background, flat or soft studio light, the view named
  (top-down, three-quarter), crisp edges. Render at `1:1 (Square)` and
  `mp: 1.0`; upscale the keepers.

## When something is refused

| message | meaning | do |
|---|---|---|
| `Render paused after waiting 180s: only x GiB of physical RAM` | The PC is out of RAM for longer than the wait. | Close memory-heavy apps; a batch retries the job once by itself. |
| `recipe_revision N is stale` | The recipe's LoRA stage list changed. | Re-read `lora_stack_revision` from options. |
| `aspect '...' is not offered` | Not an exact label. | Copy one from `aspects`. |
| `that chat no longer exists` (409) | The `X-Pixal-Chat` id was deleted. | Drop the header or make a new chat. |
| `batches render verbatim` (400, with `job`) | `prompt_enhance: true` in a batch job. | Remove it. |
| `Cannot connect to host 127.0.0.1:8188` | The renderer is down. | Wait for `comfy: true` in `/api/status`; batches do this for you. |

## Etiquette on a shared machine

- A job builds when it STARTS, not when it is queued: do not change a
  character card, a style or Settings while anything is queued
  (`tools.pixal_jobs.wait_idle()`).
- Never restart the sidecar or ComfyUI mid-render; `POST /api/sidecar/restart`
  answers 409 while a render runs.
- Do not call ComfyUI on 8188 directly during someone else's batch.
- Output filenames come from the caption. Rename copies from the `finished`
  path; never rename inside `ComfyUI/output`.
