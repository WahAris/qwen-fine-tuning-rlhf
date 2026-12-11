#!/usr/bin/env bash
# Unggah folder sft_adapter dari Google Drive (Colab) ke Volume Modal.
#
# Di Colab, satu sel:
#   from google.colab import drive; drive.mount("/content/drive")
#   !pip install -q modal
#   !modal token set --token-id <ID> --token-secret <SECRET>   # dari modal.com > Settings > API Tokens (workspace tempat app di-deploy)
#   !bash upload_sft_adapter.sh /content/drive/MyDrive/sft_adapter
#
# Dari laptop (folder sft_adapter sudah diunduh dari Drive): bash scripts/upload_sft_adapter.sh <folder>
set -euo pipefail
export MSYS_NO_PATHCONV=1   # Git Bash di Windows: jangan ubah /sft_adapter menjadi C:/Program Files/Git/...

SRC="${1:?pakai: upload_sft_adapter.sh <folder sft_adapter>}"
for f in adapter_config.json adapter_model.safetensors tokenizer_config.json; do
  [ -f "$SRC/$f" ] || { echo "Tidak ada $SRC/$f; folder salah?" >&2; exit 1; }
done

modal volume put --force qwen-akademik-weights "$SRC" /sft_adapter
modal volume ls qwen-akademik-weights sft_adapter
