import { useEffect, useState } from "react";
import { ModelGlyph, MODELS, VARIANTS } from "../components/ModelGlyph";
import { ms, num, usd } from "../lib/format";
import { supabase } from "../lib/supabase";
import { dailySeries, summarize, todayMakassar, type UsageRow } from "../lib/usage";
import { DailyBars } from "./DailyBars";

type Period = "bulan" | "semua";

export function Section({ title, children, note }: { title: string; children: React.ReactNode; note?: React.ReactNode }) {
  return (
    <section className="border-t border-line pt-6 first:border-t-0 first:pt-0">
      <h2 className="text-base font-semibold text-primary">{title}</h2>
      {note && <p className="mt-1 max-w-[65ch] text-sm leading-relaxed text-ink-soft">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function UsagePage({ userId }: { userId: string }) {
  const [rows, setRows] = useState<UsageRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState<Period>("bulan");

  useEffect(() => {
    supabase
      .from("v_usage_daily")
      .select("*")
      .eq("user_id", userId)
      .order("day")
      .then(({ data, error }) => (error ? setError("Data penggunaan tidak bisa dimuat.") : setRows(data as UsageRow[])));
  }, [userId]);

  const today = todayMakassar();
  const month = today.slice(0, 7);
  const scoped = (rows ?? []).filter((r) => period === "semua" || r.day.startsWith(month));
  const s = summarize(scoped);
  const days = period === "bulan" ? Number(today.slice(8, 10)) : 30;
  const series = dailySeries(scoped, today, days);

  if (error) return <p role="alert" className="text-danger">{error}</p>;
  if (!rows) return <div className="h-40 animate-pulse rounded-lg bg-page motion-reduce:animate-none" aria-label="Memuat penggunaan" />;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="radiogroup" aria-label="Periode" className="flex rounded-md bg-page p-0.5 text-sm font-semibold">
          {(["bulan", "semua"] as const).map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={period === p}
              onClick={() => setPeriod(p)}
              className={`rounded-sm px-3 py-1.5 transition-colors ${period === p ? "bg-primary text-white" : "text-primary hover:bg-surface"}`}
            >
              {p === "bulan" ? "Bulan ini" : "Semua waktu"}
            </button>
          ))}
        </div>
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {[
            ["Jawaban", num(s.answers)],
            ["Token prompt", num(s.promptTokens)],
            ["Token jawaban", num(s.completionTokens)],
            ["Biaya pesan", usd(s.cost)],
          ].map(([k, v]) => (
            <div key={k} className="flex gap-2">
              <dt className="text-ink-soft">{k}</dt>
              <dd className="tabular font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      {s.answers === 0 ? (
        <p className="rounded-md bg-page/60 px-4 py-6 text-center text-ink-soft">
          {period === "bulan" ? "Belum ada jawaban bulan ini." : "Belum ada jawaban."} Angka akan muncul setelah kamu mengirim pesan.
        </p>
      ) : (
        <>
          <Section title="Per model">
            {/* Ponsel: satu blok per model, semua rata-rata terlihat tanpa gulir samping. */}
            <ul className="space-y-3 sm:hidden">
              {VARIANTS.filter((v) => s.byModel[v]).map((v) => {
                const m = s.byModel[v]!;
                return (
                  <li key={v} className="rounded-md border border-line px-4 py-3">
                    <p className="inline-flex items-center gap-2 font-semibold text-primary">
                      <ModelGlyph variant={v} />
                      {MODELS[v].label}
                    </p>
                    <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-[0.9375rem]">
                      {[
                        ["Jawaban", num(m.answers)],
                        ["Token jawaban", num(m.completionTokens)],
                        ["TTFT rata-rata", ms(m.ttftMs == null ? null : Math.round(m.ttftMs))],
                        ["Token/dtk rata-rata", num(m.tokensPerSec, 1)],
                        ["Biaya pesan", usd(m.cost)],
                      ].map(([k, val]) => (
                        <div key={k} className="contents">
                          <dt className="text-ink-soft">{k}</dt>
                          <dd className="tabular text-right font-medium">{val}</dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                );
              })}
            </ul>
            <div className="hidden overflow-x-auto rounded-md border border-line sm:block">
              <table className="w-full min-w-[34rem] text-left text-[0.9375rem] [&_td]:whitespace-nowrap [&_th]:whitespace-nowrap">
                <thead className="bg-page/70 text-sm">
                  <tr>
                    <th className="px-4 py-2 font-semibold">Model</th>
                    <th className="px-4 py-2 text-right font-semibold">Jawaban</th>
                    <th className="px-4 py-2 text-right font-semibold">Token jawaban</th>
                    <th className="px-4 py-2 text-right font-semibold">TTFT rata-rata</th>
                    <th className="px-4 py-2 text-right font-semibold">Token/dtk rata-rata</th>
                    <th className="px-4 py-2 text-right font-semibold">Biaya pesan</th>
                  </tr>
                </thead>
                <tbody>
                  {VARIANTS.filter((v) => s.byModel[v]).map((v) => {
                    const m = s.byModel[v]!;
                    return (
                      <tr key={v} className="border-t border-line">
                        <td className="px-4 py-2.5">
                          <span className="inline-flex items-center gap-2 font-semibold text-primary">
                            <ModelGlyph variant={v} />
                            {MODELS[v].label}
                          </span>
                        </td>
                        <td className="tabular px-4 py-2.5 text-right">{num(m.answers)}</td>
                        <td className="tabular px-4 py-2.5 text-right">{num(m.completionTokens)}</td>
                        <td className="tabular px-4 py-2.5 text-right">{ms(m.ttftMs == null ? null : Math.round(m.ttftMs))}</td>
                        <td className="tabular px-4 py-2.5 text-right">{num(m.tokensPerSec, 1)}</td>
                        <td className="tabular px-4 py-2.5 text-right">{usd(m.cost)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Section>

          <Section title={period === "bulan" ? "Biaya pesan per hari, bulan ini" : "Biaya pesan per hari, 30 hari terakhir"}>
            <DailyBars data={series} />
          </Section>
        </>
      )}

      <Section title="Tentang angka biaya">
        <p className="max-w-[65ch] text-[0.9375rem] leading-relaxed text-ink-soft">
          Biaya pesan hanya waktu GPU saat model sedang menulis jawabanmu. Biaya container, yang dipakai sebagai batas anggaran
          bulanan, lebih besar karena juga mencakup waktu menyalakan model, waktu model menunggu pesan berikutnya, serta CPU dan
          RAM. Karena itu batas anggaran bisa tercapai walaupun biaya pesan di sini masih kecil.
        </p>
      </Section>
    </div>
  );
}
