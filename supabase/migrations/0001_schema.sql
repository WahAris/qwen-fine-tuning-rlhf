-- 0001: skema, tabel, dan helper is_admin.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;          -- tidak diekspos lewat API
grant usage on schema private to authenticated;

create table private.admin_emails (
  email text primary key check (email = lower(email))
);

create table private.secrets (
  key   text primary key,
  value text not null
);

create table public.profiles (
  id              uuid primary key references auth.users(id) on delete cascade,
  display_name    text not null check (char_length(display_name) between 1 and 80),
  role            text not null default 'user' check (role in ('user', 'admin')),
  consent_at      timestamptz not null,
  consent_version text not null default 'v1',
  created_at      timestamptz not null default now()
);

create table public.conversations (
  id         uuid primary key,                -- dibuat frontend
  user_id    uuid not null references public.profiles(id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index conversations_user_idx on public.conversations (user_id, updated_at desc)
  where deleted_at is null;

create table public.container_sessions (
  id                uuid primary key,
  gpu_type          text not null,
  cpu_cores         real not null,
  memory_gib        real not null,
  started_at        timestamptz not null,
  load_ms           integer,
  snapshot_restored boolean,
  last_heartbeat_at timestamptz not null,
  ended_at          timestamptz,
  est_cost_usd      numeric(12,6) not null default 0
);
create index container_sessions_started_idx on public.container_sessions (started_at);

create table public.messages (
  id                   uuid primary key default gen_random_uuid(),
  request_id           uuid not null,
  conversation_id      uuid not null references public.conversations(id) on delete cascade,
  user_id              uuid not null references public.profiles(id) on delete cascade,
  role                 text not null check (role in ('user', 'assistant')),
  content              text not null,
  model_variant        text not null check (model_variant in ('baseline', 'sft', 'rlhf')),
  prompt_tokens        integer,
  completion_tokens    integer,
  queue_ms             integer,
  ttft_ms              integer,
  total_ms             integer,
  tokens_per_sec       real,
  gpu_type             text,
  gpu_mem_peak_mb      integer,
  est_cost_usd         numeric(12,6),
  gen_config           jsonb,
  status               text check (status in ('selesai', 'terpotong', 'dihentikan', 'error')),
  error_code           text,
  container_session_id uuid references public.container_sessions(id),
  created_at           timestamptz not null default now(),
  unique (request_id, role),
  check (role <> 'user' or char_length(content) <= 2000),
  check (role <> 'assistant' or (status is not null and gen_config is not null))
);
create index messages_conv_idx    on public.messages (conversation_id, created_at);
create index messages_user_idx    on public.messages (user_id, created_at);
create index messages_created_idx on public.messages (created_at);

create table public.app_settings (
  id                     boolean primary key default true check (id),   -- satu baris
  budget_limit_usd       numeric(8,2)   not null default 25   check (budget_limit_usd between 0 and 30),
  gpu_price_per_sec      numeric(14,10) not null default 0.0005833333, -- A100 40 GB $2,10/jam
  cpu_price_per_core_sec numeric(14,10) not null default 0.0000131,    -- cek modal.com/pricing
  mem_price_per_gib_sec  numeric(14,10) not null default 0.00000222,
  repetition_penalty     numeric(3,2)   not null default 1.10 check (repetition_penalty between 1.00 and 1.30),
  no_repeat_ngram_size   integer        not null default 6
                         check (no_repeat_ngram_size = 0 or no_repeat_ngram_size between 3 and 8),
  max_new_tokens         integer        not null default 1024 check (max_new_tokens between 64 and 2048),
  settings_locked        boolean        not null default false,
  updated_at             timestamptz    not null default now(),
  updated_by             uuid references public.profiles(id) on delete set null
);

-- opsional (Fase 8): suka/tidak suka per jawaban
create table public.feedback (
  message_id uuid primary key references public.messages(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  value      smallint not null check (value in (-1, 1)),
  created_at timestamptz not null default now()
);

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p
                 where p.id = (select auth.uid()) and p.role = 'admin');
$$;
revoke execute on function private.is_admin() from public;
grant execute on function private.is_admin() to authenticated;
