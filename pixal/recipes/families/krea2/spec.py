"""Krea 2: everything Pixal knows about the family's lanes, as plain data.

Read top to bottom: the files the lanes load, the identity patch's numbers,
the composer dials, the four lanes in the order the composer lists them, then
the official template the sampler baseline comes from. server.py builds the
graphs; pixal/recipes/registry.py composes the lanes into RECIPE_SPECS.

Every default here is the model makers' own, chosen from data rather than taste
(2026-09-26): ComfyUI's Krea 2 Turbo workflow (image_krea2_turbo_t2i_int8)
and the files install/catalog.json's krea2 lane downloads. A personal pick -
another checkpoint, encoder or VAE, any LoRA - is the user's own data: a
Settings choice (model_family_settings), a saved style, a LoRA card. Nothing
personal is authored here, and no stage is locked on for a taste.
"""

# ── parts ────────────────────────────────────────────────────────────────────
# The checkpoint the official workflow loads and the krea2 lane installs
# (Comfy-Org/Krea-2). tests/test_krea2_fresh_install.py holds it to the catalog.
KREA_MODEL = "Krea 2\\krea2_turbo_int8_convrot.safetensors"
# r128 export: half the file, likeness indistinguishable from full-rank in the
# 2026-08-11 face-off (same seed, same ref, bf16 encoder).
IDENTITY_LORA = "Krea 2\\krea2_identity_edit_v1_2_r128.safetensors"
# v1.2 numbers, from the LoRA's own notes and the installed node's schema. The
# builder had kept v1's 1536 after the weights moved to v1.2, whose trained range
# is 384-768 - the notes call running far above it the most common cause of
# duplicated/split compositions. ref_boost is v1.2's likeness dial and the node
# defaults it to 1.0, meaning off, so it has to be set to do anything.
IDENTITY_GROUNDING_PX = 768
IDENTITY_REF_BOOST = 4.0
# The encoder and VAE the krea2 lane lays down - the templates' literals and
# every lane's required_* entry. At render time they are the family's Settings
# slots (pixal/model_assets.py PROFILE_ASSETS["krea2"], from
# install/model_assets.json): the user's pick, else the first INSTALLED
# official option (Qwen3-VL 4B BF16, then FP8; the Qwen-Image VAE), else these.
KREA_CLIP = "Qwen\\qwen3vl_4b_bf16.safetensors"
KREA_VAE = "Qwen-Image\\Qwen_Image_VAE.safetensors"

# ── dials ────────────────────────────────────────────────────────────────────
# The composer recipe-card extender's dials for Identity Edit (brief 9.14), in
# the LoRA author's own ranges (the model card at huggingface.co/conradlocke/
# krea2-identity-edit): ref_boost is "the fidelity dial" - "~4 is a strong-
# likeness starting point", below 1 "loosens toward creative freedom", above
# 10 "starts breaking removals". grounding_px's trained range is 384-768 with
# 768 the default; the card allows that 1024 "often still works", so the UI
# range runs higher - with the failure signature named on the dial, since it
# is the one a user will actually hit. "key" IS the build_identity_edit parameter,
# so submit's SIGS filter is the gate keeping dials off every other recipe's
# graph. A later recipe declares its own list in RECIPE_SPECS and the same
# plumbing carries it: validation, the re-roll and the extender all read the
# declaration. A saved style carrying dials is deliberately OUT of scope - the
# composer sends them itself, and _apply_opts applies them over the style's
# file exactly like the composer's LoRA stack.
# "stage" names the LoRA card each dial lives on in the composer's chain -
# the identity patch's own row, in a drawer under it: advanced settings sit
# under the LoRA they edit, not on a card of their own at the top of the LoRA
# explorer. The choice dial below binds the
# same way through "choices_from".
IDENTITY_DIALS = [
    {"key": "ref_boost", "label": "Likeness", "stage": "identity_edit",
     "min": 0.0, "max": 10.0, "step": 0.1, "default": IDENTITY_REF_BOOST,
     "help": ("How hard the edit holds the reference. ~4 is a strong-likeness "
              "start; below 1 loosens toward creative freedom; above 10 starts "
              "breaking removals.")},
    {"key": "grounding", "label": "Grounding", "stage": "identity_edit",
     "min": 384, "max": 1536, "step": 64, "default": IDENTITY_GROUNDING_PX,
     "help": ("Lower = stronger edit adherence, higher = stronger identity. "
              "Trained range 384-768. Duplicated or split compositions mean "
              "lower it.")},
    {"key": "ref_boost_mask", "kind": "choice", "stage": "identity_edit",
     "label": "Boost region", "default": "whole",
     "choices": [{"value": "whole", "label": "Whole reference"},
                 {"value": "face", "label": "Face only"}],
     "help": "Face only limits the likeness boost to the detected face."},
]

