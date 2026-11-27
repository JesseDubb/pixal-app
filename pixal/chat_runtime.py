"""Owned chat tasks and per-conversation sequencing, without application I/O."""
import asyncio
import logging
from weakref import WeakValueDictionary

log = logging.getLogger(__name__)


class ChatTurns:
    def __init__(self):
        self.tasks = {}
        self._locks = WeakValueDictionary()

    def lock(self, chat_id):
        lock = self._locks.get(chat_id)
        if lock is None:
            lock = asyncio.Lock()
            self._locks[chat_id] = lock
        return lock

    def start(self, chat_id, cid, coroutine, *, on_cancel):
        task = asyncio.create_task(coroutine, name=f"pixal:chat:{chat_id}:{cid}")
        self.tasks[task] = chat_id

        def finished(done):
            self.tasks.pop(done, None)
            if done.cancelled():
                on_cancel()  # also covers cancellation before the coroutine starts
            elif (error := done.exception()) is not None:
                log.error("Chat turn failed", exc_info=(type(error), error, error.__traceback__))

        task.add_done_callback(finished)
        return task

    @property
    def busy(self):
        return any(not task.done() for task in self.tasks)

    def cancel(self, chat_id=None):
        selected = [task for task, owner in self.tasks.items()
                    if (chat_id is None or owner == chat_id)
                    and not task.done() and not task.cancelling()]
        for task in selected:
            task.cancel()
        return len(selected)

    async def close(self):
        tasks = list(self.tasks)
        self.cancel()
        if tasks:
            _, pending = await asyncio.wait(tasks, timeout=5)
            if pending:
                log.warning("%s chat turns are still stopping", len(pending))
