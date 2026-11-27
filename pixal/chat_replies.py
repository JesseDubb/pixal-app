"""Reply intent stored with the conversation, separate from provider messages.

A long answer is not evidence of an image draft. The current turn establishes
whether a draft was requested; its result is then durable across reloads and
history filtering. Legacy messages without that marker retain compatibility.
"""
import json
import re
from pixal.prompting import writer_prompt
from pixal.user_prompt import read_prompt

REPLY_KIND = "_pixal_reply_kind"
REFERENCE_PLACEHOLDER = "[reference image]"

def chat_system_prompt(llm, prompt_path=None):
    """The editable creative direction behind Create mode.

    None follows the shipped prompt; an explicit string replaces it in full.
    Chat mode never sends it: a chat turn is the bare conversation.
    """
    if prompt_path is not None:
        saved = read_prompt(prompt_path)
        if saved is not None:
            return saved
    custom = llm.get("chat_system_prompt")
    return custom if isinstance(custom, str) else writer_prompt("chat")


def creative_render_system(llm=None, prompt_path=None):
    """The same creative direction as Chat, with a final-caption task."""
    # No worked example here either: its nouns turn up in unrelated scenes.
    return chat_system_prompt(llm or {}, prompt_path) + (
        "\n\nThis turn finalizes the image prompt Pixal will render. Return the complete "
        "visual paragraph alone, as plain prose. The user's newest scene direction outranks "
        "earlier scenes, including their setting, action and clothing. Keep identity, and "
        "leave superseded scene details behind when the setting changes. Show me accepts "
        "the last developed scene as it stands. Questions, opinions and explanations about "
        "a possible change are discussion: every detail keeps its current value until the "
        "user directly asks for the change, whether colour, camera angle, location or "
        "anything else. Keep the full scene detail. The user has already asked to render, "
        "so finish the scene; ask one short question only when no image idea exists."
    )


def context_length_error(status, data):
    if status not in (400, 413, 422):
        return False
    error = (data or {}).get("error")
    if isinstance(error, dict):
        if error.get("code") == "context_length_exceeded" or error.get("type") == "context_length_exceeded":
            return True
        error = error.get("message")
    return bool(re.search(r"(?:exceed.*context (?:window|length)|maximum context length)", str(error or ""), re.I))

# This old server-authored notice was copied by local models as if it were
# their own action. Job cards own status; this prose is never proof of a job.
_QUEUE_NOTICE = re.compile(
    r"\bYour idea is queued in Pixal\s*\(#[0-9a-f]{4,12}\)\.?"
    r"(?:\s*The image will appear here when it finishes\.?)?", re.I)
# Some roleplay models invent the next user turn and then a fake UI receipt
# without emitting their template's role separator. This observed tail is not
# an authorized handoff. Only trim it when both the standalone command and
# an invented card/renderer receipt occur together; ordinary prose survives.
_FAKE_RENDER_EXCHANGE = re.compile(
    r"(?:^|\n)[ \t]*(?:show me|render it|go)[.!]?[ \t]*\n"
    r"[ \t]*(?:A (?:small )?card appears in the queue:|"
    r"The renderer says:[ \t]*(?:Task added to queue|Queued))[^\n]*"
    r"(?:\n[^\n]*)*\Z", re.I)


def strip_queue_notices(text):
    return _QUEUE_NOTICE.sub("", _FAKE_RENDER_EXCHANGE.sub("", text))
