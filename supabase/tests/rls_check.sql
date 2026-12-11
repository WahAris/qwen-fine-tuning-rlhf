-- Uji RLS, grant, trigger, dan view. Semua di dalam satu transaksi lalu di-ROLLBACK,
-- jadi aman dijalankan di SQL editor proyek Supabase (setelah migration + seed) maupun lokal.
-- Gagal = error "GAGAL: ..." (SQLSTATE U0001). Lulus = hanya NOTICE "OK: ...".

begin;

do $$ begin
  if not exists (select 1 from public.app_settings) then
    raise exception 'GAGAL: seed.sql belum dijalankan (app_settings kosong)' using errcode = 'U0001';
  end if;
  if not exists (select 1 from private.secrets where key = 'export_salt') then
    raise exception 'GAGAL: seed.sql belum dijalankan (salt ekspor belum ada)' using errcode = 'U0001';
  end if;
  raise notice 'OK: seed sudah dijalankan';
end $$;

-- ---------- data uji (sebagai pemilik database) ----------
insert into private.admin_emails (email) values ('admin@uji.local');

do $$ begin
  insert into auth.users (id, email, raw_user_meta_data)
  values ('99999999-0000-0000-0000-000000000009', 'x@uji.local', '{"display_name":"X"}');
  raise exception 'GAGAL: daftar tanpa persetujuan diterima' using errcode = 'U0001';
exception when raise_exception then raise notice 'OK: daftar tanpa persetujuan ditolak';
end $$;

do $$ begin
  insert into auth.users (id, email, raw_user_meta_data)
  values ('99999999-0000-0000-0000-000000000009', 'x@uji.local', '{"consent":true,"display_name":"  "}');
  raise exception 'GAGAL: daftar tanpa nama diterima' using errcode = 'U0001';
