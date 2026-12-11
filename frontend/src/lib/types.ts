export type Variant = "baseline" | "sft" | "rlhf";
export type FinalStatus = "selesai" | "terpotong" | "dihentikan" | "error";

export interface Metrics {
  prompt_tokens: number | null;
  completion_tokens: number | null;
  queue_ms: number | null;
  ttft_ms: number | null;
  total_ms: number | null;
  tokens_per_sec: number | null;
  gpu_type: string | null;
  gpu_mem_peak_mb: number | null;
  est_cost_usd: number | null;
}

/** Satu giliran = pesan pengguna + jawaban model (satu request_id). */
export interface Turn {
  requestId: string;
  variant: Variant;
  prompt: string;
  /** Konteks opsional yang disisipkan ke pertanyaan ini (kosong = tanpa konteks). */
  context?: string;
  answer: string;
  /** "menunggu" sampai event start, "streaming" sampai done/error. */
  status: FinalStatus | "menunggu" | "streaming";
  queuePosition?: number;
  coldStart?: boolean;
  sentAt: number;
  metrics?: Metrics;
  genConfig?: Record<string, unknown>;
  error?: { code: string; message: string };
}

export interface Conversation {
  id: string;
  title: string;
  updated_at: string;
}

export interface Profile {
  display_name: string;
  role: "user" | "admin";
}

export interface MessageRow extends Metrics {
  request_id: string;
  role: "user" | "assistant";
  content: string;
  context: string | null;
  model_variant: Variant;
  status: FinalStatus | null;
  error_code: string | null;
  gen_config: Record<string, unknown> | null;
  created_at: string;
}
