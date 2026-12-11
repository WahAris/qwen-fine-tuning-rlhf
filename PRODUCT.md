# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React + Vite + TypeScript dengan Tailwind (styling ringan). Frontend hanya dijalankan lokal di laptop pemilik (`npm run dev` atau `vite preview`), tidak di-deploy. Backend FastAPI di Modal (GPU A100 40 GB) untuk streaming chat; Supabase (Postgres + Supabase Auth) untuk data dan akun. Sumber: `docs/prompt_planning_chatbot.md`; rincian di `docs/RENCANA_IMPLEMENTASI.md`.

## Users

- **Operator utama (dikonfirmasi):** pemilik skripsi. Dia yang mengetik prompt dan menjelaskan hasilnya di laptopnya sendiri, sementara dosen pembimbing dan penguji menonton layar yang sama.
- **Pengguna lain:** mahasiswa, dosen, atau penguji yang sesekali mendaftar akun dan mencoba bergantian di laptop yang sama. Tidak ada akses dari perangkat lain dan tidak ada pengguna bersamaan dari jaringan berbeda.
- **Admin:** pemilik skripsi (ditetapkan lewat daftar email di konfigurasi). Admin mengatur parameter decoding, mengunci pengaturan selama koleksi data, melihat ringkasan biaya semua pengguna, dan mengekspor CSV anonim.

## Product Purpose

Chatbot berakun untuk mendemokan penelitian skripsi: penyelarasan gaya respons akademik berbahasa Indonesia pada LLM Qwen3.5-2B melalui SFT lalu RLHF (reward model + PPO). Aplikasi membandingkan tiga varian model (Baseline, SFT, RLHF) yang dipilih per prompt.

Demo berhasil bila (dikonfirmasi):

1. Perbedaan gaya akademik antara Baseline, SFT, dan RLHF terlihat jelas pada prompt yang sama.
2. Metrik performa dan biaya setiap jawaban (token, TTFT, token/detik, GPU, biaya) tampil dan tersimpan.
3. Bisa dibuktikan bahwa model yang didemokan sama dengan yang dievaluasi di skripsi (revisi model dasar dicek saat startup, adapter termuat tanpa peringatan, `gen_config` di setiap jawaban). Golden test terhadap Colab dilewati atas keputusan pemilik.

Data percakapan juga dipakai sebagai data tambahan untuk bab hasil (ekspor CSV anonim, opsional suka/tidak suka).

## Positioning

Ini alat bukti penelitian, bukan chatbot umum. Mekanismenya: pemilih model per prompt, label model di setiap jawaban, pengaturan decoding yang identik untuk semua varian (satu-satunya perbedaan adalah bobot), dan parameter decoding tersimpan di setiap jawaban.

## Operating Context

- Berjalan di satu laptop dan dioperasikan pemiliknya di depan dosen dan penguji: sesi demo singkat (sekitar 30 menit) dan hari sidang (sekitar 3 jam, model dijaga tetap menyala).
- Model berjalan di GPU Modal yang ditagih per detik dengan kredit $30 per bulan dan batas anggaran default $25. Cold start (model sedang dinyalakan) bisa terjadi di depan penonton.
- Butuh internet (Modal dan Supabase) di tempat demo.
- Zona waktu agregasi dan anggaran: Asia/Makassar.

## Capabilities and Constraints

- Akun email dan password (tanpa konfirmasi email). Persetujuan penyimpanan data wajib saat mendaftar, ditambah halaman kebijakan privasi singkat.
- Chat dengan sidebar percakapan (baru, ganti judul, hapus sebagai soft delete), streaming token demi token, tombol hentikan yang benar-benar menghentikan generasi di GPU, dan jawaban dirender sebagai markdown tersanitasi (tabel dan daftar penting untuk perbandingan format).
- Metrik di bawah setiap jawaban; halaman Penggunaan per pengguna; ringkasan admin; pengaman anggaran; panel admin "Pengaturan lanjutan" dengan status kunci; ekspor CSV untuk admin.
- Istilah tetap: varian "Baseline", "SFT", "RLHF"; status jawaban "selesai", "terpotong", "dihentikan", "error"; halaman "Penggunaan"; panel "Pengaturan lanjutan".
- Tidak ada system prompt. Tidak ada mode perbandingan buta.
- Semua teks UI dalam Bahasa Indonesia dan tanpa em dash.
- Varian RLHF sudah dilatih, format a2 (adapter PPO di atas model SFT yang di-merge). UI tetap harus menangani "RLHF belum tersedia" bila varian dimatikan lewat konfigurasi.
- `no_repeat_ngram_size` default 6 (pengaturan evaluasi skripsi; benchmark Fase 4 menunjukkan efek kecil pada SFT/RLHF), bisa diubah admin.

## Brand Commitments

- Nama aplikasi di UI: **"Fine Tuning LLM (Qwen 3.5 2B) RLHF"** (dikonfirmasi pemilik).
- Batasan visual yang mengikat ditetapkan di brief (`docs/prompt_planning_chatbot.md`, bagian "Desain visual"): palet pastel blue monokromatik dengan token warna yang tercantum di sana, warna status danger/warning/success, tipografi sans-serif yang mudah dibaca (misalnya Inter), sudut membulat kecil, dan tanpa gradasi berlebihan.

## Evidence on Hand

- `docs/prompt_planning_chatbot.md`: brief lengkap.
- Adapter SFT dan RLHF: `docs/sft_adapter`, `docs/rlhf_adapter/policy` (juga di Volume Modal).
- Hasil benchmark nyata: `docs/hasil/fase4_ringkasan.md` dan `docs/hasil/benchmark.md` (kecepatan per varian, latensi, cold start sekitar 28 detik).
- Tidak ada logo atau testimoni. Angka performa dan biaya di UI hanya boleh berasal dari pengukuran nyata, tidak boleh dikarang.

## Product Principles

1. **Bukti di atas kesan:** setiap jawaban dapat dilacak ke varian model, revisi model dasar, dan parameter decoding yang dipakai.
2. **Perbandingan yang adil:** satu-satunya perbedaan antarvarian adalah bobot model.
3. **Model selalu terlihat:** setiap jawaban dan pemilih menampilkan model dengan teks dan ikon, tidak dengan warna saja.
4. **Biaya yang jujur:** tampilkan biaya per jawaban dan biaya container, beserta penjelasan selisihnya.
5. **Cepat dan ringan:** tidak ada yang menghalangi token pertama; operator tidak boleh dibuat menunggu tanpa penjelasan.

## Accessibility & Inclusion

Aturan wajib dari brief: jangan menaruh teks putih di atas biru terang; teks di atas accent #98BAD5 hanya navy dan berupa label pendek; bedakan ketiga model dengan label teks dan ikon; garis fokus dan border input aktif memakai primary #304675. Tampilan responsif untuk desktop dan ponsel. Penonton membaca dari layar operator, jadi status (streaming, model sedang dinyalakan, error) harus terbaca jelas tanpa dijelaskan.
