"""H3 creative direction and checks for generated briefs, without model I/O.

Formatting follows MiniMax's base/ref guides. Duration limits action, not the
amount of reference detail. User-authored scripts never pass through these checks.
"""
import re


class VideoDirectionError(ValueError):
    """A generated brief still contradicts the clip after one rewrite."""


H3_ACTION_DIRECTION = """
Follow the user's action, mood and camera choices. Expand only the physical
information needed to film them. A simple request stays simple. When no action
is requested, choose one modest continuation that the visible situation supports.
A longer clip gives an action room; it does not require a new event. Preserve
requested stillness or performance. Sustained motion such as riding, running
or dancing continues at natural real-time speed through the last frame unless
the user requests a stop or change. A discrete gesture can finish and settle.

At natural real-time speed, describe the main movement and its visible result.
Let incidental motion follow that movement or the environment. Add a reaction,
interruption, accident, joke or change of task only when the user asks for it.
Each hand holds one thing at a time; each object follows one continuous path.
Preserve the grips and supports the activity needs unless the action changes them.
The subject's movement is already underway in the first frame and continues at
real-time speed from there. Only clearly moving objects are treated as in flight;
a highlight, loose strand of hair or ambiguous shape is not an airborne object.

State one camera behaviour for each shot. Use a steady viewpoint unless the
user asks for camera movement. A locked camera keeps its position and framing.
Preserve the starting composition and available props in first-frame mode.
Describe visible action in short, direct sentences; leave out editorial praise,
imagined thoughts, metaphors, alternate actions and repeated choreography.
"""

H3_SPEECH_DIRECTION = """
Speech is optional. Include dialogue or lyrics only when the user asks for
speech, conversation or singing. Keep supplied spoken words exact and in their
original language. When asked to invent speech, make it a brief, ordinary line
suited to the scene. People talking together address each other.
Budget speech and physical action together. The body is moving from the first
frame; the mouth starts closed and the first word comes on the first breath.
Finish the line before the last second. State that
the lips close when it ends. At most two speakers, with stable (S1)/(S2) labels.
Write each line once inside the visual description as
(S1) says: <d>[Language] the exact spoken words</d>.
For a wordless scene, keep the mouth relaxed and closed and describe only
environmental and action sounds. Music is included only when requested or
already part of the scene. A requested voiceover leaves visible lips at rest.
"""

H3_FL_DIRECTION = """You direct MiniMax H3 FL2VA from a starting image.
The image is literal frame zero: preserve its subject, wardrobe, objects,
composition and lighting, then show the requested movement from that state.
""" + H3_ACTION_DIRECTION + H3_SPEECH_DIRECTION + """
OUTPUT FORMAT: return only these three fields, in order:
integrated_multimodal_description: [Shot 1] Begin with the visual style and
natural real-time motion, then the subject's action. Describe its progression,
the camera and relevant environmental motion. Dialogue, if requested, lives here.
overall_soundscape: The actual ambience and sounds caused by the visible action.
non_diegetic_music: N/A unless the user requested a score.

OUTPUT CONTRACT: the user's intent and duration govern the take. Complete discrete
events within the duration; ongoing motion can continue. Detail may clarify one
action without adding another. Use ordinary chronological prose; timestamps are
only needed for explicitly requested timing or cuts. Each object and the camera follow a single
consistent path. Spoken lines appear once, with <d>[Language] tags, and end with
closed lips. Wordless takes have ambience without invented conversation.
"""

