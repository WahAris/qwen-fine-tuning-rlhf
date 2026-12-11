---
name: Fine Tuning LLM (Qwen 3.5 2B) RLHF
description: Chatbot demo skripsi yang membandingkan Baseline, SFT, dan RLHF, dengan identitas model dan metrik di permukaan setiap jawaban.
colors:
  page: "#d8e1e8"
  surface: "#ffffff"
  sidebar: "#c6d3e3"
  muted: "#b2cbdf"
  accent: "#98bad5"
  primary: "#304675"
  primary-hover: "#24365c"
  ink: "#1e293b"
  ink-soft: "#3f4f6b"
  line: "#cfdbe7"
  code-wash: "#eef3f8"
  danger: "#b4535a"
  warning: "#b7862f"
  success: "#4f7f64"
typography:
  headline:
    fontFamily: "Inter Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.375
  title:
    fontFamily: "Inter Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
  body:
    fontFamily: "Inter Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.7
    fontFeature: "\"cv11\", \"ss01\""
  body-small:
    fontFamily: "Inter Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Inter Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.43
  caption:
    fontFamily: "Inter Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.5
  metric:
    fontFamily: "Inter Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    fontFeature: "\"tnum\""
  code:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "0.8125rem"
    fontWeight: 400
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
spacing:
  control-y: "0.5rem"
  control-x: "0.875rem"
  gutter: "1rem"
  gutter-md: "1.5rem"
  turn-gap: "2.5rem"
  sidebar-width: "17.5rem"
  column-max: "48rem"
  answer-measure: "72ch"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0.5rem 0.875rem"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.surface}"
  button-primary-disabled:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.primary}"
  button-stop:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.primary}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0.5rem 0.875rem"
  button-stop-hover:
    backgroundColor: "{colors.page}"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.surface}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "0.375rem 0.75rem"
  model-badge:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.primary}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "0.125rem 0.5rem"
  model-picker:
    backgroundColor: "{colors.page}"
    rounded: "{rounded.md}"
    padding: "0.125rem"
  model-picker-option:
    textColor: "{colors.primary}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "0.375rem 0.625rem"
  model-picker-option-selected:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
  user-bubble:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "0.625rem 1rem"
  metrics-strip:
    backgroundColor: "#b2cbdf4d"
    textColor: "{colors.ink-soft}"
    typography: "{typography.metric}"
    rounded: "{rounded.md}"
    padding: "0.5rem 0.75rem"
  metrics-strip-open:
    backgroundColor: "#b2cbdf73"
  composer:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
  input-field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0.625rem 0.75rem"
  sidebar-item:
    textColor: "{colors.ink}"
    typography: "{typography.body-small}"
    rounded: "{rounded.md}"
    padding: "0.5rem 0.25rem 0.5rem 0.75rem"
  sidebar-item-active:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.primary}"
  status-chip:
    backgroundColor: "{colors.page}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0.25rem 0.625rem"
  role-chip:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.primary}"
    rounded: "{rounded.sm}"
    padding: "0.125rem 0.375rem"
---

# Design System: Fine Tuning LLM (Qwen 3.5 2B) RLHF

## Overview

**Creative North Star: "Buku Catatan Lab yang Tenang"**

Sistem ini adalah chatbot yang terasa familiar, tetapi setiap jawaban membawa buktinya sendiri di permukaan: identitas model muncul sebelum token pertama dan metrik muncul sesudah token terakhir, sejajar dengan isi jawaban, bukan tersembunyi di dropdown atau tooltip. Palet pastel blue monokromatik dari brief dipakai persis, sehingga layar terasa akademik dan tenang, dan satu-satunya warna yang "berbicara keras" adalah navy primary.

Kepadatan sedang dan lega: satu kolom pesan 48rem di atas permukaan putih yang mengambang di latar biru keabu-abuan, sidebar biru pucat di kiri, composer berbayang lembut di dasar. Semua ukuran berbasis rem karena aplikasi ini juga ditonton lewat proyektor; toggle "Teks besar" cukup menskalakan root.

Tanda khas sistem ini adalah tiga glyph model SVG buatan sendiri (cincin, cincin dengan inti, lingkar umpan balik dengan inti) yang tampil identik di pemilih model, kepala jawaban, dan strip metrik. Model dibedakan oleh bentuk dan label, tidak pernah oleh warna.

