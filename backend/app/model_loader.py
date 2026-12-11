"""Memuat model dasar, adapter SFT, dan slot RLHF, beserta pemeriksaan startup yang gagal keras."""

import importlib.util
import logging
import warnings
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path

import torch
from peft import PeftModel
from transformers import AutoTokenizer, LogitsProcessor, LogitsProcessorList, Qwen3_5ForCausalLM

from app import config
from app.ngram import GeneratedNgramBan

log = logging.getLogger(__name__)

# Dicetak transformers bila kernel fla/causal-conv1d tidak dipakai (hub_kernels.py).
FALLBACK_MARK = "falling back to its reference PyTorch implementation"


class LoadError(RuntimeError):
    pass


class VariantUnavailable(LookupError):
    pass


@dataclass
class Loaded:
    tok: object
    model: PeftModel
    rlhf_format: str
    rlhf_full: object | None
    revision: str
    variants: tuple[str, ...]


@contextmanager
def capture_warnings():
    """Kumpulkan warnings.warn dan log WARNING dari transformers/peft selama blok berjalan."""
    found: list[str] = []

    class _Handler(logging.Handler):
        def emit(self, record):
            found.append(record.getMessage())

    handler = _Handler(level=logging.WARNING)
    loggers = [logging.getLogger(name) for name in ("transformers", "peft")]
    for lg in loggers:
        lg.addHandler(handler)
    try:
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            yield found
        found.extend(str(w.message) for w in caught)
    finally:
        for lg in loggers:
            lg.removeHandler(handler)


def check_revision() -> str:
    rev_file = Path(config.BASE_DIR) / "REVISION"
    if not rev_file.exists():
        raise LoadError(f"{rev_file} tidak ada; jalankan scripts/download_base_to_volume.py")
    rev = rev_file.read_text().strip()
    if rev != config.BASE_REVISION:
        raise LoadError(f"Revisi model dasar {rev} != {config.BASE_REVISION}")
    return rev


def check_tokenizers(base_tok, sft_tok) -> None:
    if base_tok.get_vocab() != sft_tok.get_vocab():
        raise LoadError("Vocab tokenizer sft_adapter berbeda dari model dasar")
    if base_tok.chat_template != sft_tok.chat_template:
        raise LoadError("Chat template sft_adapter berbeda dari model dasar")
    for token, expected in (("<|im_end|>", config.IM_END_ID), ("<|endoftext|>", config.ENDOFTEXT_ID)):
        if base_tok.convert_tokens_to_ids(token) != expected:
            raise LoadError(f"ID {token} bukan {expected}")


# Pemberitahuan API lama antar-library (mis. peft memanggil is_gradient_checkpointing milik transformers),
# bukan masalah bobot. Tetap dicatat di log; peringatan lain menggagalkan startup.
DEPRECATION_MARK = "is deprecated and will be removed"


def _load_adapter_strict(load) -> None:
    with capture_warnings() as found:
        load()
    problems = [msg for msg in found if DEPRECATION_MARK not in msg]
    for msg in found:
        if msg not in problems:
            log.info("Diabaikan (deprecation): %s", msg)
    if problems:
        raise LoadError("Adapter termuat dengan peringatan: " + " | ".join(problems))


def load_all(rlhf_format: str = config.RLHF_FORMAT) -> Loaded:
    revision = check_revision()
    tok = AutoTokenizer.from_pretrained(config.BASE_DIR)
    check_tokenizers(tok, AutoTokenizer.from_pretrained(config.SFT_DIR))

    base = Qwen3_5ForCausalLM.from_pretrained(config.BASE_DIR, dtype=torch.bfloat16, device_map="cuda")
    holder: dict = {}
    _load_adapter_strict(lambda: holder.update(m=PeftModel.from_pretrained(base, config.SFT_DIR, adapter_name="sft")))
    model = holder["m"].eval()

    rlhf_full = None
    rlhf_dir = Path(config.RLHF_DIR)
    if rlhf_format in ("a1", "a2"):
        if not (rlhf_dir / "adapter_config.json").exists():
            raise LoadError(f"RLHF_FORMAT={rlhf_format} butuh {rlhf_dir}/adapter_config.json")
        _load_adapter_strict(lambda: model.load_adapter(str(rlhf_dir), adapter_name="rlhf"))
    elif rlhf_format == "b":
        if not (rlhf_dir / "config.json").exists():
            raise LoadError(f"RLHF_FORMAT=b butuh model penuh di {rlhf_dir}")
        rlhf_full = Qwen3_5ForCausalLM.from_pretrained(str(rlhf_dir), dtype=torch.bfloat16, device_map="cuda").eval()
    elif rlhf_format != "none":
        raise LoadError(f"RLHF_FORMAT tidak dikenal: {rlhf_format}")

    variants = ("baseline", "sft") + (() if rlhf_format == "none" else ("rlhf",))
    log.info("Model dimuat: revisi=%s, varian=%s, rlhf_format=%s", revision, variants, rlhf_format)
    return Loaded(tok, model, rlhf_format, rlhf_full, revision, variants)


@contextmanager
def use_variant(loaded: Loaded, variant: str):
    """Aktifkan bobot satu varian. Hanya aman bila satu generasi berjalan pada satu waktu."""
    m = loaded.model
    fmt = loaded.rlhf_format
    if variant == "baseline":
        with m.disable_adapter():
            yield m
    elif variant == "sft":
        m.set_adapter("sft")
        yield m
    elif variant == "rlhf" and fmt == "a1":
        m.set_adapter("rlhf")
        yield m
    elif variant == "rlhf" and fmt == "a2":
        m.base_model.set_adapter(["sft", "rlhf"])   # setara dengan merge SFT lalu RLHF untuk layer linear
        yield m
    elif variant == "rlhf" and fmt == "b":
        yield loaded.rlhf_full
    else:
        raise VariantUnavailable(variant)


