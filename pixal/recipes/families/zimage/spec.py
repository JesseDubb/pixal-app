"""Z-Image: everything Pixal knows about the family's lanes, as plain data.

The lanes' files, the execution profiles the sampler presets speak for, the
three lanes in composer order, then the known-good sampler pairs. The shared
encoder/VAE candidates and ZIMAGE_EXECUTION_PROFILES stay in server.py with
the adapter that resolves them; the graph itself is assembled in build.py.
"""

# ── parts ────────────────────────────────────────────────────────────────────
FANTASY_LORA = "ZImage\\Base\\DnDPainterlyCleanZBase.safetensors"
ZIMAGE_ANIME_VAE = "ZImage\\zImageClearVae_natural.safetensors"

# ── preset profiles ──────────────────────────────────────────────────────────
# The profiles the Z-Image realism presets actually speak for.
#
# Not turbo: Amazing v4 has no KSampler and therefore no scheduler and no
# shift, so a sampler/scheduler PAIR is not a thing that graph can run.
# Not clear_anime either, though it does have a KSampler - it is a distilled
# merge at 12 steps / cfg 1 with its own matched VAE, and the grid these
# numbers come from rendered photographic subjects only.
ZIMAGE_REALISM_PROFILES = ("zimage_base",)
# ...and Turbo's, which takes the same PAIRS at a quarter to half the steps: it
# is distilled, runs at cfg 1, and is documented for 8-12 steps, so a 22-step
# base row pointed at it would be wasted compute at best.
ZIMAGE_TURBO_PROFILES = ("zimage_turbo",)

# ── lanes ────────────────────────────────────────────────────────────────────
LANES = {
    "fantasy": {
        "label": "Fantasy", "tag": "painterly · Z-Image Base", "family": "zimage",
        "variants": ["base"],
        "default_model": "ZiB\\z_image_bf16.safetensors",
        "aspect": "1:1 (Square)", "mp": 1.05,
        "required_loras": [FANTASY_LORA],
        "lora_stack_revision": 1, "lora_boundary": "sampler",
        "lora_stages": [
            {"slot": "painterly", "name": FANTASY_LORA, "strength": 0.9,
             "role": "style", "zone": "editable", "order_locked": False,
             "strength_editable": True, "removable": True,
             "active_by_default": True},
        ],
    },
    "anime": {
        "label": "Anime", "tag": "clear anime · 12 steps", "family": "zimage",
        "variants": ["base"],
        "default_model": "ZiB\\Z-Image_clear_anime_BF16.safetensors",
        "aspect": "1:1 (Square)", "mp": 1.05,
        "required_vaes": [ZIMAGE_ANIME_VAE],
        "lora_stack_revision": 1, "lora_boundary": "sampler", "lora_stages": [],
    },
    "zimage": {
        "label": "Z-Image", "tag": "base + turbo aware", "family": "zimage",
        "default_model": "ZiT\\z_image_turbo_bf16.safetensors",
        "aspect": "1:1 (Square)", "mp": 1.05,
        "lora_stack_revision": 1, "lora_boundary": "sampler", "lora_stages": [],
    },
}

