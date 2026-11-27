"""ComfyUI's official workflow templates, read as plain sampler facts.

ComfyUI ships its template graphs as pip packages (comfyui_workflow_templates*)
beside the engine. A model developer's own graph is a better source for a
"Developer" sampler preset than numbers typed from memory, but its numbers
only hold together with the graph's prerequisites. The official Qwen Image
template shows how: its Lightning toggle turns 20 steps at cfg 4 into 8 steps
at cfg 1 by putting a speed LoRA on the model path. So this reader records
what the sampler actually runs through (LoRAs, model patches, shift, cfg), follows the links
and switches that feed a widget instead of trusting the widget's stored copy,
and flags whatever it cannot follow rather than guessing.

Inert on import: every read takes a path, and the index fills on first use.
"""
import copy
import json
import math
import os
from pathlib import Path

# Paid partner/API graphs: nothing in them runs locally.
_API_PACKAGE = "_media_api"

# The widgets_values slot of every widget read here, checked against
# INPUT_TYPES / define_schema in ComfyUI's nodes.py and comfy_extras on
# 2026-09-23. Only widgets take a slot (links do not), and a seed is followed
# by the UI-only control_after_generate entry, which shifts the rest by one.
_WIDGETS = {
    "KSampler": {"steps": 2, "cfg": 3, "sampler_name": 4, "scheduler": 5, "denoise": 6},
    "KSamplerAdvanced": {"steps": 3, "cfg": 4, "sampler_name": 5, "scheduler": 6,
                         "start_at_step": 7, "end_at_step": 8},
    "SamplerCustom": {"cfg": 3},
    "KSamplerSelect": {"sampler_name": 0},
    "BasicScheduler": {"scheduler": 0, "steps": 1, "denoise": 2},
    "Flux2Scheduler": {"steps": 0},
    "CFGGuider": {"cfg": 0},
    "FluxGuidance": {"guidance": 0},
    "ModelSamplingAuraFlow": {"shift": 0},
    "ModelSamplingSD3": {"shift": 0},
    "ModelSamplingFlux": {"max_shift": 0, "base_shift": 1},
    "LoraLoader": {"lora_name": 0, "strength_model": 1},
    "LoraLoaderModelOnly": {"lora_name": 0, "strength_model": 1},
    "UNETLoader": {"unet_name": 0},
    "CLIPLoader": {"clip_name": 0},
    "DualCLIPLoader": {"clip_name1": 0, "clip_name2": 1},
    "VAELoader": {"vae_name": 0},
    "CheckpointLoaderSimple": {"ckpt_name": 0},
    "ComfySwitchNode": {"switch": 0},
    "PrimitiveNode": {"value": 0},
}
_PRIMITIVES = ("PrimitiveInt", "PrimitiveFloat", "PrimitiveBoolean",
               "PrimitiveString", "PrimitiveStringMultiline")
_WIDGETS.update(dict.fromkeys(_PRIMITIVES, {"value": 0}))
# Every Empty*Latent* canvas the image templates use puts width, then height.
_WIDGETS.update(dict.fromkeys((
    "EmptyLatentImage", "EmptySD3LatentImage", "EmptyFlux2LatentImage",
    "EmptyHiDreamO1LatentImage", "EmptyQwenImageLayeredLatentImage",
    "EmptyChromaRadianceLatentImage", "EmptyHunyuanImageLatent",
    "EmptyHunyuanLatentVideo", "EmptyHunyuanVideo15Latent"), {"width": 0, "height": 1}))

