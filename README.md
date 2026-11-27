<p align="center">
  <img src="media/banner.png" alt="Pixal: text your GPU, get it back finished" width="100%">
</p>

<p align="center">
  <a href="https://github.com/JesseDubb/pixal-app/releases/latest"><img src="https://img.shields.io/badge/version-2.1.6b-D6F32F?style=for-the-badge&labelColor=15181C" alt="Version 2.1.6b"></a>
  <img src="https://img.shields.io/badge/platform-Windows-D6F32F?style=for-the-badge&labelColor=15181C" alt="Windows">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-source--available-D6F32F?style=for-the-badge&labelColor=15181C" alt="Source-available license"></a>
  <a href="#the-rust-engine-is-coming"><img src="https://img.shields.io/badge/Rust%20engine-coming%20soon-E2733A?style=for-the-badge&labelColor=15181C" alt="Rust engine coming soon"></a>
</p>

<p align="center">
  <a href="https://github.com/JesseDubb/pixal-app/releases/latest/download/Pixal-Setup-2.1.6b-win-x64.exe"><b>Download for Windows</b></a>
  &nbsp;·&nbsp;
  <a href="https://getpixal.com">getpixal.com</a>
  &nbsp;·&nbsp;
  <a href="HELP.md">Manual</a>
  &nbsp;·&nbsp;
  <a href="CHANGELOG.md">What's new</a>
</p>

---

**Pixal is a studio for AI images, video and sound that runs on your own PC.** Tell it what you
want in plain words. Pixal picks the right model and settings, renders it on your graphics card
and hands back a finished picture, clip or sound. Nothing goes to the cloud unless you ask it to.

It is made for people who want great results without learning node graphs. The tuned recipes
(sampler, steps, decoder, LoRAs, finishing) are built in, so the same request gives the same
quality every time.

## Made with Pixal

Every image here was rendered on one home PC with Pixal.

<table>
  <tr>
    <td width="25%"><img src="media/s15_braid_arch.webp" alt="Braid arch"></td>
    <td width="25%"><img src="media/s10_ice_cave.webp" alt="Ice cave"></td>
    <td width="25%"><img src="media/s18_mirror_suit.webp" alt="Mirror suit"></td>
    <td width="25%"><img src="media/s6_antigrav_race.webp" alt="Antigrav race"></td>
  </tr>
  <tr>
    <td><img src="media/s8_titan_arena.webp" alt="Titan arena"></td>
    <td><img src="media/s17_loop_hair.webp" alt="Loop hair"></td>
    <td><img src="media/s9_chrome_throne.webp" alt="Chrome throne"></td>
    <td><img src="media/s12_fox_lantern.webp" alt="Fox lantern"></td>
  </tr>
  <tr>
    <td><img src="media/s16_flower_helmet.webp" alt="Flower helmet"></td>
    <td><img src="media/s7_sword_stone.webp" alt="Sword in the stone"></td>
    <td><img src="media/s19_moss_suit.webp" alt="Moss suit"></td>
    <td><img src="media/s11_speaker_wall.webp" alt="Speaker wall"></td>
  </tr>
</table>

<sub>Rendered with Krea 2 (Kroma and Solordz checkpoints) and Qwen Image 2.1.</sub>

## What it does

| | |
|---|---|
| **Make images** | Describe a scene in chat. Pixal writes a model-ready prompt, picks a recipe for Realism, Anime or Fantasy, and renders it. |
| **Edit with words** | Say what to change, like "make her top red". Whole-frame edits, painted-mask edits and canvas extends, each one keeping what you didn't ask to change. |
| **Bring stills to life** | Turn any finished picture into a 5, 10 or 15 second clip with MiniMax H3, sound included. |
| **Voices, music and sound effects** | Voice lines, songs, instrumentals and effects, all from one composer. See [AUDIO.md](AUDIO.md). |
| **Keep a character** | Save a face once and keep that person across new scenes. |
| **Let your AI assistant drive** | A local HTTP API and an MCP connection let Claude, Cursor or your own scripts queue renders, batches of fifty included. See [API.md](API.md). |
| **Use it from your phone** | Share Pixal on your Wi-Fi, or privately anywhere through Tailscale. |

### Edit with words

<table>
  <tr>
    <td width="25%" align="center"><img src="media/edit-0-base.webp" alt="Original"><br><sub>original</sub></td>
    <td width="25%" align="center"><img src="media/edit-1-red.webp" alt="Red top"><br><sub><code>make her top red and a tube top</code></sub></td>
    <td width="25%" align="center"><img src="media/edit-2-earrings.webp" alt="Earrings"><br><sub>then earrings added</sub></td>
    <td width="25%" align="center"><img src="media/edit-3-castle.webp" alt="New place"><br><sub>or a whole new place</sub></td>
  </tr>
</table>

### Stills that move

<p align="center">
  <img src="media/h3-clip.gif" alt="A still brought to life with MiniMax H3" width="320">
</p>

## Get started

1. **[Download the installer](https://github.com/JesseDubb/pixal-app/releases/latest/download/Pixal-Setup-2.1.6b-win-x64.exe)** (about 26 MB).
   Windows will warn you because the installer is unsigned. Click **More info**, then **Run anyway**.
2. **Pick your models.** Setup checks your PC, finds or installs ComfyUI, and downloads the
   model sets you tick. It also finds models you already have, so you don't download them twice.
   The smallest useful set is Anima: 5.6 GB, rendering in about nine seconds.
3. **Open Pixal** from the Desktop shortcut and start typing.

**You need** a Windows PC with an NVIDIA graphics card. Video runs best with 24 GB or more;
smaller cards still render clips, only slower.

Want to check the download? The SHA-256 for `Pixal-Setup-2.1.6b-win-x64.exe` is
`8292afe9806ecaae3b8589046978e0cbf060ea29a1e3c61afe88be168f3e092d`.

## The Rust engine is coming

<p align="center">
  <img src="media/rust-engine.png" alt="Pixal, rebuilt in Rust: beta coming soon" width="100%">
</p>

Pixal is being rebuilt from the ground up in Rust. The new engine runs the models itself, so
there is no Python and no ComfyUI to install, update or keep running. It is one native program
that does images, edits, upscales, video clips with their own sound, voices, songs and sound
effects. It also has a built-in MCP server, so an AI assistant can direct a whole production.

It is in testing now, and a **public beta is coming**. Watch this repo (**Watch → Custom →
Releases**) to hear the moment it lands.

## Learn more

- **[Manual](HELP.md)**: using Pixal, step by step, with the FAQ
- **[Full technical guide](GUIDE.md)**: every recipe, model, setting and how it works under the hood
- **[API](API.md)**: driving Pixal from scripts and AI assistants
- **[Sound](AUDIO.md)**: voices, music and effects
- **[Linux notes](LINUX.md)** · **[Changelog](CHANGELOG.md)** · **[Contributing](CONTRIBUTING.md)**

## Read it before you run it

Nothing in Pixal is compiled or hidden. The installer lays down the same Python you can read
in this repository, and every release attaches the matching source as a zip with its own
checksum. See [Reading and verifying a build](GUIDE.md#reading-and-verifying-a-build).

## License

Pixal is **source-available, not open source**: read it, run it and change it for yourself, but
you can't pass it on. The full terms are in [LICENSE](LICENSE). Everything you make with Pixal is
yours.

Pixal ships no model weights. Models are downloaded to your PC when you choose them and keep
their own licenses, some of them non-commercial. Third-party components are listed in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
