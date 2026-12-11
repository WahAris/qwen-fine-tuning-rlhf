"""Aturan murni (tanpa GPU/jaringan): validasi pengaturan, biaya, status jawaban."""

from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    repetition_penalty: float
    no_repeat_ngram_size: int
    max_new_tokens: int
    budget_limit_usd: float
    gpu_price_per_sec: float
    cpu_price_per_core_sec: float
    mem_price_per_gib_sec: float


def _int(value) -> int:
    if isinstance(value, bool) or float(value) != int(float(value)):
        raise ValueError(f"bukan bilangan bulat: {value!r}")
    return int(float(value))


def validate_settings(row: dict) -> Settings:
    """Rentang sama dengan constraint di app_settings (dicek di backend juga, bukan hanya di DB)."""
    s = Settings(
        repetition_penalty=float(row["repetition_penalty"]),
        no_repeat_ngram_size=_int(row["no_repeat_ngram_size"]),
        max_new_tokens=_int(row["max_new_tokens"]),
        budget_limit_usd=float(row["budget_limit_usd"]),
        gpu_price_per_sec=float(row["gpu_price_per_sec"]),
        cpu_price_per_core_sec=float(row["cpu_price_per_core_sec"]),
        mem_price_per_gib_sec=float(row["mem_price_per_gib_sec"]),
    )
    if not 1.0 <= s.repetition_penalty <= 1.3:
        raise ValueError(f"repetition_penalty di luar 1,0 sampai 1,3: {s.repetition_penalty}")
    if not (s.no_repeat_ngram_size == 0 or 3 <= s.no_repeat_ngram_size <= 8):
        raise ValueError(f"no_repeat_ngram_size harus 0 atau 3 sampai 8: {s.no_repeat_ngram_size}")
    if not 64 <= s.max_new_tokens <= 2048:
        raise ValueError(f"max_new_tokens di luar 64 sampai 2048: {s.max_new_tokens}")
    if not 0 <= s.budget_limit_usd <= 30:
        raise ValueError(f"budget_limit_usd di luar 0 sampai 30: {s.budget_limit_usd}")
    if min(s.gpu_price_per_sec, s.cpu_price_per_core_sec, s.mem_price_per_gib_sec) < 0:
        raise ValueError("harga tidak boleh negatif")
    return s


def message_cost(total_ms: float, s: Settings) -> float:
    """Biaya aktif generasi: durasi GPU x harga GPU per detik."""
    return round(total_ms / 1000 * s.gpu_price_per_sec, 6)


def container_cost(alive_s: float, s: Settings, cpu_cores: float, memory_gib: float) -> float:
    """Biaya container hidup: GPU + CPU + RAM."""
    per_s = s.gpu_price_per_sec + cpu_cores * s.cpu_price_per_core_sec + memory_gib * s.mem_price_per_gib_sec
    return round(max(alive_s, 0) * per_s, 6)


def final_status(*, error: bool, stop_requested: bool, output_ids: list[int],
                 max_new_tokens: int, eos_ids: list[int]) -> str:
    ended_with_eos = bool(output_ids) and output_ids[-1] in eos_ids
    if error:
        return "error"
    if ended_with_eos:
        return "selesai"
    if len(output_ids) >= max_new_tokens:
        return "terpotong"
    # Berhenti tanpa eos dan sebelum batas: hanya mungkin karena dihentikan.
    return "dihentikan" if stop_requested else "selesai"
