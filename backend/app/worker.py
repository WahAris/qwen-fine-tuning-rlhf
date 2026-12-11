"""Antrean GPU: satu thread worker, satu generasi pada satu waktu. Tanpa torch, jadi bisa diuji lokal."""

import asyncio
import logging
import queue
import threading
import time
from dataclasses import dataclass, field
from datetime import datetime

log = logging.getLogger(__name__)


@dataclass(eq=False)
class Job:
    request_id: str
    user_id: str
    conversation_id: str
    variant: str
    prompt: str
    messages: list[dict]
    history_pairs: int
    history_tokens: int
    received_at: datetime
    loop: asyncio.AbstractEventLoop
    context: str = ""
    events: asyncio.Queue = field(default_factory=asyncio.Queue)
    stop: threading.Event = field(default_factory=threading.Event)
    queued_at: float = field(default_factory=time.perf_counter)

    def emit(self, kind: str, data: dict) -> None:
        """Aman dipanggil dari thread mana pun."""
        self.loop.call_soon_threadsafe(self.events.put_nowait, (kind, data))


class GpuWorker:
    def __init__(self, run_job, max_waiting: int):
        self._run_job = run_job            # memblokir sampai generasi benar-benar selesai
        self._max_waiting = max_waiting
        self._q: queue.Queue[Job] = queue.Queue()
        self._waiting: list[Job] = []
        self._running: Job | None = None
        self._lock = threading.Lock()
        threading.Thread(target=self._loop, name="gpu-worker", daemon=True).start()

    def submit(self, job: Job) -> bool:
        with self._lock:
            if len(self._waiting) >= self._max_waiting:
                return False
            ahead = len(self._waiting) + (self._running is not None)
            self._waiting.append(job)
        if ahead:
            job.emit("queued", {"position": ahead})
        self._q.put(job)
        return True

    def stop(self, request_id: str, user_id: str) -> bool:
        with self._lock:
            jobs = self._waiting + ([self._running] if self._running else [])
        for j in jobs:
            if j.request_id == request_id and j.user_id == user_id:
                j.stop.set()
                return True
        return False

    def _loop(self) -> None:
        while True:
            job = self._q.get()
            with self._lock:
                self._waiting.remove(job)
                self._running = job
                waiting = list(self._waiting)
            for pos, j in enumerate(waiting, 1):
                j.emit("queued", {"position": pos})
            try:
                if job.stop.is_set():
                    log.info("request %s dibatalkan saat menunggu antrean", job.request_id)
                else:
                    self._run_job(job)
            except Exception:  # noqa: BLE001  (run_job sendiri yang mengirim event error)
                log.exception("run_job gagal untuk %s", job.request_id)
            finally:
                with self._lock:
                    self._running = None
