"""Generasi streaming di thread worker GPU, dengan berhenti lewat StoppingCriteria."""

import time
from dataclasses import dataclass

import torch
from transformers import StoppingCriteria, StoppingCriteriaList, TextStreamer

from app import config
from app.model_loader import Loaded, encode_chat, ngram_processors, use_variant
from app.rules import Settings
from app.worker import Job


class StopOnEvent(StoppingCriteria):
    """Dibaca di setiap langkah generasi: GPU berhenti dalam hitungan token setelah stop diminta."""

    def __init__(self, event):
        self.event = event

    def __call__(self, input_ids, scores, **kwargs):
        return torch.full((input_ids.shape[0],), self.event.is_set(), dtype=torch.bool, device=input_ids.device)


class SSEStreamer(TextStreamer):
    """Mengirim potongan teks ke job, digabung per SSE_FLUSH_S supaya event seminimal mungkin."""

    def __init__(self, tok, job: Job):
        super().__init__(tok, skip_prompt=True, skip_special_tokens=True)
        self.job = job
        self.parts: list[str] = []
        self._buf: list[str] = []
        self._last_flush = 0.0
        self.first_text_at: float | None = None

    def on_finalized_text(self, text: str, stream_end: bool = False):
        now = time.perf_counter()
        if text:
            if self.first_text_at is None:
                self.first_text_at = now
            self._buf.append(text)
            self.parts.append(text)
        if self._buf and (stream_end or now - self._last_flush >= config.SSE_FLUSH_S):
            self.job.emit("delta", {"t": "".join(self._buf)})
            self._buf.clear()
            self._last_flush = now


@dataclass
class GenResult:
    prompt_tokens: int
    output_ids: list[int]
    text: str
    started_at: float          # perf_counter saat generasi mulai (kunci GPU didapat)
    ttft_ms: int | None
    total_ms: int
    gpu_mem_peak_mb: int
    error: BaseException | None


def run_generation(loaded: Loaded, job: Job, s: Settings) -> GenResult:
    ids = encode_chat(loaded.tok, job.messages).to("cuda")
    streamer = SSEStreamer(loaded.tok, job)
    torch.cuda.reset_peak_memory_stats()
    job.emit("start", {"request_id": job.request_id, "model_variant": job.variant})
    t0 = time.perf_counter()
    output_ids: list[int] = []
    error = None
    try:
        with torch.inference_mode(), use_variant(loaded, job.variant) as m:
            out = m.generate(
                input_ids=ids, attention_mask=torch.ones_like(ids),
                do_sample=False, repetition_penalty=s.repetition_penalty, max_new_tokens=s.max_new_tokens,
                # Hibrida: tanpa konteks = bawaan (prompt+jawaban), dengan konteks = jawaban saja (konteks bisa dikutip).
                **({"logits_processor": ngram_processors(s.no_repeat_ngram_size, ids.shape[1])} if job.context
                   else {"no_repeat_ngram_size": s.no_repeat_ngram_size}),
                eos_token_id=config.EOS_IDS, pad_token_id=config.ENDOFTEXT_ID,
                streamer=streamer, stopping_criteria=StoppingCriteriaList([StopOnEvent(job.stop)]),
            )
        output_ids = out[0, ids.shape[1]:].tolist()
    except Exception as e:  # noqa: BLE001  (OOM dan lainnya: disimpan sebagai status error)
        error = e
        streamer.end()
        if isinstance(e, torch.cuda.OutOfMemoryError):
            torch.cuda.empty_cache()
    t1 = time.perf_counter()
    text = "".join(streamer.parts) if error else loaded.tok.decode(output_ids, skip_special_tokens=True)
    return GenResult(
        prompt_tokens=ids.shape[1], output_ids=output_ids, text=text, started_at=t0,
        ttft_ms=None if streamer.first_text_at is None else round((streamer.first_text_at - t0) * 1000),
        total_ms=round((t1 - t0) * 1000),
        gpu_mem_peak_mb=round(torch.cuda.max_memory_allocated() / 2**20),
        error=error,
    )
