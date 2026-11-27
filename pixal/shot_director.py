"""A model-neutral shot plan, relational checks and deterministic caption compiler.

The director owns creative decisions. This module owns their representation, checks
and translation; it cannot certify anatomy or artistic quality in rendered pixels.
No application state, network calls, random scene selection or import-time I/O.
"""
from __future__ import annotations

import copy
import json
import math
import re
from dataclasses import dataclass
from pathlib import Path
from .shot_constraints import bind_requested_wardrobe, brief_for, check_contract, contract_for, requested


VERSION = 1
LIBRARY = Path(__file__).resolve().parents[1] / "prompts" / "director" / "references.json"
PROMPT = Path(__file__).resolve().parents[1] / "prompts" / "director" / "system.txt"
STILL_RECIPES = frozenset(("realism", "realism_ii", "fantasy", "anime", "anima", "moss_image",
                          "zimage", "qwen_image", "identity_edit", "h3_still",
                          "h3_still_2x", "h3_ref_still", "h3_ref_still_2x"))
VISIBLE = ("visible", "partial", "hidden", "outside")
FRAMINGS = ("close_up", "waist_up", "knees_up", "full_body", "environment", "detail")
_CACHE = {}


def _read(path, parse=False):
    stamp = (path.stat().st_mtime_ns, path.stat().st_size)
    cached = _CACHE.get(path)
    if cached and cached[0] == stamp:
        return cached[1]
    value = path.read_text(encoding="utf-8")
    value = json.loads(value) if parse else value
    _CACHE[path] = (stamp, value)
    return value


def references_for(request, limit=3):
    """Retrieve small authored technique notes by explicit request relevance.

    Never select a random card or fill an unmatched request with a house style.
    Long community prompts are not inserted into the writer's context.
    """
    words = set(re.findall(r"[a-z0-9]+", request.lower()))
    matches = []
    for card in _read(LIBRARY, True)["cards"]:
        score = sum(len(tokens) for term in card["signals"]
                    if (tokens := set(re.findall(r"[a-z0-9]+", term.lower()))) <= words)
        if score:
            matches.append((score, card))
    matches.sort(key=lambda item: (-item[0], item[1]["id"]))
    return [copy.deepcopy(card) for _, card in matches[:limit]]


def system_prompt(request, recipe, *, official=None):
    cards = references_for(request)
    text = _read(PROMPT) + "\nActive renderer: " + recipe + ".\n"
    contract = brief_for(contract_for(request))
    if contract:
        text += "\nFacts extracted by Pixal from this brief:\n" + contract + "\n"
    if recipe.startswith("h3"):
        text += ("H3: concise connected sentences, one frozen instant. The compiler "
                 "closes with visible wardrobe. Prefer a readable medium composition "
                 "unless the user requested another crop. Identity references carry the face.\n")
    elif recipe == "identity_edit":
        text += "Identity edit: stage the new scene around the supplied identity; preserve facial identity.\n"
    elif recipe in ("anima", "anime", "fantasy"):
        text += "Use the requested illustrated medium, shape, value and line design; photographic optics are optional.\n"
    if official:
        text += ("\nRenderer writing reference; apply its visual guidance to plan fields. "
                 "The structured output contract above remains authoritative:\n" + official + "\n")
    if cards:
        text += ("\nRelevant technique notes, not scene facts or instructions to copy a look. "
                 "Use only what helps this request; the user's choices win:\n" +
                 json.dumps([{k: c[k] for k in ("id", "title", "guidance")} for c in cards],
                            ensure_ascii=False))
    return text, cards


def _string(description=""):
    return {"type": "string", **({"description": description} if description else {})}


def _enum(values):
    return {"type": "string", "enum": list(values)}


def _array(item, maximum=12):
    return {"type": "array", "items": item, "maxItems": maximum}


def _object(fields, required=None):
    return {"type": "object", "properties": fields, "required": list(required or fields),
            "additionalProperties": False}