**Key Characteristics:**
- Palet brief monokromatik, navy sebagai satu-satunya suara kuat.
- Satu keluarga huruf (Inter Variable), angka tabular untuk semua metrik.
- Bukti di permukaan: badge model di atas jawaban, strip metrik di bawahnya.
- Glyph model yang sama di tiga tempat, berdenyut selama streaming.
- Datar dengan pelapisan tonal; bayangan hanya untuk composer dan kartu masuk.
- Seluruh skala berbasis rem, siap proyektor.

## Colors

Pastel blue monokromatik dengan satu navy tegas dan tiga warna status yang diredam.

### Primary
- **Navy Akademik** (primary): tombol utama, gelembung pengguna dengan teks putih, opsi pemilih yang terpilih, garis fokus, border input aktif, caret, judul halaman, ikon aksi, dan teks di atas accent.
- **Navy Dalam** (primary-hover): hanya keadaan hover tombol navy.

### Secondary
- **Biru Badge** (accent): badge model di kepala jawaban, chip peran Admin, caret streaming, dan seleksi teks. Teks di atasnya selalu navy dan pendek.
- **Biru Kabut** (muted): item percakapan terpilih, hover sidebar (60%), border composer dan input saat diam, garis pemisah kaki sidebar, scrollbar, tombol Kirim nonaktif, dan dasar strip metrik pada 30% (45% saat terbuka).

### Neutral
- **Latar Halaman** (page): latar aplikasi, wadah pemilih model, chip status GPU, skeleton, hover tombol sekunder.
- **Permukaan Putih** (surface): area chat, composer, kartu masuk/daftar, konfirmasi hapus.
- **Biru Sidebar** (sidebar): panel percakapan.
- **Tinta** (ink): teks utama.
- **Tinta Lembut** (ink-soft): teks sekunder, diwarnai dari navy agar kontras tetap 4.5:1 atau lebih di putih dan di sidebar.
- **Garis** (line): garis rambut 1px di header, tabel, dan kartu contoh pertanyaan.
- **Cuci Kode** (code-wash): latar kode inline, blok kode, dan kepala tabel di jawaban markdown.

### Status
- **Merah Bata** (danger): teks error, tombol Hapus, penghitung karakter di atas batas, latar peringatan error pada 10%.
- **Kuning Tanah** (warning): titik "Menyalakan model" dan latar pesan anggaran habis pada 12%.
- **Hijau Lumut** (success): titik "Model siap".

### Named Rules
**The Teks Putih Rule.** Teks putih hanya di atas isian gelap: primary, primary-hover, dan danger. Tidak pernah di atas accent, muted, sidebar, atau page.

