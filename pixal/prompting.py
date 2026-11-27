"""Scoped creative guidance, with no model calls, application state or I/O.

These are writer instructions, not sampler text. Reference-still heuristics
must not become a universal house style or hard-coded character identity.
"""
import re
from pathlib import Path

H3_REFERENCE_RECIPES = frozenset(("h3_ref_still", "h3_ref_still_2x"))

IMAGE_FIDELITY_DIRECTION = """
CURRENT REQUEST FIDELITY: preserve the user's garment types, coverage, brands,
colours, materials and pose exactly when specified. Keep every named subject,
activity, object, game, device and place. Make the defining action recognizable
in the image: choose a viewpoint that shows the subject's relationship to the
important objects and enough of the setting to understand the moment. A named
game or device needs visible identifying detail, not just its name in prose.
Use the scene's own shapes, colour relationships, framing and light to create
the requested mood. Decide on one coherent visual idea before writing: what
the viewer notices first, how the subject and important objects relate, and
how the composition, palette and light support that moment. Keep this planning
internal. Every sentence should develop the same picture.

Compose one frozen instant. Keep each hand's position and task consistent
throughout; a hand holding an object cannot simultaneously be free elsewhere.
Check sightlines, support, object scale and which details the camera can see.
Clothes have physically possible edges and relationships to one another.
Skin has a natural dry finish by default. Do not add sweat, perspiration,
oily skin, a wet sheen or glistening skin unless the user requests that effect.
An activity, revealing outfit or sensual mood does not request skin wetness.
Preserve explicitly requested water or weather without adding sweat to it.

An unspecified fabric,
trim, pattern, accessory or colour may remain unspecified. Add such styling
only when requested or supplied by a relevant clothing reference. A character's
general fashion taste is guidance, not a fixed outfit. A fresh scene inherits
clothing only when the user asks to keep it. When asked to choose an outfit,
style it as a whole: choose a coherent palette with a dominant colour and
compatible supporting colours, or deliberate bold contrast when that suits the
request. Assign the palette to specific visible garments. Treat brand examples
on the character card as alternatives, choosing pieces that work together.
A brand name does not dictate fabric colour; the requested palette also governs
visible trim and markings. Choose for this scene rather than repeating a habitual
material or ensemble. Keep this styling plan internal; output the resulting clothes.
Describe what is visible, using one consistent lighting setup appropriate to
the request. Describe its source, direction and effect on a specific surface;
avoid canned "warm glow", "soft glow" and gleaming-skin filler unless requested.
Light should explain the scene rather than supply a generic mood adjective.
End with visual information; leave out praise, slogans, imagined
confidence and commentary about what the picture means. A simple shot can have
a short caption; the word count is not a quota.
"""


def image_fidelity_direction(prompt_enhance):
    return IMAGE_FIDELITY_DIRECTION if prompt_enhance else ""


def image_concept_request(text):
    """A bounded request to choose an image concept, not queue authority.

    Keep this whole-turn match narrow: product edits, future feedback and
    requests to retain specific clothes must follow their own intent/scope.
    """
    return bool(re.fullmatch(
        r"\s*(?:(?:can|could|would|will)\s+you\s+)?(?:please\s+)?"
        r"do\s+(?:something|anything)\s+(?:new|different|fresh|sexy|"
        r"sensual|cute|real(?:istic)?|cinematic|anime)"
        r"(?:[\s,!?]+(?:and\s+)?(?:new|different|fresh|sexy|sensual|cute|"
        r"real(?:istic)?|cinematic|anime))*[.!?\s]*", str(text or ""), re.I))


def image_concept_direction(text):
    if not image_concept_request(text):
        return ""
    return ("\nCURRENT CONCEPT REQUEST: the user has asked you to choose the shot. "
            "This is an image request, not a greeting or a capability question. "
            "Choose one coherent outfit and colour palette, a plausible pose, and "
            "one setting suited to the requested mood and medium. This explicit "
            "delegation permits those choices despite the general rule against "
            "adding unspecified scenery. Use the selected character; do not "
            "inherit past outfits or scenes. Write the actual visible scene and "
            "call generate now, without asking for another go.\n")


IMAGE_CONCEPT_WRITER = """You write one finished image prompt for Pixal.
The server has recognized a request to choose a new image concept. Return one
generate call containing the actual scene. Do not ask questions, promise a
future image, or ask for confirmation. The server handles model files, reference
wiring, LoRAs, resolution and queueing; your job is the visible scene.

Use the selected character and requested medium. When an identity reference is
provided, it carries the face: write pose, wardrobe and setting, without
inventing facial anatomy, age, skin tone or body type. Use the template named
in the composer brief. Set nsfw only for explicitly requested nudity or sex.

Choose one coherent concept. Style the visible outfit as a whole: a deliberate
silhouette and a dominant colour with compatible supporting colours. Use
specific garments and materials, with accessories only when they support the
look. A character's general taste does not prescribe a recurring outfit.
Compose one plausible pose in one setting. Each hand has at most one task;
a hand supporting body weight cannot also operate an object. A quiet pose is
complete without an activity or prop. Choose one consistent lighting setup;
small practical lights do not dominate sunlight. Describe only visible details,
in concise natural sentences. No slogans, praise or story about the picture.
"""


