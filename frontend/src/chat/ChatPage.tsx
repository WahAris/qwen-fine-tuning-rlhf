import type { Session } from "@supabase/supabase-js";
import { Menu } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { ModelGlyph, MODELS, VARIANTS } from "../components/ModelGlyph";
import { ChatHttpError, streamChat, type ChatEvent, type HistoryPair } from "../lib/chatStream";
import { usd } from "../lib/format";
import { navigate } from "../lib/route";
import { supabase } from "../lib/supabase";
import { autoTitle } from "../lib/title";
import type { Conversation, FinalStatus, MessageRow, Profile, Turn, Variant } from "../lib/types";
import { Composer } from "./Composer";
import { Sidebar } from "./Sidebar";
import { TurnView } from "./TurnView";

const UsagePage = lazy(() => import("../usage/UsagePage").then((m) => ({ default: m.UsagePage })));
const AdminPage = lazy(() => import("../admin/AdminPage").then((m) => ({ default: m.AdminPage })));

export type View = "chat" | "penggunaan" | "admin";

const EXAMPLES = [
  "Jelaskan perbedaan antara validitas internal dan validitas eksternal dalam penelitian kuantitatif.",
  "Buat tabel perbandingan metode penelitian kualitatif dan kuantitatif berdasarkan tujuan, jenis data, dan teknik analisis.",
  "Sebutkan langkah-langkah menyusun tinjauan pustaka yang baik beserta penjelasan singkat setiap langkah.",
];

const FINAL: FinalStatus[] = ["selesai", "terpotong", "dihentikan", "error"];

function rowsToTurns(rows: MessageRow[]): Turn[] {
  const byReq = new Map<string, { user?: MessageRow; assistant?: MessageRow }>();
  for (const r of rows) byReq.set(r.request_id, { ...byReq.get(r.request_id), [r.role]: r });
  const turns: Turn[] = [];
  for (const [requestId, { user, assistant: a }] of byReq) {
    if (!user || !a) continue;
    turns.push({
      requestId,
      variant: a.model_variant,
      prompt: user.content,
      context: user.context ?? undefined,
      answer: a.content,
      status: a.status ?? "selesai",
      sentAt: Date.parse(user.created_at),
      metrics: a,
      genConfig: a.gen_config ?? undefined,
      error: a.status === "error" ? { code: a.error_code ?? "internal", message: "Generasi gagal di server." } : undefined,
    });
  }
  return turns;
}

function useLargeText(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => document.documentElement.classList.contains("teks-besar"));
  const set = (v: boolean) => {
    setOn(v);
    document.documentElement.classList.toggle("teks-besar", v);
    try {
      localStorage.setItem("teks-besar", v ? "1" : "0");
    } catch {
      /* penyimpanan lokal tidak tersedia: tetap berlaku untuk sesi ini */
    }
  };
  return [on, set];
}

type GpuState = "siap" | "mati" | "menyala" | null;