def encode_chat(tok, messages: list[dict]) -> torch.Tensor:
    """Tanpa system prompt, enable_thinking=False; sama dengan scripts/colab_golden_reference.py."""
    text = tok.apply_chat_template(messages, tokenize=False, add_generation_prompt=True, enable_thinking=False)
    return tok(text, return_tensors="pt", add_special_tokens=False)["input_ids"]


class AnswerOnlyNoRepeatNGram(LogitsProcessor):
    """Pengganti no_repeat_ngram_size HANYA saat ada konteks: hanya token jawaban yang dipindai, jadi konteks bisa
    dikutip persis. Tanpa konteks tetap memakai bawaan transformers (sama dengan evaluasi skripsi)."""

    def __init__(self, n: int, prompt_len: int):
        self.ban = GeneratedNgramBan(n)
        self.prompt_len = prompt_len

    def __call__(self, input_ids, scores):
        banned = self.ban.banned(input_ids[0, self.prompt_len:].tolist())   # batch selalu 1
        if banned:
            scores[0, list(banned)] = -float("inf")
        return scores


def ngram_processors(n: int, prompt_len: int) -> LogitsProcessorList:
    return LogitsProcessorList([AnswerOnlyNoRepeatNGram(n, prompt_len)] if n else [])


def _generate(model, ids: torch.Tensor, max_new_tokens: int, repetition_penalty: float,
              no_repeat_ngram_size: int, streamer=None) -> list[int]:
    with torch.inference_mode():
        out = model.generate(
            input_ids=ids, attention_mask=torch.ones_like(ids),
            do_sample=False, repetition_penalty=repetition_penalty,
            no_repeat_ngram_size=no_repeat_ngram_size, max_new_tokens=max_new_tokens,
            eos_token_id=config.EOS_IDS, pad_token_id=config.ENDOFTEXT_ID, streamer=streamer,
        )
    return out[0, ids.shape[1]:].tolist()


def greedy(loaded: Loaded, variant: str, messages: list[dict], max_new_tokens: int,
           repetition_penalty: float = 1.1, no_repeat_ngram_size: int = 6) -> tuple[list[int], list[int]]:
    """Generasi greedy non-streaming (smoke test, golden test). Mengembalikan (prompt_ids, output_ids)."""
    ids = encode_chat(loaded.tok, messages).to("cuda")
    with use_variant(loaded, variant) as m:
        out = _generate(m, ids, max_new_tokens, repetition_penalty, no_repeat_ngram_size)
    return ids[0].tolist(), out


def compare_a2_with_merge(loaded: Loaded, messages: list[dict], n_tokens: int = 50) -> dict:
    """Bandingkan a2 (adapter SFT + RLHF aktif bersamaan) dengan cara training PPO:
    SFT di-merge ke model dasar, lalu adapter RLHF dipasang di atasnya. Memakai salinan model kedua
    sementara (~4 GB VRAM), dibuang setelah selesai."""
    ref_base = Qwen3_5ForCausalLM.from_pretrained(config.BASE_DIR, dtype=torch.bfloat16, device_map="cuda")
    merged = PeftModel.from_pretrained(ref_base, config.SFT_DIR).merge_and_unload()
    ref = PeftModel.from_pretrained(merged, config.RLHF_DIR).eval()
    ids = encode_chat(loaded.tok, messages).to("cuda")
    try:
        with torch.inference_mode(), use_variant(loaded, "rlhf") as m:
            logits_a2 = m(input_ids=ids).logits[0, -1].float()
            out_a2 = _generate(m, ids, n_tokens, 1.1, 6)
        with torch.inference_mode():
            logits_ref = ref(input_ids=ids).logits[0, -1].float()
        out_ref = _generate(ref, ids, n_tokens, 1.1, 6)
    finally:
        del ref, merged, ref_base
        torch.cuda.empty_cache()
    prefix = next((i for i, (x, y) in enumerate(zip(out_a2, out_ref)) if x != y), min(len(out_a2), len(out_ref)))
    return {
        "max_abs_logit_diff": round((logits_a2 - logits_ref).abs().max().item(), 4),
        "same_next_token": int(logits_a2.argmax()) == int(logits_ref.argmax()),
        "greedy_same_prefix": prefix,
        "greedy_len": (len(out_a2), len(out_ref)),
    }


def warmup_and_check_kernels(loaded: Loaded) -> None:
    """Generasi pendek per varian (mengompilasi kernel Triton) dan gagal bila fla tidak dipakai."""
    with capture_warnings() as found:
        for v in loaded.variants:
            greedy(loaded, v, [{"role": "user", "content": "Halo"}], max_new_tokens=8)
    fallbacks = [msg for msg in found if FALLBACK_MARK in msg]
    has_conv1d = importlib.util.find_spec("causal_conv1d") is not None
    for msg in fallbacks:
        if "causal" in msg and not has_conv1d:
            log.warning("causal-conv1d tidak terpasang, memakai fallback PyTorch: %s", msg)
            continue
        hint = ""
        try:
            import fla.ops.gated_delta_rule  # noqa: F401  (tampilkan error import yang ditelan transformers)
        except Exception as e:  # noqa: BLE001
            hint = f" (import fla gagal: {e!r})"
        raise LoadError(f"Kernel cepat tidak dipakai: {msg}{hint}")
