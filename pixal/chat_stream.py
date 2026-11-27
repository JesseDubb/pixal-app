"""Collect a prompt-writing stream without publishing unfinished JSON to chat."""
import json


async def _events(lines):
    data = []
    async for line in lines:
        line = line.decode("utf-8").rstrip("\r\n")
        if not line:
            if data:
                yield "\n".join(data)
                data.clear()
        elif line.startswith("data:"):
            data.append(line[5:].lstrip(" "))
    if data:
        yield "\n".join(data)


async def collect_prompt_stream(lines, on_content):
    """OpenAI SSE -> the ordinary completion shape used by the render gate.

    Notify on actual answer text, not a role/heartbeat/reasoning delta. The
    handoff forbids tools, so retain any tool delta for its existing rejection
    instead of ever executing a partially received call.
    """
    parts, tool_calls = [], []
    finish, usage, complete = None, None, False
    async for event in _events(lines):
        if event.strip() == "[DONE]":
            break
        chunk = json.loads(event)
        if chunk.get("error"):
            return chunk
        if chunk.get("usage"):
            usage = chunk["usage"]
        for choice in chunk.get("choices") or []:
            if choice.get("index", 0) != 0:
                continue
            delta = choice.get("delta") or {}
            text = delta.get("content")
            if isinstance(text, str) and text:
                parts.append(text)
                on_content(text)
            tool_calls.extend(delta.get("tool_calls") or [])
            if choice.get("finish_reason") is not None:
                finish = choice["finish_reason"]
                complete = True
    if not complete:
        raise ValueError("The brain connection closed before the prompt finished. Nothing was queued.")
    message = {"role": "assistant", "content": "".join(parts)}
    if tool_calls:
        message["tool_calls"] = tool_calls
    result = {"choices": [{"index": 0, "message": message, "finish_reason": finish}]}
    if usage:
        result["usage"] = usage
    return result