export function ChatPage({ session, conversationId, view = "chat" }: { session: Session; conversationId: string | null; view?: View }) {
  const [conversations, setConversations] = useState<Conversation[] | null>(null);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [loadingTurns, setLoadingTurns] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [context, setContext] = useState("");
  const [variant, setVariantState] = useState<Variant>(() => {
    const saved = (() => {
      try {
        return localStorage.getItem("model");
      } catch {
        return null;
      }
    })();
    return VARIANTS.includes(saved as Variant) ? (saved as Variant) : "baseline";
  });
  const [busy, setBusy] = useState(false);
  const [gpu, setGpu] = useState<GpuState>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [budget, setBudget] = useState<{ used_usd: number; limit_usd: number; exceeded: boolean } | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [largeText, setLargeText] = useLargeText();
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);

  const setVariant = (v: Variant) => {
    setVariantState(v);
    try {
      localStorage.setItem("model", v);
    } catch {
      /* abaikan */
    }
  };

  const loadConversations = useCallback(async () => {
    const { data } = await supabase.from("conversations").select("id,title,updated_at").order("updated_at", { ascending: false }).limit(200);
    if (data) setConversations(data);
  }, []);

  const loadTurns = useCallback(async (id: string) => {
    const { data } = await supabase.from("messages").select("*").eq("conversation_id", id).order("created_at");
    return data ? rowsToTurns(data as MessageRow[]) : null;
  }, []);

  const refreshGpu = useCallback(async () => {
    const { data } = await supabase.from("v_gpu_status").select("alive").single();
    if (data) setGpu((g) => (g === "menyala" ? g : data.alive ? "siap" : "mati"));
  }, []);

  const refreshBudget = useCallback(async () => {
    const { data } = await supabase.from("v_budget_status").select("used_usd,limit_usd,exceeded").single();
    if (data) setBudget(data);
  }, []);

  useEffect(() => {
    loadConversations();
    refreshBudget();
    // Disaring ke id sendiri: RLS mengizinkan admin membaca semua profil, jadi .single() tanpa filter gagal untuk admin.
    supabase
      .from("profiles")
      .select("display_name,role")
      .eq("id", session.user.id)
      .single()
      .then(({ data }) => data && setProfile(data as Profile));
  }, [loadConversations, refreshBudget]);

  // Status GPU dibaca dari heartbeat container di Supabase: tidak pernah membangunkan GPU.
  useEffect(() => {
    refreshGpu();
    const id = setInterval(() => document.visibilityState === "visible" && refreshGpu(), 20_000);
    return () => clearInterval(id);
  }, [refreshGpu]);

  // Pindah percakapan lewat URL: hentikan jawaban yang sedang berjalan, lalu muat isi percakapan.
  useEffect(() => {
    if (conversationId === currentId) return;
    abortRef.current?.abort();
    setCurrentId(conversationId);
    setDraftTitle(null);
    setTurns([]);
    setDrawer(false);
    if (!conversationId) return;
    setLoadingTurns(true);
    loadTurns(conversationId).then((t) => {
      setLoadingTurns(false);
      if (t) setTurns(t);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  // Drawer ponsel berperilaku sebagai dialog: fokus masuk, Escape menutup, fokus kembali ke tombol menu.
  useEffect(() => {
    if (!drawer) return;
    drawerRef.current?.querySelector<HTMLElement>("button")?.focus();
    const onKey = (e: globalThis.KeyboardEvent) => e.key === "Escape" && setDrawer(false);
    window.addEventListener("keydown", onKey);
    const menu = menuRef.current;
    return () => {
      window.removeEventListener("keydown", onKey);
      menu?.focus();
    };
  }, [drawer]);

  // Tetap menempel ke bawah selama streaming, kecuali pengguna menggulir ke atas.
  useEffect(() => {
    const el = scrollRef.current;
    if (el && stickRef.current) el.scrollTop = el.scrollHeight;
  }, [turns]);

  const patchTurn = (rid: string, patch: Partial<Turn> | ((t: Turn) => Partial<Turn>)) =>
    setTurns((ts) => ts.map((t) => (t.requestId === rid ? { ...t, ...(typeof patch === "function" ? patch(t) : patch) } : t)));

  async function reconcile(convId: string, rid: string) {
    const fresh = await loadTurns(convId);
    const stored = fresh?.find((t) => t.requestId === rid);
    if (stored) patchTurn(rid, (t) => ({ metrics: stored.metrics, genConfig: stored.genConfig, status: t.status === "error" ? t.status : stored.status }));
  }

  async function send(text: string, v: Variant, ctx: string) {
    if (busy) return;
    const convId = currentId ?? crypto.randomUUID();
    if (!currentId) {
      setCurrentId(convId);
      setDraftTitle(autoTitle(text));
      navigate(`/c/${convId}`);
    }
    const rid = crypto.randomUUID();
    const history: HistoryPair[] = turns
      .filter((t) => FINAL.includes(t.status as FinalStatus))
      .map((t) => ({ model_variant: t.variant, user: t.prompt, assistant: t.answer, status: t.status as FinalStatus }));
    const cold = gpu !== "siap";
    setTurns((ts) => [...ts, { requestId: rid, variant: v, prompt: text, context: ctx || undefined, answer: "", status: "menunggu", coldStart: cold, sentAt: Date.now() }]);
    setPrompt("");
    setBusy(true);
    stickRef.current = true;
    if (cold) setGpu("menyala");

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let final: Turn["status"] = "menunggu";
    const onEvent = (e: ChatEvent) => {
      if (e.type === "queued") patchTurn(rid, { queuePosition: e.position });
      else if (e.type === "start") {
        setGpu("siap");
        patchTurn(rid, { status: "streaming", queuePosition: undefined });
      } else if (e.type === "delta") patchTurn(rid, (t) => ({ answer: t.answer + e.t, status: "streaming" }));
      else if (e.type === "done") {
        final = e.status;
        patchTurn(rid, { status: e.status, metrics: e.metrics, genConfig: e.gen_config });
      } else if (e.type === "error") {
        final = "error";
        patchTurn(rid, { status: "error", error: { code: e.code, message: e.message } });
      }
    };

    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token ?? session.access_token;
      await streamChat({ request_id: rid, conversation_id: convId, model_variant: v, prompt: text, context: ctx || undefined, history }, token, ctrl.signal, onEvent);
      if (final === "menunggu") {
        final = "error";
        patchTurn(rid, { status: "error", error: { code: "terputus", message: "Koneksi ke model terputus sebelum jawaban selesai." } });
      }
    } catch (err) {
      if (ctrl.signal.aborted) {
        final = "dihentikan";
        patchTurn(rid, (t) => (FINAL.includes(t.status as FinalStatus) ? {} : { status: "dihentikan", queuePosition: undefined }));
      } else {
        final = "error";
        const message =
          err instanceof ChatHttpError ? err.message : "Tidak bisa menghubungi server model. Periksa koneksi internet lalu coba lagi.";
        const code = err instanceof ChatHttpError ? err.code : "network";
        patchTurn(rid, { status: "error", error: { code, message }, queuePosition: undefined });
        if (code === "budget_exceeded") refreshBudget();
      }
      setGpu((g) => (g === "menyala" ? null : g));
      refreshGpu();
    } finally {
      abortRef.current = null;
      setBusy(false);
      setTimeout(() => {
        loadConversations();
        refreshBudget();
        if (final !== "selesai" && final !== "terpotong") reconcile(convId, rid);
      }, 1500);
    }
  }

  const isAdmin = profile?.role === "admin";
  const blocked =
    budget?.exceeded && !isAdmin
      ? `Batas anggaran bulan ini sudah tercapai (${usd(budget.used_usd)} dari ${usd(budget.limit_usd)}). Pesan baru belum bisa dikirim.`
      : null;

  const listed = conversations && currentId && draftTitle && !conversations.some((c) => c.id === currentId)
    ? [{ id: currentId, title: draftTitle, updated_at: new Date().toISOString() }, ...conversations]
    : conversations;
  const title =
    view === "penggunaan" ? "Penggunaan" : view === "admin" ? "Admin" : (listed?.find((c) => c.id === currentId)?.title ?? "Percakapan baru");

  const sidebar = (
    <Sidebar
      conversations={listed}
      currentId={view === "chat" ? currentId : null}
      view={view}
      profile={profile}
      largeText={largeText}
      onLargeText={setLargeText}
      onNew={() => navigate("/")}
      onOpen={(id) => navigate(`/c/${id}`)}
      onRename={async (id, t) => {
        await supabase.from("conversations").update({ title: t }).eq("id", id);
        await loadConversations();
      }}
      onDelete={async (id) => {
        await supabase.rpc("soft_delete_conversation", { p_id: id });
        if (id === currentId) navigate("/");
        await loadConversations();
      }}
      onSignOut={() => supabase.auth.signOut()}
    />
  );

  return (
    <div className="flex h-dvh overflow-hidden">
      <div className="hidden md:block">{sidebar}</div>
      {drawer && (
        <div className="fixed inset-0 z-30 md:hidden" role="dialog" aria-modal="true" aria-label="Daftar percakapan">
          <div aria-hidden="true" onClick={() => setDrawer(false)} className="absolute inset-0 bg-ink/30" />
          <div ref={drawerRef} className="relative h-full w-fit shadow-xl">
            {sidebar}
          </div>
        </div>
      )}

      <main className="flex min-w-0 flex-1 flex-col bg-surface md:my-2 md:mr-2 md:rounded-lg">
        <header className="flex items-center gap-3 border-b border-line px-4 py-3 md:px-6">
          <button
            ref={menuRef}
            type="button"
            onClick={() => setDrawer(true)}
            aria-label="Buka daftar percakapan"
            aria-expanded={drawer}
            className="-ml-1 rounded-sm p-1.5 text-primary md:hidden"
          >
            <Menu className="size-5" aria-hidden="true" />
          </button>
          <h1 className="min-w-0 flex-1 truncate text-base font-semibold text-primary">{title}</h1>
          <GpuChip state={gpu} />
        </header>

        <div
          ref={scrollRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
          className="relative min-h-0 flex-1 overflow-y-auto"
        >
          {view !== "chat" ? (
            <div className="mx-auto max-w-[60rem] px-4 py-8 md:px-8">
              <Suspense fallback={<div className="h-40 animate-pulse rounded-lg bg-page motion-reduce:animate-none" />}>
                {view === "penggunaan" ? (
                  <UsagePage userId={session.user.id} />
                ) : isAdmin ? (
                  <AdminPage
                    onGpuReady={() => {
                      setGpu("siap");
                      refreshBudget();
                    }}
                  />
                ) : (
                  <p className="text-ink-soft">{profile ? "Halaman ini khusus admin." : "Memuat..."}</p>
                )}
              </Suspense>
            </div>
          ) : (
          <div className="mx-auto max-w-[48rem] px-4 py-8 md:px-6">
            {loadingTurns ? (
              <div className="space-y-4" aria-label="Memuat percakapan">
                <div className="ml-auto h-10 w-1/2 animate-pulse rounded-lg bg-page motion-reduce:animate-none" />
                <div className="h-24 w-5/6 animate-pulse rounded-lg bg-page motion-reduce:animate-none" />
              </div>
            ) : turns.length === 0 ? (
              <EmptyState onPick={setPrompt} />
            ) : (
              <div className="space-y-10">
                {turns.map((t) => (
                  <TurnView
                    key={t.requestId}
                    turn={t}
                    onRetry={(turn) => {
                      setVariant(turn.variant);
                      send(turn.prompt, turn.variant, turn.context ?? "");
                    }}
                  />
                ))}
              </div>
            )}
          </div>
          )}
        </div>

        <div className={`px-4 pb-4 md:px-6 ${view === "chat" ? "" : "hidden"}`}>
          <Composer
            value={prompt}
            onChange={setPrompt}
            context={context}
            onContext={setContext}
            variant={variant}
            onVariant={setVariant}
            busy={busy}
            blocked={blocked}
            onSend={() => send(prompt.trim(), variant, context.trim())}
            onStop={() => abortRef.current?.abort()}
          />
        </div>
      </main>
    </div>
  );
}

function GpuChip({ state }: { state: GpuState }) {
  if (!state) return null;
  const view = {
    siap: { dot: "bg-success", text: "Model siap", long: "" },
    menyala: { dot: "bg-warning animate-pulse motion-reduce:animate-none", text: "Menyalakan model", long: "" },
    mati: { dot: "border border-primary/60 bg-transparent", text: "Model mati", long: ", menyala saat pesan dikirim" },
  }[state];
  return (
    <p role="status" className="inline-flex shrink-0 items-center gap-2 rounded-md bg-page px-2.5 py-1 text-sm font-medium text-ink">
      <span className={`size-2 rounded-full ${view.dot}`} aria-hidden="true" />
      <span>
        {view.text}
        {view.long && <span className="hidden text-ink-soft lg:inline">{view.long}</span>}
      </span>
    </p>
  );
}

function EmptyState({ onPick }: { onPick: (p: string) => void }) {
  return (
    <div className="pt-[6vh]">
      <h2 className="text-xl font-semibold text-primary">Bandingkan gaya jawaban akademik</h2>
      <p className="mt-2 max-w-[60ch] leading-relaxed text-ink-soft">
        Pilih model di kotak pesan, lalu kirim pertanyaan. Model bisa diganti di setiap pesan; setiap jawaban mencantumkan
        model yang menjawab beserta metriknya.
      </p>
      <dl className="mt-6 grid gap-x-6 gap-y-3 sm:grid-cols-[auto_1fr]">
        {VARIANTS.map((v) => (
          <div key={v} className="contents">
            <dt className="inline-flex items-center gap-2 font-semibold text-primary">
              <ModelGlyph variant={v} />
              {MODELS[v].label}
            </dt>
            <dd className="text-ink-soft">{MODELS[v].description}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-8 text-sm font-semibold text-ink">Contoh pertanyaan</p>
      <ul className="mt-2 space-y-1.5">
        {EXAMPLES.map((ex) => (
          <li key={ex}>
            <button
              type="button"
              onClick={() => onPick(ex)}
              className="w-full rounded-md border border-line px-3.5 py-2.5 text-left text-[0.9375rem] leading-snug text-ink transition-colors hover:border-muted hover:bg-page/60"
            >
              {ex}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
