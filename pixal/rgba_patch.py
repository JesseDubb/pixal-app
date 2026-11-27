"""Put a generated repair back into the original, exactly.

Qwen Image 2.1 has no sampling mask: an edit redraws the whole frame, and a
"keep everything else" sentence is a request, not a guarantee. What keeps the
unpainted pixels the original's is this composite, run on the delivered file.
Proven on the 2026-09-22
creature outpaints and seam repairs before it moved into Pixal.

The crossfade runs on premultiplied linear colour. PNG stores straight colour,
and blending straight colour by alpha smears the hidden colour of transparent
pixels into the edge - the dark fringe the Klein outpaints left on cut-outs:

    Aout = (1 - m) * Ao + m * Ae
    Pout = (1 - m) * lin(Co) * Ao + m * lin(Ce) * Ae
    Cout = enc(Pout / Aout)          where Aout > 0

It is a replacement, not source-over: new geometry outside the old silhouette
(a boot that was cropped) is kept, and the old alpha never clips it. Endpoints
are bytes, never a round trip: where the mask is 0 the original's pixel is
copied, where it is 1 the candidate's.
"""
import numpy as np
from PIL import Image

# Box-blur radius of the mask edge, in pixels. The verified outpaints ran 6.
FEATHER = 6


def _srgb_to_linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def _linear_to_srgb(c):
    c = np.clip(c, 0.0, 1.0)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)


def feather_mask(m, radius):
    """Separable box blur of a [0, 1] mask, `radius` px each side.

    Only the band within `radius` of an edge moves; interiors stay exactly 0 or
    1, which is what keeps the endpoint guarantee meaningful."""
    if radius <= 0:
        return m
    k = 2 * radius + 1
    pad = np.pad(m, radius, mode="edge")
    cs = np.cumsum(pad, axis=0)
    cs = np.vstack([np.zeros((1, cs.shape[1]), cs.dtype), cs])
    v = (cs[k:, :] - cs[:-k, :]) / k
    cs = np.cumsum(v, axis=1)
    cs = np.hstack([np.zeros((cs.shape[0], 1), cs.dtype), cs])
    return np.clip((cs[:, k:] - cs[:, :-k]) / k, 0.0, 1.0).astype(np.float32)


def blend_weight(mask, feather=FEATHER):
    """The candidate's share per pixel: 1 across the selection, then a linear
    ramp down to 0 about 2 * feather px OUTSIDE it, over the original's side.

    Inside, the original may be empty padding, and a symmetric feather faded
    every extension toward it - a see-through line along the join. Clamping a
    symmetric feather to 1 inside left half the ramp as a one-pixel step, which
    a model's small colour drift (8 levels of sky blue on the 2026-09-22
    kitsune) turned into a visible line. Growing the selection by `feather`
    before blurring makes the ramp start at the edge instead."""
    sel = (np.asarray(mask, dtype=np.float32) >= 0.5).astype(np.float32)
    if feather <= 0:
        return sel
    grown = (feather_mask(sel, feather) > 0).astype(np.float32)
    return np.maximum(feather_mask(grown, feather), sel)


