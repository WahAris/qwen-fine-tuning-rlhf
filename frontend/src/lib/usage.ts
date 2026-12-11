// Agregasi murni (tanpa import runtime) supaya bisa diuji dengan `node --test`.
import type { Variant } from "./types.ts";

export interface UsageRow {
  user_id: string;
  day: string; // YYYY-MM-DD, Asia/Makassar
  model_variant: Variant;
  answers: number;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  cost_usd: number | string | null;
  avg_ttft_ms: number | string | null;
  avg_tokens_per_sec: number | string | null;
}

export interface ModelStats {
  answers: number;
  completionTokens: number;
  cost: number;
  ttftMs: number | null;
  tokensPerSec: number | null;
}

export interface Summary {
  answers: number;
  promptTokens: number;
  completionTokens: number;
  cost: number;
  byModel: Partial<Record<Variant, ModelStats>>;
}

const n = (v: unknown) => (v == null || v === "" ? 0 : Number(v));

/** Hari ini menurut Asia/Makassar sebagai YYYY-MM-DD. */
export function todayMakassar(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Makassar" }).format(now);
}

export function summarize(rows: UsageRow[]): Summary {
  const s: Summary = { answers: 0, promptTokens: 0, completionTokens: 0, cost: 0, byModel: {} };
  const weights: Partial<Record<Variant, { ttft: number; ttftN: number; tps: number; tpsN: number }>> = {};
  for (const r of rows) {
    const answers = n(r.answers);
    s.answers += answers;
    s.promptTokens += n(r.prompt_tokens);
    s.completionTokens += n(r.completion_tokens);
    s.cost += n(r.cost_usd);
    const m = (s.byModel[r.model_variant] ??= { answers: 0, completionTokens: 0, cost: 0, ttftMs: null, tokensPerSec: null });
    m.answers += answers;
    m.completionTokens += n(r.completion_tokens);
    m.cost += n(r.cost_usd);
    const w = (weights[r.model_variant] ??= { ttft: 0, ttftN: 0, tps: 0, tpsN: 0 });
    // Rata-rata harian ditimbang dengan jumlah jawaban hari itu.
    if (r.avg_ttft_ms != null) {
      w.ttft += n(r.avg_ttft_ms) * answers;
      w.ttftN += answers;
    }
    if (r.avg_tokens_per_sec != null) {
      w.tps += n(r.avg_tokens_per_sec) * answers;
      w.tpsN += answers;
    }
  }
  for (const [v, w] of Object.entries(weights) as [Variant, { ttft: number; ttftN: number; tps: number; tpsN: number }][]) {
    const m = s.byModel[v]!;
    m.ttftMs = w.ttftN ? w.ttft / w.ttftN : null;
    m.tokensPerSec = w.tpsN ? w.tps / w.tpsN : null;
  }
  return s;
}

/** Biaya dan jumlah jawaban per hari untuk `days` hari berakhir di `end`, hari kosong bernilai 0. */
export function dailySeries(rows: UsageRow[], end: string, days: number): { day: string; cost: number; answers: number }[] {
  const byDay = new Map<string, { cost: number; answers: number }>();
  for (const r of rows) {
    const d = byDay.get(r.day) ?? { cost: 0, answers: 0 };
    d.cost += n(r.cost_usd);
    d.answers += n(r.answers);
    byDay.set(r.day, d);
  }
  const out = [];
  const t = new Date(`${end}T00:00:00Z`);
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(t.getTime() - i * 86_400_000).toISOString().slice(0, 10);
    out.push({ day, ...(byDay.get(day) ?? { cost: 0, answers: 0 }) });
  }
  return out;
}

/** CSV dengan BOM UTF-8; nilai objek ditulis sebagai JSON. */
export function toCsv(rows: Record<string, unknown>[], columns: string[]): string {
  const esc = (v: unknown) => {
    if (v == null) return "";
    const s = typeof v === "object" ? JSON.stringify(v) : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + [columns.join(","), ...rows.map((r) => columns.map((c) => esc(r[c])).join(","))].join("\r\n") + "\r\n";
}
