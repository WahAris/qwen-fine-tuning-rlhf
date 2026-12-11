# Setup (Fase 0 dan 1)

Langkah yang harus kamu lakukan sendiri karena memakai akunmu. Centang sambil jalan.

## 1. Supabase

1. Buat proyek baru di [supabase.com](https://supabase.com), region **Southeast Asia (Singapore)**. Simpan password database.
2. **Authentication > Sign In / Providers > Email:** aktifkan Email, **matikan "Confirm email"**.
3. **Authentication > URL Configuration:**
   - Site URL: `http://localhost:5173`
   - Redirect URLs: `http://localhost:5173/**` dan `http://localhost:4173/**`
4. **SQL Editor:** jalankan berurutan, satu file per eksekusi:
   1. `supabase/migrations/0001_schema.sql`
   2. `supabase/migrations/0002_functions.sql`
   3. `supabase/migrations/0003_rls.sql`
   4. `supabase/migrations/0004_views.sql`
   5. `supabase/migrations/0005_admin_check.sql`
   6. `supabase/migrations/0006_auto_title.sql`
   7. `supabase/migrations/0007_context.sql`
   8. `supabase/seed.sql`
5. Masukkan email admin (huruf kecil, sama dengan `ADMIN_EMAILS` di Modal Secret nanti):
   ```sql
   insert into private.admin_emails (email) values ('emailkamu@contoh.com');
   ```
6. Jalankan `supabase/tests/rls_check.sql` di SQL Editor. Hasil yang benar berakhir dengan `SEMUA UJI LULUS`. Semua data uji di-rollback, jadi database tetap bersih.
7. Catat dari **Project Settings > API Keys** (dipakai di fase berikutnya):
   - Project URL
   - publishable/anon key (untuk frontend)
   - secret/service_role key (hanya untuk Modal Secret, **jangan** masuk frontend)

## 2. Modal

CLI `modal` sudah terpasang dan login. Buat Volume dan Secret.

**PowerShell** (terminal bawaan VS Code). Ketik satu per satu, perintah kedua dalam satu baris, dan ganti nilai contoh dengan nilai aslimu:

```powershell
modal volume create qwen-akademik-weights
modal secret create qwen-akademik-secrets SUPABASE_URL=https://abcdxyz.supabase.co SUPABASE_SERVICE_ROLE_KEY=isi_kunci_secret HF_TOKEN=hf_isi_token ADMIN_EMAILS=emailkamu@gmail.com
```

**Bash** (Git Bash atau Colab). Ganti setiap `<...>`, termasuk tanda kurungnya:

```bash
modal volume create qwen-akademik-weights
modal secret create qwen-akademik-secrets \
  SUPABASE_URL=https://<project-ref>.supabase.co \
  SUPABASE_SERVICE_ROLE_KEY=<secret key> \
  HF_TOKEN=<token Hugging Face, read> \
  ADMIN_EMAILS=emailkamu@contoh.com
```

## 2b. Unggah adapter SFT ke Volume (Fase 2)

Pilih salah satu:

- **Dari Colab** (adapter ada di Google Drive): ikuti komentar di `scripts/upload_sft_adapter.sh`. Token Modal untuk Colab dibuat di modal.com > **Settings > API Tokens** (pastikan workspace yang sama dengan tempat app di-deploy).
- **Dari laptop:** unduh folder `sft_adapter` dari Drive (klik kanan > Download, lalu ekstrak zip), kemudian di Git Bash:
  ```bash
  bash scripts/upload_sft_adapter.sh "/c/Users/<nama>/Downloads/sft_adapter"
  ```
  Atau di PowerShell:
  ```powershell
  modal volume put --force qwen-akademik-weights "C:\Users\<nama>\Downloads\sft_adapter" /sft_adapter
  ```

Folder harus berisi minimal `adapter_config.json`, `adapter_model.safetensors`, dan file tokenizer.

## 3. Golden test (Colab)

1. Unggah `scripts/colab_golden_reference.py` ke Colab, lalu ikuti langkah di docstring-nya. Pakai lingkungan yang sama seperti saat evaluasi SFT.
2. Ganti 5 prompt draf di `PROMPTS` dengan prompt dari set evaluasimu bila ada.
3. Jalankan di runtime yang biasa kamu pakai, dan bila memungkinkan sekali lagi di runtime A100.
4. Salin file `golden_<GPU>.json` yang dihasilkan ke `scripts/golden/`.

Catatan: file JSON mencatat apakah `flash-linear-attention` terpasang di Colab. Kalau evaluasi dulu berjalan tanpa paket itu, output Colab dan Modal bisa berbeda beberapa token karena jalur kernelnya berbeda, bukan karena model salah dimuat.

## Uji migration di laptop (opsional)

Kalau Postgres lokal ada di `C:\Program Files\PostgreSQL\18`:

```bash
bash supabase/tests/run_local.sh
```

Skrip ini membuat cluster sementara di port 54329, menjalankan shim Supabase, semua migration, seed, dan `rls_check.sql`, lalu menghapus cluster itu lagi.
