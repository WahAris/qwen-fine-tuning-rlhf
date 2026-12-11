import { AlertCircle, ChevronDown, FileText, RotateCcw } from "lucide-react";
import { num } from "../lib/format";
import { useEffect, useState } from "react";
import { ModelBadge } from "../components/ModelGlyph";
import type { Turn } from "../lib/types";
import { Markdown } from "./Markdown";
import { MetricsStrip } from "./MetricsStrip";

const STATUS_LABEL: Partial<Record<Turn["status"], string>> = {
  streaming: "Menulis jawaban",
  dihentikan: "Dihentikan",
  terpotong: "Terpotong di batas token",
  error: "Gagal",
};

function useElapsed(since: number, active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  return Math.max(0, Math.round((now - since) / 1000));
}

function Waiting({ turn }: { turn: Turn }) {
  const elapsed = useElapsed(turn.sentAt, true);
  const cold = turn.coldStart || elapsed >= 4;
  let text = "Mengirim ke model...";
  if (turn.queuePosition) text = `Menunggu giliran: ${turn.queuePosition} permintaan di depan.`;
  else if (cold) text = "Model sedang dinyalakan. Biasanya sekitar 30 detik.";
  return (
    <div role="status" className="py-1">
      <p className="text-[0.9375rem] font-medium text-ink">
        {text}
        {cold && !turn.queuePosition && <span className="tabular ml-2 text-ink-soft">{elapsed} dtk</span>}
      </p>
      <div className="mt-3 space-y-2" aria-hidden="true">
        <div className="h-2.5 w-11/12 animate-pulse rounded-sm bg-page motion-reduce:animate-none" />
        <div className="h-2.5 w-3/4 animate-pulse rounded-sm bg-page motion-reduce:animate-none" />
      </div>
    </div>
  );
}

export function TurnView({ turn, onRetry }: { turn: Turn; onRetry: (turn: Turn) => void }) {
  const streaming = turn.status === "streaming";
  const label = STATUS_LABEL[turn.status];
  return (
    <div className="rise-in space-y-5">
      <div className="flex flex-col items-end gap-1.5">
        <p className="max-w-[85%] whitespace-pre-wrap rounded-lg rounded-br-sm bg-primary px-4 py-2.5 text-base leading-relaxed text-white">
          {turn.prompt}
        </p>
        {turn.context && (
          <details className="group w-full max-w-[85%] text-sm">
            <summary className="ml-auto flex w-fit cursor-pointer list-none items-center gap-1.5 font-medium text-primary [&::-webkit-details-marker]:hidden">
              <FileText className="size-4" aria-hidden="true" />
              Dengan konteks, {num(turn.context.length)} karakter
              <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <p className="mt-1.5 max-h-56 overflow-y-auto whitespace-pre-wrap rounded-md border border-line bg-page/40 px-3 py-2 text-[0.9375rem] leading-relaxed text-ink">
              {turn.context}
            </p>
          </details>
        )}
      </div>

      <section aria-busy={streaming || turn.status === "menunggu"} aria-label={`Jawaban ${turn.variant}`}>
        <div className="mb-3 flex items-center gap-3">
          <ModelBadge variant={turn.variant} live={streaming || turn.status === "menunggu"} />
          {label && (
            <span className={`text-sm font-medium ${turn.status === "error" ? "text-danger" : "text-ink-soft"}`}>{label}</span>
          )}
        </div>

        {turn.status === "menunggu" ? (
          <Waiting turn={turn} />
        ) : (
          turn.answer && (
            <div>
              <Markdown text={turn.answer} />
              {streaming && <span className="stream-caret" aria-hidden="true" />}
            </div>
          )
        )}

        {turn.status === "error" && turn.error && (
          <div role="alert" className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md bg-danger/10 px-3 py-2.5 text-[0.9375rem]">
            <span className="inline-flex items-center gap-2 font-medium text-danger">
              <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
              {turn.error.message}
            </span>
            <button
              type="button"
              onClick={() => onRetry(turn)}
              className="inline-flex items-center gap-1.5 rounded-sm font-semibold text-primary hover:underline"
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              Kirim ulang
            </button>
          </div>
        )}

        {turn.metrics && <MetricsStrip variant={turn.variant} metrics={turn.metrics} genConfig={turn.genConfig} />}
        {turn.status === "dihentikan" && !turn.metrics && (
          <p className="mt-3 text-sm text-ink-soft">Jawaban dihentikan. Metriknya tersimpan dan tampil sebentar lagi.</p>
        )}
      </section>
    </div>
  );
}
