---
base_model: Qwen/Qwen3.5-2B
library_name: peft
license: apache-2.0
language:
- id
pipeline_tag: text-generation
tags:
- base_model:adapter:Qwen/Qwen3.5-2B
- lora
- rlhf
- ppo
- transformers
---

# Adapter LoRA RLHF: gaya respons akademik berbahasa Indonesia untuk Qwen3.5-2B

Adapter LoRA hasil RLHF (reward model dan PPO) untuk [Qwen/Qwen3.5-2B](https://huggingface.co/Qwen/Qwen3.5-2B). Ini tahap kedua penelitian penyelarasan gaya respons akademik berbahasa Indonesia, setelah SFT (lihat [`../sft_adapter`](../sft_adapter)).

Adapter ini **bukan rilis resmi tim Qwen**.

> **Penting:** adapter ini **tidak bisa dipakai sendirian**. PPO melatihnya di atas model SFT yang sudah di-merge, jadi adapter SFT harus ikut aktif. Lihat [Cara memakai](#cara-memakai).

## Ringkasan

| | |
|---|---|
| Model dasar | `Qwen/Qwen3.5-2B`, revisi `15852e8c16360a2fea060d615a32b45270f8a8fc` |
| Dilatih di atas | Model dasar + adapter SFT ([`../sft_adapter`](../sft_adapter)) yang sudah di-merge |
| Metode | RLHF: reward model lalu PPO |
| Jenis | LoRA (PEFT 0.21.3) |
| Rank, alpha, dropout | r = 16, alpha = 32, dropout = 0 |
| Modul yang dilatih | `q_proj`, `k_proj`, `v_proj`, `o_proj`, `gate_proj`, `up_proj`, `down_proj`, `in_proj_qkv`, `in_proj_a`, `in_proj_b`, `in_proj_z`, `out_proj` |
| Bahasa | Indonesia |
| Lisensi | Apache 2.0 (lihat [`LICENSE`](LICENSE)) |

## Isi folder

| File | Keterangan |
|---|---|
| `policy/adapter_model.safetensors` | Bobot LoRA hasil PPO (sekitar 67 MB). Bobot model dasar tidak disertakan. |
| `policy/adapter_config.json` | Konfigurasi LoRA |
| `LICENSE` | Teks lisensi Apache 2.0 dari model dasar |

Tokenizer sama dengan model dasar. Salinannya ada di [`../sft_adapter`](../sft_adapter).

## Cara memakai

Model RLHF = model dasar + adapter SFT + adapter RLHF, ketiganya aktif bersamaan. Cara ini setara secara matematis dengan merge adapter SFT ke model dasar lalu memasang adapter RLHF di atasnya, karena adapter LoRA pada layer linear saling menjumlah. Kesetaraan ini sudah diverifikasi: pada prompt uji, 50 dari 50 token greedy identik, dengan selisih logit maksimum 0,20 (pembulatan bfloat16 saat merge).

Diuji dengan `torch==2.14.1`, `peft==0.21.3`, dan `transformers` dari commit `3a134bc37f7c22c801b618e289b0255425f22647` (versi 5.24.0.dev0).

```python
import torch
from peft import PeftModel
from transformers import AutoModelForCausalLM, AutoTokenizer

BASE = "Qwen/Qwen3.5-2B"
REV = "15852e8c16360a2fea060d615a32b45270f8a8fc"   # revisi yang dipakai saat pelatihan

tok = AutoTokenizer.from_pretrained(BASE, revision=REV)
model = AutoModelForCausalLM.from_pretrained(BASE, revision=REV, dtype=torch.bfloat16, device_map="cuda")
model = PeftModel.from_pretrained(model, "docs/sft_adapter", adapter_name="sft")
model.load_adapter("docs/rlhf_adapter/policy", adapter_name="rlhf")
model.base_model.set_adapter(["sft", "rlhf"])   # SFT dan RLHF aktif bersamaan
model.eval()

messages = [{"role": "user", "content": "Jelaskan perbedaan validitas internal dan validitas eksternal."}]
text = tok.apply_chat_template(messages, tokenize=False, add_generation_prompt=True, enable_thinking=False)
inputs = tok(text, return_tensors="pt", add_special_tokens=False).to("cuda")

out = model.generate(
    **inputs,
    do_sample=False, repetition_penalty=1.1, no_repeat_ngram_size=6, max_new_tokens=1024,
    eos_token_id=[248046, 248044], pad_token_id=248044,   # <|im_end|> dan <|endoftext|>
)
print(tok.decode(out[0, inputs["input_ids"].shape[1]:], skip_special_tokens=True))
```

Hal yang perlu diperhatikan:

- **Tanpa system prompt**, dan **`enable_thinking=False`** pada chat template, sama seperti saat pelatihan.
- Memakai adapter RLHF tanpa adapter SFT memberi hasil yang salah, karena bobotnya dilatih relatif terhadap model SFT.
- Untuk membandingkan dengan SFT saja, pakai `model.set_adapter("sft")`. Untuk model dasar, bungkus generasi dengan `with model.disable_adapter():`.

## Pengaturan generasi dalam penelitian

Semua varian (model dasar, SFT, dan RLHF) dievaluasi dengan pengaturan yang sama, sehingga satu-satunya perbedaan antarvarian adalah bobot:

- greedy (`do_sample=False`)
- `repetition_penalty=1.1`
- `no_repeat_ngram_size=6`
- `max_new_tokens=1024`

Pada GPU A100 dengan kedua adapter tidak di-merge, kecepatan rata-rata sekitar 15 token per detik.

## Batasan

- Model berukuran 2 miliar parameter. Jawabannya bisa keliru, termasuk mengarang angka, nama, atau rujukan. Selalu periksa ulang fakta sebelum dipakai.
- Dioptimalkan untuk gaya akademik berbahasa Indonesia; bahasa dan ranah lain tidak diuji.
- Kemampuan menolak permintaan yang melanggar integritas akademik hanya diuji pada sejumlah kecil prompt, sehingga tidak bisa diandalkan sebagai pengaman.
- Bukan pengganti pembimbing atau penilaian akademik. Jangan gunakan untuk menulis karya yang akan diakui sebagai karya sendiri.

## Lisensi dan atribusi

Adapter ini adalah karya turunan dari [Qwen/Qwen3.5-2B](https://huggingface.co/Qwen/Qwen3.5-2B) buatan tim Qwen (Alibaba Cloud), yang dirilis dengan lisensi Apache 2.0. Perubahan yang dilakukan: menambahkan bobot LoRA hasil RLHF (PPO) yang dilatih di atas adapter SFT. Bobot model dasar tidak diubah dan tidak disertakan.

Adapter ini juga dibagikan dengan lisensi Apache 2.0 (lihat [`LICENSE`](LICENSE)), apa adanya, tanpa jaminan apa pun.