exception when raise_exception then raise notice 'OK: daftar tanpa nama ditolak';
end $$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@uji.local',     '{"consent":true,"display_name":"Pengguna A"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@uji.local',     '{"consent":true,"display_name":"Pengguna B"}'),
  ('adadadad-0000-0000-0000-000000000003', 'ADMIN@uji.local', '{"consent":true,"display_name":"Admin"}');

do $$ begin
  if (select role from public.profiles where id = 'adadadad-0000-0000-0000-000000000003') <> 'admin'
     or (select role from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001') <> 'user' then
    raise exception 'GAGAL: role dari admin_emails salah' using errcode = 'U0001';
  end if;
  raise notice 'OK: role admin dari admin_emails (email tidak peka huruf besar)';
end $$;

insert into public.container_sessions (id, gpu_type, cpu_cores, memory_gib, started_at, load_ms,
  last_heartbeat_at, est_cost_usd)
values ('f0000000-0000-0000-0000-000000000001', 'NVIDIA A100-SXM4-40GB', 2, 12,
  now() - interval '5 minutes', 52000, now(), 0.19);

create function pg_temp.turn(p_user uuid, p_conv uuid, p_req uuid, p_prompt text) returns jsonb
language sql as $$
  select jsonb_build_object(
    'user_id', p_user, 'conversation_id', p_conv, 'request_id', p_req,
    'prompt', p_prompt, 'model_variant', 'sft',
    'assistant', jsonb_build_object(
      'content', 'Jawaban uji', 'prompt_tokens', 20, 'completion_tokens', 40, 'queue_ms', 0,
      'ttft_ms', 80, 'total_ms', 1200, 'tokens_per_sec', 33.3, 'gpu_type', 'NVIDIA A100-SXM4-40GB',
      'gpu_mem_peak_mb', 4300, 'est_cost_usd', 0.0007, 'status', 'selesai',
      'container_session_id', 'f0000000-0000-0000-0000-000000000001',
      'gen_config', jsonb_build_object('no_repeat_ngram_size', 6, 'repetition_penalty', 1.1)))
$$;

-- record_turn sebagai service_role
set local role service_role;
select public.record_turn(pg_temp.turn('aaaaaaaa-0000-0000-0000-000000000001',
  'c0000000-0000-0000-0000-00000000000a', 'e0000000-0000-0000-0000-0000000000a1',
  E'  Jelaskan   validitas\ninternal dan eksternal dalam penelitian kuantitatif secara ringkas'));
reset role;

select public.record_turn(pg_temp.turn('bbbbbbbb-0000-0000-0000-000000000002',
  'c0000000-0000-0000-0000-00000000000b', 'e0000000-0000-0000-0000-0000000000b1', 'Prompt B'));

-- retry request yang sama tidak menggandakan baris
select public.record_turn(pg_temp.turn('bbbbbbbb-0000-0000-0000-000000000002',
  'c0000000-0000-0000-0000-00000000000b', 'e0000000-0000-0000-0000-0000000000b1', 'Prompt B'));

do $$ begin
  if (select count(*) from public.messages where request_id = 'e0000000-0000-0000-0000-0000000000b1') <> 2 then
    raise exception 'GAGAL: record_turn tidak idempoten' using errcode = 'U0001';
  end if;
  if (select title from public.conversations where id = 'c0000000-0000-0000-0000-00000000000a')
     <> 'Jelaskan validitas internal dan eksternal dalam…' then
    raise exception 'GAGAL: judul otomatis salah: %',
      (select title from public.conversations where id = 'c0000000-0000-0000-0000-00000000000a')
      using errcode = 'U0001';
  end if;
  if private.auto_title('Pendek saja') <> 'Pendek saja'
     or private.auto_title(repeat('a', 60)) <> repeat('a', 49) || '…'
     or private.auto_title(repeat('x', 45) || ' kata berikutnya') <> repeat('x', 45) || ' kata…'
     or private.auto_title(repeat('y', 50) || ' sisa') <> repeat('y', 50) || '…' then
    raise exception 'GAGAL: auto_title salah' using errcode = 'U0001';
  end if;
  raise notice 'OK: record_turn idempoten, judul otomatis dipotong di batas kata';
end $$;

-- konteks opsional disimpan di baris pesan pengguna
select public.record_turn(pg_temp.turn('bbbbbbbb-0000-0000-0000-000000000002',
  'c0000000-0000-0000-0000-00000000000b', 'e0000000-0000-0000-0000-0000000000b2', 'Dengan konteks')
  || '{"context": "Paragraf konteks."}'::jsonb);

do $$ begin
  if (select context from public.messages where request_id = 'e0000000-0000-0000-0000-0000000000b2' and role = 'user')
     is distinct from 'Paragraf konteks.'
     or (select context from public.messages where request_id = 'e0000000-0000-0000-0000-0000000000b1' and role = 'user') is not null then
    raise exception 'GAGAL: konteks tidak tersimpan dengan benar' using errcode = 'U0001';
  end if;
  begin
    perform public.record_turn(pg_temp.turn('bbbbbbbb-0000-0000-0000-000000000002',
      'c0000000-0000-0000-0000-00000000000b', 'e0000000-0000-0000-0000-0000000000b3', 'x')
      || jsonb_build_object('context', repeat('k', 8001)));
    raise exception 'GAGAL: konteks 8001 karakter diterima' using errcode = 'U0001';
  exception when check_violation then null;
  end;
  raise notice 'OK: konteks tersimpan; konteks lebih dari 8000 karakter ditolak';
end $$;

do $$ begin
  perform public.record_turn(pg_temp.turn('aaaaaaaa-0000-0000-0000-000000000001',
    'c0000000-0000-0000-0000-00000000000b', 'e0000000-0000-0000-0000-0000000000a9', 'menyusup'));
  raise exception 'GAGAL: A bisa menulis ke percakapan B' using errcode = 'U0001';
exception when raise_exception then raise notice 'OK: menulis ke percakapan orang lain ditolak';
end $$;

do $$ begin
  perform public.record_turn(pg_temp.turn('aaaaaaaa-0000-0000-0000-000000000001',
    'c0000000-0000-0000-0000-00000000000a', 'e0000000-0000-0000-0000-0000000000a8', repeat('x', 2001)));
  raise exception 'GAGAL: prompt 2001 karakter diterima' using errcode = 'U0001';
exception when check_violation then raise notice 'OK: prompt lebih dari 2000 karakter ditolak';
end $$;

-- ---------- sebagai anon ----------
set local role anon;
do $$ begin
  perform 1 from public.conversations;
  raise exception 'GAGAL: anon bisa membaca conversations' using errcode = 'U0001';
exception when insufficient_privilege then raise notice 'OK: anon tidak bisa membaca conversations';
end $$;
do $$ begin
  perform 1 from public.v_budget_status;
  raise exception 'GAGAL: anon bisa membaca v_budget_status' using errcode = 'U0001';
exception when insufficient_privilege then raise notice 'OK: anon tidak bisa membaca view';
end $$;
reset role;

-- ---------- sebagai pengguna A ----------
select set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
set local role authenticated;

do $$ begin
  if (select count(*) from public.conversations) <> 1 then
    raise exception 'GAGAL: A melihat % percakapan', (select count(*) from public.conversations) using errcode = 'U0001';
  end if;
  if (select count(*) from public.messages) <> 2 then
    raise exception 'GAGAL: A melihat % pesan', (select count(*) from public.messages) using errcode = 'U0001';
  end if;
  if (select count(*) from public.profiles) <> 1 then
    raise exception 'GAGAL: A melihat profil orang lain' using errcode = 'U0001';
  end if;
  raise notice 'OK: A hanya melihat data miliknya';
end $$;

do $$ begin
  insert into public.messages (request_id, conversation_id, user_id, role, content, model_variant)
  values (gen_random_uuid(), 'c0000000-0000-0000-0000-00000000000a',
          'aaaaaaaa-0000-0000-0000-000000000001', 'user', 'palsu', 'sft');
  raise exception 'GAGAL: A bisa insert messages' using errcode = 'U0001';
exception when insufficient_privilege then raise notice 'OK: A tidak bisa insert messages';
end $$;

do $$ begin
  update public.messages set est_cost_usd = 0;
  raise exception 'GAGAL: A bisa mengubah metrik' using errcode = 'U0001';
exception when insufficient_privilege then raise notice 'OK: A tidak bisa mengubah metrik';
end $$;

do $$ begin
  delete from public.messages;
  raise exception 'GAGAL: A bisa menghapus messages' using errcode = 'U0001';
exception when insufficient_privilege then raise notice 'OK: A tidak bisa menghapus messages';
end $$;

do $$ begin
  update public.profiles set role = 'admin';
  raise exception 'GAGAL: A bisa mengubah role' using errcode = 'U0001';
exception when insufficient_privilege then raise notice 'OK: A tidak bisa mengubah role';
end $$;

update public.profiles set display_name = 'A Baru';
update public.conversations set title = 'Judul baru A';

do $$ begin
  update public.conversations set deleted_at = now();
  raise exception 'GAGAL: A bisa mengisi deleted_at langsung' using errcode = 'U0001';
exception when insufficient_privilege then raise notice 'OK: deleted_at hanya lewat RPC';
end $$;

do $$ begin
  update public.conversations set user_id = 'bbbbbbbb-0000-0000-0000-000000000002';
  raise exception 'GAGAL: A bisa memindahkan percakapan' using errcode = 'U0001';
exception when insufficient_privilege then raise notice 'OK: A tidak bisa mengubah pemilik percakapan';
end $$;

-- A mencoba mengganti judul percakapan B: tidak ada baris yang berubah (dicek di bawah)
update public.conversations set title = 'dibajak' where id = 'c0000000-0000-0000-0000-00000000000b';

-- feedback: boleh untuk jawaban sendiri, tidak untuk jawaban B
insert into public.feedback (message_id, user_id, value)
select id, 'aaaaaaaa-0000-0000-0000-000000000001', 1 from public.messages where role = 'assistant';

do $$ begin
  if (select count(*) from public.app_settings) <> 0 then
    raise exception 'GAGAL: A bisa membaca app_settings' using errcode = 'U0001';
  end if;
  if (select count(*) from public.container_sessions) <> 0 then
    raise exception 'GAGAL: A bisa membaca container_sessions' using errcode = 'U0001';
  end if;
  if (select count(*) from public.v_container_cost_monthly) <> 0 then
    raise exception 'GAGAL: A bisa membaca biaya container' using errcode = 'U0001';
  end if;
  if (select count(*) from public.v_budget_status) <> 1 then
    raise exception 'GAGAL: A melihat % baris v_budget_status (harus 1)',
      (select count(*) from public.v_budget_status) using errcode = 'U0001';
  end if;
  if (select count(*) from public.v_gpu_status) <> 1 then
    raise exception 'GAGAL: A tidak bisa membaca v_gpu_status' using errcode = 'U0001';
  end if;
  if not (select alive from public.v_gpu_status) then
    raise exception 'GAGAL: v_gpu_status tidak melihat heartbeat baru' using errcode = 'U0001';
  end if;
  raise notice 'OK: A tidak bisa membaca pengaturan/biaya container, tapi bisa membaca status anggaran dan GPU';
end $$;

update public.app_settings set budget_limit_usd = 30;   -- harus tidak berpengaruh (dicek admin)

do $$ begin
  perform * from public.export_turns('2000-01-01', '2100-01-01');
  raise exception 'GAGAL: A bisa ekspor' using errcode = 'U0001';
exception when insufficient_privilege then raise notice 'OK: ekspor khusus admin';
end $$;

do $$ begin
  perform public.record_turn('{}'::jsonb);
  raise exception 'GAGAL: A bisa memanggil record_turn' using errcode = 'U0001';
exception when insufficient_privilege then raise notice 'OK: A tidak bisa memanggil record_turn';
end $$;

-- soft delete: percakapan dan pesannya hilang, biaya tetap terhitung di penggunaan
select public.soft_delete_conversation('c0000000-0000-0000-0000-00000000000a');
select public.soft_delete_conversation('c0000000-0000-0000-0000-00000000000b');  -- milik B: tidak berpengaruh

do $$ begin
  if (select count(*) from public.conversations) <> 0 or (select count(*) from public.messages) <> 0 then
    raise exception 'GAGAL: percakapan yang dihapus masih terlihat' using errcode = 'U0001';
  end if;
  if (select count(*) from public.v_usage_daily) <> 1
     or (select sum(cost_usd) from public.v_usage_daily) <> 0.0007 then
    raise exception 'GAGAL: penggunaan A salah setelah soft delete' using errcode = 'U0001';
  end if;
  raise notice 'OK: soft delete menyembunyikan percakapan, biaya tetap terhitung';
end $$;
reset role;

-- ---------- sebagai pengguna B ----------
select set_config('uji.msg_a', (select id::text from public.messages
  where request_id = 'e0000000-0000-0000-0000-0000000000a1' and role = 'assistant'), true);
select set_config('request.jwt.claims',
  '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
set local role authenticated;

do $$ begin
  if (select title from public.conversations) <> 'Prompt B' then
    raise exception 'GAGAL: judul B diubah oleh A' using errcode = 'U0001';
  end if;
  if (select count(*) from public.conversations) <> 1 then
    raise exception 'GAGAL: soft delete A menghapus percakapan B' using errcode = 'U0001';
  end if;
  raise notice 'OK: A tidak bisa mengubah atau menghapus percakapan B';
end $$;

do $$ begin
  -- id jawaban B sendiri dipakai, tapi diklaim sebagai milik A: with check harus menolak
  insert into public.feedback (message_id, user_id, value)
  select id, 'aaaaaaaa-0000-0000-0000-000000000001', -1 from public.messages where role = 'assistant';
  raise exception 'GAGAL: B bisa menulis feedback atas nama A' using errcode = 'U0001';
exception when insufficient_privilege then raise notice 'OK: B tidak bisa menulis feedback atas nama orang lain';
end $$;

do $$ begin
  -- id jawaban A (disimpan sebelum berganti role) dengan user_id B: B bukan pemilik jawaban
  insert into public.feedback (message_id, user_id, value)
  values (current_setting('uji.msg_a')::uuid, 'bbbbbbbb-0000-0000-0000-000000000002', -1);
  raise exception 'GAGAL: B bisa memberi feedback untuk jawaban A' using errcode = 'U0001';
exception when insufficient_privilege then raise notice 'OK: B tidak bisa memberi feedback untuk jawaban orang lain';
end $$;
reset role;

do $$ begin
  if (select count(*) from public.feedback) <> 1 then
    raise exception 'GAGAL: jumlah feedback %', (select count(*) from public.feedback) using errcode = 'U0001';
  end if;
  raise notice 'OK: feedback A tersimpan, feedback B ditolak';
end $$;

-- ---------- sebagai admin ----------
select set_config('request.jwt.claims',
  '{"sub":"adadadad-0000-0000-0000-000000000003","role":"authenticated"}', true);
set local role authenticated;

do $$ begin
  if (select budget_limit_usd from public.app_settings) <> 25 then
    raise exception 'GAGAL: pengguna biasa berhasil mengubah app_settings' using errcode = 'U0001';
  end if;
  if (select count(distinct user_id) from public.v_usage_daily) <> 2 then
    raise exception 'GAGAL: admin tidak melihat penggunaan semua pengguna' using errcode = 'U0001';
  end if;
  if (select count(*) from public.profiles) <> 3 then
    raise exception 'GAGAL: admin tidak melihat semua profil' using errcode = 'U0001';
  end if;
  if (select sessions from public.v_container_cost_monthly) <> 1 then
    raise exception 'GAGAL: admin tidak melihat biaya container' using errcode = 'U0001';
  end if;
  raise notice 'OK: admin melihat ringkasan semua pengguna dan biaya container';
end $$;

do $$ begin
  update public.app_settings set repetition_penalty = 1.5;
  raise exception 'GAGAL: repetition_penalty 1,5 diterima' using errcode = 'U0001';
exception when check_violation then raise notice 'OK: repetition_penalty di luar 1,0 sampai 1,3 ditolak';
end $$;
do $$ begin
  update public.app_settings set no_repeat_ngram_size = 2;
  raise exception 'GAGAL: no_repeat_ngram_size 2 diterima' using errcode = 'U0001';
exception when check_violation then raise notice 'OK: no_repeat_ngram_size 2 ditolak';
end $$;
do $$ begin
  update public.app_settings set max_new_tokens = 4096;
  raise exception 'GAGAL: max_new_tokens 4096 diterima' using errcode = 'U0001';
exception when check_violation then raise notice 'OK: max_new_tokens di luar 64 sampai 2048 ditolak';
end $$;

update public.app_settings set no_repeat_ngram_size = 0, repetition_penalty = 1.2;
update public.app_settings set settings_locked = true;

do $$ begin
  update public.app_settings set repetition_penalty = 1.1;
  raise exception 'GAGAL: perubahan saat terkunci diterima' using errcode = 'U0001';
exception when raise_exception then raise notice 'OK: perubahan saat terkunci ditolak';
end $$;
do $$ begin
  update public.app_settings set settings_locked = false, repetition_penalty = 1.1;
  raise exception 'GAGAL: buka kunci sekaligus ubah nilai diterima' using errcode = 'U0001';
exception when raise_exception then raise notice 'OK: buka kunci harus update tersendiri';
end $$;
update public.app_settings set budget_limit_usd = 20;   -- anggaran tetap bisa diubah saat terkunci
update public.app_settings set settings_locked = false;

do $$ begin
  if (select updated_by from public.app_settings) <> 'adadadad-0000-0000-0000-000000000003' then
    raise exception 'GAGAL: updated_by tidak terisi' using errcode = 'U0001';
  end if;
  if (select count(*) from public.export_turns('2000-01-01', '2100-01-01')) <> 3 then
    raise exception 'GAGAL: ekspor admin tidak 3 baris' using errcode = 'U0001';
  end if;
  if not exists (select 1 from public.export_turns('2000-01-01', '2100-01-01') e where e.context = 'Paragraf konteks.') then
    raise exception 'GAGAL: konteks tidak ikut diekspor' using errcode = 'U0001';
  end if;
  if (select count(*) from public.export_turns('2000-01-01', '2100-01-01', '{"no_repeat_ngram_size": 0}')) <> 0 then
    raise exception 'GAGAL: filter gen_config tidak bekerja' using errcode = 'U0001';
  end if;
  if exists (select 1 from public.export_turns('2000-01-01', '2100-01-01') e
             where e.user_hash like '%aaaaaaaa%' or length(e.user_hash) <> 64) then
    raise exception 'GAGAL: user_id tidak di-hash' using errcode = 'U0001';
  end if;
  raise notice 'OK: kunci pengaturan, updated_by, ekspor + filter gen_config, hash identitas';
end $$;
reset role;

-- ---------- sinkron admin_emails ----------
delete from private.admin_emails where email = 'admin@uji.local';
do $$ begin
  if (select role from public.profiles where id = 'adadadad-0000-0000-0000-000000000003') <> 'user' then
    raise exception 'GAGAL: role admin tidak dicabut' using errcode = 'U0001';
  end if;
  raise notice 'OK: menghapus email dari admin_emails mencabut role admin';
end $$;

do $$ begin raise notice 'SEMUA UJI LULUS'; end $$;

rollback;
