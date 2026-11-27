# Audio in Pixal

Open the large model chooser, choose its **Sound** tab, then choose a model. The Sound catalog groups models by purpose:

- **Voice:** Qwen3-TTS 1.7B Base, Chatterbox speech, Chatterbox Voice Conversion.
- **Music:** ACE-Step 1.5 songs with optional lyrics, Stable Audio 3 instrumentals.
- **SFX:** Stable Audio 3 effects and ambience, starting at five seconds.

For Qwen voice cloning, click **+**, choose a WAV, MP3 or OGG,
and type the words to speak in the normal prompt box. Use a clear recording of
one speaker. The language and optional reference transcript live under **Sound
settings**. A blank reference transcript is transcribed locally with Qwen3-ASR;
the clone uses both that transcript and the recording. Changing the reference
clears its old transcript. Chatterbox conversion also offers a source recording
and start/end trimming. Music settings contain duration, tempo and lyrics as
appropriate. The **+** accepts images, video and sound; incompatible files are explained in
the conversation. The selected model and relevant controls stay in the same composer.

Jobs use Pixal's queue, progress events, Stop control and history. Results have
an audio player and MP3 download and are stored under `ComfyUI/output/pixal_dm/audio`.
Accepted audio prompts are saved in their originating chat; the first prompt
names a new chat and updates the chat list immediately, like ordinary messages.
Uploaded references go to `ComfyUI/input`; uploads are limited to 40 MB.
The draft stays in this browser. **Reuse** restores a previous result's
prompt, lyrics, duration, references and seed. Seed 0 draws a new random seed.
**Reroll** on a finished audio card generates another take from its saved text,
model, references and settings, with a fresh seed unless the shared seed lock is on.

Audio results and reference previews use the shared themed player.
Results include a waveform scrubber and the lightbox's download glyph. The **+**
shows the attached reference count; voice references also show their filenames
and a remove button in the composer.

## Qwen progress and cancellation

Voice generation shows an activity message because Qwen's token total is an
estimate. Music samplers still show their step percentage. Qwen's setup tool
includes a compatibility fix that checks ComfyUI's Stop signal while waiting
for the dedicated TTS or ASR worker. Cancellation terminates that worker; the
next request reloads it. Existing installations must rerun the setup tool and
restart ComfyUI while idle to load this fix.

Qwen Base expects the exact words spoken in the reference recording. Leave the
transcript blank for automatic transcription. This field is not a style prompt;
an incorrect transcript can cause poor or excessively long output.

## Installation

