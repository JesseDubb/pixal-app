"""Per-application event fan-out and replay state. No import-time resources."""
import asyncio
from collections import deque
from contextlib import contextmanager
from contextvars import ContextVar
from aiohttp import web

_current = ContextVar("pixal.event_publisher", default=None)


@contextmanager
def scope(consumer, owner):
    token = _current.set((consumer, owner))
    try:
        yield
    finally:
        _current.reset(token)


def current(consumer):
    value = _current.get()
    return value[1] if value is not None and value[0] is consumer else None


class EventPublisher:
    def __init__(self, *, clock):
        self.clock = clock
        self.subs = set()
        self.event_log = deque(maxlen=4000)
        self.event_seq = 0
        self.last_poll = 0.0
        self.shutting_down = asyncio.Event()
        # A chat can have a render and a newer brain turn running together.
        # Each owns its status; completing either must leave the other intact.
        self.chat_activity = {}

    def activity_snapshot(self, chat_id):
        activities = list(self.chat_activity.get(chat_id, {}).values())
        return {"activities": activities, "thinking": bool(activities),
                "thinking_note": activities[-1]["note"] if activities else None}

    def _record_activity(self, event):
        kind, chat_id = event.get("type"), event.get("chat_id")
        if chat_id is None or kind not in (
                "thinking", "job", "thinkingdone", "jobdone", "error", "review"):
            return
        job_id, cid = event.get("job_id"), event.get("cid")
        key = ("job", job_id) if job_id else ("turn", cid)
        activities = self.chat_activity.setdefault(chat_id, {})
        activities.pop(key, None)
        if kind in ("thinking", "job"):
            activities[key] = {"job_id": job_id, "cid": cid,
                               "note": event.get("note") if kind == "thinking" else "queued"}
        if not activities:
            self.chat_activity.pop(chat_id, None)

    def broadcast(self, *, after_record, **event):
        event["ts"] = self.clock()
        self.event_seq += 1
        event["seq"] = self.event_seq
        self.event_log.append(event)
        self._record_activity(event)
        # Hub's lane persistence runs after recording and before fan-out.
        after_record(event)
        dead = []
        for q in self.subs:
            try:
                q.put_nowait(event)
            except asyncio.QueueFull:
                dead.append(q)
        for q in dead:
            self.subs.discard(q)
            # Removing it from fan-out alone leaves the SSE handler sending
            # keepalives forever on an apparently healthy, permanently silent
            # connection. Discard the incomplete backlog and end that stream.
            while not q.empty():
                q.get_nowait()
            q.put_nowait(None)


EVENTS_KEY = web.AppKey("pixal.events", EventPublisher)
