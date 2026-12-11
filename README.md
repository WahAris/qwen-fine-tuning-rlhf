# Qwen Akademik: demo perbandingan Baseline, SFT, dan RLHF

Aplikasi chat untuk membandingkan tiga varian [Qwen/Qwen3.5-2B](https://huggingface.co/Qwen/Qwen3.5-2B) dalam menjawab pertanyaan akademik berbahasa Indonesia:

| Varian | Bobot |
|---|---|
| **Baseline** | Model dasar tanpa adapter |
| **SFT** | Model dasar + adapter LoRA SFT ([`docs/sft_adapter`](docs/sft_adapter)) |
| **RLHF** | Model dasar + adapter SFT + adapter LoRA hasil PPO ([`docs/rlhf_adapter`](docs/rlhf_adapter)) |

Ketiga varian memakai pengaturan generasi yang sama, jadi perbedaan jawaban hanya berasal dari bobot. Setiap jawaban menampilkan metrik (waktu ke token pertama, kecepatan token, jumlah token, perkiraan biaya GPU) dan menyimpan pengaturan generasinya, sehingga hasilnya bisa diekspor ke CSV untuk dianalisis.

Repo ini berisi **backend dan frontend** demo tersebut. Backend di-deploy ke [Modal](https://modal.com), layanan GPU serverless, dan model dijalankan di sana. Frontend adalah aplikasi web statis yang memanggil endpoint Modal itu. Login dan penyimpanan data memakai [Supabase](https://supabase.com).

## Model

Kedua adapter dilatih untuk satu tujuan: membuat jawaban Qwen3.5-2B memakai gaya akademik berbahasa Indonesia. Pelatihannya dua tahap, yaitu SFT lalu RLHF. Adapter ini **bukan rilis resmi tim Qwen**.

### Model dasar

| | |
|---|---|
| Model | `Qwen/Qwen3.5-2B` |
| Revisi | `15852e8c16360a2fea060d615a32b45270f8a8fc` (dikunci; backend menolak jalan jika revisi di Volume berbeda) |
| Presisi | bfloat16 |
| Lisensi | Apache 2.0 |

### Adapter

| | SFT ([`docs/sft_adapter`](docs/sft_adapter)) | RLHF ([`docs/rlhf_adapter`](docs/rlhf_adapter)) |
|---|---|---|
| Metode | *Supervised fine-tuning* | Reward model lalu PPO |
| Dilatih di atas | Model dasar | Model dasar + adapter SFT yang sudah di-merge |
| Jenis | LoRA, PEFT 0.21.3 | LoRA, PEFT 0.21.3 |
| Rank, alpha | r = 16, alpha = 32 | r = 16, alpha = 32 |
| Dropout | 0,05 | 0 |
| Lokasi bobot | `adapter_model.safetensors` (sekitar 67 MB) | `policy/adapter_model.safetensors` (sekitar 67 MB) |
| Kecepatan di A100 (tanpa merge) | sekitar 19 token/detik | sekitar 15 token/detik |

Kedua adapter melatih 12 modul yang sama: `q_proj`, `k_proj`, `v_proj`, `o_proj`, `gate_proj`, `up_proj`, `down_proj`, serta modul linear attention Qwen3.5 (`in_proj_qkv`, `in_proj_a`, `in_proj_b`, `in_proj_z`, `out_proj`).

### Pelatihan SFT

- Data berupa percakapan `user` dan `assistant` berbahasa Indonesia bertema akademik. Data latih tidak dipublikasikan.
- Setiap contoh diformat dengan chat template model dasar, **tanpa system prompt**, dan dengan `enable_thinking=False`.
- Loss hanya dihitung pada token jawaban; token pertanyaan di-*mask*.
- Panjang maksimum satu contoh 2.048 token.

### Cara RLHF dimuat

Adapter RLHF **tidak bisa dipakai sendirian**, karena PPO melatihnya relatif terhadap model SFT. Karena itu, backend memuat model dasar sekali, lalu memasang kedua adapter:

```python
model = PeftModel.from_pretrained(base, "/weights/sft_adapter", adapter_name="sft")
model.load_adapter("/weights/rlhf", adapter_name="rlhf")

# Baseline: with model.disable_adapter(): ...
# SFT:      model.set_adapter("sft")
# RLHF:     model.base_model.set_adapter(["sft", "rlhf"])   # keduanya aktif bersamaan
```

Mengaktifkan SFT dan RLHF bersamaan setara secara matematis dengan merge SFT ke model dasar lalu memasang RLHF, karena LoRA pada layer linear saling menjumlah. Kesetaraan ini sudah diverifikasi (`modal run -m app.modal_app::smoke`): 50 dari 50 token greedy identik, dengan selisih logit maksimum 0,20 akibat pembulatan bfloat16. Keuntungannya, satu salinan model dasar di GPU cukup untuk ketiga varian.

Contoh kode lengkap untuk memakai adapter di luar aplikasi ini ada di README masing-masing adapter.

### Pengaturan generasi

Sama untuk ketiga varian, dan tercatat di kolom `gen_config` setiap jawaban:

| Parameter | Nilai |
|---|---|
| Decoding | greedy (`do_sample=False`) |
| `repetition_penalty` | 1.1 |
| `no_repeat_ngram_size` | 6 |
| `max_new_tokens` | 1024 |
| Token akhir | `<|im_end|>` (248046) dan `<|endoftext|>` (248044) |
| Chat template | tanpa system prompt, `enable_thinking=False` |

**Fitur Konteks (opsional).** Pengguna bisa menempelkan beberapa paragraf teks sebagai bahan jawaban, maksimal 8.000 karakter. Konteks disisipkan ke pesan pengguna dengan template v1:

```
Gunakan konteks berikut untuk menjawab pertanyaan.

Konteks:
{context}

Pertanyaan:
{prompt}
```

Saat konteks dipakai, larangan pengulangan 6-gram hanya diterapkan pada teks jawaban. Dengan begitu, model tetap boleh mengutip frasa dari konteks. Tanpa konteks, aplikasi memakai `no_repeat_ngram_size` bawaan transformers, seperti saat evaluasi. Mode yang dipakai tercatat di `gen_config.no_repeat_ngram_scope`. Fitur ini bukan RAG penuh: tidak ada pencarian dokumen, dan model tidak dilatih dengan format konteks ini.

### Batasan model

- Model berukuran 2 miliar parameter. Jawabannya bisa keliru, termasuk mengarang angka, nama, atau rujukan. Selalu periksa ulang fakta sebelum dipakai.
- Dioptimalkan untuk gaya akademik berbahasa Indonesia; bahasa dan ranah lain tidak diuji.
- Kemampuan menolak permintaan yang melanggar integritas akademik hanya diuji pada sejumlah kecil prompt, sehingga tidak bisa diandalkan sebagai pengaman.
- Bukan pengganti pembimbing atau penilaian akademik.

## Arsitektur

```
 Browser (frontend React)
   │  1. login ─────────────────────────────► Supabase Auth
   │  2. baca riwayat, pemakaian, ekspor ───► Supabase Postgres (dibatasi RLS)
   │  3. kirim pertanyaan + token login
   ▼
 Modal: app "qwen-akademik"
   ChatModel (FastAPI, 1 GPU A100-40GB)
     ├─ cek token login Supabase (JWKS)
     ├─ batas laju, antrean GPU, batas anggaran
     ├─ Qwen3.5-2B + adapter SFT/RLHF dari Modal Volume
     ├─ jawaban dikirim bertahap (streaming SSE)
     └─ simpan giliran chat dan metrik ──► Supabase (service role, RPC record_turn)
   nightly_guard (cron 23.00 WITA): cek anggaran harian
```

- **Bobot model tidak dibundel ke dalam image.** Model dasar (pada revisi terkunci) dan kedua adapter disimpan di Modal Volume, lalu dimuat saat container GPU menyala.
- **Container GPU mati sendiri** jika tidak ada permintaan selama sekitar 1-2 menit (`min_containers=0`), sehingga biaya hanya muncul saat demo dipakai. Permintaan pertama setelah container mati perlu waktu tambahan untuk *cold start*.
- **Hanya satu container** (`max_containers=1`). Antrean di dalam aplikasi: 1 permintaan berjalan dan maksimal 3 menunggu.
- **Kunci rahasia hanya ada di backend.** Frontend memakai kunci publik (*publishable/anon key*) Supabase; aksesnya dibatasi oleh Row Level Security. Kunci *service role* hanya disimpan di Modal Secret.

## Tech stack

### Backend (`backend/`), berjalan di Modal

| Bagian | Teknologi |
|---|---|
| Platform | Modal: `@app.cls` dengan GPU A100-40GB, Modal Volume untuk bobot, Modal Secret untuk kunci, Modal Cron untuk pengaman malam, Modal Dict sebagai *dead letter* untuk tulisan yang gagal |
| Image | `nvidia/cuda:13.0.3-devel-ubuntu24.04` + Python 3.12 |
| Model | PyTorch 2.14.1, Transformers (commit `3a134bc`, 5.24.0.dev0), PEFT 0.21.3 |
| Kernel | `flash-linear-attention` 0.6.0 untuk linear attention Qwen3.5, dan `causal-conv1d` 1.7.0 yang dikompilasi dari source saat build image |
| API | FastAPI dengan streaming Server-Sent Events (SSE) |
| Auth | PyJWT, memverifikasi token login Supabase lewat JWKS |
| Klien HTTP | httpx, untuk menulis ke Supabase REST/RPC |
| Uji | pytest (berjalan tanpa GPU) |

Versi dependensi dikunci di `backend/requirements.txt`, dan dependensi tidak langsung di `backend/requirements.lock`.

### Frontend (`frontend/`)

| Bagian | Teknologi |
|---|---|
| Framework | React 19, TypeScript 7 |
| Build | Vite 8 |
| Styling | Tailwind CSS 4, font Inter, ikon Lucide |
| Markdown | `react-markdown` + `remark-gfm`, disaring dengan `rehype-sanitize` |
| Data dan auth | `@supabase/supabase-js` |
| Uji | `node --test` |

Frontend tidak memakai router eksternal (cukup hash router sederhana). Halamannya: chat, pemakaian, admin (pengaturan dan ekspor CSV), dan privasi.

### Database (`supabase/`)

| Bagian | Teknologi |
|---|---|
| Database | Supabase Postgres, dengan migration SQL yang dijalankan manual lewat SQL Editor |
| Keamanan | Row Level Security, daftar admin di schema `private` |
| Logika | Fungsi RPC (`record_turn`, ekspor) dan view untuk ringkasan pemakaian |
| Uji | `supabase/tests/rls_check.sql`; bisa juga dijalankan di Postgres lokal lewat `run_local.sh` |

## Struktur folder

```
backend/
  app/              kode FastAPI, pemuat model, antrean GPU, auth, penyimpanan
  app/modal_app.py  definisi app Modal (image, GPU, Volume, Secret, cron)
  build/            skrip kompilasi causal-conv1d
  tests/            unit test
frontend/
  src/              halaman chat, pemakaian, admin, auth
supabase/
  migrations/       0001-0007, dijalankan berurutan
  seed.sql          pengaturan awal
  tests/            uji RLS
scripts/            unduh model ke Volume, unggah adapter, uji end-to-end, mode demo
docs/
  SETUP.md          langkah setup Supabase dan Modal
  sft_adapter/      adapter LoRA SFT
  rlhf_adapter/     adapter LoRA RLHF
PRODUCT.md, DESIGN.md  arah produk dan sistem desain UI
```

## Menjalankan

Yang diperlukan: akun Supabase, akun Modal (CLI `modal` sudah login), token Hugging Face, Python 3.12, dan Node.js.

1. **Supabase dan Modal Secret/Volume:** ikuti [docs/SETUP.md](docs/SETUP.md).
2. **Isi Volume** (dari root repo): unduh model dasar, lalu unggah kedua adapter. Untuk RLHF, yang diunggah adalah isi subfolder `policy/`.
   ```bash
   modal run scripts/download_base_to_volume.py
   modal volume put --force qwen-akademik-weights docs/sft_adapter /sft_adapter
   modal volume put --force qwen-akademik-weights docs/rlhf_adapter/policy /rlhf
   ```
   Di Git Bash, jalankan `export MSYS_NO_PATHCONV=1` lebih dulu. Tanpa itu, Git Bash mengubah `/rlhf` menjadi path Windows.
3. **Cek model dan deploy backend** (dari folder `backend/`):
   ```bash
   modal run -m app.modal_app::smoke     # muat model dan jalankan semua pemeriksaan
   modal deploy -m app.modal_app         # cetak URL endpoint
   ```
4. **Frontend:** salin `frontend/.env.example` menjadi `frontend/.env`, lalu isi URL Supabase, kunci publik, dan URL endpoint dari langkah 3.
   ```bash
   cd frontend
   npm install
   npm run dev        # http://localhost:5173
   ```

Secara bawaan, backend hanya menerima permintaan dari `http://localhost:5173` dan `http://localhost:4173`. Jika frontend dipasang di domain lain, tambahkan domain itu ke variabel `CORS_ORIGINS`.

## Pengujian

```bash
# backend, tanpa GPU
cd backend && python -m venv .venv && .venv/Scripts/pip install -r requirements-dev.txt && .venv/Scripts/python -m pytest

# frontend
cd frontend && npm run typecheck && npm test
```

## Lisensi

Model dasar Qwen3.5-2B dibuat oleh tim Qwen (Alibaba Cloud) dan dirilis dengan lisensi Apache 2.0. Kedua adapter di `docs/` adalah karya turunannya, juga berlisensi Apache 2.0; file `LICENSE` disertakan di masing-masing folder adapter. Repo ini bukan rilis resmi Qwen.
