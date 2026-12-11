-- 0002: trigger dan fungsi RPC.

-- Profil dibuat otomatis saat daftar; daftar ditolak tanpa persetujuan atau tanpa nama.
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce((new.raw_user_meta_data->>'consent')::boolean, false) is not true then
    raise exception 'Persetujuan penyimpanan data wajib dicentang';
  end if;
  if nullif(btrim(new.raw_user_meta_data->>'display_name'), '') is null then
    raise exception 'Nama tampilan wajib diisi';
  end if;
  insert into public.profiles (id, display_name, role, consent_at, consent_version)
  values (
    new.id,
    left(btrim(new.raw_user_meta_data->>'display_name'), 80),
    case when exists (select 1 from private.admin_emails a where a.email = lower(new.email))
         then 'admin' else 'user' end,
    now(),
    coalesce(new.raw_user_meta_data->>'consent_version', 'v1'));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- Mengubah private.admin_emails (hanya lewat SQL editor) menyinkronkan role.
create or replace function private.sync_admin_roles() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles p set role =
    case when exists (select 1 from private.admin_emails a
                      join auth.users u on lower(u.email) = a.email
                      where u.id = p.id)
         then 'admin' else 'user' end
  where true;
  return null;
end $$;

create trigger admin_emails_changed after insert or update or delete on private.admin_emails
  for each statement execute function private.sync_admin_roles();

-- Kunci pengaturan: saat terkunci, parameter decoding tidak bisa diubah.
-- Membuka kunci harus update tersendiri, tidak bisa sekaligus mengubah nilai.
create or replace function private.guard_settings() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.settings_locked and
     (new.repetition_penalty, new.no_repeat_ngram_size, new.max_new_tokens)
     is distinct from (old.repetition_penalty, old.no_repeat_ngram_size, old.max_new_tokens) then
    raise exception 'Pengaturan sedang dikunci untuk pengambilan data';
  end if;
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end $$;

create trigger app_settings_guard before update on public.app_settings
  for each row execute function private.guard_settings();

-- Satu-satunya jalur penulisan pesan: dipanggil backend (service role).
-- Idempoten per request_id, jadi aman di-retry.
create or replace function public.record_turn(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user  uuid  := (p->>'user_id')::uuid;
  v_conv  uuid  := (p->>'conversation_id')::uuid;
  v_req   uuid  := (p->>'request_id')::uuid;
  a       jsonb := p->'assistant';
  v_owner uuid;
begin
  insert into public.conversations (id, user_id, title)
  values (v_conv, v_user, left(regexp_replace(btrim(p->>'prompt'), '\s+', ' ', 'g'), 50))
  on conflict (id) do nothing;

  select user_id into v_owner from public.conversations where id = v_conv;
  if v_owner is distinct from v_user then
    raise exception 'Percakapan % bukan milik pengguna ini', v_conv;
  end if;

  insert into public.messages (request_id, conversation_id, user_id, role, content, model_variant, created_at)
  values (v_req, v_conv, v_user, 'user', p->>'prompt', p->>'model_variant',
          coalesce((p->>'started_at')::timestamptz, now()))
  on conflict (request_id, role) do nothing;

  insert into public.messages (request_id, conversation_id, user_id, role, content, model_variant,
    prompt_tokens, completion_tokens, queue_ms, ttft_ms, total_ms, tokens_per_sec, gpu_type,
    gpu_mem_peak_mb, est_cost_usd, gen_config, status, error_code, container_session_id, created_at)
  values (v_req, v_conv, v_user, 'assistant', coalesce(a->>'content', ''), p->>'model_variant',
    (a->>'prompt_tokens')::int, (a->>'completion_tokens')::int, (a->>'queue_ms')::int,
    (a->>'ttft_ms')::int, (a->>'total_ms')::int, (a->>'tokens_per_sec')::real, a->>'gpu_type',
    (a->>'gpu_mem_peak_mb')::int, (a->>'est_cost_usd')::numeric, a->'gen_config', a->>'status',
    a->>'error_code', (a->>'container_session_id')::uuid,
    coalesce((a->>'finished_at')::timestamptz, now()))
  on conflict (request_id, role) do nothing;

  update public.conversations set updated_at = now() where id = v_conv;
end $$;

revoke execute on function public.record_turn(jsonb) from public, anon, authenticated;
grant  execute on function public.record_turn(jsonb) to service_role;

-- Soft delete lewat RPC: deleted_at selalu waktu server, dan menghindari jebakan RLS
-- ketika baris yang baru diubah tidak lagi lolos kebijakan SELECT.
create or replace function public.soft_delete_conversation(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.conversations set deleted_at = now()
  where id = p_id and user_id = (select auth.uid()) and deleted_at is null;
$$;

revoke execute on function public.soft_delete_conversation(uuid) from public, anon;
grant  execute on function public.soft_delete_conversation(uuid) to authenticated;

-- Ekspor untuk admin: satu baris per giliran, identitas di-hash dengan salt,
-- isi pesan apa adanya. Filter gen_config contoh: '{"no_repeat_ngram_size": 6}'.
create or replace function public.export_turns(
  p_from date, p_to date, p_gen_config jsonb default null)
returns table (
  user_hash text, conversation_id uuid, request_id uuid, created_at timestamptz,
  model_variant text, prompt text, answer text, status text,
  prompt_tokens int, completion_tokens int, queue_ms int, ttft_ms int, total_ms int,
  tokens_per_sec real, gpu_type text, gpu_mem_peak_mb int, est_cost_usd numeric, gen_config jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_salt text := (select s.value from private.secrets s where s.key = 'export_salt');
begin
  if not private.is_admin() then
    raise exception 'Khusus admin' using errcode = '42501';
  end if;
  if v_salt is null then
    raise exception 'Salt ekspor belum dibuat (jalankan seed.sql)';
  end if;
  return query
  select encode(extensions.hmac(a.user_id::text, v_salt, 'sha256'), 'hex'),
         a.conversation_id, a.request_id, a.created_at, a.model_variant,
         u.content, a.content,
         a.status, a.prompt_tokens, a.completion_tokens, a.queue_ms, a.ttft_ms, a.total_ms,
         a.tokens_per_sec, a.gpu_type, a.gpu_mem_peak_mb, a.est_cost_usd, a.gen_config
  from public.messages a
  join public.messages u on u.request_id = a.request_id and u.role = 'user'
  where a.role = 'assistant'
    and (a.created_at at time zone 'Asia/Makassar')::date between p_from and p_to
    and (p_gen_config is null or a.gen_config @> p_gen_config)
  order by a.created_at, a.request_id;
end $$;

revoke execute on function public.export_turns(date, date, jsonb) from public, anon;
grant  execute on function public.export_turns(date, date, jsonb) to authenticated;