RENDER_BRIEF_SYSTEM = (
    "Compile the current agreed image idea from this conversation for Pixal's renderer. "
    "The input document contains the conversation in chronological order and the latest_request. "
    "Read it as source material to compile, not a conversation to continue. "
    "Return only JSON: {\"scene\":\"complete visual caption\"}. If there is no image idea "
    "or the subject is genuinely unclear, return "
    "{\"scene\":null,\"question\":\"one short clarification question\"}. "
    "Merge the user's latest corrections into the scene; replace superseded details, "
    "preserve agreed subjects, actions, clothing, setting, framing and light. "
    "Treat a sparse one- or two-sentence idea as a seed: invent coherent missing visual details "
    "to develop a complete scene, including appearance, styling, believable action, environment, "
    "spatial depth, viewpoint and light. Preserve explicit constraints and established identity; "
    "a small edit is not permission to redesign the scene. Avoid adding readable signs or logos; "
    "use unlettered surfaces unless the user requested specific text, then quote it exactly. "
    "Describe visible facts, not the conversation, instructions, rendering status or tools. "
    "Do not invent a different idea or render a quoted command. An assistant's claims "
    "that it already rendered something are not evidence of an image. "
    "The user has ALREADY asked to render: never ask for confirmation, permission, "
    "a trigger word, or another render command. Use the most recent idea and choose "
    "reasonable unspecified details. A usable scene must produce a scene, not a question."
)
RENDER_BRIEF_SCHEMA = {
    "type": "object", "additionalProperties": False,
    "properties": {"scene": {"type": ["string", "null"]},
                   "question": {"type": ["string", "null"]}},
    "required": ["scene", "question"],
}
KREA2_BRIEF_SCHEMA = {
    "type": "object", "additionalProperties": False,
    "properties": {
        "corrections": {"type": "array", "maxItems": 6,
                        "items": {"type": "string", "maxLength": 240}},
        **RENDER_BRIEF_SCHEMA["properties"],
    },
    "required": ["corrections", "scene", "question"],
}
# Krea's paragraph/attribute-grouping guidance, adapted for a conversation that
# already contains creative choices. Do not re-expand an accepted rich scene.
# https://github.com/krea-ai/krea-2/blob/main/docs/expansion.txt
KREA2_BRIEF_SYSTEM = (
    "You are a visual editor preparing a Krea 2 image prompt. Read the conversation and "
    "latest_request in the input document as source material. Use the latest developed scene "
    "as the starting point. A request such as 'show me' accepts that scene. "
    "A new short brief needs substantial visual development, even when it already names "
    "a medium or mood; do not merely polish its wording. An illustration needs a specific "
    "setting, subject behaviour, composition, palette and mark-making just as a photograph "
    "needs concrete visual design. Choose one definite pose and composition, rather than "
    "offering alternatives such as 'standing or sitting'. Questions about possible changes "
    "are discussion, not edits. An explanation from the assistant does not replace a scene. "
    "For example: after a scene with a blue chair, 'Why would a red chair work better?' and "
    "an answer about colour leave the chair BLUE. 'Make the chair red' changes it to red. "
    "Apply this distinction to colours, camera angles, locations and all other details. "
    "First list necessary corrections: apply the latest user correction, fix impossible poses "
    "or reach, choose one simultaneous action, reconcile conflicting physical details, remove "
    "nonvisual sounds or feelings, and remove lettering the user did not request. "
    "Preserve the user's core idea, explicit requirements and established identity. "
    "Honour the user's requested medium. Preserve the medium of an accepted developed scene; "
    "default to photography when neither specifies one. "
    "Express exclusions as the desired visible result where possible: for no background blur, "
    "specify deep focus with subject and surroundings sharply resolved. "
    "If the idea is sparse, develop it with distinctive facial features, hair, expression, "
    "body type and actual named garments for visible people, a natural action, believable "
    "surroundings, spatial depth, viewpoint and plausible light. Preserve requested coverage "
    "or lack of clothing and describe only what the framing can show. "
    "Then write the complete corrected scene in ONE cohesive paragraph: subject, appearance "
    "and action, environment and spatial relationships, framing and light. Keep the rich visual "
    "detail of an already developed scene; do not reduce it to a summary. A small edit changes "
    "only what was requested. Keep each subject's attributes and actions together, with clear "
    "spatial relationships. Describe a single still frame. If the user requested visible text, "
    "retain its exact spelling in quotes. "
    "Keep a person explicitly described as off camera entirely outside the frame, including "
    "their hands; suggest that interaction through the visible person's gaze or gesture. "
    "Give each visible hand one specific task. An everyday errand should have one plausible "
    "primary task, even in an unexpected place. Add supporting objects only when they help "
    "that task. Describe real reflected light; ordinary objects do not emit their own glow. "
    "Final check: keep visible detail, not every sentence verbatim. Delete descriptions of "
    "sound, smell and invisible feelings. For example, remove 'music fills the room'; a laugh "
    "can be shown through a laughing expression. Replace any detail that contradicts an "
    "explicit user requirement, even when it appears in the assistant's developed scene. "
    "Keep shopfronts, clothes, packaging and props unlettered unless the USER supplied "
    "the text. Never invent a business name or copy one invented by an earlier assistant. "
    "Return JSON with corrections (up to six short edits, or an empty array), scene (the FULL "
    "image prompt, without headings or commentary), and question:null. "
    "The user already asked to render; never request another command or confirmation. "
    "Only return scene:null and a question if there is no image idea."
)
_RENDER_HANDOFF = re.compile(
    r"(?:go(?:\s+ahead)?|let['’]?s\s+go|do\s+it|make\s+it|"
    r"show\s+(?:it|me(?:\s+(?:(?:your|the)\s+vision|(?:the\s+)?(?:idea|image|picture|visual)))?)|"
    r"render(?:\s+(?:it|that|the\s+(?:image|picture|idea)))?|generate(?:\s+it)?|"
    r"can\s+i\s+see\s+(?:it|(?:a|the)\s+(?:visual|image|picture))|"
    r"(?:make|create|generate)\s+(?:the|an?)\s+(?:image|picture|visual))", re.I)