def image_edit_scope(text):
    """Recognize explicit scope; leave ambiguous requests to the writer.

    This is not queue authority. Questions, negations and product requests still
    pass through the existing render-intent gate before any job can be submitted.
    """
    text = str(text or "")
    # A constraint such as "don't change the lighting" is not a request to
    # rebuild the shot. Keep a following positive clause available for scope.
    text = re.sub(r"\b(?:do\s+not|don['’]t|never|without)\s+.*?"
                  r"(?=[,;.!?\n]|\b(?:but|then|and)\b|$)", "", text, flags=re.I)
    if image_concept_request(text) and re.search(r"\b(?:new|different|fresh)\b", text, re.I):
        return "rewrite"
    if re.search(r"\b(?:start\s+(?:over|fresh|from\s+scratch)|(?:completely|fully|entirely)\s+"
                 r"(?:rewrite|(?:reimagine|redesign|change)\s+(?:the\s+)?(?:scene|shot|prompt|concept))|(?:new|different)\s+(?:scene|concept|"
                 r"setting|location|activity)|rewrite\s+(?:the\s+)?(?:whole|entire))\b", text, re.I):
        return "rewrite"
    if re.search(r"\b(?:put|move|place|relocate)\s+(?:her|him|them|it|the\s+character)\s+"
                 r"(?:in(?:to)?|at|on|inside|outside|to)\b|"
                 r"\b(?:change|replace|swap)\s+(?:the\s+)?(?:setting|location|background)\b",
                 text, re.I):
        return "relocate"
    if re.search(r"\b(?:change|adjust|swap|replace|raise|lower|move)\b.{0,30}"
                 r"\b(?:pose|camera|angle|framing|composition|lighting|viewpoint)\b", text, re.I):
        return "restage"
    if re.search(r"\b(?:colou?r|shades?|hue|hair|hairstyle|eyelashes?|lipstick|"
                 r"outfit|clothing|hoodie|shirt|top|bottoms|shorts|pants|jacket|dress|"
                 r"shoes|hat|sleeves?|logo)\b", text, re.I) and re.search(
                     r"\b(?:make|change|swap|replace|remove|add|give|turn|keep)\b", text, re.I):
        return "detail"
    return "auto"


def image_edit_direction(text):
    scope = image_edit_scope(text)
    if scope == "rewrite":
        return ("\nCURRENT EDIT SCOPE: complete rewrite. Build the requested scene fresh. "
                "Carry only explicitly retained details and the selected character's identity. "
                "Use a fresh seed; the previous composition is not a constraint.\n")
    if scope == "restage":
        return ("\nCURRENT EDIT SCOPE: restage the shot. Keep the requested subject and "
                "setting, rebuild the pose/camera/light as requested, and omit seed.\n")
    if scope == "relocate":
        return ("\nCURRENT EDIT SCOPE: new setting. Carry the subject and wardrobe, "
                "but replace the previous environment and drop its props unless the user "
                "explicitly retains them. Build the requested location fresh. Omit seed.\n")
    if scope == "detail":
        return ("\nCURRENT EDIT SCOPE: one detail change. Edit the affected words inside "
                "the previous scene; preserve the remaining scene and its seed. The scene "
                "argument of generate() MUST contain the requested change. Describing it "
                "only in your chat reply does not change the image.\n")
    return ""

H3_REFERENCE_DIRECTION = """
H3 REFERENCE DIRECTION - only the active reference-still recipe.
The user's requested subject, age, styling, light, palette and stillness take
precedence over photographic taste defaults elsewhere in this prompt. Fill gaps
only; keep each explicit choice consistent throughout the caption.

IDENTITY: the wired reference carries facial identity. Use the supplied character
age when available; an explicit age in the current request takes precedence.
A known age is a visible fact: open with one short sentence of what that age
looks like in the face and skin (for nineteen, a youthful fresh face, soft round
cheeks, bare skin and barely any makeup) - the bare number rendered a
nineteen-year-old card as thirty. When age is unspecified, leave it unspecified.
Leave youth, tan and makeup unspecified with it.
Preserve the subject's pronouns. Describe requested hair, grooming and clothing,
not invented facial anatomy or designer accessories. A named character's
lifestyle is not permission to import their usual locations into a new scene.

HAIR: preserve requested styling. When choosing it, use a physical arrangement
that suits the activity and silhouette. A new shot need not copy the previous
hairstyle or invent an accessory just to look different.

SHOT: write short sentences, one idea each, as many as this shot actually needs.
Keep subjects, props and light spatially connected. For a selfie, one hand holds
the camera; assign the remaining hand at most one task. A selfie is the picture
that phone takes: a close-up of her face and shoulders with her outfit and the
place behind her, the phone itself outside the frame. The phone appears in a
mirror selfie, and when she is photographing something interesting, seen from
behind her with the phone raised. With both hands occupied, use the requested
observer/tripod viewpoint, or choose a plausible one if absent.
A requested still or contemplative pose stays still; it needs no invented task.
Keep the reference-still recipe's waist-up-or-closer framing and hands in frame.
Every carried object gets a visible place in the pose - held up with its back to
the camera, set on the table beside her, across her body on its strap - and is
named once. Other people appear as hands, backs and shoulders unless they have a
reference of their own.

EXPRESSION: derive the expression and eyeline from the actual activity. Describe
what the mouth, eyes and brows visibly do, in the sentence before the wardrobe.
Keep it consistent with the task and mood; it need not become a performance
for the camera.

LIGHT AND MATERIAL: preserve the requested softness, direction, colour and time
of day. Soft window light stays soft; candlelight stays candlelight. When light is
unspecified, choose one believable source suited to the place. Describe how that
light meets relevant surfaces instead of adding a fixed skin-texture paragraph.
Use the requested amount of environmental detail; a minimal scene stays minimal.
Only include skin or material detail relevant at the chosen distance and light.

FINISH: keep requested lettering exact, in quotes, and describe only visible
garments. Give each garment its edge - where a boot stops on the leg, where a hem
sits, how a jacket hangs - because a bare garment name grows toward the model's
habit (ankle booties came back as knee boots). Close with the wardrobe appropriate
to the request, with earrings and nails inside that closing clause when the shot
calls for them; the server owns the clothing safeguard. Do not add a new camera,
light or styling direction after that closing clause. This is a caption, not a
numbered checklist.
"""


