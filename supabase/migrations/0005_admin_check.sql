-- 0005: backend membandingkan ADMIN_EMAILS di Modal Secret dengan private.admin_emails saat startup.
-- Hanya service_role yang bisa memanggil.

create or replace function public.admin_emails_list() returns setof text
language sql stable security definer set search_path = '' as $$
  select email from private.admin_emails order by email;
$$;

revoke execute on function public.admin_emails_list() from public, anon, authenticated;
grant  execute on function public.admin_emails_list() to service_role;
