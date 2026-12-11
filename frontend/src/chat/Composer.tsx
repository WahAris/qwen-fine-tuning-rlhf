import { ArrowUp, FileText, Square, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ModelGlyph, MODELS, VARIANTS } from "../components/ModelGlyph";
import { num } from "../lib/format";
import { RLHF_ENABLED } from "../lib/supabase";
import type { Variant } from "../lib/types";

const MAX = 2000;
const MAX_CONTEXT = 8000;

function ModelPicker({ value, onChange, disabled }: { value: Variant; onChange: (v: Variant) => void; disabled: boolean }) {
  return (
    <div role="radiogroup" aria-label="Model yang menjawab" className="flex rounded-md bg-page p-0.5">
      {VARIANTS.map((v) => {
        const unavailable = v === "rlhf" && !RLHF_ENABLED;
        const selected = value === v;
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled || unavailable}
            title={unavailable ? "RLHF belum tersedia" : MODELS[v].description}
            onClick={() => onChange(v)}
            className={`inline-flex items-center gap-1.5 rounded-sm px-2.5 py-1.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed max-sm:px-2 ${
              selected ? "bg-primary text-white" : "text-primary hover:bg-surface disabled:opacity-50 disabled:hover:bg-transparent"
            }`}
          >
            <ModelGlyph variant={v} />
            {MODELS[v].label}
          </button>
        );
      })}
    </div>
  );
}

interface Props {
  value: string;
  onChange: (v: string) => void;
  context: string;
  onContext: (v: string) => void;
  variant: Variant;
  onVariant: (v: Variant) => void;
  busy: boolean;
  blocked: string | null;
  onSend: () => void;
  onStop: () => void;
}

export function Composer({ value, onChange, context, onContext, variant, onVariant, busy, blocked, onSend, onStop }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [contextOpen, setContextOpen] = useState(context.length > 0);
  const length = value.trim().length;
  const tooLong = length > MAX;
  const contextLength = context.trim().length;
  const contextTooLong = contextLength > MAX_CONTEXT;
  const canSend = !busy && !blocked && length > 0 && !tooLong && !contextTooLong;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [value]);

  useEffect(() => {
    if (!busy) ref.current?.focus();
  }, [busy]);

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (canSend) onSend();
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (canSend) onSend();
      }}
      className="mx-auto w-full max-w-[48rem]"
    >
      {blocked && (
        <p role="alert" className="mb-2 rounded-md bg-warning/12 px-3 py-2 text-sm font-medium text-ink">
          {blocked}
        </p>
      )}
      <div className="rounded-lg border border-muted bg-surface shadow-composer transition-colors focus-within:border-primary">
        {contextOpen && (
          <div className="border-b border-line bg-page/40 px-4 pt-3 pb-2.5">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="konteks" className="text-sm font-semibold text-ink">
                Konteks
              </label>
              <button
                type="button"
                onClick={() => {
                  onContext("");
                  setContextOpen(false);
                }}
                className="inline-flex items-center gap-1 rounded-sm text-sm font-medium text-primary hover:underline"
              >
                <X className="size-3.5" aria-hidden="true" />
                Hapus konteks
              </button>
            </div>
            <textarea
              id="konteks"
              rows={4}
              value={context}
              onChange={(e) => onContext(e.target.value)}
              placeholder="Tempel beberapa paragraf yang harus dipakai model untuk menjawab..."
              className="mt-1.5 block max-h-48 w-full resize-y rounded-md border border-muted bg-surface px-3 py-2 text-[0.9375rem] leading-relaxed text-ink placeholder:text-ink-soft/80 focus:border-primary focus:outline-2 focus:outline-offset-0 focus:outline-primary"
            />
            <p className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-[0.8125rem] text-ink-soft">
              <span>Dipakai untuk setiap pesan berikutnya sampai dihapus, untuk model mana pun.</span>
              <span className={`tabular ${contextTooLong ? "font-semibold text-danger" : ""}`}>
                {num(contextLength)}/{num(MAX_CONTEXT)}
              </span>
            </p>
          </div>
        )}
        <label htmlFor="pesan" className="sr-only">
          Pesan
        </label>
        <textarea
          id="pesan"
          ref={ref}
          rows={1}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Tulis pertanyaan akademik..."
          className="block max-h-60 w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-base leading-relaxed text-ink outline-none placeholder:text-ink-soft/80 focus-visible:outline-none"
        />
        <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 pb-2.5">
          <div className="flex items-center gap-2">
            <ModelPicker value={variant} onChange={onVariant} disabled={busy} />
            <button
              type="button"
              aria-pressed={contextOpen}
              aria-label={contextLength ? `Konteks aktif, ${contextLength} karakter` : "Tambah konteks"}
              onClick={() => setContextOpen((o) => !o)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-2 text-sm font-semibold transition-colors max-sm:px-2 ${
                // Aktif: garis navy + jumlah karakter, supaya tidak terbaca seperti tombol Kirim yang nonaktif.
                contextLength ? "border-primary bg-accent text-primary" : "border-transparent text-primary hover:bg-page"
              }`}
            >
              <FileText className="size-4" aria-hidden="true" />
              <span className="max-sm:sr-only">Konteks</span>
              {contextLength > 0 && <span className="tabular max-sm:hidden">· {num(contextLength)}</span>}
            </button>
          </div>
          <div className="ml-auto flex items-center gap-3">
            {length > MAX * 0.75 && (
              <span className={`tabular text-sm ${tooLong ? "font-semibold text-danger" : "text-ink-soft"}`}>
                {num(length)}/{num(MAX)}
              </span>
            )}
            {busy ? (
              <button
                type="button"
                onClick={onStop}
                className="inline-flex items-center gap-2 rounded-md border border-primary px-3.5 py-2 text-sm font-semibold text-primary transition-colors hover:bg-page max-sm:px-2.5"
              >
                <Square className="size-3.5 fill-current" aria-hidden="true" />
                <span className="max-sm:sr-only">Hentikan</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!canSend}
                className="inline-flex items-center gap-2 rounded-md bg-primary px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:bg-muted disabled:text-primary/70 max-sm:px-2.5"
              >
                <ArrowUp className="size-4" aria-hidden="true" />
                <span className="max-sm:sr-only">Kirim</span>
              </button>
            )}
          </div>
        </div>
      </div>
      <p className="mt-2 px-1 text-center text-[0.8125rem] text-ink-soft">
        Setiap pesan dijawab model yang dipilih. Riwayat yang dikirim hanya giliran dari model yang sama.
      </p>
    </form>
  );
}