def reference_writer_direction(recipe_id, prompt_enhance):
    """Reference craft is opt-in by active recipe and enhancement policy."""
    if prompt_enhance and recipe_id in H3_REFERENCE_RECIPES:
        return H3_REFERENCE_DIRECTION
    return ""


def reference_character_direction(character, recipe_id, prompt_enhance,
                                  accessories=True):
    """Pass typed age/subject facts to both writers without exposing card notes.

    Age is deliberately not inferred from the photograph, name or free prose.
    Invalid legacy values are omitted rather than guessed or coerced (notably
    bool/float). The render builders and the character card remain unchanged.

    The card's ENABLED accessories (brief 9.83) are named by description, so
    the writer can give each one a visible place in the pose: measured
    2026-09-08, a wired handbag "hanging from the crook of her other elbow"
    on a from-behind pose never reached the frame, because the pose hid the
    elbow. `accessories=False` is the composer's per-render switch and drops
    them here exactly as it drops them from the graph.
    """
    if not character or not prompt_enhance or recipe_id not in H3_REFERENCE_RECIPES:
        return ""
    pronoun = {"female": "she", "male": "he"}.get(character.get("sex"), "they")
    raw_age = character.get("age")
    age = None
    if type(raw_age) is int:
        age = raw_age
    elif isinstance(raw_age, str) and raw_age.strip().isascii() and raw_age.strip().isdigit():
        # Limit before conversion: untrusted/legacy values need not be integers
        # of arbitrary size just to decide whether they are a plausible age.
        value = raw_age.strip()
        if len(value) <= 3:
            age = int(value)
    if age is not None and 1 <= age <= 120:
        age_line = f"Character-card age: {age} years old."
    else:
        age_line = "Character-card age: unspecified; do not invent one."
    carried = ""
    if accessories:
        names = [" ".join(str(a.get("description") or "").split())
                 for a in (character.get("accessories") or [])
                 if isinstance(a, dict) and a.get("enabled", True) and a.get("description")]
        if names:
            carried = (" Wired beside the reference and in this picture: "
                       + "; ".join(names) + ". Give each one a visible place in "
                       "the pose and name it once.")
    return (f"\n[CHARACTER H3 FACTS: pronoun={pronoun}. {age_line} "
            "Use the card age unless the current request explicitly changes it. "
            "The reference carries facial identity; describe only requested styling."
            + carried + "]")


# ---- writer base prompts are files -------------------------------------------
# prompts/writer/api.txt (an API brain) and prompts/writer/local.txt (a local
# .gguf brain). Re-read when the file changes, so a prompt edit is a save, not
# a restart; a broken edit keeps the last good text and says so. Leading lines
# starting with "# " are a header, not prompt text.
WRITER_PROMPT_DIR = Path(__file__).resolve().parents[1] / "prompts" / "writer"
_WRITER_PROMPTS = {}


def writer_prompt(name):
    """The writer base prompt named prompts/writer/<name>.txt."""
    path = WRITER_PROMPT_DIR / f"{name}.txt"
    try:
        stat = path.stat()
        stamp = (stat.st_mtime_ns, stat.st_size)
    except OSError:
        stamp = None
    cached = _WRITER_PROMPTS.get(name)
    if cached and cached[0] == stamp:
        return cached[1]
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
        while lines and lines[0].startswith("#"):
            lines.pop(0)
        text = "\n".join(lines).strip()
        if not text:
            raise ValueError("empty prompt file")
    except (OSError, ValueError) as exc:
        if cached:
            print(f"[pixal] {path.name} unreadable, keeping the last good prompt: {exc}",
                  flush=True)
            return cached[1]
        raise
    _WRITER_PROMPTS[name] = (stamp, text)
    return text