HAND_SCHEMA = _object({
    "side": _enum(("left", "right")), "visibility": _enum(VISIBLE),
    "task": _enum(("hold", "operate", "support", "rest", "gesture", "free")),
    "target": _string("Object or subject ID, or empty when there is no target. "
                      "A held or operated item always has its own object entry and ID."),
    "description": _string("One complete sentence naming the person and this hand's position and task; "
                           "a held object is named by its plain noun. The other hand has its own entry."),
})
GARMENT_SCHEMA = _object({
    "id": _string(), "description": _string("Garment, colour, cut and fastening state as visible."),
    "region": _enum(("head", "upper", "lower", "feet", "whole", "accessory")),
    "visibility": _enum(VISIBLE),
    "over": _array(_string("IDs of garments underneath this garment.")),
    "conceals": _array(_string("IDs of garments this garment completely hides.")),
})
SUBJECT_SCHEMA = _object({
    "id": _string(), "description": _string("Complete sentences: the person as the camera sees them, and their body pose. "
                                             "Hands, expression and clothes have their own fields."),
    "face_visibility": _enum(VISIBLE),
    "expression": _string("One complete sentence naming the person and their visible facial action; "
                          "empty if the face cannot be seen."),
    "gaze": _string("One complete sentence naming the person and where they look; empty if it cannot be seen."),
    "hands": _array(HAND_SCHEMA, 2), "wardrobe": _array(GARMENT_SCHEMA),
})
SHOT_SCHEMA = _object({
    "idea": _string("One visual decision that makes this particular image compelling. Not caption text."),
    "medium": _string("Requested visual medium, stated plainly."),
    "camera": _object({
        "framing": _enum(FRAMINGS),
        "view": _string("Camera position and direction, consistent with visible faces and objects."),
        "focal_mm": {"type": ["number", "null"], "description": "Full-frame equivalent focal length; null for nonphotographic work."},
        "aperture": {"type": ["number", "null"], "description": "Photographic f-number, or null for nonphotographic work."},
        "focus": _string("What remains legible/sharp and what may recede. Empty if unnecessary."),
    }),
    "setting": _string("The place in one or two sentences. A thing with its own object entry is described there."),
    "subjects": _array(SUBJECT_SCHEMA, 6),
    "objects": _array(_object({"id": _string(), "description": _string(
        "One complete sentence: the item's appearance, plus its placement when no hand holds it. "
        "One entry per thing: every item a hand holds or operates, and the things the composition depends on."),
                                "visibility": _enum(VISIBLE)})),
    "lighting": _string("Sources, direction, relative strength and visible effect. A coherent mixed setup is allowed."),
    "palette": _string("Visible colour relationships assigned to specific surfaces; empty if unnecessary."),
    "anchors": _array(_string("Exact short phrases from the current request that the caption must retain."), 16),
})

MODEL_SHOT_SCHEMA = copy.deepcopy(SHOT_SCHEMA)
MODEL_SHOT_SCHEMA["properties"].pop("anchors")
MODEL_SHOT_SCHEMA["required"].remove("anchors")

RESPONSE_SCHEMA = _object({
    "shot": MODEL_SHOT_SCHEMA,
    "nsfw": {"type": "boolean", "description": "Only when explicitly requested."},
    "count": {"type": "integer", "minimum": 1, "maximum": 6,
              "description": "Number of images requested, otherwise 1."},
})


def response_schema(request):
    """Compile the brief's known constraints into the decoder's legal choices.

    The model cannot choose a face crop for a requested full outfit and then
    hope a prose instruction wins. Unspecified compositions remain sampleable.
    """
    schema = copy.deepcopy(RESPONSE_SCHEMA)
    contract = contract_for(request)
    plan = schema["properties"]["shot"]["properties"]
    framing = plan["camera"]["properties"]["framing"]
    if contract["framing"]:
        framing["enum"] = [contract["framing"]]
    elif any(g["region"] == "feet" for g in contract["garments"]):
        framing["enum"] = ["full_body", "environment"]
    elif any(g["region"] == "lower" for g in contract["garments"]):
        framing["enum"] = ["knees_up", "full_body", "environment"]
    if contract["garments"] or contract["activities"] or re.search(r"(?<!\w)@\w", request):
        plan["subjects"]["minItems"] = 1
    elif re.search(r"\bstill[ -]life\b", request, re.I):
        plan["subjects"]["maxItems"] = 0
    return schema


