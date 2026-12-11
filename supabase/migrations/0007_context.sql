-- 0007: konteks opsional per pertanyaan (beberapa paragraf yang disisipkan ke pesan pengguna).
-- Disimpan di baris pesan 'user'; gen_config jawaban mencatat context true/false.

alter table public.messages
  add column if not exists context text check (context is null or char_length(context) <= 8000);

-- Jawaban lama dibuat tanpa konteks: tandai supaya filter ekspor "tanpa konteks" ikut memuatnya.
update public.messages
set gen_config = gen_config || '{"context": false}'::jsonb
where role = 'assistant' and gen_config is not null and not (gen_config ? 'context');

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
  values (v_conv, v_user, private.auto_title(p->>'prompt'))
  on conflict (id) do nothing;

  select user_id into v_owner from public.conversations where id = v_conv;
  if v_owner is distinct from v_user then
    raise exception 'Percakapan % bukan milik pengguna ini', v_conv;
  end if;

  insert into public.messages (request_id, conversation_id, user_id, role, content, context, model_variant, created_at)
  values (v_req, v_conv, v_user, 'user', p->>'prompt', nullif(p->>'context', ''), p->>'model_variant',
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

-- Tipe kembalian berubah (kolom context), jadi fungsi lama harus di-drop dulu.
drop function if exists public.export_turns(date, date, jsonb);

create function public.export_turns(
  p_from date, p_to date, p_gen_config jsonb default null)
returns table (
  user_hash text, conversation_id uuid, request_id uuid, created_at timestamptz,
  model_variant text, prompt text, context text, answer text, status text,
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
         u.content, u.context, a.content,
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