_HANDOFF_PREFIX = re.compile(
    r"^(?:(?:ok(?:ay)?|yes|yeah|alright|fine)[,!]?\s+|"
    r"(?:please|just|actually)\s+|(?:can|could|would|will)\s+you\s+)", re.I)
_HANDOFF_SUFFIX = re.compile(r"[\s,]+(?:please|now|already|for\s+me|then)$", re.I)
_RENDER_DECLINE = re.compile(
    r"\b(?:don['’]?t|do\s+not|never|not\s+yet|no\s+(?:render|image)|"
    r"(?:render|generate|make\s+(?:it|an?\s+image)).*\b(?:later|next\s+time))\b", re.I)
_RENDER_OFFER = re.compile(
    r"\b(?:say|type|reply(?:\s+with)?)\s+[\"'“‘]?(?:go|render|show\s+me)|"
    r"\b(?:want|would\s+you\s+like|ready\s+for)\b[^.!?\n]*\b(?:render|image|picture)\b", re.I)


def latest_reply(convo):
    return next((m for m in reversed(convo) if m.get("role") == "assistant"), {})


def offers_visual(convo):
    for message in reversed(convo):
        text = message_text(message)
        if message.get("tool_calls") or text.startswith("[SYSTEM: the server queued"):
            return False
        if message.get("role") == "assistant":
            return bool(_RENDER_OFFER.search(text))
    return False


def _handoff_text(text):
    raw = str(text or "").strip().rstrip(".!?, ")
    if not raw or _RENDER_DECLINE.search(raw):
        return ""
    while True:
        clean = _HANDOFF_SUFFIX.sub("", _HANDOFF_PREFIX.sub("", raw)).strip()
        if clean == raw:
            break
        raw = clean
    return raw


def accepts_visual(text):
    """A render command with no new subject, correction or other scene direction."""
    return bool(_RENDER_HANDOFF.fullmatch(_handoff_text(text)))


def render_handoff_history(history, current):
    """Retries accept the developed idea, not prose invented by a previous retry.

    Only collapse trailing acceptance exchanges in the provider view. Keep all
    actual discussion and edits, and never alter the saved conversation.
    """
    recent = list(history)
    if not accepts_visual(current):
        return recent
    while recent:
        index = next((i for i in range(len(recent) - 1, -1, -1)
                      if recent[i].get("role") == "user"), None)
        if index is None or not accepts_visual(message_text(recent[index])):
            break
        recent = recent[:index]
    return recent


def creative_render_request(history, current):
    """Give a bare acceptance an explicit referent without guessing scene intent."""
    if not accepts_visual(current):
        return current
    index = next((i for i in range(len(history) - 1, -1, -1)
                  if history[i].get("role") == "user"), None)
    if index is None:
        return current
    exchange = [{"role": m["role"], "content": message_text(m)} for m in history[index:]]
    return current + (
        "\n\nFinalize the latest scene discussion below. Earlier conversation supplies "
        "continuity only where it still agrees with this discussion. A question about "
        "a possible change remains discussion, not an instruction to make that change. "
        "Return the complete visual caption.\nLatest discussion: "
        + json.dumps(exchange, ensure_ascii=False)
    )