_SAMPLERS = ("KSampler", "KSamplerAdvanced", "SamplerCustom", "SamplerCustomAdvanced")
_SHIFTS = ("ModelSamplingAuraFlow", "ModelSamplingSD3", "ModelSamplingFlux")
_LORAS = ("LoraLoader", "LoraLoaderModelOnly")
# Model nodes that only place or store something and leave the sampling math
# alone: Qwen Image 2.1's text-prefix KV cache (device and storage precision,
# lossless by default; ComfyUI 0.42 put it in the official 2.1 templates).
_TRANSPARENT = ("QwenImage21Cache",)
# Keyed by the models folder each loader reads from.
_LOADERS = {
    "UNETLoader": ("diffusion_models", ("unet_name",)),
    "CLIPLoader": ("text_encoders", ("clip_name",)),
    "DualCLIPLoader": ("text_encoders", ("clip_name1", "clip_name2")),
    "VAELoader": ("vae", ("vae_name",)),
    "CheckpointLoaderSimple": ("checkpoints", ("ckpt_name",)),
}
# Older graphs store a subgraph instance's promoted values for these input types.
_WIDGET_TYPES = {"INT", "FLOAT", "STRING", "BOOLEAN", "COMBO"}

_SUBGRAPH_INPUT = "-10"  # the node id a subgraph's links use for its own inputs
_MUTED, _BYPASSED = 2, 4  # LiteGraph modes; neither node runs
_HOPS = 64  # a real chain is a handful of nodes; a looped malformed one never ends
_NESTING = 8

_INDEX = {}  # package folder -> (stamp, {stem: facts}), filled on first use


class _Scope:
    """One level of a graph: the top, or the inside of one live subgraph
    instance. Links name nodes by id within their own level; a link from id -10
    comes in through the subgraph's input, which the instance outside feeds."""

    def __init__(self, graph, subgraphs, doubts, parent=None, instance=None):
        self.nodes = {str(n.get("id")): n for n in graph.get("nodes") or [] if isinstance(n, dict)}
        self.links = {}
        for link in graph.get("links") or []:
            # Top-level links are arrays, a subgraph's are objects.
            if isinstance(link, dict):
                self.links[str(link.get("id"))] = (str(link.get("origin_id")), link.get("origin_slot"))
            elif isinstance(link, list) and len(link) >= 3:
                self.links[str(link[0])] = (str(link[1]), link[2])
        self.inputs = [i.get("name") if isinstance(i, dict) else None for i in graph.get("inputs") or []]
        self.subgraphs, self.doubts = subgraphs, doubts
        self.parent, self.instance = parent, instance
        self.stored = _stored_values(graph, instance) if instance is not None else {}

    def enter(self, slot):
        """(parent scope, link) when the instance feeds subgraph input `slot`
        by a link, else (None, input name) for a promoted widget value."""
        if self.instance is None or not isinstance(slot, int) or not 0 <= slot < len(self.inputs):
            return None, None
        name = self.inputs[slot]
        outer = _link(self.instance, name)
        return (self.parent, outer) if outer is not None else (None, name)


def _stored_values(subgraph, instance):
    """The values an instance keeps for its promoted widgets, by input name.
    Older graphs store one per widget-typed subgraph input, in order; newer
    ones store none and point proxyWidgets at the inner widget, whose own value
    then stands. None when the two cannot be lined up."""
    values = instance.get("widgets_values")
    if not values:
        return {}
    if not isinstance(values, list):
        return None
    names = [i.get("name") for i in subgraph.get("inputs") or [] if isinstance(i, dict)
             and isinstance(i.get("type"), str)
             and (i["type"] in _WIDGET_TYPES or "COMBO" in i["type"])]
    return dict(zip(names, values)) if len(names) == len(values) else None


def _input(node, name):
    for slot in node.get("inputs") or []:
        if isinstance(slot, dict) and slot.get("name") == name:
            return slot
    return None


def _link(node, name):
    slot = _input(node, name)
    return slot.get("link") if slot else None


def _widget(node, name):
    index = _WIDGETS.get(node.get("type"), {}).get(name)
    values = node.get("widgets_values")
    if isinstance(values, dict):
        return values.get(name)
    if index is not None and isinstance(values, list) and index < len(values):
        return values[index]
    return None


