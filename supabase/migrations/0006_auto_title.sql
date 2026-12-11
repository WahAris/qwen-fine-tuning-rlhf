-- 0006: judul otomatis dari 50 karakter pertama prompt, dipotong di batas kata dan diberi "…"
-- (sebelumnya terpotong di tengah kata, mis. "...penelitian kualitat"). Logika yang sama ada di
-- frontend/src/lib/title.ts untuk judul sementara di sidebar.

create or replace function private.auto_title(p text) returns text
language sql immutable set search_path = '' as $$
  with t as (select regexp_replace(btrim(p), '\s+', ' ', 'g') as s),
       c as (select s, left(s, 50) as head, position(' ' in reverse(left(s, 50))) as back from t)
  select case
    when char_length(s) <= 50 then s
    when substr(s, 51, 1) = ' ' then head || '…'                      -- kata ke-50 kebetulan utuh
    when back between 1 and 30 then rtrim(left(s, 50 - back), ' ,.;:') || '…'
    else left(s, 49) || '…'                                           -- satu kata sangat panjang
  end
  from c;
$$;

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

-- Backfill sekali: perbarui judul lama yang masih berupa potongan mentah 50 karakter.
-- Judul yang sudah diganti pengguna tidak sama dengan potongan mentah, jadi tidak disentuh.
update public.conversations c
set title = private.auto_title(m.content)
from (select distinct on (conversation_id) conversation_id, content
      from public.messages where role = 'user'
      order by conversation_id, created_at) m
where m.conversation_id = c.id
  and c.title = left(regexp_replace(btrim(m.content), '\s+', ' ', 'g'), 50)
  and c.title <> private.auto_title(m.content);