H3_REF_DIRECTION = """You direct MiniMax H3 REF2VA using an identity reference.
<Picture 1> supplies the subject's identity and requested retained attributes;
it is NOT the first frame. Stage the scene the user requested. Choose a simple
setting only if none was specified. Carry the subject into that setting without
automatically copying the reference's background, camera or lighting.
""" + H3_ACTION_DIRECTION + H3_SPEECH_DIRECTION + """
OUTPUT FORMAT: return these six lowercase section headers in this order, with
each section's content on the next line:
subject_definitions:
Bind <Subject 1> to <Picture 1> and name the identity features to retain.
summary:
Start with [reference generation], then summarize the subject and requested scene.
retention_analysis:
<Subject 1> (appears in [Shot 1]): fully_preserved, followed by what is retained.
detailed_description:
Start directly with [Shot 1]; the visual style opening is added separately.
Establish the subject's position, relevant appearance, environment, light and
camera. Describe the main action and its progression in playback order. Use
reference labels where their retained attributes matter. Include enough concrete
detail to establish the new scene; detail does not require extra events.
Dialogue, if requested, lives here using (S1) says: <d>[Language] words</d>.
overall_soundscape:
The actual ambience and physical sounds of the scene.
non_diegetic_music:
N/A unless the user requested a score.

OUTPUT CONTRACT: include all six sections. Use only wired reference labels:
<Picture 1>/<Subject 1> unless additional references are explicitly listed.
One continuous take, [Shot 1], without cuts. Preserve the user's chosen action
and let it fit the duration. All reference detail describes this same scene.
The camera and each object follow consistent paths. Spoken words appear once,
and the lips close when speaking ends. Wordless takes have ambience alone.
"""


