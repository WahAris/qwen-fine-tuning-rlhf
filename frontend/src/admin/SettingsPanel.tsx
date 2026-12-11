import { ChevronDown, Lock, LockOpen } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";

interface Settings {
  repetition_penalty: number;
  no_repeat_ngram_size: number;
  max_new_tokens: number;
  budget_limit_usd: number;
  gpu_price_per_sec: number;
  cpu_price_per_core_sec: number;
  mem_price_per_gib_sec: number;
  settings_locked: boolean;
  updated_at: string;
}

const DECODING = ["repetition_penalty", "no_repeat_ngram_size", "max_new_tokens"] as const;
const EDITABLE = [...DECODING, "budget_limit_usd", "gpu_price_per_sec", "cpu_price_per_core_sec", "mem_price_per_gib_sec"] as const;
type Key = (typeof EDITABLE)[number];

const input =
  "w-full rounded-md border border-muted bg-surface px-3 py-2 text-base tabular text-ink focus:border-primary " +
  "disabled:cursor-not-allowed disabled:bg-page/60 disabled:text-ink-soft";

/** Validasi yang sama dengan constraint app_settings (backend dan database juga memeriksa). */
function problem(v: Record<Key, string>): string | null {
  const rp = Number(v.repetition_penalty);
  const ng = Number(v.no_repeat_ngram_size);
  const mx = Number(v.max_new_tokens);
  const b = Number(v.budget_limit_usd);
  if (!(rp >= 1 && rp <= 1.3)) return "repetition_penalty harus antara 1,0 dan 1,3.";
  if (!(ng === 0 || (ng >= 3 && ng <= 8))) return "no_repeat_ngram_size harus 0 (mati) atau 3 sampai 8.";
  if (!Number.isInteger(mx) || mx < 64 || mx > 2048) return "max_new_tokens harus bilangan bulat 64 sampai 2048.";
  if (!(b >= 0 && b <= 30)) return "Batas anggaran harus antara $0 dan $30.";
  if (["gpu_price_per_sec", "cpu_price_per_core_sec", "mem_price_per_gib_sec"].some((k) => !(Number(v[k as Key]) >= 0)))
    return "Harga tidak boleh kosong atau negatif.";
  return null;
}

