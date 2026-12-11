---
version: 1
slug: "frontend-src-app-tsx"
primary_target: "frontend/src/App.tsx"
related_targets: ["frontend/src"]
---

# Surface: aplikasi chat (masuk, daftar, kebijakan privasi, chat)

Mode: **Operate**. Fase 5 mencakup masuk/daftar, kebijakan privasi, dan halaman chat. Penggunaan dan panel admin menyusul di Fase 6 dalam dunia yang sama.

- Audiens: pemilik skripsi mengoperasikan di laptopnya; dosen dan penguji menonton di layar laptop **dan** lewat proyektor/TV (dikonfirmasi: keduanya). Sesekali penguji mencoba sendiri.
- Tugas: pilih model per prompt, kirim, tonton streaming, hentikan bila perlu, bandingkan gaya jawaban antarvarian dalam satu percakapan, tunjukkan metrik dan pengaturan decoding sebagai bukti.
- Status penting: model sedang dinyalakan (cold start sekitar 28 detik), antrean (posisi), streaming, dihentikan, terpotong, error (OOM, anggaran habis, rate limit, sesi berakhir), RLHF tidak tersedia.
- Metrik: satu baris ringkas selalu terlihat (model, token/detik, TTFT, token, biaya); klik untuk detail lengkap dan `gen_config` (dikonfirmasi).
- Batasan: teks UI Bahasa Indonesia tanpa em dash; teks putih tidak pernah di atas biru terang; teks di atas #98BAD5 hanya navy dan label pendek; model dibedakan dengan teks dan ikon; fokus dan input aktif memakai #304675.

## Direction contract

THESIS: Chatbot yang familiar, tetapi setiap jawaban membawa bukti di permukaannya: identitas model sebelum token pertama dan metrik sesudah token terakhir, sejajar dengan isi jawaban. Menolak chatbot kategori umum yang menyembunyikan model di dropdown dan metrik di tooltip.

OWN-WORLD: Palet brief persis: latar halaman #D8E1E8, area chat #FFFFFF, sidebar #C6D3E3, muted #B2CBDF (hover, item terpilih, strip metrik), accent #98BAD5 (badge model, indikator streaming), primary #304675 (tombol utama, gelembung pengguna teks putih, fokus, judul), teks #1E293B, status #B4535A, #B7862F, #4F7F64. Inter satu keluarga, angka tabular untuk metrik, radius 6px, garis rambut 1px dari muted, bayangan lembut hanya pada composer. Tiga glyph model SVG buatan sendiri dengan stroke seragam.

STORY: Operator memilih Baseline, SFT, atau RLHF di composer, mengirim, dan penonton langsung melihat model mana yang menjawab, teks mengalir, lalu angka yang membuktikannya. Berganti model di tengah percakapan terlihat jelas per giliran.

FIRST VIEWPORT: Kiri sidebar 280px (#C6D3E3): nama aplikasi, tombol Percakapan baru, daftar percakapan (ganti judul, hapus), kaki: nama pengguna, Teks besar, Keluar. Kanan area chat putih: header tipis judul percakapan dan chip status model (Siap, Mati: akan dinyalakan). Kolom pesan 760px: gelembung pengguna navy kanan, jawaban kiri tanpa gelembung dengan baris model di atas dan strip metrik di bawah. Composer di dasar: textarea, pemilih model tersegmentasi tiga glyph+label, penghitung 2.000, tombol Kirim yang menjadi Hentikan saat streaming.

FORM: seed: none (pinned). Brief: "Palet pastel blue (monokromatik, tenang, akademik)"; "Chat seperti chatbot biasa: sidebar daftar percakapan, percakapan baru, ganti judul, hapus"; "Tampilan bersih, minimalis, dan responsif (desktop dan ponsel): tipografi sans-serif yang mudah dibaca (misalnya Inter), jarak antarelemen lega, sudut membulat kecil, tanpa gradasi berlebihan." Dikonfirmasi pemilik: "Ya, persis brief". Signature move: sistem glyph model, tiga tanda yang sama persis di pemilih, kepala jawaban, dan strip metrik; glyph jawaban berdenyut selama streaming.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Belum diputuskan

- Ukuran teks besar untuk proyektor: toggle "Teks besar" (skala root) di kaki sidebar, diuji di Fase 5.