def _resolve(scope, node, name):
    """(value, known) for one widget. A linked widget takes what the link
    carries, not its stored copy: the official Qwen Image KSampler still
    stores 8 steps while its switch feeds it 20."""
    stored, link = _widget(node, name), _link(node, name)
    if link is None:
        return stored, True
    for _ in range(_HOPS):
        origin = scope.links.get(str(link))
        if origin is None:
            return None, False
        node_id, slot = origin
        if node_id == _SUBGRAPH_INPUT:
            outer, carried = scope.enter(slot)
            if outer is not None:
                scope, link = outer, carried
                continue
            if carried is None or scope.stored is None:
                return None, False
            # Nothing stored outside means the promoted widget proxies this one.
            return scope.stored.get(carried, stored), True
        source = scope.nodes.get(node_id)
        if source is None or source.get("mode") in (_MUTED, _BYPASSED):
            return None, False
        kind = source.get("type")
        if kind == "Reroute":
            link = _first_link(source)
        elif kind == "ComfySwitchNode":
            link = _switched(scope, source)
        elif kind == "PrimitiveNode":
            return _widget(source, "value"), True
        elif kind in _PRIMITIVES:
            return _resolve(scope, source, "value")
        else:
            return None, False
    return None, False


def _first_link(node):
    inputs = node.get("inputs") or []
    return inputs[0].get("link") if inputs and isinstance(inputs[0], dict) else None


def _switched(scope, switch):
    """The link a ComfySwitchNode passes on, or None when its switch is unknown."""
    on, known = _resolve(scope, switch, "switch")
    if not known or not isinstance(on, bool):
        return None
    return _link(switch, "on_true" if on else "on_false")


def _feed(scope, node, name):
    """(scope, node) whose output reaches input `name`, seen through reroutes,
    switches and subgraph inputs; None when that cannot be followed."""
    link = _link(node, name)
    for _ in range(_HOPS):
        origin = scope.links.get(str(link)) if link is not None else None
        if origin is None:
            return None
        node_id, slot = origin
        if node_id == _SUBGRAPH_INPUT:
            scope, link = scope.enter(slot)
            if scope is None:
                return None
            continue
        source = scope.nodes.get(node_id)
        if source is None:
            return None
        kind = source.get("type")
        if kind == "Reroute":
            link = _first_link(source)
        elif kind == "ComfySwitchNode" and source.get("mode") not in (_MUTED, _BYPASSED):
            link = _switched(scope, source)
        else:
            return scope, source
    return None


def _upstream(scope, node, name, kind):
    """The nodes a `kind` input (MODEL, CONDITIONING) passes through on its
    way up, nearest first, and whether the walk reached a source. Each node is
    left by its one input of that type; a bypassed node is walked through
    unrecorded, since ComfyUI hands its input straight on."""
    path = []
    for _ in range(_HOPS):
        found = _feed(scope, node, name)
        if found is None:
            return path, False
        scope, node = found
        # A subgraph instance's output would need its inside walked; not followed.
        if node.get("mode") == _MUTED or node.get("type") in scope.subgraphs:
            return path, False
        if node.get("mode") != _BYPASSED:
            path.append((scope, node))
        names = [i.get("name") for i in node.get("inputs") or []
                 if isinstance(i, dict) and i.get("type") == kind]
        if not names:
            return path, True
        if len(names) > 1:  # a merge: which branch counts is not one answer
            return path, False
        name = names[0]
    return path, False


def _number(value):
    # Older graphs store some numbers as strings.
    if isinstance(value, str):
        try:
            value = float(value)
        except ValueError:
            return None
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        return None
    return value


def _int(value):
    value = _number(value)
    return int(value) if value is not None and float(value).is_integer() else None


def _float(value):
    value = _number(value)
    # The UI's float steps leave 3.1000000000000005 behind; four places is
    # finer than any widget step, and a stored 3.1 then compares equal.
    return round(float(value), 4) if value is not None else None


def _text(value):
    return value if isinstance(value, str) and value else None


def _fact(scope, node, name, cast):
    value, known = _resolve(scope, node, name)
    if not known:
        scope.doubts.append(f"{node.get('type')} {name} is fed by something this reader cannot evaluate")
        return None
    return cast(value)


