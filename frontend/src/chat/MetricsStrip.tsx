import { ChevronDown } from "lucide-react";
import { ModelGlyph, MODELS } from "../components/ModelGlyph";
import { ms, num, seconds, usd } from "../lib/format";
import type { Metrics, Variant } from "../lib/types";

const GEN_LABELS: Record<string, string> = {
  do_sample: "do_sample",
  repetition_penalty: "repetition_penalty",
  no_repeat_ngram_size: "no_repeat_ngram_size",
  max_new_tokens: "max_new_tokens",
  enable_thinking: "enable_thinking",
  variant: "variant",
  rlhf_format: "rlhf_format",
  base_revision: "base_revision",
  history_pairs_used: "riwayat dipakai (pasangan)",
  history_tokens: "riwayat (perkiraan token)",
  context: "konteks",
  context_chars: "konteks (karakter)",
  context_template: "template konteks",
};

/** Satu baris ringkas selalu terlihat; detail lengkap dan gen_config di balik disclosure bawaan. */
export function MetricsStrip({ variant, metrics, genConfig }: { variant: Variant; metrics: Metrics; genConfig?: Record<string, unknown> }) {
  const detail: [string, string][] = [
    ["Token prompt", num(metrics.prompt_tokens)],
    ["Token jawaban", num(metrics.completion_tokens)],
    ["Waktu ke token pertama", ms(metrics.ttft_ms)],
    ["Total waktu generasi", seconds(metrics.total_ms)],
    ["Kecepatan", `${num(metrics.tokens_per_sec, 1)} token/dtk`],
    ["Menunggu antrean", ms(metrics.queue_ms)],
    ["GPU", metrics.gpu_type ?? "-"],
    ["Memori GPU puncak", metrics.gpu_mem_peak_mb == null ? "-" : `${num(metrics.gpu_mem_peak_mb)} MB`],
    ["Estimasi biaya", usd(metrics.est_cost_usd)],
  ];
  return (
    <details className="group mt-4 rounded-md bg-muted/30 text-sm text-ink-soft open:bg-muted/45">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-3 py-2 marker:hidden hover:bg-muted/40 [&::-webkit-details-marker]:hidden">
        <span className="inline-flex items-center text-primary">
          <ModelGlyph variant={variant} />
          <span className="sr-only">Metrik {MODELS[variant].label}</span>
        </span>
        <span className="tabular">{num(metrics.tokens_per_sec, 1)} token/dtk</span>
        <span className="tabular">TTFT {ms(metrics.ttft_ms)}</span>
        <span className="tabular">{num(metrics.completion_tokens)} token</span>
        <span className="tabular">{usd(metrics.est_cost_usd)}</span>
        <span className="ml-auto inline-flex items-center gap-1 font-medium text-primary">
          Detail
          <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
        </span>
      </summary>
      <div className="grid gap-x-8 gap-y-5 px-3 pb-4 pt-2 lg:grid-cols-[auto_minmax(0,1fr)]">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
          {detail.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="whitespace-nowrap">{k}</dt>
              <dd className="tabular whitespace-nowrap text-right font-medium text-ink">{v}</dd>
            </div>
          ))}
        </dl>
        {genConfig && (
          <div>
            <p className="mb-1.5 font-semibold text-ink">Pengaturan decoding</p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 font-mono text-[0.8125rem]">
              {Object.entries(genConfig).map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="font-sans">{GEN_LABELS[k] ?? k}</dt>
                  <dd className="truncate text-right text-ink" title={String(v)}>
                    {k === "base_revision" ? String(v).slice(0, 12) : String(v)}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>
    </details>
  );
}