def h3_length_note(seconds, shots=1, cut_times=None):
    """An event ceiling per take/shot, never a minimum amount of activity."""
    seconds = int(seconds or 5)
    shots = max(1, int(shots or 1))
    events = max(1, seconds // 5)
    if cut_times:
        total = seconds * shots
        scope = (f"THIS CLIP IS {total} SECONDS across {shots} shots. "
                 "The supplied cut times define each shot's available time. "
                 "Allow at most one primary action per shot.")
    else:
        scope = (f"THIS CLIP IS {seconds} SECONDS"
                 if shots == 1 else f"EACH SHOT IS {seconds} SECONDS")
        scope += (f". At most {events} primary action{'s' if events != 1 else ''}; "
                  "this is a ceiling, not a quota.")
    pacing = ("One readable movement." if seconds <= 5 else
              "One action has room to develop; a requested related reaction can fit."
              if seconds <= 10 else
              "Sustain one activity or a small connected progression, with breathing room.")
    return (f"\n{scope}\n{pacing} Dialogue uses part of that same time. "
            "Use natural real-time pace. Discrete gestures can finish and settle; "
            "sustained motion continues through the last frame unless a stop is requested. "
            "Write only the sentences the action and framing need. Any written timing "
            "must stay inside the available duration.\n")


# Accept writer-style [0-3s], [3s-7s], 3-7 seconds and official cut timestamps.
_RANGE = re.compile(r"(?<![\w.])(?P<start>\d+(?:\.\d+)?)\s*(?:s(?:ec(?:onds?)?)?)?"
                    r"\s*[-–—]\s*(?P<end>\d+(?:\.\d+)?)\s*s(?:ec(?:onds?)?)?\b", re.I)
_AT_TIME = re.compile(r"^\s*\[Shot \d+\]\s*At\s+(?:(\d+):)?(\d{1,2}):(\d{2}(?:\.\d+)?)\b", re.M)
_CAMERA_MOVES = re.compile(
    r"\bcamera(?:\s+(?:slowly|gently|smoothly|steadily|gradually|briefly|"
    r"then|is|starts|begins|continues|to|will))?"
    r"(?:\s+(?:slowly|gently|smoothly|steadily|gradually|to))?\s+"
    r"(?:tracks?|tracking|pans?|panning|zooms?|zooming|dollies|dollying|"
    r"moves?|moving|pushes|pushing|pulls|pulling|orbits?|orbiting|"
    r"follows?|following|circles?|circling)\b", re.I)
_FIXED_CAMERA = re.compile(
    r"\bcamera\s*(?::\s*|\s+(?:(?:is|stays?|remains?|holds?|kept|held)\s+)?)"
    r"(?:(?:completely|perfectly)\s+)?(?:still(?!\s+\w+ing\b)|fixed|static|locked(?:[- ]off)?)\b|"
    r"\b(?:static|fixed|locked[- ]off)\s+(?:camera|shot|frame)\b", re.I)
_NO_CAMERA_MOTION = re.compile(
    r"\bcamera\s+(?:never moves?|does not move|doesn['’]?t move)\b|"
    r"\b(?:do not|don['’]?t|never)\s+move\s+(?:the\s+)?camera\b|"
    r"\bno camera (?:movement|motion)\b", re.I)
_NEGATED_CAMERA_PREFIX = re.compile(
    r"\b(?:not|no|never|avoid|without|don['’]?t|do not|rather than|instead of)\s+"
    r"(?:(?:a|an|the|any|be|being|use|using|keep|keeping|make|making|"
    r"leave|leaving|hold|holding)\s+){0,4}$", re.I)
_LATER_CAMERA_MOVE = re.compile(
    r"\bthen\s+(?:(?:it|the|camera|we|will|slowly|gently|smoothly)\s+){0,4}"
    r"(?:pan\w*|track\w*|doll\w*|orbit\w*|push\w*|pull\w*|swing\w*|zoom\w*)\b|"
    r"\b(?:pan|track|dolly|orbit|move)\s+(?:the\s+)?camera\b", re.I)


def _camera_matches(pattern, text):
    # Negation before a camera phrase is different from "don't move", whose
    # negation is inside the positive no-motion request itself.
    return [m for m in pattern.finditer(text)
            if not _NEGATED_CAMERA_PREFIX.search(text[max(0, m.start() - 100):m.start()])]


def requests_static_camera(hint):
    """Enforce only an explicit full lock; ambiguous or changing direction stays
    with the writer. No-zoom/no-pan alone does not fix camera position."""
    text = str(hint or "")
    fixed = _camera_matches(_FIXED_CAMERA, text) + _camera_matches(_NO_CAMERA_MOTION, text)
    if not fixed:
        return False
    if _camera_matches(_CAMERA_MOVES, text) or _camera_matches(_LATER_CAMERA_MOVE, text):
        return False
    # A lock limited to a phase or numbered shot cannot become a whole-take pin.
    for match in fixed:
        clause = re.split(r"[.!?;\n]", text[:match.start()])[-1] + re.split(r"[.!?;\n]", text[match.start():])[0]
        if re.search(r"\b(?:initially|at first|until|before|after|shot\s*\d|"
                     r"(?:first|last|opening|closing)\s+(?:shot|\w+\s+seconds?)|"
                     r"for\s+(?:\d+|one|two|three|four|five)\s+seconds?)\b", clause, re.I):
            continue
        return True
    return False


def h3_brief_issues(brief, seconds, shots=1, cut_times=None, camera_locked=False):
    """Only objective writer failures; never guess how many actions prose contains."""
    limit = int(seconds or 5) * (max(1, int(shots or 1)) if cut_times else 1)
    issues = []
    if camera_locked and _CAMERA_MOVES.search(brief):
        issues.append("The requested camera must stay still, but the brief moves it.")
    for match in _RANGE.finditer(brief):
        start, end = float(match['start']), float(match['end'])
        if end > limit or start >= end:
            issues.append(f"The interval {match[0]} does not fit the {limit}-second take.")
    for match in _AT_TIME.finditer(brief):
        at = int(match[1] or 0) * 3600 + int(match[2]) * 60 + float(match[3])
        if at >= limit:
            issues.append(f"The cut at {match[0]} is outside the {limit}-second take.")
    for sentence in re.split(r"[.!?\n]", brief):
        sentence = re.sub(r"\b(?:no|never|without|not)\s+(?:\w+\s+){0,2}"
                          r"(?:panning|zooming|tracking|doll\w*)\b"
                          r"(?:\s*(?:,|or|and)\s*(?:panning|zooming|tracking|doll\w*)\b)*",
                          "", sentence, flags=re.I)
        if (_camera_matches(_FIXED_CAMERA, sentence)
                and re.search(r"\b(?:tracking|panning|zooming|doll(?:y|ies|ying))\b", sentence, re.I)
                and not re.search(r"\b(?:then|after|until|before)\b", sentence, re.I)):
            issues.append("The camera is described as fixed and moving at the same time.")
    return list(dict.fromkeys(issues))