def _model_path(scope, node, name):
    """The LoRAs, the shift and every other patch (CFGNorm, a ControlNet
    patch...) on a sampler's model path, loader side first."""
    path, complete = _upstream(scope, node, name, "MODEL")
    if not complete:
        scope.doubts.append(f"the model reaching {node.get('type')} cannot be followed to its loader")
    loras, shift, patches = [], None, []
    for where, step in path:
        kind = step.get("type")
        if kind in _LORAS:
            loras.append({"name": _fact(where, step, "lora_name", _text),
                          "strength": _fact(where, step, "strength_model", _float)})
        elif kind in _SHIFTS:
            if shift is None:  # nearest the sampler patches last, so it wins
                if kind == "ModelSamplingFlux":
                    shift = {"node": kind, "value": _fact(where, step, "max_shift", _float),
                             "base_shift": _fact(where, step, "base_shift", _float)}
                else:
                    shift = {"node": kind, "value": _fact(where, step, "shift", _float)}
        elif kind in _TRANSPARENT:
            continue
        elif any(isinstance(i, dict) and i.get("type") == "MODEL" for i in step.get("inputs") or []):
            # Anything else that takes the model in and hands it on changes
            # what the numbers mean: CFGNorm rescales every cfg step, for one.
            patches.append(kind)
    return loras[::-1], shift, patches[::-1]


def _guidance(scope, node, name):
    """Flux-style distilled guidance on the prompt's way into the sampler. A
    walk that stops early (a merge such as ConditioningCombine, a subgraph's
    output) while the graph does hold a FluxGuidance is a doubt, not "no
    guidance": that node may sit behind where the walk stopped."""
    path, complete = _upstream(scope, node, name, "CONDITIONING")
    for where, step in path:
        if step.get("type") == "FluxGuidance":
            return _fact(where, step, "guidance", _float)
    if not complete and _holds(scope, "FluxGuidance"):
        scope.doubts.append(f"the prompt reaching {node.get('type')} cannot be followed "
                            f"to its FluxGuidance, so its guidance is unknown")
    return None


def _holds(scope, kind):
    """Whether a live node of this type is anywhere in the graph: this scope,
    the scopes around it, or any subgraph definition."""
    nodes, outer = [], scope
    while outer is not None:
        nodes += list(outer.nodes.values())
        outer = outer.parent
    for subgraph in scope.subgraphs.values():
        nodes += [n for n in subgraph.get("nodes") or [] if isinstance(n, dict)]
    return any(n.get("type") == kind and n.get("mode") not in (_MUTED, _BYPASSED)
               for n in nodes)


def _share(steps, start, end):
    """How much of its schedule a KSamplerAdvanced pass runs; 1 is all of it."""
    if not steps or start is None or end is None:
        return None
    return round(max(0, min(end, steps) - start) / steps, 4)


def _sampling_pass(scope, node):
    """One sampler's schedule, plus the LoRAs, shift and patches its model runs with."""
    kind = node.get("type")
    run = dict.fromkeys(("sampler_name", "scheduler", "steps", "cfg", "guidance", "denoise"))
    model = positive = None
    if kind in ("KSampler", "KSamplerAdvanced"):
        run["sampler_name"] = _fact(scope, node, "sampler_name", _text)
        run["scheduler"] = _fact(scope, node, "scheduler", _text)
        run["steps"] = _fact(scope, node, "steps", _int)
        run["cfg"] = _fact(scope, node, "cfg", _float)
        if kind == "KSampler":
            run["denoise"] = _fact(scope, node, "denoise", _float)
        else:
            run["denoise"] = _share(run["steps"], _fact(scope, node, "start_at_step", _int),
                                    _fact(scope, node, "end_at_step", _int))
        model, positive = (scope, node, "model"), (scope, node, "positive")
    else:
        # The custom samplers take the sampler, sigmas and guider as nodes.
        found = _feed(scope, node, "sampler")
        if found and found[1].get("type") == "KSamplerSelect":
            run["sampler_name"] = _fact(*found, "sampler_name", _text)
        found = _feed(scope, node, "sigmas")
        if found and found[1].get("type") == "BasicScheduler":
            run["scheduler"] = _fact(*found, "scheduler", _text)
            run["steps"] = _fact(*found, "steps", _int)
            run["denoise"] = _fact(*found, "denoise", _float)
        elif found and found[1].get("type") == "Flux2Scheduler":
            # Its schedule is computed from the canvas; no scheduler name states it.
            run["steps"] = _fact(*found, "steps", _int)
        if kind == "SamplerCustom":
            run["cfg"] = _fact(scope, node, "cfg", _float)
            model, positive = (scope, node, "model"), (scope, node, "positive")
        else:
            guider = _feed(scope, node, "guider")
            guide = guider[1].get("type") if guider else None
            if guide == "CFGGuider":
                run["cfg"] = _fact(*guider, "cfg", _float)
                model, positive = (*guider, "model"), (*guider, "positive")
            elif guide == "BasicGuider":
                run["cfg"] = 1.0  # one conditioned pass per step: cfg 1 by construction
                model, positive = (*guider, "model"), (*guider, "conditioning")
            else:
                scope.doubts.append(f"guider {guide or '(unlinked)'} states no single cfg")
    loras, shift, patches = _model_path(*model) if model else ([], None, [])
    if positive:
        run["guidance"] = _guidance(*positive)
    return run, loras, shift, patches


