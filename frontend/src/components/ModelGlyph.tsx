import type { Variant } from "../lib/types";

/** Sistem glyph model: tanda yang sama di pemilih, kepala jawaban, dan strip metrik.
 *  Baseline = cincin kosong (model dasar), SFT = cincin + inti (disesuaikan),
 *  RLHF = lingkar umpan balik + inti (diselaraskan dengan reward). */
export const MODELS: Record<Variant, { label: string; description: string }> = {
  baseline: { label: "Baseline", description: "Qwen3.5-2B tanpa penyesuaian." },
  sft: { label: "SFT", description: "Disesuaikan dengan contoh jawaban akademik (supervised fine-tuning)." },
  rlhf: { label: "RLHF", description: "Model SFT yang diselaraskan lagi dengan reward model (PPO)." },
};

export const VARIANTS: Variant[] = ["baseline", "sft", "rlhf"];

export function ModelGlyph({ variant, className = "size-[1.1em]", live = false }: { variant: Variant; className?: string; live?: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      aria-hidden="true"
      className={`shrink-0 ${live ? "glyph-live" : ""} ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {variant === "baseline" && <circle cx="10" cy="10" r="6.75" />}
      {variant === "sft" && (
        <>
          <circle cx="10" cy="10" r="6.75" />
          <circle cx="10" cy="10" r="2.6" fill="currentColor" stroke="none" />
        </>
      )}
      {variant === "rlhf" && (
        <>
          <path d="M16.4 8.2A6.75 6.75 0 1 0 16.6 11.6" />
          <path d="M13.9 7.6l2.6.7.6-2.6" />
          <circle cx="10" cy="10" r="2.6" fill="currentColor" stroke="none" />
        </>
      )}
    </svg>
  );
}

/** Label pendek navy di atas accent (satu-satunya teks yang boleh di atas #98BAD5). */
export function ModelBadge({ variant, live = false }: { variant: Variant; live?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-sm bg-accent px-2 py-0.5 text-sm font-semibold text-primary">
      <ModelGlyph variant={variant} live={live} className="size-[1.3em]" />
      {MODELS[variant].label}
    </span>
  );
}
