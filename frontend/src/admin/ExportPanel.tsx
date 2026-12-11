import { Download } from "lucide-react";
import { useState, type FormEvent } from "react";
import { MODELS, VARIANTS } from "../components/ModelGlyph";
import { num } from "../lib/format";
import { supabase } from "../lib/supabase";
import { todayMakassar, toCsv } from "../lib/usage";

const COLUMNS = [
  "user_hash", "conversation_id", "request_id", "created_at", "model_variant", "prompt", "context", "answer", "status",
  "prompt_tokens", "completion_tokens", "queue_ms", "ttft_ms", "total_ms", "tokens_per_sec", "gpu_type",
  "gpu_mem_peak_mb", "est_cost_usd", "gen_config",
];
const PAGE = 1000;

const input = "w-full rounded-md border border-muted bg-surface px-3 py-2 text-base text-ink focus:border-primary";

export function ExportPanel() {
  const today = todayMakassar();
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const [variant, setVariant] = useState("");
  const [ngram, setNgram] = useState("");
  const [withContext, setWithContext] = useState("");
  const [state, setState] = useState<{ busy: boolean; text?: string; error?: boolean }>({ busy: false });

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (from > to) return setState({ busy: false, error: true, text: "Tanggal awal harus sebelum tanggal akhir." });
    const filter: Record<string, unknown> = {};
    if (variant) filter.variant = variant;
    if (ngram) filter.no_repeat_ngram_size = Number(ngram);
    if (withContext) filter.context = withContext === "ya";
    setState({ busy: true, text: "Mengambil data..." });
    const rows: Record<string, unknown>[] = [];
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await supabase
        .rpc("export_turns", { p_from: from, p_to: to, p_gen_config: Object.keys(filter).length ? filter : null })
        .range(offset, offset + PAGE - 1);
      if (error) return setState({ busy: false, error: true, text: "Ekspor gagal: " + error.message });
      rows.push(...(data as Record<string, unknown>[]));
      if ((data as unknown[]).length < PAGE) break;
    }
    if (!rows.length) return setState({ busy: false, text: "Tidak ada jawaban pada rentang dan filter ini." });
    const blob = new Blob([toCsv(rows, COLUMNS)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `ekspor-jawaban-${from}-sd-${to}${variant ? `-${variant}` : ""}${ngram ? `-ngram${ngram}` : ""}${withContext ? (withContext === "ya" ? "-dengan-konteks" : "-tanpa-konteks") : ""}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    setState({ busy: false, text: `${num(rows.length)} jawaban diekspor.` });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">Dari tanggal</span>
          <input type="date" className={input} value={from} max={to} onChange={(e) => setFrom(e.target.value)} required />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">Sampai tanggal</span>
          <input type="date" className={input} value={to} min={from} onChange={(e) => setTo(e.target.value)} required />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">Model</span>
          <select className={input} value={variant} onChange={(e) => setVariant(e.target.value)}>
            <option value="">Semua model</option>
            {VARIANTS.map((v) => (
              <option key={v} value={v}>
                {MODELS[v].label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">no_repeat_ngram_size</span>
          <select className={input} value={ngram} onChange={(e) => setNgram(e.target.value)}>
            <option value="">Semua nilai</option>
            {[0, 3, 4, 5, 6, 7, 8].map((v) => (
              <option key={v} value={v}>
                {v === 0 ? "0 (mati)" : v}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">Konteks</span>
          <select className={input} value={withContext} onChange={(e) => setWithContext(e.target.value)}>
            <option value="">Semua</option>
            <option value="ya">Dengan konteks</option>
            <option value="tidak">Tanpa konteks</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={state.busy}
          className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary-hover disabled:cursor-wait disabled:opacity-70"
        >
          <Download className="size-4" aria-hidden="true" />
          {state.busy ? "Mengekspor..." : "Unduh CSV"}
        </button>
        {state.text && (
          <p role={state.error ? "alert" : "status"} className={`text-sm font-medium ${state.error ? "text-danger" : "text-ink"}`}>
            {state.text}
          </p>
        )}
      </div>
      <p className="max-w-[70ch] text-[0.8125rem] leading-relaxed text-ink-soft">
        Rentang tanggal memakai WITA. Identitas pengguna diganti hash; isi pesan diekspor apa adanya. File memakai koma sebagai
        pemisah: di Excel berbahasa Indonesia buka lewat Data, Dari Teks/CSV, lalu pilih pemisah Koma.
      </p>
    </form>
  );
}
