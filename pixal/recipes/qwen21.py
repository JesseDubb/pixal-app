"""Qwen Image 2.1's unified generation/edit graph (ComfyUI 0.37.0).

The 7B transformer, Qwen3-VL 8B encoder and 64-channel RGBA VAE are
incompatible with the older Qwen Image / Edit stacks.
"""
import re

MODEL = "Qwen\\qwen_image_2.1_int8_convrot.safetensors"
ENCODERS = ("Qwen\\qwen3vl_8b_int8_convrot.safetensors",
            "Qwen\\qwen3vl_8b_bf16.safetensors",
            "Qwen\\qwen3vl_8b_w4a8.safetensors")
VAE = "Qwen-Image\\qwen_image_2.1_vae_bf16.safetensors"
SCHEDULE = {"steps": 25, "cfg": 1.0, "sampler_name": "euler", "scheduler": "simple"}
LICENSE_URL = "https://huggingface.co/Qwen/Qwen-Image-2.1/blob/main/LICENSE"


def is_qwen21(name):
    return bool(re.search(r"qwen[-_ ]?image[-_ ]?2[._-]1(?:[^0-9]|$)", str(name), re.I))


# 2.1 has no sampling mask. The area to draw is erased in the source - solid
# green on an opaque picture, transparent plus a guide image on a cut-out - and
# the delivered file is patched back to the original outside it
# (pixal.rgba_patch). A white guide over opaque pixels was copied as white.
EXTEND_DEFAULT = "Continue the picture naturally into the new area."


def masked_prompt(instruction, guide_index=None, *, cutout, empty=False):
    """The user's words plus where they apply. The guide is <image{guide_index}>;
    None means the area is painted solid green in <image1> itself, the way an
    opaque picture reaches the model (rgba_patch.EXTEND_FILL). `empty` is a
    guide over cleared, transparent canvas: a cut-out."""
    text = " ".join(str(instruction or "").split()) or EXTEND_DEFAULT
    if not text.endswith((".", "!", "?")):
        text += "."
    # The next two wordings were measured 2026-09-22 (kitsune and teapot
    # extensions, seeds 2102/2103); the older guide wording drew white there.
    # The last sentence keeps a new object whole: without it a painted rocket
    # was drawn across the area's edge and the patch cut it in half.
    if guide_index is None:
        return (f"{text} Replace the solid green area of <image1> with new picture content "
                "that continues the scene, perspective, lighting and style across the "
                "join, so no green remains. Everything newly drawn fits entirely inside "
                "the green area.")
    guide = f"<image{guide_index}>"
    if empty and cutout:
        return (f"{text} The area marked white in {guide} is empty canvas added to <image1>; "
                "draw the missing part of the subject there, continuing its shape, material, "
                "lighting and style across the join. The background around the subject stays "
                f"transparent, with no floor, border or backdrop. {guide} is only a location "
                "guide, not artwork to reproduce.")
    parts = [text,
             f"Paint only the white region marked in {guide}, continuing the existing "
             "subject, perspective, lighting and style of <image1> across its edge.",
             f"{guide} is a location guide, not artwork to reproduce: black areas stay "
             "exactly as they are."]
    if cutout:
        parts.append("Keep real RGBA transparency: the empty canvas around the "
                     "subject stays transparent, with no new background, floor or border.")
    else:
        parts.append("Fill the white region edge to edge with the same scene.")
    return " ".join(parts)


def graph(*, model, encoder, vae, prompt, seed, width, height, prefix="qi",
          sources=(), guide=None, back=None, steps=None, cfg=None,
          filename_prefix="pixal_dm/qwen_image_2_1"):
    """Build an API graph; references and output use the same 32-pixel grid.

    `guide` is a masked edit's location image, wired last and scaled with the
    source so its white area lands on the same pixels. `back` returns the
    decode to the source's exact size, which the patch needs."""
    def node(kind, **inputs):
        return {"class_type": kind, "inputs": inputs}

    def link(name, slot=0):
        return [f"{prefix}:{name}", slot]

    g = {
        "unet": node("UNETLoader", unet_name=model, weight_dtype="default"),
        "clip": node("CLIPLoader", clip_name=encoder, type="qwen_image", device="default"),
        "vae": node("VAELoader", vae_name=vae),
        "pos": node("TextEncodeQwenImage21", clip=link("clip"), prompt=prompt,
                    negative_prompt="", resolution=0),
        "latent": node("EmptyLatentImage", width=width, height=height, batch_size=1),
        "sampler": node("KSampler", model=link("unet"), positive=link("pos"),
                        negative=link("pos", 1), latent_image=link("latent"), seed=int(seed),
                        **{**SCHEDULE, "steps": max(1, int(steps)) if steps is not None else SCHEDULE["steps"],
                           "cfg": float(cfg) if cfg is not None else SCHEDULE["cfg"]}, denoise=1.0),
        "decode": node("VAEDecode", samples=link("sampler"), vae=link("vae")),
        # SaveImage preserves the decoder's alpha channel in PNG.
        "save": node("SaveImage", images=link("decode"), filename_prefix=filename_prefix),
    }
    if sources:
        g["pos"]["inputs"]["vae"] = link("vae")
        g["sampler"]["inputs"]["latent_image"] = link("pos", 2)
        del g["latent"]
        for index, source in enumerate(sources, 1):
            name = "img" if index == 1 else f"img{index}"
            g[name] = node("LoadImage", image=source)
            # LoadImage separates alpha into an inverted mask. Rejoin it for
            # the 2.1 VAE; otherwise editing a transparent source loses alpha.
            rgba = name + "_rgba"
            g[rgba] = node("JoinImageWithAlpha", image=link(name), alpha=link(name, 1))
            image_link = link(rgba)
            if index == 1:
                g["scale"] = node("ImageScale", image=image_link, upscale_method="lanczos",
                                  width=width, height=height, crop="disabled")
                image_link = link("scale")
            g["pos"]["inputs"][f"images.image_{index}"] = image_link
        if guide:
            index = len(sources) + 1
            g["guide"] = node("LoadImage", image=guide)
            # Opaque four channels, the shape every other source reaches the VAE in.
            g["guide_rgba"] = node("JoinImageWithAlpha", image=link("guide"), alpha=link("guide", 1))
            g["guidescale"] = node("ImageScale", image=link("guide_rgba"), upscale_method="nearest-exact",
                                   width=width, height=height, crop="disabled")
            g["pos"]["inputs"][f"images.image_{index}"] = link("guidescale")
    if back and tuple(back) != (width, height):
        g["back"] = node("ImageScale", image=link("decode"), upscale_method="lanczos",
                         width=int(back[0]), height=int(back[1]), crop="disabled")
        g["save"]["inputs"]["images"] = link("back")
    return {f"{prefix}:{name}": value for name, value in g.items()}