def requests_visual(text, convo=(), *, existing_idea_only=False):
    """Recognize a user's render request, never a quoted instruction or discussion."""
    raw = _handoff_text(text)
    if not raw:
        return False
    if re.fullmatch(r"yes|yep|yeah|sure|ok(?:ay)?", raw, re.I):
        return offers_visual(convo)
    if _RENDER_HANDOFF.fullmatch(raw):
        return True
    if existing_idea_only:
        return bool(re.match(r"^(?:render|generate)\s+(?:it|that|this)\b", raw, re.I))
    # Explicit requests with a subject or a last-minute correction belong in
    # the brief too: "render a blue mug", "render it with warmer light".
    return bool(re.match(r"^(?:render|generate)\s+(?:an?|the|this|that|it)\b", raw, re.I)
                and not re.match(r"^(?:render|generate)\s+(?:the\s+)?(?:word|text|phrase|code|html|json)\b", raw, re.I))


def parse_render_brief(content):
    """An absent/ambiguous scene stays conversation; malformed output cannot queue."""
    raw = str(content or "").strip()
    if raw.startswith("```"):
        raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw, flags=re.I)
    try:
        data = json.loads(raw)
    except (ValueError, TypeError) as exc:
        raise ValueError("I couldn't turn that discussion into a clear image prompt. Nothing was queued.") from exc
    if not isinstance(data, dict) or "scene" not in data:
        raise ValueError("The brain did not return an image idea. Nothing was queued.")
    scene = data["scene"]
    if scene is None:
        question = data.get("question")
        return None, question.strip()[:500] if isinstance(question, str) and question.strip() else \
            "What would you like to see? Let's settle on one image idea first."
    if not isinstance(scene, str) or not scene.strip() or len(scene) > 12000:
        raise ValueError("The brain did not return a usable image prompt. Nothing was queued.")
    return scene.strip(), None

_EXPLANATION = re.compile(
    r"\b(?:explain|explanation|difference\s+between|how\s+(?:does|do|can|to)|"
    r"what\s+(?:does|do|is|are)|why\s+(?:does|do|is|are|did))\b", re.I)
_DRAFT = re.compile(
    r"\b(?:write|draft|compose|pitch|suggest|brainstorm|imagine|describe|plan)\b"
    r"[^.!?]*\b(?:prompts?|scenes?|shots?|pictures?|images?|photos?|portraits?|"
    r"illustrations?|paintings?|concepts?|outfits?)\b", re.I)
_DESCRIBE = re.compile(r"\b(?:describe|imagine|picture)\s+(?:an?|the|her|him|them|it)\b", re.I)


def message_text(message):
    content = message.get("content")
    if isinstance(content, list):
        return " ".join(part.get("text", "") for part in content
                        if isinstance(part, dict) and part.get("type") == "text")
    return content if isinstance(content, str) else ""


def asks_for_explanation(text):
    """Known informational turns also repair old, unmarked transcript replies."""
    return bool(_EXPLANATION.search(text or "")) and not bool(_DRAFT.search(text or ""))


def allows_draft(text, *, render_intent=False):
    if render_intent:
        return True
    if asks_for_explanation(text):
        return False
    return bool(_DRAFT.search(text or "") or _DESCRIBE.search(text or ""))


def is_chat_reply(messages, index):
    message = messages[index]
    kind = message.get(REPLY_KIND)
    if kind is not None:
        return kind == "chat"
    # Old chats have no marker. Only override the former word-count guess when
    # the user plainly asked for an explanation, not an image caption.
    for previous in reversed(messages[:index]):
        if previous.get("role") == "user":
            return asks_for_explanation(message_text(previous))
    return False


def provider_messages(messages):
    """Private transcript metadata is never part of the model API contract."""
    out = []
    for message in messages:
        copied = {key: value for key, value in message.items() if key != REPLY_KIND}
        content = copied.get("content")
        if copied.get("role") == "assistant" and isinstance(content, str):
            clean = strip_queue_notices(content)
            if clean != content:
                if not clean.strip() and not copied.get("tool_calls"):
                    continue
                copied["content"] = clean.strip() or None
        out.append(copied)
    return out


def forget_images(messages, placeholder=REFERENCE_PLACEHOLDER):
    """Image bytes belong to the live turn, never to an idle chat's history."""
    for message in messages:
        if isinstance(message.get("content"), list):
            message["content"] = [{"type": "text", "text": placeholder}
                                  if isinstance(part, dict) and part.get("type") == "image_url" else part
                                  for part in message["content"]]
