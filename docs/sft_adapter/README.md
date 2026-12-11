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
- sft
- transformers
---

# Adapter LoRA SFT: gaya respons akademik berbahasa Indonesia untuk Qwen3.5-2B

Adapter LoRA hasil *supervised fine-tuning* (SFT) atas [Qwen/Qwen3.5-2B](https://huggingface.co/Qwen/Qwen3.5-2B). Tujuannya membuat jawaban model memakai gaya akademik berbahasa Indonesia. Adapter ini bagian dari penelitian penyelarasan gaya respons yang terdiri atas dua tahap: SFT (adapter ini), lalu RLHF dengan PPO (lihat [`../rlhf_adapter`](../rlhf_adapter)).

Adapter ini **bukan rilis resmi tim Qwen**.

## Ringkasan

| | |
|---|---|
| Model dasar | `Qwen/Qwen3.5-2B`, revisi `15852e8c16360a2fea060d615a32b45270f8a8fc` |
| Jenis | LoRA (PEFT 0.21.3) |
| Rank, alpha, dropout | r = 16, alpha = 32, dropout = 0,05 |
| Modul yang dilatih | `q_proj`, `k_proj`, `v_proj`, `o_proj`, `gate_proj`, `up_proj`, `down_proj`, `in_proj_qkv`, `in_proj_a`, `in_proj_b`, `in_proj_z`, `out_proj` |
| Bahasa | Indonesia |
| Lisensi | Apache 2.0 (lihat [`LICENSE`](LICENSE)) |

## Isi folder

| File | Keterangan |
|---|---|
| `adapter_model.safetensors` | Bobot LoRA (sekitar 67 MB). Bobot model dasar tidak disertakan. |
| `adapter_config.json` | Konfigurasi LoRA |
| `tokenizer.json`, `tokenizer_config.json`, `chat_template.jinja` | Salinan tokenizer model dasar. Identik dengan tokenizer `Qwen/Qwen3.5-2B` pada revisi di atas, tanpa token tambahan. |
| `LICENSE` | Teks lisensi Apache 2.0 dari model dasar |

## Cara memakai

Diuji dengan `torch==2.14.1`, `peft==0.21.3`, dan `transformers` dari commit `3a134bc37f7c22c801b618e289b0255425f22647` (versi 5.24.0.dev0). Paket `flash-linear-attention` bersifat opsional tetapi membuat generasi jauh lebih cepat.

```python
import torch
from peft import PeftModel
from transformers import AutoModelForCausalLM, AutoTokenizer

BASE = "Qwen/Qwen3.5-2B"
REV = "15852e8c16360a2fea060d615a32b45270f8a8fc"   # revisi yang dipakai saat pelatihan

tok = AutoTokenizer.from_pretrained(BASE, revision=REV)
model = AutoModelForCausalLM.from_pretrained(BASE, revision=REV, dtype=torch.bfloat16, device_map="cuda")
model = PeftModel.from_pretrained(model, "docs/sft_adapter", adapter_name="sft").eval()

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

- **Tanpa system prompt.** Adapter dilatih hanya dengan pasangan pesan `user` dan `assistant`.
- **`enable_thinking=False`** pada chat template, sama seperti saat pelatihan.
- Untuk membandingkan dengan model dasar, bungkus pemanggilan generasi dengan `with model.disable_adapter():`.

## Pengaturan generasi dalam penelitian

Semua varian (model dasar, SFT, dan RLHF) dievaluasi dengan pengaturan yang sama, sehingga satu-satunya perbedaan antarvarian adalah bobot:

- greedy (`do_sample=False`)
- `repetition_penalty=1.1`
- `no_repeat_ngram_size=6`
- `max_new_tokens=1024`

Pada GPU A100 dengan adapter yang tidak di-merge, kecepatan rata-rata sekitar 19 token per detik.

## Pelatihan

- Data berupa percakapan `user` dan `assistant` berbahasa Indonesia bertema akademik. Data latih tidak dipublikasikan bersama adapter ini.
- Setiap contoh diformat dengan chat template model dasar (`enable_thinking=False`). Loss hanya dihitung pada token jawaban; token pertanyaan di-*mask*.
- Panjang maksimum satu contoh 2.048 token. Model dasar dimuat dalam bfloat16.

## Batasan

- Model berukuran 2 miliar parameter. Jawabannya bisa keliru, termasuk mengarang angka, nama, atau rujukan. Selalu periksa ulang fakta sebelum dipakai.
- Dioptimalkan untuk gaya akademik berbahasa Indonesia; bahasa dan ranah lain tidak diuji.
- Kemampuan menolak permintaan yang melanggar integritas akademik hanya diuji pada sejumlah kecil prompt, sehingga tidak bisa diandalkan sebagai pengaman.
- Bukan pengganti pembimbing atau penilaian akademik. Jangan gunakan untuk menulis karya yang akan diakui sebagai karya sendiri.

## Lisensi dan atribusi

Adapter ini adalah karya turunan dari [Qwen/Qwen3.5-2B](https://huggingface.co/Qwen/Qwen3.5-2B) buatan tim Qwen (Alibaba Cloud), yang dirilis dengan lisensi Apache 2.0. Perubahan yang dilakukan: menambahkan bobot LoRA hasil SFT. Bobot model dasar tidak diubah dan tidak disertakan.

Adapter ini juga dibagikan dengan lisensi Apache 2.0 (lihat [`LICENSE`](LICENSE)), apa adanya, tanpa jaminan apa pun.