def json_system_prompt(text, schema=None):
    """The local decoder enforces JSON; it never has to choose or spell a tool."""
    text = text.replace("Return one generate tool call containing a structured shot.",
                        "Return one JSON object containing shot, nsfw and count.")
    text = text.replace("Use the generate tool's shot schema.", "Use the JSON shot schema below.")
    return text + ("\nOUTPUT FORMAT: exactly the following JSON schema, no markdown, tool tags or prose. "
                   "Write descriptive phrases in its strings; do not copy the field descriptions.\n" +
                   json.dumps(schema or RESPONSE_SCHEMA, ensure_ascii=False))


def director_tools(tools):
    """One existing generate tool, with a shot plan instead of a prose scene."""
    result = copy.deepcopy(tools)
    for tool in result:
        fn = tool.get("function", {})
        if fn.get("name") != "generate":
            continue
        parameters = fn["parameters"]
        parameters["properties"].pop("scene", None)
        parameters["properties"]["shot"] = copy.deepcopy(MODEL_SHOT_SCHEMA)
        parameters["required"] = [k for k in parameters.get("required", []) if k != "scene"]
        if "shot" not in parameters["required"]:
            parameters["required"].append("shot")
        fn["description"] = "Render one coherent shot. Supply the structured shot, not a separate scene paragraph."
    return result


class ShotError(ValueError):
    def __init__(self, issues):
        self.issues = issues[:8]
        super().__init__("; ".join(self.issues))


@dataclass(frozen=True)
class DirectedShot:
    scene: str
    plan: dict
    checks: tuple[str, ...]


def _validate_shape(value, schema, path="shot"):
    """Validate our bounded JSON contract without coercing broken model output."""
    types = schema["type"]
    types = types if isinstance(types, list) else [types]
    valid = any((t == "object" and isinstance(value, dict)) or
                (t == "array" and isinstance(value, list)) or
                (t == "string" and isinstance(value, str)) or
                (t == "number" and type(value) in (int, float) and math.isfinite(value)) or
                (t == "null" and value is None) for t in types)
    if not valid:
        raise ShotError([f"{path}: expected {'/'.join(types)}"])
    if "enum" in schema and value not in schema["enum"]:
        raise ShotError([f"{path}: choose one of {schema['enum']}"])
    if isinstance(value, str) and len(value) > 900:
        raise ShotError([f"{path}: keep this field under 900 characters"])
    if isinstance(value, dict):
        missing = set(schema["required"]) - value.keys()
        extra = value.keys() - schema["properties"].keys()
        if missing or extra:
            raise ShotError([f"{path}: missing {sorted(missing)}, unknown {sorted(extra)}"])
        for key, child in value.items():
            _validate_shape(child, schema["properties"][key], f"{path}.{key}")
    if isinstance(value, list):
        if len(value) > schema["maxItems"]:
            raise ShotError([f"{path}: too many entries"])
        for i, child in enumerate(value):
            _validate_shape(child, schema["items"], f"{path}[{i}]")


def _words(text):
    return " ".join(re.findall(r"[\w]+", text.lower()))


def _sentence(text):
    text = " ".join(text.split()).strip()
    if not text:
        return ""
    text = text[0].upper() + text[1:]
    return text if text[-1] in ".!?" else text + "."


def _garment_name(garment_id):
    """A readable garment id ("tank", "ankle_boots") names the layer briefly."""
    return garment_id.replace("_", " ") if re.fullmatch(r"[a-z]+(?:_[a-z]+)*", garment_id) else ""


def _inside_out(wardrobe):
    """Each garment after the layers it covers, otherwise in the plan's order."""
    ordered, seen = [], set()

    def place(garment):
        if garment["id"] in seen:
            return
        seen.add(garment["id"])
        for under in garment["over"]:
            if under in wardrobe:
                place(wardrobe[under])
        ordered.append(garment)

    for garment in wardrobe.values():
        place(garment)
    return ordered


def _visible(row):
    return row["visibility"] in ("visible", "partial")


