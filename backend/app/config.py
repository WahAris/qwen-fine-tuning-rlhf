"""Konfigurasi non-rahasia. Nilai env dibaca saat deploy dan di dalam container."""

import os

BASE_ID = "Qwen/Qwen3.5-2B"
BASE_REVISION = "15852e8c16360a2fea060d615a32b45270f8a8fc"

WEIGHTS_DIR = "/weights"
BASE_DIR = f"{WEIGHTS_DIR}/base"
SFT_DIR = f"{WEIGHTS_DIR}/sft_adapter"
RLHF_DIR = f"{WEIGHTS_DIR}/rlhf"

IM_END_ID = 248046      # <|im_end|>
ENDOFTEXT_ID = 248044   # <|endoftext|>, juga pad
EOS_IDS = [IM_END_ID, ENDOFTEXT_ID]

# none | a1 | a2 | b (lihat docs/RENCANA_IMPLEMENTASI.md 4.2). Dipastikan a2: adapter PPO dilatih
# di atas model SFT yang sudah di-merge. "none" mematikan varian RLHF.
RLHF_FORMAT = os.environ.get("RLHF_FORMAT", "a2")

# Container A100
CPU_CORES = 2.0
MEMORY_MIB = 12288
SCALEDOWN_WINDOW = int(os.environ.get("SCALEDOWN_WINDOW", "60"))
CORS_ORIGINS = [o.strip() for o in os.environ.get(
    "CORS_ORIGINS", "http://localhost:5173,http://localhost:4173").split(",") if o.strip()]

# Batas request
MAX_INPUT_CHARS = 2000
MAX_CONTEXT_CHARS = 8000     # konteks opsional, sekitar 2.000 token
# Tanpa system prompt (SFT/RLHF dilatih tanpa itu): konteks masuk ke pesan pengguna, sama untuk semua varian.
CONTEXT_TEMPLATE = "Gunakan konteks berikut untuk menjawab pertanyaan.\n\nKonteks:\n{context}\n\nPertanyaan:\n{prompt}"
CONTEXT_TEMPLATE_VERSION = "v1"
MAX_HISTORY_PAIRS = 100
MAX_BODY_BYTES = 256 * 1024
HISTORY_TOKEN_LIMIT = 1500
RATE_LIMIT_PER_MIN = 10
QUEUE_MAX_WAITING = 3        # selain yang sedang berjalan

# Background
HEARTBEAT_S = 30             # juga interval penyegaran pengaturan dan anggaran
SSE_FLUSH_S = 0.05           # potongan teks digabung per 50 ms
