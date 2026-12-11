import { CHAT_API_URL } from "./supabase";
import type { FinalStatus, Metrics, Variant } from "./types";

export type ChatEvent =
  | { type: "queued"; position: number }
  | { type: "start" }
  | { type: "delta"; t: string }
  | { type: "done"; status: FinalStatus; metrics: Metrics; gen_config: Record<string, unknown> }
  | { type: "error"; code: string; message: string };

export interface HistoryPair {
  model_variant: Variant;
  user: string;
  assistant: string;
  status: FinalStatus;
}

export interface ChatRequest {
  request_id: string;
  conversation_id: string;
  model_variant: Variant;
  prompt: string;
  context?: string;
  history: HistoryPair[];
}

/** Ditolak sebelum stream dimulai (JSON berisi code dan message dari backend). */
export class ChatHttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Membangunkan container A100 (khusus admin); selesai setelah model siap. */
export async function warmup(token: string): Promise<{ ready: boolean; load_ms: number; variants: string[] }> {
  const res = await fetch(`${CHAT_API_URL}/v1/admin/warmup`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
  const j = await res.json().catch(() => null);
  if (!res.ok) throw new ChatHttpError(res.status, j?.code ?? `http_${res.status}`, j?.message ?? "Gagal menyalakan model.");
  return j;
}

/** POST + SSE lewat fetch (EventSource tidak bisa POST dengan header Authorization). */
export async function streamChat(
  body: ChatRequest,
  token: string,
  signal: AbortSignal,
  onEvent: (e: ChatEvent) => void,
): Promise<void> {
  const res = await fetch(`${CHAT_API_URL}/v1/chat/stream`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    const j = await res.json().catch(() => null);
    throw new ChatHttpError(res.status, j?.code ?? `http_${res.status}`, j?.message ?? "Permintaan ditolak server.");
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buf += value;
    let cut: number;
    while ((cut = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, cut);
      buf = buf.slice(cut + 2);
      let type = "";
      let data = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event: ")) type = line.slice(7);
        else if (line.startsWith("data: ")) data += line.slice(6);
      }
      if (type) onEvent({ type, ...(data ? JSON.parse(data) : {}) } as ChatEvent);
    }
  }
}
