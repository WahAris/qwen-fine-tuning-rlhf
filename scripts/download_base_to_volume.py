"""Unduh Qwen/Qwen3.5-2B pada revisi terpin ke Volume (/weights/base) dan tulis file REVISION.

    modal run scripts/download_base_to_volume.py
"""

import modal

BASE_ID = "Qwen/Qwen3.5-2B"
BASE_REVISION = "15852e8c16360a2fea060d615a32b45270f8a8fc"   # sama dengan backend/app/config.py

app = modal.App("qwen-akademik-download")
weights = modal.Volume.from_name("qwen-akademik-weights")
image = modal.Image.debian_slim(python_version="3.12").pip_install("huggingface_hub==2.4.0")


@app.function(image=image, volumes={"/weights": weights},
              secrets=[modal.Secret.from_name("qwen-akademik-secrets")], timeout=3600)
def download() -> None:
    import os
    from pathlib import Path

    from huggingface_hub import snapshot_download

    target = Path("/weights/base")
    rev_file = target / "REVISION"
    if rev_file.exists() and rev_file.read_text().strip() == BASE_REVISION:
        print(f"Sudah ada di {target} @ {BASE_REVISION}, dilewati.")
        return

    snapshot_download(BASE_ID, revision=BASE_REVISION, local_dir=target, token=os.environ.get("HF_TOKEN"))
    rev_file.write_text(BASE_REVISION + "\n")   # ditulis terakhir: tanda unduhan lengkap
    weights.commit()
    total = sum(f.stat().st_size for f in target.rglob("*") if f.is_file())
    print(f"Selesai: {BASE_ID} @ {BASE_REVISION} -> {target} ({total / 2**30:.2f} GiB)")
    for f in sorted(target.iterdir()):
        print("  ", f.name)


@app.local_entrypoint()
def main() -> None:
    download.remote()