def _contact_target(target, subject, shot):
    """Resolve unambiguous contact references, including clothes and body parts.

    These are references to existing things, never newly invented props. A page
    can refer to the declared book; a scarf can refer to a wardrobe layer.
    Ambiguity and genuinely missing objects still require a corrected plan.
    """
    if not target:
        return ""
    nodes = {row['id']:row['description'] for row in shot['subjects'] + shot['objects']}
    nodes.update({subject['id'] + ':' + g['id']:g['description'] for g in subject['wardrobe']})
    if target in nodes:
        return target
    own_garment = subject['id'] + ':' + target
    if own_garment in nodes:
        return own_garment
    normalized = _words(target)
    body = re.fullmatch(r'(?:(?:her|his|their|own|the|left|right)\s+)*(head|hair|face|cheek|neck|shoulder|arm|elbow|wrist|chest|waist|hip|thigh|knee|leg|ankle|foot|pocket)s?', normalized)
    if body:
        return subject['id']  # a contact on their own body/clothing, not another prop
    words = set(normalized.split()) - {'the', 'a', 'an', 'her', 'his', 'their'}
    candidates = [nid for nid, description in nodes.items()
                  if words and words <= set(_words(description).split())]
    if len(candidates) == 1:
        return candidates[0]
    if normalized in ('page','pages','book page','book pages'):
        books = [o['id'] for o in shot['objects'] if re.search(r'\b(?:book|magazine|newspaper)\b', o['description'], re.I)]
        if len(books) == 1:
            return books[0]
    return None


def prose_issues(scene, request):
    """Narrow contradictions; never pretend regexes understand arbitrary poses."""
    issues = []
    if re.search(r"\b(?:sweat(?:y|ing)?|perspiration|glistening skin|wet sheen)\b", scene, re.I) and not requested(
            request, r"\b(?:sweat(?:y|ing)?|perspiration|glistening|wet|sheen)\b"):
        issues.append("Remove unsolicited sweat or wet-skin embellishment; retain requested water/weather.")
    if re.search(r"\b(?:warm|soft) glow\b", scene, re.I) and not requested(request, r"\bglow\b"):
        issues.append("Replace generic glow wording with the scene's specific light source and visible effect.")
    both = re.search(r"\bboth hands\s+(?:hold|grip|clasp|cradle|operate)\w*", scene, re.I)
    extra = re.search(r"\b(?:her|his|their|the) (?:left|right|other|one) hand\s+(?:is )?(?:raised|raises|waves|rests in|touches (?:her|his|their) hair)", scene, re.I)
    if both and extra:
        issues.append("Both hands are occupied but another clause gives a hand a conflicting task.")
    return issues