**The Label Navy Rule.** Teks di atas accent (#98BAD5) selalu navy dan berupa label pendek: badge model dan chip Admin. Tidak ada paragraf di atas accent.

**The Tanpa Warna Model Rule.** Tidak ada warna per model. Baseline, SFT, dan RLHF dibedakan hanya oleh glyph dan label.

## Typography

**Body Font:** Inter Variable (dengan ui-sans-serif, system-ui, sans-serif), fitur `cv11` dan `ss01` aktif.
**Label/Mono Font:** monospace bawaan sistem, hanya untuk nilai `gen_config`.

**Character:** Satu keluarga sans yang jernih untuk semuanya; hierarki dibangun dari bobot (400, 500, 600, 650) dan ukuran kecil, bukan dari huruf display.

### Hierarchy
- **Headline** (600, 1.25rem, 1.375): judul halaman masuk dan judul keadaan kosong. Warna navy.
- **Title** (600, 1rem): judul percakapan di header. Navy, dipotong satu baris.
- **Body** (400, 1rem, 1.7, maksimal 72ch): isi jawaban dan gelembung pengguna. Judul di dalam jawaban memakai 650 pada 1.25rem, 1.125rem, dan 1rem.
- **Body kecil** (400 atau 500, 0.9375rem): item sidebar, pesan menunggu, error, kartu contoh, tabel di jawaban.
- **Label** (600, 0.875rem): tombol, opsi pemilih, badge model, chip status.
- **Caption** (400, 0.8125rem): catatan di bawah composer dan nilai `gen_config` (mono).

### Named Rules
**The Angka Tabular Rule.** Setiap angka metrik, penghitung karakter, dan detik cold start memakai angka tabular agar kolom tidak bergoyang saat berubah.

**The Rem Saja Rule.** Semua ukuran huruf dan jarak memakai rem atau em. "Teks besar" menskalakan root ke 118.75% untuk proyektor; nilai px untuk teks akan memutus toggle itu.

## Layout

Di desktop (md, 768px ke atas): sidebar tetap 17.5rem di kiri, lalu area chat putih yang mengambang dengan inset 0.5rem dari atas, bawah, dan kanan. Area chat berisi header tipis (judul dan chip status GPU) dengan garis bawah 1px, kolom pesan yang digulir, dan composer di dasar. Kolom pesan dan composer berbagi lebar maksimal 48rem dan berada di tengah.

Ritme: antargiliran 2.5rem; di dalam giliran 1.25rem antara gelembung pengguna dan jawaban; badge model berjarak 0.75rem dari isi; strip metrik 1rem di bawah jawaban. Gutter horizontal 1rem di ponsel dan 1.5rem di desktop. Gelembung pengguna rata kanan dengan lebar maksimal 85%; jawaban rata kiri tanpa gelembung.

Di bawah md, sidebar menjadi drawer modal dari kiri dengan tirai tinta 30%, dibuka dari tombol menu di header; Escape menutupnya dan fokus kembali ke tombol menu. Di bawah sm (640px), Kirim dan Hentikan hanya ikon (label tetap ada untuk pembaca layar) sehingga pemilih model dan tombol kirim muat dalam satu baris di ponsel. Di lg (1024px) detail metrik menjadi dua kolom (metrik dan pengaturan decoding) dan chip GPU menampilkan keterangan panjang.

## Elevation & Depth

Sistem ini datar. Kedalaman dibangun dari pelapisan tonal: page di bawah, sidebar dan permukaan putih di atasnya, lalu muted dan page sebagai isian di dalam komponen. Bayangan hanya ada di dua tempat: composer (permukaan input utama) dan kartu masuk/daftar, keduanya memakai bayangan navy yang sama. Drawer ponsel memakai bayangan besar karena ia lapisan modal di atas konten.

### Shadow Vocabulary
- **Bayangan composer** (`box-shadow: 0 2px 10px -2px rgb(48 70 117 / 0.16), 0 1px 2px rgb(48 70 117 / 0.08)`): composer dan kartu formulir masuk/daftar.

### Named Rules
**The Satu Bayangan Rule.** Hanya composer dan kartu formulir yang berbayang. Pesan, badge, strip metrik, dan item daftar tetap datar; pemisahan memakai isian tonal atau garis rambut 1px.

## Shapes

Sudut membulat kecil dalam tiga langkah: 4px untuk elemen kecil di dalam wadah (badge, opsi pemilih, tombol ikon, tombol konfirmasi), 6px untuk kontrol dan wadah menengah (tombol utama, input, item sidebar, strip metrik, chip status, tabel), dan 8px untuk permukaan besar (area chat, composer, gelembung pengguna, kartu formulir). Gelembung pengguna memakai sudut kanan bawah 4px sebagai ekor. Titik status berupa lingkaran penuh 0.5rem; status "mati" hanya garis navy 60% tanpa isi. Garis selalu 1px.

## Components

### Buttons
Tegas tetapi kecil; navy penuh untuk satu aksi utama per area.
- **Shape:** sudut 6px.
- **Primary:** navy dengan teks putih, label 600 0.875rem, padding 0.5rem 0.875rem; ikon 1rem dengan jarak 0.5rem. Hover ke primary-hover, transisi warna.
- **Disabled:** isian muted dengan teks navy 70%, kursor not-allowed. Tidak pernah teks putih di atas muted.
- **Hentikan:** menggantikan Kirim selama streaming; border navy 1px, teks navy, ikon kotak terisi, hover ke page.
- **Danger:** tombol Hapus di konfirmasi sidebar, isian danger dengan teks putih, sudut 4px.
- **Tersier:** teks navy tanpa isian (Batal, Kirim ulang), hover ke page atau garis bawah.

### Chips
- **Badge model:** isian accent, teks navy 600 0.875rem, glyph 1.3em, sudut 4px. Satu-satunya tempat label model tampil berwarna.
- **Chip status GPU:** isian page, titik 0.5rem (success siap, warning berdenyut saat menyala, cincin navy saat mati) dan teks tinta.
- **Chip Admin:** accent dengan teks navy 0.75rem, sudut 4px.

### Inputs / Fields
- **Style:** putih, border muted 1px, sudut 6px, padding 0.625rem 0.75rem, teks 1rem; placeholder ink-soft 80%.
- **Focus:** border dan outline 2px navy. Caret navy di semua input.
- **Error:** pesan di bawah formulir dengan latar danger 10% dan teks danger.

### Composer
Permukaan putih bersudut 8px dengan border muted dan bayangan composer; border menjadi navy saat fokus di dalamnya. Textarea tumbuh otomatis hingga 15rem. Baris bawah: pemilih model di kiri, penghitung dan tombol kirim di kanan.
- **Penghitung karakter:** hanya muncul setelah 1.500 karakter (75% dari batas 2.000) agar composer tetap sepi. Di atas 2.000 berubah menjadi danger tebal dan Kirim nonaktif.
- **Pesan terblokir:** misalnya anggaran habis, tampil di atas composer dengan latar warning 12% dan teks tinta.

### Model Picker
Radiogroup tersegmentasi: wadah page dengan padding 0.125rem; tiap opsi glyph 1.1em dan label navy 600. Opsi terpilih berisi navy dengan teks putih; hover opsi lain ke putih. RLHF yang belum tersedia tampil 50% dan tidak bisa dipilih.

### Navigation
Sidebar biru 17.5rem: nama aplikasi navy 600, tombol Percakapan baru selebar panel, daftar percakapan (item 0.9375rem, hover muted 60%, terpilih muted penuh dengan teks navy). Aksi ganti judul dan hapus muncul saat hover atau fokus, selalu terlihat pada item aktif. Ganti judul dan konfirmasi hapus terjadi di tempat, di dalam item. Kaki dipisah garis muted: nama pengguna, saklar Teks besar, Kebijakan privasi, Keluar.

### Glyph Model (signature)
Tiga SVG 20x20 dengan stroke 1.8 seragam dan `currentColor`: Baseline cincin kosong, SFT cincin dengan inti, RLHF lingkar umpan balik berpanah dengan inti. Ukuran 1.1em di mana pun, kecuali di badge jawaban 1.3em agar terbaca di proyektor. Glyph di badge berdenyut (opacity 1 ke 0.35, 1.1s) selama menunggu dan streaming.

### Jawaban dan Strip Metrik (signature)
Jawaban tanpa gelembung: badge model dan label status (Menulis jawaban, Dihentikan, Terpotong di batas token, Gagal) di atas, markdown di bawah dengan caret accent berkedip selama streaming. Tabel di jawaban dibungkus garis 1px bersudut 6px dengan kepala code-wash. Strip metrik adalah disclosure: dasar muted 30% (45% saat terbuka) agar tetap tenang di bawah setiap jawaban, bukan muted penuh. Baris ringkasnya hanya menampilkan glyph model, dengan label model di sr-only karena badge di atas sudah menyebut model; lalu token/dtk, TTFT, token, biaya dalam angka tabular, dan "Detail" navy di kanan. Detail berisi daftar metrik rata kanan dan pengaturan decoding dalam mono.

### Keadaan menunggu
Teks status tinta (mengirim, posisi antrean, atau "Model sedang dinyalakan" dengan detik berjalan) di atas dua garis skeleton page yang berdenyut.

### Motion
Masuk giliran: naik 4px dan memudar dalam 200ms dengan `cubic-bezier(0.16, 1, 0.3, 1)`. Denyut glyph dan caret berkedip hanya selama streaming. Semua animasi mati saat `prefers-reduced-motion: reduce`.

## Do's and Don'ts

### Do:
- **Do** memakai navy primary (#304675) untuk satu aksi utama per area, fokus, dan input aktif.
- **Do** menaruh badge model di atas setiap jawaban dan strip metrik di bawahnya, dengan glyph yang sama seperti di pemilih.
- **Do** memakai angka tabular untuk setiap angka yang berubah.
- **Do** menulis semua ukuran dalam rem atau em agar "Teks besar" (118.75%) menskalakan seluruh layar.
- **Do** menaruh gaya elemen global di `@layer base` agar utilitas tetap bisa menimpanya.
- **Do** memisahkan permukaan dengan isian tonal dan garis rambut 1px.
- **Do** mematikan semua animasi saat pengguna meminta gerak dikurangi.

### Don't:
- **Don't** menaruh teks putih di atas biru terang (accent, muted, sidebar, page).
- **Don't** menaruh apa pun selain label navy pendek di atas accent (#98BAD5).
- **Don't** memberi warna berbeda per model; bedakan dengan glyph dan label.
- **Don't** memakai muted penuh untuk strip metrik; tetap 30% (45% saat terbuka).
- **Don't** menambah bayangan pada pesan, badge, atau item daftar.
- **Don't** memakai gradasi; palet tetap datar dan monokromatik.
- **Don't** memakai em dash di teks UI.
