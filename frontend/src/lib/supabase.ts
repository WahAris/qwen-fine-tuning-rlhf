import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const chatUrl = import.meta.env.VITE_CHAT_API_URL as string | undefined;

export const configError =
  !url || !anonKey || !chatUrl
    ? "VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, dan VITE_CHAT_API_URL belum diisi di frontend/.env.local."
    : null;

export const supabase = createClient(url ?? "http://localhost", anonKey ?? "kosong");
export const CHAT_API_URL = (chatUrl ?? "").replace(/\/$/, "");
export const RLHF_ENABLED = import.meta.env.VITE_RLHF_ENABLED !== "false";
