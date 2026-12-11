"""Akses Supabase (service role) dan antrean penulis pesan yang tidak bergantung pada request."""

import logging
import queue
import threading
import time

import httpx

log = logging.getLogger(__name__)


class SupabaseRest:
    """Satu instance per thread (httpx.Client tidak dibagi antar-thread)."""

    def __init__(self, url: str, key: str, timeout: float = 10.0):
        headers = {"apikey": key}
        if key.startswith("eyJ"):   # kunci service_role lama berupa JWT; kunci sb_secret_ cukup di apikey
            headers["Authorization"] = f"Bearer {key}"
        self._c = httpx.Client(base_url=f"{url.rstrip('/')}/rest/v1", headers=headers, timeout=timeout)

    def rpc(self, fn: str, args: dict):
        r = self._c.post(f"/rpc/{fn}", json=args)
        r.raise_for_status()
        return r.json() if r.content else None

    def select_one(self, table: str) -> dict:
        r = self._c.get(f"/{table}", params={"select": "*", "limit": "1"})
        r.raise_for_status()
        rows = r.json()
        if not rows:
            raise LookupError(f"{table} kosong (seed.sql sudah dijalankan?)")
        return rows[0]

    def insert(self, table: str, row: dict) -> None:
        self._c.post(f"/{table}", json=row, headers={"Prefer": "return=minimal"}).raise_for_status()

    def update(self, table: str, id_: str, values: dict) -> None:
        self._c.patch(f"/{table}", params={"id": f"eq.{id_}"}, json=values,
                      headers={"Prefer": "return=minimal"}).raise_for_status()


class Writer:
    """Menulis giliran lewat rpc record_turn (idempoten per request_id), retry, lalu dead letter."""

    def __init__(self, rest: SupabaseRest, dead_letter, retries: int = 3, backoff_s: float = 1.0):
        self._rest, self._dead_letter = rest, dead_letter
        self._retries, self._backoff_s = retries, backoff_s
        self._q: queue.Queue[dict] = queue.Queue()
        threading.Thread(target=self._loop, name="db-writer", daemon=True).start()

    def submit(self, payload: dict) -> None:
        self._q.put(payload)

    def flush(self, timeout_s: float) -> bool:
        deadline = time.monotonic() + timeout_s
        while self._q.unfinished_tasks and time.monotonic() < deadline:
            time.sleep(0.1)
        return not self._q.unfinished_tasks

    def _loop(self) -> None:
        while True:
            payload = self._q.get()
            try:
                self._write(payload)
            finally:
                self._q.task_done()

    def _write(self, payload: dict) -> None:
        for attempt in range(self._retries):
            try:
                self._rest.rpc("record_turn", {"p": payload})
                return
            except Exception as e:  # noqa: BLE001
                log.warning("record_turn %s gagal (percobaan %d): %s", payload["request_id"], attempt + 1, e)
                time.sleep(self._backoff_s * 2**attempt)
        try:
            self._dead_letter(payload)
            log.error("record_turn %s disimpan ke dead letter", payload["request_id"])
        except Exception:  # noqa: BLE001
            log.exception("dead letter gagal; giliran %s hilang", payload["request_id"])
