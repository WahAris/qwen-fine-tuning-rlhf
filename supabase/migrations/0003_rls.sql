-- 0003: Row Level Security dan grant.

alter table public.profiles           enable row level security;
alter table public.conversations      enable row level security;
alter table public.messages           enable row level security;
alter table public.app_settings       enable row level security;
alter table public.container_sessions enable row level security;
alter table public.feedback           enable row level security;

-- Supabase memberi grant default ke anon/authenticated; dicabut semua lalu diberi seperlunya.
revoke all on all tables in schema public from anon, authenticated;

-- profiles: baca milik sendiri (admin: semua); hanya display_name yang bisa diubah.
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;
create policy profiles_read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.is_admin());
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- conversations: baca dan ganti judul milik sendiri yang belum dihapus.
-- Insert dilakukan backend (record_turn); hapus lewat soft_delete_conversation.
grant select on public.conversations to authenticated;
grant update (title) on public.conversations to authenticated;
create policy conv_read_own on public.conversations for select to authenticated
  using (user_id = (select auth.uid()) and deleted_at is null);
create policy conv_rename_own on public.conversations for update to authenticated
  using (user_id = (select auth.uid()) and deleted_at is null)
  with check (user_id = (select auth.uid()));

-- messages: hanya baca, milik sendiri, dari percakapan yang belum dihapus.
grant select on public.messages to authenticated;
create policy msg_read_own on public.messages for select to authenticated
  using (user_id = (select auth.uid())
         and exists (select 1 from public.conversations c
                     where c.id = conversation_id and c.deleted_at is null));

-- app_settings: khusus admin.
grant select, update (budget_limit_usd, gpu_price_per_sec, cpu_price_per_core_sec,
  mem_price_per_gib_sec, repetition_penalty, no_repeat_ngram_size, max_new_tokens,
  settings_locked) on public.app_settings to authenticated;
create policy settings_admin_read on public.app_settings for select to authenticated
  using (private.is_admin());
create policy settings_admin_update on public.app_settings for update to authenticated
  using (private.is_admin()) with check (private.is_admin());

-- container_sessions: ditulis backend, dibaca admin.
grant select on public.container_sessions to authenticated;
create policy containers_admin_read on public.container_sessions for select to authenticated
  using (private.is_admin());

-- feedback: milik sendiri, hanya untuk jawaban model milik sendiri.
grant select, insert, update, delete on public.feedback to authenticated;
create policy feedback_own on public.feedback for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
              and exists (select 1 from public.messages m
                          where m.id = message_id and m.user_id = (select auth.uid())
                            and m.role = 'assistant'));
