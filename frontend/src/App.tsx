import type { Session } from "@supabase/supabase-js";
import { lazy, Suspense, useEffect, useState } from "react";
import { AuthPage } from "./auth/AuthPage";
import { PrivacyPage } from "./auth/PrivacyPage";

// Halaman chat (markdown, streaming) dimuat terpisah: halaman masuk tetap ringan.
const ChatPage = lazy(() => import("./chat/ChatPage").then((m) => ({ default: m.ChatPage })));
import { navigate, useRoute } from "./lib/route";
import { configError, supabase } from "./lib/supabase";

export function App() {
  const route = useRoute();
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    if (configError) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session && (route.name === "masuk" || route.name === "daftar")) navigate("/");
  }, [session, route.name]);

  if (configError)
    return (
      <div className="grid min-h-dvh place-items-center p-6">
        <p role="alert" className="max-w-[36rem] rounded-lg bg-surface p-6 leading-relaxed">
          <strong className="text-danger">Konfigurasi belum lengkap.</strong> {configError} Lihat frontend/.env.example.
        </p>
      </div>
    );
  if (route.name === "privasi") return <PrivacyPage />;
  if (session === undefined) return null;
  if (!session) return <AuthPage mode={route.name === "daftar" ? "daftar" : "masuk"} />;
  return (
    <Suspense fallback={null}>
      <ChatPage
        key={session.user.id}
        session={session}
        conversationId={route.name === "chat" ? route.conversationId : null}
        view={route.name === "penggunaan" || route.name === "admin" ? route.name : "chat"}
      />
    </Suspense>
  );
}
