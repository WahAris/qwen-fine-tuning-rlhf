"""Status container A100: model, cache pengaturan dan anggaran, sesi container, worker, penulis."""

import json
import logging
import threading
import time
import uuid
from datetime import datetime, timezone

import torch
from transformers import AutoTokenizer

from app import config
from app.auth import Verifier
from app.generation import run_generation
from app.model_loader import Loaded
from app.persistence import SupabaseRest, Writer
from app.ratelimit import SlidingWindowLimiter
from app.rules import container_cost, final_status, message_cost, validate_settings
from app.worker import GpuWorker, Job

log = logging.getLogger(__name__)

ERRORS = {
    "oom": "Memori GPU habis. Coba prompt yang lebih pendek.",
    "internal": "Terjadi kesalahan pada model. Coba lagi.",
}


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat()


class Runtime:
    def __init__(self, loaded: Loaded, *, supabase_url: str, supabase_key: str, admin_emails: set[str],
                 started_at: datetime, started_mono: float, load_ms: int, dead_letter):
        self.loaded = loaded
        self.variants = loaded.variants
        self.load_ms = load_ms
        self.started_at, self._started_mono = started_at, started_mono
        self.gpu_type = torch.cuda.get_device_name(0)
        self.memory_gib = config.MEMORY_MIB / 1024
        self._rest = SupabaseRest(supabase_url, supabase_key)            # thread heartbeat
        self.verifier = Verifier(supabase_url, admin_emails)
        self.limiter = SlidingWindowLimiter(config.RATE_LIMIT_PER_MIN)
        self._count_tok = AutoTokenizer.from_pretrained(config.BASE_DIR)  # terpisah dari tokenizer generasi

        self.settings = validate_settings(self._rest.select_one("app_settings"))
        self.session_id = str(uuid.uuid4())
        self._rest.insert("container_sessions", {
            "id": self.session_id, "gpu_type": self.gpu_type, "cpu_cores": config.CPU_CORES,
            "memory_gib": self.memory_gib, "started_at": _iso(started_at), "load_ms": load_ms,
            "snapshot_restored": False, "last_heartbeat_at": _iso(datetime.now(timezone.utc)),
        })
        self._db_used = 0.0
        self._my_written_cost = 0.0
        self._tick()
        self._check_admin_emails(admin_emails)
        try:
            self.verifier.jwk_client.get_signing_keys()   # isi cache JWKS sebelum request pertama
        except Exception as e:  # noqa: BLE001
            log.warning("JWKS belum bisa diambil: %s", e)

        self.writer = Writer(SupabaseRest(supabase_url, supabase_key), dead_letter)
        self.worker = GpuWorker(self.run_job, config.QUEUE_MAX_WAITING)
        self._stopping = threading.Event()
        threading.Thread(target=self._heartbeat_loop, name="heartbeat", daemon=True).start()
        log.info("Runtime siap: sesi %s, GPU %s, muat %d ms", self.session_id, self.gpu_type, load_ms)

    # ---------- biaya dan anggaran ----------
    def alive_s(self) -> float:
        return time.monotonic() - self._started_mono

    def container_cost_now(self) -> float:
        return container_cost(self.alive_s(), self.settings, config.CPU_CORES, self.memory_gib)

    def budget_used(self) -> float:
        """Biaya bulan berjalan dari DB (termasuk heartbeat terakhir container ini) + biaya sejak itu."""
        return self._db_used - self._my_written_cost + self.container_cost_now()

    def count_tokens(self, text: str) -> int:
        return len(self._count_tok(text, add_special_tokens=False)["input_ids"])

    # ---------- background ----------
    def _tick(self) -> None:
        """Heartbeat lalu baca pengaturan dan anggaran (urutan penting: anggaran memuat heartbeat ini)."""
        cost = self.container_cost_now()
        self._rest.update("container_sessions", self.session_id, {
            "last_heartbeat_at": _iso(datetime.now(timezone.utc)), "est_cost_usd": cost})
        try:
            self.settings = validate_settings(self._rest.select_one("app_settings"))
        except ValueError as e:
            log.error("app_settings tidak valid, memakai nilai sebelumnya: %s", e)
        used = float(self._rest.select_one("v_budget_status")["used_usd"])
        self._db_used, self._my_written_cost = used, cost

    def _heartbeat_loop(self) -> None:
        while not self._stopping.wait(config.HEARTBEAT_S):
            try:
                self._tick()
            except Exception as e:  # noqa: BLE001
                log.warning("heartbeat gagal: %s", e)

    def _check_admin_emails(self, admin_emails: set[str]) -> None:
        try:
            in_db = {e.lower() for e in (self._rest.rpc("admin_emails_list", {}) or [])}
        except Exception as e:  # noqa: BLE001
            log.warning("admin_emails_list tidak bisa dibaca (migration 0005 sudah dijalankan?): %s", e)
            return
        mine = {e.strip().lower() for e in admin_emails if e.strip()}
        if in_db != mine:
            log.warning("ADMIN_EMAILS di Modal Secret berbeda dengan private.admin_emails: "
                        "hanya di Secret=%s, hanya di DB=%s", sorted(mine - in_db), sorted(in_db - mine))

    def shutdown(self) -> None:
        self._stopping.set()
        if not self.writer.flush(timeout_s=10):
            log.error("antrean penulis belum kosong saat container berhenti")
        try:
            self._rest.update("container_sessions", self.session_id, {
                "ended_at": _iso(datetime.now(timezone.utc)), "est_cost_usd": self.container_cost_now()})
        except Exception as e:  # noqa: BLE001
            log.warning("gagal mengisi ended_at: %s", e)

    # ---------- satu generasi (dipanggil thread worker) ----------
    def run_job(self, job: Job) -> None:
        s = self.settings   # pengaturan dibekukan saat generasi mulai
        res = run_generation(self.loaded, job, s)
        queue_ms = round((res.started_at - job.queued_at) * 1000)
        status = final_status(error=res.error is not None, stop_requested=job.stop.is_set(),
                              output_ids=res.output_ids, max_new_tokens=s.max_new_tokens, eos_ids=config.EOS_IDS)
        n_out = len(res.output_ids)
        metrics = {
            "prompt_tokens": res.prompt_tokens, "completion_tokens": n_out, "queue_ms": queue_ms,
            "ttft_ms": res.ttft_ms, "total_ms": res.total_ms,
            "tokens_per_sec": round(n_out / (res.total_ms / 1000), 2) if res.total_ms else 0.0,
            "gpu_type": self.gpu_type, "gpu_mem_peak_mb": res.gpu_mem_peak_mb,
            "est_cost_usd": message_cost(res.total_ms, s),
        }
        gen_config = {
            "do_sample": False, "repetition_penalty": s.repetition_penalty,
            "no_repeat_ngram_size": s.no_repeat_ngram_size,
            "no_repeat_ngram_scope": "jawaban" if job.context else "prompt+jawaban",
            "max_new_tokens": s.max_new_tokens,
            "enable_thinking": False, "base_revision": self.loaded.revision, "variant": job.variant,
            "rlhf_format": self.loaded.rlhf_format, "history_pairs_used": job.history_pairs,
            "history_tokens": job.history_tokens, "context": bool(job.context),
            **({"context_chars": len(job.context), "context_template": config.CONTEXT_TEMPLATE_VERSION} if job.context else {}),
        }
        error_code = None
        if res.error is not None:
            error_code = "oom" if isinstance(res.error, torch.cuda.OutOfMemoryError) else "internal"
            log.error("generasi %s gagal: %r", job.request_id, res.error)
            job.emit("error", {"code": error_code, "message": ERRORS[error_code]})
        else:
            job.emit("done", {"status": status, "metrics": metrics, "gen_config": gen_config})

        self.writer.submit({
            "request_id": job.request_id, "conversation_id": job.conversation_id, "user_id": job.user_id,
            "prompt": job.prompt, "context": job.context or None, "model_variant": job.variant,
            "started_at": _iso(job.received_at),
            "assistant": {**metrics, "content": res.text, "gen_config": gen_config, "status": status,
                          "error_code": error_code, "container_session_id": self.session_id,
                          "finished_at": _iso(datetime.now(timezone.utc))},
        })
        # Log ringkas tanpa isi percakapan.
        log.info(json.dumps({"request_id": job.request_id, "variant": job.variant, "status": status,
                             **{k: metrics[k] for k in ("queue_ms", "ttft_ms", "total_ms", "prompt_tokens",
                                                        "completion_tokens", "gpu_mem_peak_mb")}}))
