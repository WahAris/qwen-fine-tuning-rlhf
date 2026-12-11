import { Power } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ChatHttpError, warmup } from "../lib/chatStream";
import { num, usd } from "../lib/format";
import { supabase } from "../lib/supabase";
import { summarize, todayMakassar, type UsageRow } from "../lib/usage";
import { Section } from "../usage/UsagePage";
import { ExportPanel } from "./ExportPanel";
import { SettingsPanel } from "./SettingsPanel";

interface ContainerMonth {
  month: string;
  sessions: number;
  load_s: number | null;
  alive_s: number | null;
  cost_usd: number | null;
}

function Warmup({ onReady }: { onReady: () => void }) {
  const [state, setState] = useState<{ phase: "idle" | "busy" | "ok" | "error"; text?: string; started?: number }>({ phase: "idle" });
  const [, tick] = useState(0);

  useEffect(() => {
    if (state.phase !== "busy") return;
    const id = setInterval(() => tick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [state.phase]);

  async function run() {
    setState({ phase: "busy", started: Date.now() });
    try {
      const { data } = await supabase.auth.getSession();
      const r = await warmup(data.session!.access_token);
      setState({ phase: "ok", text: `Model siap (${r.variants.length} varian, muat ${num(r.load_ms / 1000, 1)} dtk).` });
      onReady();
    } catch (e) {
      const text =
        e instanceof ChatHttpError && e.status === 403
          ? "Akun ini tidak ada di ADMIN_EMAILS backend, jadi model tidak dinyalakan."
          : e instanceof ChatHttpError
            ? e.message
            : "Server model tidak bisa dihubungi.";
      setState({ phase: "error", text });
    }
  }

  const elapsed = state.started ? Math.round((Date.now() - state.started) / 1000) : 0;
  return (
    <div className="flex flex-wrap items-center gap-4">
      <button
        type="button"
        onClick={run}
        disabled={state.phase === "busy"}
        className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary-hover disabled:cursor-wait disabled:opacity-70"
      >
        <Power className="size-4" aria-hidden="true" />
        {state.phase === "busy" ? "Menyalakan..." : "Nyalakan model"}
      </button>
      <p role="status" className={`text-sm ${state.phase === "error" ? "font-medium text-danger" : "text-ink"}`}>
        {state.phase === "busy" ? (
          <>
            Menunggu model siap, biasanya sekitar 30 detik. <span className="tabular text-ink-soft">{elapsed} dtk</span>
          </>
        ) : (
          (state.text ?? "Nyalakan sebelum demo supaya penonton tidak menunggu cold start.")
        )}
      </p>
    </div>
  );
}

export function AdminPage({ onGpuReady }: { onGpuReady: () => void }) {
  const [rows, setRows] = useState<UsageRow[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [containers, setContainers] = useState<ContainerMonth[]>([]);
  const [budget, setBudget] = useState<{ used_usd: number; limit_usd: number } | null>(null);

  const load = useCallback(async () => {
    const [u, p, c, b] = await Promise.all([
      supabase.from("v_usage_daily").select("*").order("day"),
      supabase.from("profiles").select("id,display_name"),
      supabase.from("v_container_cost_monthly").select("*").order("month", { ascending: false }),
      supabase.from("v_budget_status").select("used_usd,limit_usd").single(),
    ]);
    setRows((u.data ?? []) as UsageRow[]);
    setNames(Object.fromEntries((p.data ?? []).map((r) => [r.id, r.display_name])));
    setContainers((c.data ?? []) as ContainerMonth[]);
    if (b.data) setBudget(b.data);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const month = todayMakassar().slice(0, 7);
  const monthRows = (rows ?? []).filter((r) => r.day.startsWith(month));
  const messageCost = summarize(monthRows).cost;
  const current = containers.find((c) => c.month.startsWith(month));
  const containerCost = Number(current?.cost_usd ?? 0);
  const share = containerCost > 0 ? Math.round((messageCost / containerCost) * 100) : null;

  const perUser = Object.entries(
    (rows ?? []).reduce<Record<string, UsageRow[]>>((acc, r) => ((acc[r.user_id] ??= []).push(r), acc), {}),
  )
    .map(([id, rs]) => ({ id, s: summarize(rs), last: rs[rs.length - 1].day }))
    .sort((a, b) => b.s.cost - a.s.cost);

  const used = Number(budget?.used_usd ?? 0);
  const limit = Number(budget?.limit_usd ?? 0);
  const pct = limit > 0 ? Math.min(100, (used / limit) * 100) : 0;

  return (
    <div className="space-y-8">
      <Section title="Model dan anggaran">
        <Warmup onReady={onGpuReady} />
        {budget && (
          <div className="mt-6 max-w-[36rem]">
            <p className="flex justify-between gap-3 text-sm">
              <span className="text-ink-soft">Terpakai bulan ini (biaya container)</span>
              <span className="tabular shrink-0 whitespace-nowrap font-semibold">
                {usd(used)} dari {usd(limit)}
              </span>
            </p>
            <div
              className="mt-2 h-2 overflow-hidden rounded-full bg-page"
              role="meter"
              aria-valuemin={0}
              aria-valuemax={limit}
              aria-valuenow={used}
              aria-label="Anggaran terpakai"
            >
              <div className={`h-full rounded-full ${pct >= 100 ? "bg-danger" : pct >= 80 ? "bg-warning" : "bg-primary"}`} style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}
      </Section>

      <Section
        title="Biaya pesan dan biaya container, bulan ini"
        note="Biaya pesan hanya waktu GPU saat menulis jawaban. Biaya container adalah umur container (GPU, CPU, RAM), termasuk menyalakan model dan menunggu sekitar 2 menit sebelum mati; angka ini yang paling dekat dengan tagihan Modal dan dipakai pengaman anggaran."
      >
        <dl className="grid max-w-[44rem] grid-cols-[1fr_auto] gap-x-8 gap-y-1 text-[0.9375rem] sm:grid-cols-[auto_auto_1fr] sm:gap-y-3 [&>div>dd:last-child]:col-span-2 [&>div>dd:last-child]:mb-2 sm:[&>div>dd:last-child]:col-span-1 sm:[&>div>dd:last-child]:mb-0">
          <div className="contents">
            <dt className="text-ink-soft">Biaya pesan</dt>
            <dd className="tabular font-semibold sm:text-right">{usd(messageCost)}</dd>
            <dd className="text-sm text-ink-soft">{num(summarize(monthRows).answers)} jawaban, semua pengguna</dd>
          </div>
          <div className="contents">
            <dt className="text-ink-soft">Biaya container</dt>
            <dd className="tabular font-semibold sm:text-right">{usd(containerCost)}</dd>
            <dd className="text-sm text-ink-soft">
              {num(current?.sessions ?? 0)} kali menyala, hidup {num((current?.alive_s ?? 0) / 60, 0)} menit
            </dd>
          </div>
          <div className="contents">
            <dt className="text-ink-soft">Selisih</dt>
            <dd className="tabular font-semibold sm:text-right">{usd(Math.max(0, containerCost - messageCost))}</dd>
            <dd className="text-sm text-ink-soft">
              {share == null ? "Belum ada container bulan ini." : `Biaya pesan sekitar ${share}% dari biaya container.`}
            </dd>
          </div>
        </dl>
      </Section>

      <Section title="Pengguna" note="Semua waktu, diurutkan dari biaya terbesar. Termasuk percakapan yang sudah dihapus.">
        {rows === null ? (
          <div className="h-24 animate-pulse rounded-lg bg-page motion-reduce:animate-none" />
        ) : perUser.length === 0 ? (
          <p className="text-ink-soft">Belum ada jawaban.</p>
        ) : (
          <div className="overflow-x-auto rounded-md border border-line">
            <table className="w-full min-w-[32rem] text-left text-[0.9375rem] [&_td]:whitespace-nowrap [&_th]:whitespace-nowrap">
              <thead className="bg-page/70 text-sm">
                <tr>
                  <th className="px-4 py-2 font-semibold">Nama</th>
                  <th className="px-4 py-2 text-right font-semibold">Jawaban</th>
                  <th className="px-4 py-2 text-right font-semibold">Token jawaban</th>
                  <th className="px-4 py-2 text-right font-semibold">Biaya pesan</th>
                  <th className="px-4 py-2 text-right font-semibold">Terakhir aktif</th>
                </tr>
              </thead>
              <tbody>
                {perUser.map(({ id, s, last }) => (
                  <tr key={id} className="border-t border-line">
                    <td className="px-4 py-2.5">{names[id] ?? "Pengguna terhapus"}</td>
                    <td className="tabular px-4 py-2.5 text-right">{num(s.answers)}</td>
                    <td className="tabular px-4 py-2.5 text-right">{num(s.completionTokens)}</td>
                    <td className="tabular px-4 py-2.5 text-right">{usd(s.cost)}</td>
                    <td className="tabular px-4 py-2.5 text-right">
                      {new Date(`${last}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "UTC" })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title="Pengaturan lanjutan" note="Hanya admin yang melihat panel ini. Rentang nilai juga diperiksa backend dan database.">
        <SettingsPanel onSaved={load} />
      </Section>

      <Section title="Ekspor CSV" note="Satu baris per jawaban: pertanyaan, jawaban, model, seluruh metrik, dan gen_config.">
        <ExportPanel />
      </Section>
    </div>
  );
}