def _scopes(graph, subgraphs, doubts):
    """The top graph and the inside of every live subgraph instance, nested
    ones included. A bypassed instance, and a definition nothing uses, never
    run: the Flux.2 Klein template ships its distilled variant bypassed."""
    found, queue = [], [(_Scope(graph, subgraphs, doubts), 0)]
    while queue:
        scope, depth = queue.pop(0)
        found.append(scope)
        for node in scope.nodes.values():
            kind = node.get("type")
            if kind not in subgraphs or node.get("mode") in (_MUTED, _BYPASSED):
                continue
            if depth >= _NESTING:  # a subgraph that contains itself
                doubts.append("subgraphs nest deeper than this reader follows")
                continue
            queue.append((_Scope(subgraphs[kind], subgraphs, doubts, scope, node), depth + 1))
    return found


def _facts(name, graph):
    definitions = graph.get("definitions")
    listed = definitions.get("subgraphs") if isinstance(definitions, dict) else None
    subgraphs = {sg.get("id"): sg for sg in listed or [] if isinstance(sg, dict) and sg.get("id")}
    doubts = []
    runs, loras, patches, shift, canvas, files = [], [], [], None, None, {}
    for scope in _scopes(graph, subgraphs, doubts):
        for node in scope.nodes.values():
            kind = node.get("type")
            if node.get("mode") in (_MUTED, _BYPASSED) or kind in subgraphs:
                continue
            if kind in _SAMPLERS:
                run, run_loras, run_shift, run_patches = _sampling_pass(scope, node)
                runs.append(run)
                loras += [lora for lora in run_loras if lora not in loras]
                patches += [patch for patch in run_patches if patch not in patches]
                shift = shift or run_shift
            elif kind in _LOADERS:
                folder, widgets = _LOADERS[kind]
                for widget in widgets:
                    value, known = _resolve(scope, node, widget)
                    if known and _text(value) and value not in files.get(folder, []):
                        files.setdefault(folder, []).append(value)
            elif canvas is None and str(kind).startswith("Empty") and "Latent" in str(kind):
                width, known_width = _resolve(scope, node, "width")
                height, known_height = _resolve(scope, node, "height")
                canvas = {"node": kind, "width": _int(width) if known_width else None,
                          "height": _int(height) if known_height else None}
    doubts = list(dict.fromkeys(doubts))
    return {"name": name, "samplers": runs, "shift": shift, "canvas": canvas, "files": files,
            "loras": loras, "patches": patches, "uncertain": bool(doubts), "doubts": doubts}


def template_dirs(site_packages):
    """The comfyui_workflow_templates* package folders under site_packages,
    without their dist-info or the paid API package. [] when there are none."""
    try:
        return sorted(p for p in Path(site_packages).glob("comfyui_workflow_templates*")
                      if p.is_dir() and not p.name.endswith((".dist-info", _API_PACKAGE)))
    except OSError:
        return []


