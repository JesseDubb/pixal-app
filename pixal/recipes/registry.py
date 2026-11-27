"""Pixal's model tables, composed from one spec per family.

Everything Pixal knows about a family's lanes lives in
pixal/recipes/families/<family>/spec.py: its parts, dials, lanes and sampler
presets, as plain data. This module only puts those together, in the order the
product lists them. Pure: importing it reads no file and imports no server.
"""
from pixal.recipes.families.anima import spec as anima
from pixal.recipes.families.klein import spec as klein
from pixal.recipes.families.krea2 import spec as krea2
from pixal.recipes.families.minimax_h3 import spec as minimax_h3
from pixal.recipes.families.moss_image import spec as moss_image
from pixal.recipes.families.qwen_edit import spec as qwen_edit
from pixal.recipes.families.qwen_image import spec as qwen_image
from pixal.recipes.families.zimage import spec as zimage

# Each family id - the "family" every one of its lanes declares - and the spec
# that owns it.
FAMILIES = {
    "krea2": krea2,
    "zimage": zimage,
    "qwen_edit": qwen_edit,
    "qwen_image": qwen_image,
    "klein": klein,
    "anima": anima,
    "moss_image": moss_image,
    "minimax_h3": minimax_h3,
}

# Public creative recipes are deliberately separate from runtime graph families.
# "anime" is a creative direction; "zimage" is the compatible execution stack.
# That separation prevents the old failure mode where any selected UNET was
# blindly inserted into Krea 2's CLIP/VAE/latent graph.
#
# "look" names the lane a lane is a mode of - Refined and a character are
# modes of Realism, the reference and 2x lanes modes of the H3 still - and is
# absent where a lane is its own look. The composer keeps one LoRA chain per
# family; a switch within a look leaves it untouched, and a switch between
# looks swaps only the look's own default cards.
#
# The order is the product's: /api/options lists lanes in it, and
# tests/fixtures/architecture_1_3_1b.json pins it. A new lane goes in its
# family's LANES and here; _compose refuses one without the other.
LANE_ORDER = (
    "realism", "realism_ii", "fantasy", "anime", "zimage", "identity_edit",
    "qwen_edit", "qwen_image", "face_mint", "klein_inpaint", "klein_edit",
    "klein_t2i", "anima", "moss_image", "h3_still", "h3_still_2x", "h3_ref_still",
    "h3_ref_still_2x",
)


def _compose(families, order):
    """Every family's lanes as one dict in `order`. A lane filed under the
    wrong family, declared twice, or missing from either side is an import
    error here rather than a lane that silently vanishes from /api/options."""
    lanes = {}
    for family, spec in families.items():
        for lane, entry in spec.LANES.items():
            if entry["family"] != family:
                raise ValueError(f"lane {lane!r} declares family {entry['family']!r} "
                                 f"but lives in {family}/spec.py")
            if lane in lanes:
                raise ValueError(f"lane {lane!r} is declared by two families")
            lanes[lane] = entry
    if len(set(order)) != len(order) or set(order) != set(lanes):
        raise ValueError(f"LANE_ORDER and the family specs disagree: "
                         f"unlisted {sorted(set(lanes) - set(order))}, "
                         f"undeclared {sorted(set(order) - set(lanes))}")
    return {lane: lanes[lane] for lane in order}


RECIPE_SPECS = _compose(FAMILIES, LANE_ORDER)


def _shelves(families, order):
    """Every family's sampler shelf in `order`. A spec that declares
    SAMPLER_PRESETS but is not listed - or a listed family without one - is an
    import error, the same guard _compose gives lanes."""
    declared = {family for family, spec in families.items() if hasattr(spec, "SAMPLER_PRESETS")}
    if len(set(order)) != len(order) or set(order) != declared:
        raise ValueError(f"SAMPLER_PRESETS order and the family specs disagree: "
                         f"unlisted {sorted(declared - set(order))}, "
                         f"undeclared {sorted(set(order) - declared)}")
    return {family: families[family].SAMPLER_PRESETS for family in order}


# The curated sampler pairs, keyed by family. Families without a shelf have no
# entry; server.sampler_presets filters every row against the live seat.
SAMPLER_PRESETS = _shelves(FAMILIES, ("minimax_h3", "krea2", "zimage"))

# ComfyUI's own workflow per family and build (execution profile, or variant),
# the source of each seat's "Developer" preset. A family that declares none -
# Klein, whose templates state no scheduler; MiniMax H3, which ships no still
# template - simply has no entry.
OFFICIAL_TEMPLATES = {family: spec.OFFICIAL_TEMPLATES for family, spec in FAMILIES.items()
                      if hasattr(spec, "OFFICIAL_TEMPLATES")}