def patch(original, candidate, mask, *, feather=FEATHER, opaque=False):
    """`candidate` where `mask` is white, `original` where it is black, as RGBA.

    All three are PIL images of one size, already registered. The mask is a
    plain grayscale selection (white = replaced), not ComfyUI's inverse-alpha
    MASK. The blend lies only outside the selection (blend_weight). `opaque`
    is for a source with no transparency: 2.1 decodes such frames at alpha
    249-255, and the result should be as opaque as the source."""
    o = np.asarray(original.convert("RGBA"), dtype=np.uint8)
    e = np.asarray(candidate.convert("RGBA"), dtype=np.uint8)
    if o.shape != e.shape:
        raise ValueError(f"original {o.shape[1]}x{o.shape[0]} and candidate "
                         f"{e.shape[1]}x{e.shape[0]} differ in size")
    m = np.asarray(mask.convert("L"), dtype=np.float32) / 255.0
    if m.shape != o.shape[:2]:
        raise ValueError(f"mask {m.shape[1]}x{m.shape[0]} does not match the image")
    if opaque:
        e = e.copy()
        e[..., 3] = 255
    m = blend_weight(m, feather)
    ao = o[..., 3].astype(np.float32) / 255.0
    ae = e[..., 3].astype(np.float32) / 255.0
    po = _srgb_to_linear(o[..., :3].astype(np.float32) / 255.0) * ao[..., None]
    pe = _srgb_to_linear(e[..., :3].astype(np.float32) / 255.0) * ae[..., None]
    a_out = (1.0 - m) * ao + m * ae
    p_out = (1.0 - m[..., None]) * po + m[..., None] * pe
    safe = np.where(a_out > 0, a_out, 1.0)
    out = np.empty_like(o)
    out[..., :3] = np.clip(np.rint(_linear_to_srgb(p_out / safe[..., None]) * 255.0), 0, 255)
    out[..., 3] = np.clip(np.rint(a_out * 255.0), 0, 255)
    # A fully transparent result keeps the hidden colour of whichever side it
    # came from, so hidden RGB never turns black by accident.
    gone = a_out <= 0
    out[gone] = np.where((m >= 0.5)[gone][:, None], e[gone], o[gone])
    keep, take = m <= 0.0, m >= 1.0
    out[keep] = o[keep]
    out[take] = e[take]
    return Image.fromarray(out, "RGBA")


# What the area to draw holds when an OPAQUE picture reaches the model, new
# canvas and painted strokes alike. Shown a white guide, 2.1 copied its white:
# on 2026-09-22 the kitsune extension came back a blank white strip and two
# inpaints came back white disks. Solid green plus "replace the green" drew
# the scene. A cut-out's area is cleared to transparent and keeps the guide -
# the method that drew the teapot's base cleaner than green did; its
# research warns against asking for green and transparency at once.
EXTEND_FILL = (0, 255, 0, 255)


def extend_canvas(image, pad):
    """The source on a larger transparent canvas, and the guide that marks the
    new area white. `pad` maps top/right/bottom/left to pixels. Returns
    (canvas, guide, (left, top))."""
    top, right, bottom, left = (max(0, int(pad.get(k) or 0))
                                for k in ("top", "right", "bottom", "left"))
    src = image.convert("RGBA")
    size = (src.width + left + right, src.height + top + bottom)
    canvas = Image.new("RGBA", size, (0, 0, 0, 0))
    canvas.paste(src, (left, top))
    guide = Image.new("L", size, 255)
    guide.paste(0, (left, top, left + src.width, top + src.height))
    return canvas, guide, (left, top)


def is_filled(image, guide):
    """True when every pixel `guide` selects is EXTEND_FILL: the area to draw
    is already marked in the image itself, so no guide image rides along."""
    px = _selected(image, guide)
    return bool(px.size) and bool((px == np.array(EXTEND_FILL, dtype=np.uint8)).all())


def is_empty(image, guide):
    """True when every pixel `guide` selects is fully transparent: new canvas
    beside a cut-out, where there is nothing to repaint, only to draw."""
    px = _selected(image, guide)
    return bool(px.size) and bool((px[:, 3] == 0).all())


def _selected(image, guide):
    return np.asarray(image.convert("RGBA"))[np.asarray(guide.convert("L")) >= 128]


def is_cutout(image, guide=None):
    """True when the kept part of `image` has real transparency - a game asset,
    not a photo. Decides whether a new area should stay transparent around the
    subject or be filled edge to edge."""
    rgba = image.convert("RGBA")
    alpha = np.asarray(rgba.getchannel("A"))
    if guide is not None:
        kept = np.asarray(guide.convert("L")) < 128
        alpha = alpha[kept] if kept.any() else alpha
    return bool(alpha.size) and float((alpha < 250).mean()) > 0.01