def read_template(path):
    """Plain facts from one UI-format template graph: name, samplers (one per
    sampling pass: sampler_name, scheduler, steps, cfg, guidance, denoise),
    shift, canvas, files by models folder, loras and patches (what sits on a
    sampler's model path; a loader a switch leaves out is no prerequisite),
    and uncertain with the doubts behind it. Anything the graph does not state
    is None. None for the whole when the file is not a graph or cannot be
    read: this never raises, because one bad file must not hide the rest."""
    path = Path(path)
    try:
        graph = json.loads(path.read_text(encoding="utf-8-sig"))
        if not isinstance(graph, dict) or not isinstance(graph.get("nodes"), list):
            return None
        return _facts(path.stem, graph)
    except (OSError, ValueError, TypeError, AttributeError, KeyError, IndexError, RecursionError):
        return None


def _stamp(directory):
    """The newest mtime of the folder and every folder under it. pip upgrades
    a package by removing its files and writing new ones, which touches the
    folder holding them (templates/, not the package root)."""
    try:
        return max(os.stat(root).st_mtime_ns for root, _, _ in os.walk(directory))
    except (OSError, ValueError):  # ValueError: nothing to walk
        return None


def index_templates(site_packages):
    """stem -> facts for every readable template under site_packages. Each
    package folder is read once per stamp; callers get copies, so nothing they
    change reaches the cache."""
    index = {}
    for directory in template_dirs(site_packages):
        stamp = _stamp(directory)
        if stamp is None:
            continue
        cached = _INDEX.get(str(directory))
        if cached is None or cached[0] != stamp:
            read = {}
            try:
                paths = sorted(directory.rglob("*.json"))
            except OSError:
                paths = []
            for path in paths:
                facts = read_template(path)
                if facts is not None:
                    read.setdefault(facts["name"], facts)
            cached = _INDEX[str(directory)] = (stamp, read)
        for stem, facts in cached[1].items():
            index.setdefault(stem, facts)
    return copy.deepcopy(index)


def developer_preset(facts):
    """The "Developer" sampler preset one official template can honestly
    give, or None.

    `tuning` is the developer's sampler, scheduler and steps, never cfg, which
    Pixal's presets do not carry. Those three only hold under the graph's own
    prerequisites, so `requires` states them: the cfg the pass ran at, its
    Flux guidance, the LoRAs and other model patches (CFGNorm and the like)
    on its model path, and its shift (for ModelSamplingFlux, max_shift; the
    template's facts name the node). The caller must check every one against
    Pixal's own graph for that family and offer nothing on a mismatch. With
    its Lightning toggle on, the official Qwen Image graph's 8 steps are right
    at cfg 1 with the speed LoRA and wrong without it; dropping a requirement
    is how a wrong preset ships.

    None when the graph has other than one sampling pass, when that pass is
    partial (denoise below 1) or leaves sampler, scheduler or steps unstated,
    or when the reader flagged anything it could not follow.
    """
    if not isinstance(facts, dict) or facts.get("uncertain"):
        return None
    runs = facts.get("samplers") or []
    if len(runs) != 1:
        return None
    run = runs[0]
    sampler, scheduler, steps = run.get("sampler_name"), run.get("scheduler"), run.get("steps")
    if not (sampler and scheduler and steps):
        return None
    if run.get("denoise") is not None and run["denoise"] < 1:
        return None
    name = facts.get("name")
    return {
        "id": "developer",
        "label": "Developer",
        "note": f"ComfyUI's official {name} template: {sampler} / {scheduler}, {steps} steps.",
        "tuning": {"sampler_name": sampler, "scheduler": scheduler, "steps": steps},
        "requires": {"cfg": run.get("cfg"), "guidance": run.get("guidance"),
                     "loras": [lora["name"] for lora in facts.get("loras") or []],
                     "patches": list(facts.get("patches") or []),
                     "shift": (facts.get("shift") or {}).get("value")},
        "source": {"template": name},
    }