# The identity patch's own variant choice (brief 9.56): the author's v1.2
# ships as three builds - the full weights and the r128/r64 rank reductions,
# near-identical likeness per the model card - all loading as the same LoRA
# at strength 1.0. A choice dial rather than a number: "key" IS the
# build_identity_edit parameter, "choices_from" names the scan that fills the
# live options at /api/options time, and the value is a build-id STRING
# ("full"/"r128"/"r64"). "stage" binds it to the identity
# patch's own card, so it sits in the same drawer as Likeness and Grounding.
# The default is r128 - the pinned IDENTITY_LORA - so an untouched composer
# renders exactly today's graph.
IDENTITY_BUILD_DIAL = {"key": "identity_build", "kind": "choice",
                       "choices_from": "identity_patch", "stage": "identity_edit",
                       "label": "Build", "default": "r128",
                       "help": ("The identity patch's rank. Full is the author's "
                                "weights; r128 and r64 are rank-reduced, "
                                "near-identical likeness, smaller and faster to "
                                "load.")}

# ── lanes ────────────────────────────────────────────────────────────────────
# Every lane opens on the official build, sampler and canvas: a stock KSampler
# at euler / simple, 8 steps, cfg 1, 1:1 at 1024x1024 (mp 1.05 on Pixal's
# million-pixel scale), no LoRA running. RES4LYF's sampler stays one pick
# away in the Sampler card (sampler_swap), never a requirement.
LANES = {
    "realism": {
        "label": "Realism", "tag": "photo · 8 steps", "family": "krea2",
        "default_model": KREA_MODEL,
        "aspect": "1:1 (Square)", "mp": 1.05,
        "required_loras": [],
        # revision 3 (2026-09-26): the stage list is empty - the official graph
        # runs no LoRA - so plans written against revision 2's bypass and
        # Snapshot stages are restamped only when they name no removed slot.
        "lora_stack_revision": 3, "lora_boundary": "sampler",
        "lora_stages": [],
        "required_text_encoders": [KREA_CLIP],
        "required_vaes": [KREA_VAE],
    },
    # A community two-pass workflow (ClownsharK passes, UltimateSDUpscale, a
    # colour pass), not an official one: it opens on the official files like
    # every other lane and names the node packs it cannot run without, so
    # readiness says so instead of the graph dying inside ComfyUI.
    "realism_ii": {
        "label": "Realism II", "tag": "two-pass + 2× finish", "family": "krea2",
        "look": "realism",
        "default_model": KREA_MODEL,
        "aspect": "9:16 (Portrait Widescreen)", "mp": 2.11,
        "required_loras": [],
        "lora_stack_revision": 2, "lora_boundary": "sampling + finish",
        "lora_stages": [],
        "required_nodes": ["ClownsharKSampler_Beta", "ClownOptions_DetailBoost_Beta",
                           "UltimateSDUpscale", "ColorCorrect"],
        "required_upscalers": ["scunet_color_real_gan.pth"],
        "required_text_encoders": [KREA_CLIP],
        "required_vaes": [KREA_VAE],
    },
    "identity_edit": {
        "label": "Identity Edit", "tag": "anchor's face · 8 steps", "family": "krea2",
        "look": "realism",
        "default_model": KREA_MODEL,
        # The identity patch grafts onto model weights; on GGUF tensors it
        # killed the ComfyUI process outright - no traceback, log just stops
        # (gonzalomo, 2026-08-11). Safetensors builds only until proven otherwise.
        "no_gguf": True,
        # The LoRA author's own workflow: 1:1 at 1 MP ("1MP is the sweet
        # spot"; the README: generate at <=2MP). Taller frames are a pick.
        "aspect": "1:1 (Square)", "mp": 1.05,
        "required_loras": [IDENTITY_LORA],
        # The author's pack (comfyui-krea2edit) carries the patch and the
        # grounded encode; neither is core ComfyUI.
        "required_nodes": ["Krea2EditModelPatch", "Krea2EditGroundedEncode"],
        # The recipe-card extender's advanced dials (Likeness, Grounding) and
        # the identity patch's build choice (brief 9.56). Declared here so
        # intake validation, the re-roll and /api/options all read one
        # declaration; the defaults ARE the recipe's own numbers, so an
        # untouched composer renders exactly what the recipe authors.
        "dials": IDENTITY_DIALS + [IDENTITY_BUILD_DIAL],
        # revision 2 (2026-09-26): only the character's own stage remains.
        "lora_stack_revision": 2, "lora_boundary": "identity patch",
        "lora_stages": [
            # The character owns this stage: it runs because one is picked, so
            # the composer's card for it clears the character rather than
            # switching the LoRA off. The LoRA alone is not the likeness -
            # build_identity_edit always wires the photo patch (ed:img, ed:patch).
            {"slot": "identity_edit", "name": IDENTITY_LORA, "strength": 1.0,
             "role": "structural", "zone": "core", "order_locked": True,
             "strength_editable": True, "removable": False,
             "active_by_default": True,
             "owner": "character",
             "tip": ("The character's likeness: this LoRA plus the photo patch. "
                     "Clear the character to render without it.")},
        ],
        "required_text_encoders": [KREA_CLIP],
        "required_vaes": [KREA_VAE],
        "needs_character": True,
    },
    # A new person, minted from a real photograph. Deliberately carries no
    # LoRA: a retouched-imagery LoRA cost 12.7 texture points measured against
    # the source photo, which is the whole thing this recipe exists to keep.
    # See build_face_mint.
    "face_mint": {
        "label": "New Face", "tag": "a new person from a photo",
        "family": "krea2",
        "default_model": KREA_MODEL,
        "aspect": "", "mp": 0,
        "lora_stack_revision": 1, "lora_boundary": "sampler", "lora_stages": [],
        "required_text_encoders": [KREA_CLIP],
        "required_vaes": [KREA_VAE],
        "needs_source_image": True,
    },
}

# ── sampler presets ──────────────────────────────────────────────────────────
# No curated shelf: the pairs that stood here were one person's picks, measured
# on a Civitai checkpoint, and a stranger renders the official build. The
# Sampler card still offers the model makers' own numbers (the "Developer"
# preset, read from OFFICIAL_TEMPLATES below), and a user's own starred pairs
# (DATA_DIR/sampler_combos.json) and saved styles carry anyone's favourites.
SAMPLER_PRESETS = ()

# ── official templates ───────────────────────────────────────────────────────
# ComfyUI's own Krea 2 Turbo workflow: the source of the "Developer" sampler
# preset (see zimage/spec.py) and of every default above. Krea 2 builds carry
# no execution profile, so the key is the variant every one of them reports.
# The int8 graph leads: it names the build the krea2 lane installs.
OFFICIAL_TEMPLATES = {
    "any": {"label": "Krea 2 Turbo",
            "templates": ("image_krea2_turbo_t2i_int8", "image_krea2_turbo_t2i")},
}
