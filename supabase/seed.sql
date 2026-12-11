-- Jalankan sekali setelah migration (SQL editor Supabase).

insert into public.app_settings (id) values (true) on conflict (id) do nothing;

insert into private.secrets (key, value)
values ('export_salt', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (key) do nothing;

-- Daftar admin: harus sama dengan ADMIN_EMAILS di Modal Secret. Huruf kecil semua.
-- Boleh dijalankan sebelum atau sesudah admin mendaftar; role disinkronkan otomatis.
-- insert into private.admin_emails (email) values ('emailkamu@contoh.com');