ComfyUI must include native ACE-Step 1.5 and Stable Audio 3 support. Install
[Fill-ChatterBox](https://github.com/filliptm/ComfyUI_Fill-ChatterBox) in its
`custom_nodes` directory and install that pack's requirements using **ComfyUI's
Python**. Inspect the dependency plan first; keep the existing CUDA/PyTorch stack.
The pack revision inspected for this integration is recorded in
[audio_models.json](install/audio_models.json).

With current setuptools, Perth 1.0.1's old `pkg_resources` import prevents its
watermarker from loading. The compatibility script replaces only that resource
lookup, preserving real watermarking. It also makes the two Chatterbox nodes
raise inference errors instead of returning empty or unchanged audio as success.
Run it using ComfyUI's Python while the engine is idle:

```powershell
& '<portable>\python_embeded\python.exe' tools/fix_audio_compat.py --comfy-root '<portable>' --apply
```

Original files are backed up beside the changes as `.pixal-audio-backup`.
Rerunning the script is safe. Recheck it after upgrading Perth or Fill-ChatterBox.

The same manifest pins the official models to repository revisions, sizes and
published SHA-256 hashes. Core audio weights take about 24.7 GB; Qwen TTS and ASR add 9.25 GB. The script
uses resumable Hugging Face local-directory downloads without a second cache copy.

```powershell
# Plan only: reads local files, does not download or start ComfyUI.
& '<portable>\python_embeded\python.exe' tools/install_audio_models.py --comfy-root '<portable>'
# Explicit download, after you are ready for the disk/network activity.
& '<portable>\python_embeded\python.exe' tools/install_audio_models.py --comfy-root '<portable>' --download
```

For Qwen, install [TTS Audio Suite](https://github.com/diodiogod/TTS-Audio-Suite)
in `custom_nodes/tts_audio_suite` (tested with 5.5.0). Prepare its dedicated
runtime using ComfyUI's Python:

```powershell
& '<portable>\python_embeded\python.exe' tools/install_audio_models.py --comfy-root '<portable>' --group qwen --download
& '<portable>\python_embeded\python.exe' tools/setup_qwen_runtime.py --comfy-root '<portable>' --apply
```

The runtime inherits PyTorch and installs Transformers 4.57.3 locally. The main
ComfyUI environment stays on its existing Transformers version. Qwen uses BF16
and SDPA, with compilation and forced alignment disabled. No aligner model is
needed. Voice workers allocate outside the normal diffusion graph, so Pixal
checks available VRAM while the queue is idle before starting a voice job.

Restart ComfyUI only if new nodes were installed, and restart Pixal after server
changes. Choose **Refresh models** on the model catalog's **Sound** tab. A generation action stays disabled until its nodes and
models are detected. The options API names missing nodes and model files.

Music graphs follow the official [ACE-Step 1.5 guide](https://docs.comfy.org/tutorials/audio/ace-step/ace-step-v1-5)
and [Stable Audio 3 medium template](https://github.com/Comfy-Org/workflow_templates/blob/main/templates/audio_stable_audio_3_medium.json).
Model files come from [Comfy-Org ACE-Step](https://huggingface.co/Comfy-Org/ace_step_1.5_ComfyUI_files),
[Comfy-Org Stable Audio 3](https://huggingface.co/Comfy-Org/stable-audio-3)
and [ResembleAI Chatterbox](https://huggingface.co/ResembleAI/chatterbox).
Their respective model licenses apply.

## API

- `GET /api/audio/options`: available actions, detected model names and input audio.
- `POST /api/audio/upload`: multipart `audio` file; returns its ComfyUI input name.
- `POST /api/audio/generate`: `{mode, text, seed, cid?, ...}`; returns 202 with a `cid`.
  Match that `cid` in Pixal's normal job event stream. Music takes `seconds` and
  optional `checkpoint`; ACE-Step also takes `lyrics` and `bpm`. Voice takes
  `voice`; Qwen also accepts `language` and optional `reference_text`; conversion also takes `source`, `start` and `end` in seconds.
  Chatterbox (`voice_clone`) also takes `exaggeration` (0.25–2.0, default 0.5), `cfg_weight`
  (0.2–1.0, 0.5) and `temperature` (0.05–5.0, 0.8); a value outside its range is a 400. More
  exaggeration gives a more energetic read and tends to speed it up; a lower `cfg_weight`
  (about 0.3) slows the pacing back down.
- `GET /api/audio/file?name=...&type=output`: local audio, including range requests.

Mode ids are `voice_qwen`, `ace_step`, `stable_audio`, `sound_effect`, `voice_clone` and `voice_convert`.
Pass the same `X-Pixal-Chat` header used by other generation actions to select a chat.

## Verified locally

On the RTX 5090, all six modes produced decodable, non-silent MP3s through
Pixal, including WAV and OGG voice references. ACE-Step produced 48 kHz stereo;
Stable Audio produced 44.1 kHz stereo; Qwen and Chatterbox produced 24 kHz mono.
Qwen automatically transcribed an 11-second OGG reference and generated a
2.56-second test clip in 29.6 seconds including the initial model loads. Upload,
history and byte-range playback responses were checked. Voice resemblance still
needs listening with the chosen reference; a successful job is not a quality score.
