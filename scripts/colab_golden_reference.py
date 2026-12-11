"""Buat referensi golden test di Google Colab.

Menjalankan 5 prompt dengan Baseline dan SFT (greedy, pengaturan decoding sama seperti demo)
lalu menyimpan prompt, teks, token id, dan info lingkungan ke satu file JSON. File ini nanti
dibandingkan dengan output di Modal oleh scripts/golden_test.py.

Langkah di Colab (pakai lingkungan yang sama seperti saat evaluasi SFT):

    !pip install -q "transformers @ git+https://github.com/huggingface/transformers.git@3a134bc37f7c22c801b618e289b0255425f22647" peft==0.21.3 torch==2.14.1
    from google.colab import drive; drive.mount("/content/drive")
    !python colab_golden_reference.py --sft-dir /content/drive/MyDrive/sft_adapter

Bila memungkinkan, jalankan sekali lagi di runtime A100. Satu file dihasilkan per GPU, misalnya
golden_NVIDIA_A100-SXM4-40GB.json. Salin semuanya ke scripts/golden/ di repo.
"""

import argparse
import datetime
import hashlib
import importlib.metadata
import json
import platform
import re
from contextlib import nullcontext
from pathlib import Path

import torch
from peft import PeftModel
from transformers import AutoTokenizer, Qwen3_5ForCausalLM

BASE_ID = "Qwen/Qwen3.5-2B"
BASE_REVISION = "15852e8c16360a2fea060d615a32b45270f8a8fc"
IM_END_ID, ENDOFTEXT_ID = 248046, 248044
GEN = dict(do_sample=False, repetition_penalty=1.1, no_repeat_ngram_size=6, max_new_tokens=1024)

# Draf: ganti dengan prompt dari set evaluasi skripsi bila ada. Satu meminta tabel, satu daftar.
PROMPTS = [
    "Jelaskan perbedaan antara validitas internal dan validitas eksternal dalam penelitian kuantitatif.",
    "Apa yang dimaksud dengan kerangka teori dan bagaimana fungsinya dalam sebuah skripsi?",
    "Buat tabel perbandingan antara metode penelitian kualitatif dan kuantitatif berdasarkan tujuan, data, dan analisis.",
    "Sebutkan langkah-langkah menyusun tinjauan pustaka yang baik beserta penjelasan singkat setiap langkah.",
    "Bagaimana cara merumuskan hipotesis penelitian yang dapat diuji? Berikan contohnya.",
]


def pkg_version(name: str) -> str | None:
    try:
        return importlib.metadata.version(name)
    except importlib.metadata.PackageNotFoundError:
        return None


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def check_tokenizers(base_tok, sft_tok) -> None:
    # Sama dengan pemeriksaan startup di backend: gagal keras bila berbeda.
    assert base_tok.get_vocab() == sft_tok.get_vocab(), "vocab tokenizer SFT berbeda dari model dasar"
    assert base_tok.chat_template == sft_tok.chat_template, "chat template SFT berbeda dari model dasar"
    assert base_tok.convert_tokens_to_ids("<|im_end|>") == IM_END_ID
    assert base_tok.convert_tokens_to_ids("<|endoftext|>") == ENDOFTEXT_ID


def generate(model, tok, prompt: str, use_adapter: bool) -> dict:
    text = tok.apply_chat_template(
        [{"role": "user", "content": prompt}],
        tokenize=False, add_generation_prompt=True, enable_thinking=False,
    )
    enc = tok(text, return_tensors="pt", add_special_tokens=False).to(model.device)
    ctx = nullcontext() if use_adapter else model.disable_adapter()
    with torch.inference_mode(), ctx:
        out = model.generate(**enc, **GEN, eos_token_id=[IM_END_ID, ENDOFTEXT_ID], pad_token_id=ENDOFTEXT_ID)
    new_ids = out[0, enc["input_ids"].shape[1]:].tolist()
    return {
        "prompt_token_ids": enc["input_ids"][0].tolist(),
        "output_token_ids": new_ids,
        "text": tok.decode(new_ids, skip_special_tokens=True),
        "finish": "eos" if new_ids and new_ids[-1] in (IM_END_ID, ENDOFTEXT_ID) else "length",
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--sft-dir", required=True, help="folder sft_adapter (adapter + tokenizer)")
    ap.add_argument("--out-dir", default=".", help="folder tujuan file JSON")
    args = ap.parse_args()
    sft_dir = Path(args.sft_dir)

    tok = AutoTokenizer.from_pretrained(BASE_ID, revision=BASE_REVISION)
    check_tokenizers(tok, AutoTokenizer.from_pretrained(sft_dir))

    base = Qwen3_5ForCausalLM.from_pretrained(BASE_ID, revision=BASE_REVISION, dtype=torch.bfloat16).to("cuda")
    model = PeftModel.from_pretrained(base, sft_dir, adapter_name="sft").eval()

    gpu = torch.cuda.get_device_name(0)
    adapter_file = sft_dir / "adapter_model.safetensors"
    result = {
        "meta": {
            "created_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "gpu": gpu,
            "base_id": BASE_ID,
            "base_revision": BASE_REVISION,
            "sft_adapter_sha256": sha256(adapter_file) if adapter_file.exists() else None,
            "gen_config": GEN,
            "python": platform.python_version(),
            "versions": {
                name: pkg_version(name)
                for name in ("torch", "transformers", "peft", "flash-linear-attention", "causal-conv1d")
            },
        },
        "cases": [],
    }

    for i, prompt in enumerate(PROMPTS, 1):
        for variant, use_adapter in (("baseline", False), ("sft", True)):
            r = generate(model, tok, prompt, use_adapter)
            print(f"[{i}/{len(PROMPTS)}] {variant}: {len(r['output_token_ids'])} token, {r['finish']}")
            result["cases"].append({"id": i, "variant": variant, "prompt": prompt, **r})

    out = Path(args.out_dir) / f"golden_{re.sub(r'[^A-Za-z0-9-]+', '_', gpu)}.json"
    out.write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Tersimpan: {out}")


if __name__ == "__main__":
    main()
