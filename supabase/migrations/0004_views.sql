-- 0004: view agregasi.
-- Sengaja TIDAK security_invoker: view berjalan dengan hak pemiliknya dan menyaring sendiri
-- (pengguna sendiri atau admin), supaya biaya dari percakapan yang di-soft-delete tetap
-- terhitung. Linter Supabase menandainya "security definer view"; itu disengaja.
-- Semua agregasi harian dan bulanan memakai Asia/Makassar.

create view public.v_usage_daily as
select m.user_id,
       (m.created_at at time zone 'Asia/Makassar')::date as day,
       m.model_variant,
       count(*)                 as answers,
       sum(m.prompt_tokens)     as prompt_tokens,
       sum(m.completion_tokens) as completion_tokens,
       sum(m.est_cost_usd)      as cost_usd,
       avg(m.ttft_ms)           as avg_ttft_ms,
       avg(m.tokens_per_sec)    as avg_tokens_per_sec
from public.messages m
where m.role = 'assistant'
  and (m.user_id = (select auth.uid()) or private.is_admin())
group by 1, 2, 3;
-- per pengguna dan per model = agregasi ulang dari view ini di frontend

create view public.v_container_cost_monthly as
select date_trunc('month', started_at at time zone 'Asia/Makassar')::date as month,
       count(*)              as sessions,
       sum(load_ms) / 1000.0 as load_s,
       sum(extract(epoch from coalesce(ended_at, last_heartbeat_at + interval '30 seconds')
                              - started_at)) as alive_s,
       sum(est_cost_usd)     as cost_usd
from public.container_sessions
where private.is_admin()
group by 1;

create view public.v_budget_status as
select c.used as used_usd, s.budget_limit_usd as limit_usd, c.used >= s.budget_limit_usd as exceeded
from public.app_settings s,
     (select coalesce(sum(est_cost_usd), 0) as used
      from public.container_sessions
      where started_at >= (date_trunc('month', now() at time zone 'Asia/Makassar')
                           at time zone 'Asia/Makassar')) c;

create view public.v_gpu_status as
select coalesce(bool_or(last_heartbeat_at > now() - interval '45 seconds'), false) as alive
from public.container_sessions
where ended_at is null;

-- View baru ikut grant default Supabase; dicabut lalu diberi ke authenticated saja.
revoke all on public.v_usage_daily, public.v_container_cost_monthly,
              public.v_budget_status, public.v_gpu_status from anon, authenticated;
grant select on public.v_usage_daily, public.v_container_cost_monthly,
                public.v_budget_status, public.v_gpu_status to authenticated;