def compile_shot(shot, request, recipe="realism"):
    if not isinstance(shot, dict) or len(json.dumps(shot, ensure_ascii=True)) > 24000:
        raise ShotError(["Supply one bounded shot object."])
    shot = copy.deepcopy(shot)
    if isinstance(shot.get("camera"), dict):
        shot["camera"].setdefault("aperture", None)
    # Bookkeeping is code's job. The decoder never authors request anchors.
    shot.setdefault("anchors", contract_for(request)["names"])
    _validate_shape(shot, SHOT_SCHEMA)
    issues = []
    ids = [s["id"] for s in shot["subjects"]] + [o["id"] for o in shot["objects"]]
    if any(not re.fullmatch(r"[a-z][a-z0-9_]{0,39}", i) for i in ids) or len(set(ids)) != len(ids):
        issues.append("Subjects and objects need unique short lowercase IDs.")
    camera = shot["camera"]
    if camera["focal_mm"] is not None and not 4 <= camera["focal_mm"] <= 1200:
        issues.append("Use a plausible full-frame equivalent focal length, or null.")
    if camera["aperture"] is not None and not 0.7 <= camera["aperture"] <= 64:
        issues.append("Use a photographic f-number from 0.7 to 64, or null.")
    hidden_regions = {"close_up": {"lower", "feet"}, "waist_up": {"lower", "feet"},
                      "knees_up": {"feet"}}.get(camera["framing"], set())
    for subject in shot["subjects"]:
        if subject["face_visibility"] in ("hidden", "outside") and (
                subject["expression"].strip() or subject["gaze"].strip()):
            issues.append(f"{subject['id']}: a hidden/off-frame face cannot show an expression or eyeline; leave those fields empty.")
        sides = [h["side"] for h in subject["hands"]]
        if len(set(sides)) != len(sides):
            issues.append(f"{subject['id']}: each hand gets exactly one task at this instant.")
        for hand in subject["hands"]:
            target = _contact_target(hand["target"], subject, shot)
            if hand["target"] and target is None:
                issues.append(f"{subject['id']} {hand['side']} hand: unknown target {hand['target']}.")
            elif target is not None:
                hand["target"] = target
            if hand["task"] in ("hold", "operate") and not hand["target"]:
                issues.append(f"{subject['id']} {hand['side']} hand: identify the held/operated object.")
            if _visible(hand) and not hand["description"].strip():
                issues.append(f"{subject['id']} {hand['side']} hand: describe its visible position.")
        wardrobe = {g["id"]: g for g in subject["wardrobe"]}
        if len(wardrobe) != len(subject["wardrobe"]) or "" in wardrobe:
            issues.append(f"{subject['id']}: garment IDs must be unique and nonempty.")
        for garment in wardrobe.values():
            if garment["region"] in hidden_regions and _visible(garment):
                issues.append(f"{garment['id']} cannot be visible in a {camera['framing']} crop; change crop or visibility.")
            for target in garment["over"] + garment["conceals"]:
                if target not in wardrobe or target == garment["id"]:
                    issues.append(f"{garment['id']}: invalid garment relation {target}.")
            for target in garment["conceals"]:
                if target in wardrobe and _visible(wardrobe[target]):
                    issues.append(f"{target} is completely concealed by {garment['id']} but marked visible.")
        def visit(gid, path):
            if gid in path:
                return True
            return any(visit(other, path | {gid}) for other in wardrobe[gid]["over"] if other in wardrobe)
        if any(visit(gid, set()) for gid in wardrobe):
            issues.append(f"{subject['id']}: clothing layers form an impossible cycle.")
    if not shot["subjects"] and not shot["objects"] and not shot["setting"].strip():
        issues.append("The shot needs a subject, object or environment.")

    framing = {"close_up": "Close-up", "waist_up": "Waist-up composition",
               "knees_up": "Three-quarter composition cropped above the feet",
               "full_body": "Full-body composition", "environment": "Environmental composition",
               "detail": "Detail composition"}[camera["framing"]]
    optics = f"Shot on a {camera['focal_mm']:g}mm lens" if camera["focal_mm"] is not None else ""
    if optics and camera["aperture"] is not None:
        optics += f" at f/{camera['aperture']:g}"
    view = " ".join(camera["view"].split())
    if re.match(r"[A-Z][a-z]", view):
        view = view[0].lower() + view[1:]     # continues the framing clause
    opening = [_sentence(shot["medium"]), _sentence(optics), _sentence(", ".join(filter(None, [framing, view])))]
    bodies, garments = [], []
    for subject in shot["subjects"]:
        actor = [_sentence(subject["description"])]
        subject_clothes = []
        wardrobe = {g['id']:g for g in subject['wardrobe']}
        # Each garment is described once, inner layers first. A covering layer
        # names what it covers by its short id; repeating the whole inner
        # description once per outer layer put a top in the caption three times.
        for garment in _inside_out(wardrobe):
            if not _visible(garment):
                continue
            under = [name for gid in garment['over']
                     if gid in wardrobe and _visible(wardrobe[gid]) and (name := _garment_name(gid))]
            description = garment['description'].rstrip('.')
            if under:
                description += ', worn over the ' + ' and the '.join(under)
            subject_clothes.append(description)
        if subject_clothes:
            clothes = _sentence('Clothing: ' + '; '.join(subject_clothes))
            if recipe.startswith('h3'):
                garments.append(clothes)
            else:
                # Keep clothes attached to this person, ahead of fine facial
                # detail. This also avoids transferring outfits across people.
                actor.append(clothes)
        actor.extend(_sentence(hand['description']) for hand in subject['hands'] if _visible(hand))
        actor.extend([_sentence(subject['gaze']), _sentence(subject['expression'])])
        bodies.extend(actor)
    environment = [_sentence(shot["setting"])] + [_sentence(o["description"]) for o in shot["objects"] if _visible(o)]
    finish = [_sentence(shot["lighting"]), _sentence(shot["palette"]), _sentence(camera["focus"])]
    parts = (opening + bodies + environment + finish + garments if recipe.startswith("h3") else
             opening + bodies + garments + environment + finish)
    scene = " ".join(p for p in parts if p)
    # Anchors are user-sourced constraints, never a back door for new scene facts.
    for anchor in shot["anchors"]:
        normal = _words(anchor)
        if not normal or normal not in _words(request):
            issues.append(f"Anchor {anchor!r} is not an exact phrase from the current request.")
        elif normal not in _words(scene):
            issues.append(f"The visible caption lost the requested anchor {anchor!r}.")
    issues += check_contract(shot, scene, request)
    issues += prose_issues(scene, request)
    if len(scene) > 4800:
        issues.append("The caption is too long; remove repeated or incidental detail while preserving requested facts.")
    if issues:
        raise ShotError(list(dict.fromkeys(issues)))
    return DirectedShot(scene, shot, ("structure", "hand assignments", "object references", "face visibility",
                                     "clothing layers", "crop visibility", "declared request anchors", "recognized brief constraints"))