# ── sampler presets ──────────────────────────────────────────────────────────
# Z-Image had no row here at all until 2026-09-03, so every Z-Image build
# showed an empty preset shelf while the seat offered 63 sampler names.
#
# `profiles` is why these are base-only. Turbo runs the Amazing v4 sigma
# chain, whose seat carries no scheduler at all - offering it a pair would
# silently drop the scheduler half and apply a combo nobody measured. The
# community grid these come from was run on a PLAIN KSampler, so it does
# not describe the v4 graph either way. docs/2026-09-03-zimage-recipes.md
# has the turbo gap written up; it needs an A/B before anything flips.
SAMPLER_PRESETS = (
    {"id": "guide", "label": "Base guide", "profiles": ZIMAGE_REALISM_PROFILES,
     "note": "The Z-Image base realism guide's own stage-1 block, and what "
             "the base recipes now ship at. Not measured here.",
     "tuning": {"sampler_name": "res_2s", "scheduler": "beta", "steps": 22}},
    {"id": "seeds", "label": "Seeds 2", "profiles": ZIMAGE_REALISM_PROFILES,
     "note": "Top row of a 992-image community grid - green against every "
             "scheduler but karras and exponential. Not measured here.",
     "tuning": {"sampler_name": "seeds_2", "scheduler": "beta", "steps": 22}},
    {"id": "ancestral", "label": "Euler ancestral",
     "profiles": ZIMAGE_REALISM_PROFILES,
     "note": "Called best overall by two independent testers on that grid, "
             "and one model call per step. Not measured here.",
     "tuning": {"sampler_name": "euler_ancestral", "scheduler": "beta",
                "steps": 22}},
    {"id": "sde", "label": "DPM++ SDE", "profiles": ZIMAGE_REALISM_PROFILES,
     "note": "The grid author's own pick. Second order - two model calls a "
             "step - so the steps are halved to match. Not measured here.",
     "tuning": {"sampler_name": "dpmpp_sde_gpu", "scheduler": "ddim_uniform",
                "steps": 11}},
    {"id": "cheap", "label": "Euler", "profiles": ZIMAGE_REALISM_PROFILES,
     "note": "The cheapest arm that still rates green, on a photorealism "
             "tester's preferred scheduler. Not measured here.",
     "tuning": {"sampler_name": "euler", "scheduler": "beta57", "steps": 22}},
    # The same five pairs on Turbo. Separate rows rather than a shared set
    # because the step counts are not transferable: these are the counts the
    # community grid actually ran, and the second-order samplers are halved
    # again because they call the model twice per step.
    {"id": "turbo_stock", "label": "Stock", "profiles": ZIMAGE_TURBO_PROFILES,
     "note": "What Turbo ships at - euler/simple at 10, the pairing the "
             "992-image community grid was run on. Not measured here.",
     "tuning": {"sampler_name": "euler", "scheduler": "simple", "steps": 10}},
    {"id": "turbo_seeds", "label": "Seeds 2", "profiles": ZIMAGE_TURBO_PROFILES,
     "note": "Top row of that grid - green against every scheduler except "
             "karras and exponential. Not measured here.",
     "tuning": {"sampler_name": "seeds_2", "scheduler": "beta", "steps": 10}},
    {"id": "turbo_ancestral", "label": "Euler ancestral",
     "profiles": ZIMAGE_TURBO_PROFILES,
     "note": "Called best overall by two independent testers on that grid, "
             "at one model call per step. Not measured here.",
     "tuning": {"sampler_name": "euler_ancestral", "scheduler": "beta",
                "steps": 10}},
    {"id": "turbo_sde", "label": "DPM++ SDE", "profiles": ZIMAGE_TURBO_PROFILES,
     "note": "The grid author's own named pair. Second order, so five steps "
             "here costs what ten does above. Not measured here.",
     "tuning": {"sampler_name": "dpmpp_sde_gpu", "scheduler": "ddim_uniform",
                "steps": 5}},
    {"id": "turbo_res", "label": "Res 2s", "profiles": ZIMAGE_TURBO_PROFILES,
     "note": "RES4LYF's res_2s at half the steps: second order, so each step "
             "is two model calls. Not measured here.",
     "tuning": {"sampler_name": "res_2s", "scheduler": "beta", "steps": 5}},
)

# ── official templates ───────────────────────────────────────────────────────
# ComfyUI's own workflow for each build, keyed by the model's execution
# profile: the source of the "Developer" sampler preset, read from the graph
# ComfyUI ships (pixal/recipes/official_templates.py). The first stem that is
# installed is read; server.developer_preset offers it only where the graph's
# prerequisites hold on Pixal's seat.
OFFICIAL_TEMPLATES = {
    "zimage_turbo": {"label": "Z-Image Turbo",
                     "templates": ("image_z_image_turbo", "image_z_image_turbo_int8")},
    "zimage_base": {"label": "Z-Image",
                    "templates": ("image_z_image", "image_z_image_int8")},
}