export function SettingsPanel({ onSaved }: { onSaved: () => void }) {
  const [saved, setSaved] = useState<Settings | null>(null);
  const [form, setForm] = useState<Record<Key, string> | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const { data, error } = await supabase.from("app_settings").select("*").single();
    if (error || !data) return setMsg({ kind: "error", text: "Pengaturan tidak bisa dimuat." });
    setSaved(data);
    setForm(Object.fromEntries(EDITABLE.map((k) => [k, String(data[k])])) as Record<Key, string>);
  }

  useEffect(() => {
    load();
  }, []);

  if (!saved || !form) return <div className="h-48 animate-pulse rounded-lg bg-page motion-reduce:animate-none" />;
  const locked = saved.settings_locked;
  const changed = EDITABLE.filter((k) => Number(form[k]) !== Number(saved[k]));

  async function update(values: Partial<Record<Key | "settings_locked", number | boolean>>, okText: string) {
    setBusy(true);
    setMsg(null);
    const { error } = await supabase.from("app_settings").update(values).eq("id", true);
    setBusy(false);
    if (error) {
      const text = error.code === "23514" ? "Nilai di luar rentang yang diizinkan." : error.message || "Gagal menyimpan.";
      setMsg({ kind: "error", text });
      return;
    }
    await load();
    setMsg({ kind: "ok", text: okText });
    onSaved();
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const p = problem(form!);
    if (p) return setMsg({ kind: "error", text: p });
    if (!changed.length) return setMsg({ kind: "ok", text: "Tidak ada perubahan." });
    await update(
      Object.fromEntries(changed.map((k) => [k, Number(form![k])])),
      "Tersimpan. Berlaku paling lambat 30 detik di model yang sedang menyala; jawaban yang sedang ditulis tidak terpengaruh.",
    );
  }

  const field = (k: Key, label: string, props: React.InputHTMLAttributes<HTMLInputElement>, hint?: string) => (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      <input
        className={input}
        value={form[k]}
        disabled={locked && (DECODING as readonly string[]).includes(k)}
        onChange={(e) => setForm({ ...form, [k]: e.target.value })}
        inputMode="decimal"
        {...props}
      />
      {hint && <span className="mt-1 block text-[0.8125rem] text-ink-soft">{hint}</span>}
    </label>
  );

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-md px-4 py-3 text-sm ${locked ? "bg-warning/12" : "bg-page/60"}`}
      >
        <p className="inline-flex items-center gap-2 font-medium text-ink">
          {locked ? (
            <Lock className="size-4 shrink-0 text-warning" aria-hidden="true" />
          ) : (
            <LockOpen className="size-4 shrink-0 text-primary" aria-hidden="true" />
          )}
          {locked
            ? "Terkunci untuk pengambilan data. Parameter decoding tidak bisa diubah."
            : "Tidak terkunci. Kunci selama pengambilan data supaya semua jawaban memakai pengaturan yang sama."}
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => update({ settings_locked: !locked }, locked ? "Kunci dibuka." : "Pengaturan dikunci.")}
          className="rounded-md border border-primary px-3 py-1.5 font-semibold text-primary transition-colors hover:bg-surface disabled:opacity-60"
        >
          {locked ? "Buka kunci" : "Kunci pengaturan"}
        </button>
      </div>

      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="mb-3 text-sm font-semibold text-ink">Decoding (sama untuk Baseline, SFT, RLHF)</legend>
        {field("repetition_penalty", "repetition_penalty", { type: "number", step: "0.01", min: 1, max: 1.3 }, "1,0 sampai 1,3")}
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">no_repeat_ngram_size</span>
          <select
            className={input}
            value={form.no_repeat_ngram_size}
            disabled={locked}
            onChange={(e) => setForm({ ...form, no_repeat_ngram_size: e.target.value })}
          >
            <option value="0">0 (mati)</option>
            {[3, 4, 5, 6, 7, 8].map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-[0.8125rem] text-ink-soft">Default 6 (pengaturan evaluasi)</span>
        </label>
        {field("max_new_tokens", "max_new_tokens", { type: "number", step: "1", min: 64, max: 2048, inputMode: "numeric" }, "64 sampai 2.048")}
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="mb-3 text-sm font-semibold text-ink">Anggaran</legend>
        {field("budget_limit_usd", "Batas biaya bulanan (USD)", { type: "number", step: "0.5", min: 0, max: 30 }, "Pengguna biasa ditolak saat batas tercapai")}
      </fieldset>

      <details className="group rounded-md border border-line px-4 py-3">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-primary [&::-webkit-details-marker]:hidden">
          Harga Modal (dipakai menghitung biaya)
          <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {field("gpu_price_per_sec", "GPU per detik", { type: "number", step: "any", min: 0 }, "A100 40 GB: 0,0005833333")}
          {field("cpu_price_per_core_sec", "CPU per core per detik", { type: "number", step: "any", min: 0 })}
          {field("mem_price_per_gib_sec", "RAM per GiB per detik", { type: "number", step: "any", min: 0 })}
        </div>
      </details>

      {msg && (
        <p
          role={msg.kind === "error" ? "alert" : "status"}
          className={`rounded-md px-3 py-2 text-sm font-medium ${msg.kind === "error" ? "bg-danger/10 text-danger" : "bg-success/12 text-ink"}`}
        >
          {msg.text}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={busy || !changed.length}
          className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:bg-muted disabled:text-primary/70"
        >
          {busy ? "Menyimpan..." : "Simpan pengaturan"}
        </button>
        <p className="text-[0.8125rem] text-ink-soft">
          Terakhir diubah {new Date(saved.updated_at).toLocaleString("id-ID", { timeZone: "Asia/Makassar", dateStyle: "medium", timeStyle: "short" })} WITA
        </p>
      </div>
    </form>
  );
}