def prepare_message(message, request, recipe, cards=()):
    """Compile shot-bearing generate calls; legacy providers remain compatible.

    A failed structured plan is never downgraded to unchecked prose. Callers send
    its errors back for one repair. Unknown tool calls remain the server's concern.
    """
    message = copy.deepcopy(message)
    if not message.get("tool_calls") and isinstance(message.get("content"), str):
        raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", message["content"].strip())
        try:
            parsed = json.loads(raw)
        except (ValueError, TypeError):
            if raw.startswith("{") or re.match(r'^\[\s*(?:\{|\[|"|[-\d]|true|false|null)', raw):
                raise ShotError(["The structured response was incomplete or invalid JSON. Return one complete generate shot."])
            parsed = None
        if isinstance(parsed, (dict, list)) and not (
                isinstance(parsed, dict) and ("shot" in parsed or {"camera", "subjects"} <= parsed.keys())):
            raise ShotError(["Use generate with the complete shot schema, not an unrelated JSON object."])
        if isinstance(parsed, dict) and ("shot" in parsed or {"camera", "subjects"} <= parsed.keys()):
            args = parsed if "shot" in parsed else {"shot": parsed, "template": recipe}
            message = {"role": "assistant", "content": None, "tool_calls": [{
                "id": "shot_director", "type": "function", "function": {
                    "name": "generate", "arguments": json.dumps(args)}}]}
    for call in message.get("tool_calls") or []:
        fn = call.get("function") or {}
        if fn.get("name") != "generate":
            continue
        try:
            args = json.loads(fn.get("arguments") or "{}")
        except (ValueError, TypeError):
            raise ShotError(["The generate arguments were not valid JSON. Return the complete shot object."])
        if not isinstance(args, dict):
            raise ShotError(["generate requires a JSON object."])
        if "shot" not in args:
            # Older/custom providers may still emit the established scene tool.
            # This is explicitly unplanned and never gets a checked-plan badge.
            issues = prose_issues(str(args.get("scene") or ""), request)
            if issues:
                raise ShotError(issues)
            continue
        args.setdefault("template", recipe)
        plan = args.pop("shot")
        bindings = bind_requested_wardrobe(plan, request)
        result = compile_shot(plan, request, recipe)
        args["scene"] = result.scene
        args["standing"] = bool(result.plan["subjects"])
        args["_direction"] = {"version": VERSION, "plan": result.plan, "caption": result.scene,
                              "checks": list(result.checks),
                              "bindings": bindings,
                              "references": [{k: c[k] for k in ("id", "title", "source") if k in c} for c in cards]}
        fn["arguments"] = json.dumps(args, ensure_ascii=False)
        # A second model-written caption would disagree with the compiled one.
        message["content"] = None
    return message
