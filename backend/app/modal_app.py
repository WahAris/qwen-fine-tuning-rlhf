"""App Modal qwen-akademik. Jalankan dari folder backend/:

    modal deploy -m app.modal_app                        # endpoint chat (ChatModel)
    modal run -m app.modal_app::smoke                    # muat model, semua pemeriksaan, jawaban per varian
    modal run -m app.modal_app::lock                     # tulis requirements.lock dari image
    modal run -m app.modal_app::replay_failed_writes     # tulis ulang giliran dari dead letter
    modal run -m app.modal_app::nightly_guard            # jalankan pengaman malam sekarang (juga terjadwal 23.00 WITA)
"""

from pathlib import Path

import modal

from app import config

HERE = Path(__file__).resolve().parent

app = modal.App("qwen-akademik")
weights = modal.Volume.from_name("qwen-akademik-weights")
secrets = modal.Secret.from_name("qwen-akademik-secrets")
DEAD_LETTER = "qwen-akademik-gagal-tulis"

image = (
    # CUDA 13.0.3 = versi CUDA torch 2.14.1; devel karena causal-conv1d dikompilasi dengan nvcc.
    modal.Image.from_registry("nvidia/cuda:13.0.3-devel-ubuntu24.04", add_python="3.12")
    .apt_install("git", "build-essential")   # g++ untuk kompilasi causal-conv1d
    .pip_install_from_requirements(str(HERE.parent / "requirements.txt"))
    .add_local_file(str(HERE.parent / "build" / "build_causal_conv1d.py"), "/build/build_causal_conv1d.py", copy=True)
    .run_commands("python /build/build_causal_conv1d.py")
    .env({
        "HF_HUB_OFFLINE": "1",                         # bobot hanya dari Volume (revisi terpin)
        "TRITON_CACHE_DIR": "/weights/triton_cache",   # kernel tidak dikompilasi ulang tiap container
        "TOKENIZERS_PARALLELISM": "false",
    })
    .add_local_python_source("app")
)


@app.cls(image=image, gpu="A100-40GB", cpu=config.CPU_CORES, memory=config.MEMORY_MIB,
         volumes={"/weights": weights}, secrets=[secrets],
         min_containers=0, max_containers=1, scaledown_window=config.SCALEDOWN_WINDOW, timeout=600)
@modal.concurrent(max_inputs=20)   # antrean GPU dibatasi di aplikasi (1 berjalan + 3 menunggu)
class ChatModel:
    @modal.enter()
    def start(self):
        import logging
        import os
        import time
        from datetime import datetime, timezone

        from app import model_loader as ml
        from app.runtime import Runtime

        started_at, started_mono = datetime.now(timezone.utc), time.monotonic()
        logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
        loaded = ml.load_all()
        ml.warmup_and_check_kernels(loaded)
        weights.commit()   # simpan cache kernel Triton bila ada yang baru
        dead = modal.Dict.from_name(DEAD_LETTER, create_if_missing=True)
        self.rt = Runtime(
            loaded, supabase_url=os.environ["SUPABASE_URL"], supabase_key=os.environ["SUPABASE_SERVICE_ROLE_KEY"],
            admin_emails=set(os.environ.get("ADMIN_EMAILS", "").split(",")),
            started_at=started_at, started_mono=started_mono,
            load_ms=round((time.monotonic() - started_mono) * 1000),
            dead_letter=lambda p: dead.put(p["request_id"], p),
        )

    @modal.exit()
    def stop(self):
        self.rt.shutdown()

    @modal.asgi_app()
    def web(self):
        from app.api import create_app

        return create_app(self.rt)


@app.function(image=image, gpu="A100-40GB", volumes={"/weights": weights}, timeout=1800)
def smoke() -> None:
    import logging
    import time

    import torch

    from app import model_loader as ml

    logging.basicConfig(level=logging.INFO)
    t0 = time.perf_counter()
    loaded = ml.load_all()
    load_s = time.perf_counter() - t0
    ml.warmup_and_check_kernels(loaded)
    print(f"GPU: {torch.cuda.get_device_name(0)} | revisi: {loaded.revision} | muat: {load_s:.1f} s "
          f"| warm-up: {time.perf_counter() - t0 - load_s:.1f} s")

    prompt = [{"role": "user", "content": "Jelaskan secara singkat apa itu penelitian kualitatif."}]
    for variant in loaded.variants:
        torch.cuda.reset_peak_memory_stats()
        t = time.perf_counter()
        _, out = ml.greedy(loaded, variant, prompt, max_new_tokens=160)
        dt = time.perf_counter() - t
        print(f"\n=== {variant}: {len(out)} token, {len(out) / dt:.1f} token/detik, "
              f"memori puncak {torch.cuda.max_memory_allocated() / 2**20:.0f} MB ===")
        print(loaded.tok.decode(out, skip_special_tokens=True))

    if loaded.rlhf_format == "a2":
        print("\nKesetaraan a2 vs merge SFT + adapter RLHF:", ml.compare_a2_with_merge(loaded, prompt))
    weights.commit()   # simpan cache kernel Triton
    print("\nSMOKE TEST LULUS")


@app.function(image=image, gpu="A100-40GB", volumes={"/weights": weights}, timeout=7200)
def benchmark_run(prompts: list[dict], ngrams: list[int]) -> dict:
    import time
    from datetime import datetime, timezone

    import torch
    from transformers.generation.streamers import BaseStreamer

    from app import model_loader as ml

    class FirstToken(BaseStreamer):
        def __init__(self):
            self.calls, self.at = 0, None

        def put(self, value):
            self.calls += 1
            if self.calls == 2:          # panggilan pertama = prompt
                self.at = time.perf_counter()

        def end(self):
            pass

    loaded = ml.load_all()
    ml.warmup_and_check_kernels(loaded)
    max_new = 1024
    results = []
    for p in prompts:
        ids = ml.encode_chat(loaded.tok, [{"role": "user", "content": p["prompt"]}]).to("cuda")
        for variant in loaded.variants:
            for ng in ngrams:
                streamer = FirstToken()
                torch.cuda.reset_peak_memory_stats()
                t0 = time.perf_counter()
                with ml.use_variant(loaded, variant) as m:
                    out = ml._generate(m, ids, max_new, 1.1, ng, streamer=streamer)
                total_ms = (time.perf_counter() - t0) * 1000
                results.append({
                    "prompt_id": p["id"], "kind": p["kind"], "prompt": p["prompt"], "variant": variant,
                    "no_repeat_ngram_size": ng, "max_new_tokens": max_new, "completion_tokens": len(out),
                    "ttft_ms": round((streamer.at - t0) * 1000) if streamer.at else None,
                    "total_ms": round(total_ms), "tokens_per_sec": round(len(out) / (total_ms / 1000), 2),
                    "gpu_mem_peak_mb": round(torch.cuda.max_memory_allocated() / 2**20),
                    "text": loaded.tok.decode(out, skip_special_tokens=True),
                })
                print(f"[{p['id']:>2}] {variant:<8} ngram={ng}: {len(out):>4} token, "
                      f"{results[-1]['tokens_per_sec']:>5} token/detik")
    meta = {"gpu": torch.cuda.get_device_name(0), "revision": loaded.revision, "variants": list(loaded.variants),
            "rlhf_format": loaded.rlhf_format, "repetition_penalty": 1.1, "max_new_tokens": max_new,
            "n_prompts": len(prompts), "n_format": sum(p["kind"] != "prose" for p in prompts),
            "created_at": datetime.now(timezone.utc).isoformat(timespec="seconds")}
    return {"meta": meta, "results": results}


@app.local_entrypoint()
def benchmark(ngrams: str = "0,6") -> None:
    import json

    from app.bench_report import summarize, to_markdown

    root = HERE.parent.parent
    prompts = [json.loads(line) for line in (root / "scripts" / "benchmark_prompts.jsonl").read_text("utf-8").splitlines() if line.strip()]
    data = benchmark_run.remote(prompts, [int(n) for n in ngrams.split(",")])
    out_dir = root / "docs" / "hasil"
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "benchmark_raw.json").write_text(json.dumps(data, ensure_ascii=False, indent=1), "utf-8")
    rows = summarize(data["results"], gpu_price_per_sec=2.10 / 3600)
    (out_dir / "benchmark.md").write_text(to_markdown(data["meta"], rows, data["results"]), "utf-8")
    print(f"Tersimpan: {out_dir / 'benchmark.md'}")


light = modal.Image.debian_slim(python_version="3.12").pip_install("httpx==0.28.1")


@app.function(image=light, secrets=[secrets], schedule=modal.Cron("0 15 * * *"), timeout=120)
def nightly_guard() -> None:
    """Tiap 23.00 WITA: (1) matikan mode demo bila lupa (lupa = ~$55/hari);
    (2) query ringan ke Supabase supaya proyek gratis tidak di-pause karena tidak aktif."""
    import os

    import httpx

    s = modal.Cls.from_name("qwen-akademik", "ChatModel")().update_autoscaler(min_containers=0)
    print(f"mode demo dimatikan: min_containers={s.min_containers}")

    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    headers = {"apikey": key, **({"Authorization": f"Bearer {key}"} if key.startswith("eyJ") else {})}
    r = httpx.get(f"{os.environ['SUPABASE_URL'].rstrip('/')}/rest/v1/app_settings",
                  params={"select": "id", "limit": "1"}, headers=headers, timeout=20)
    r.raise_for_status()
    print("Supabase aktif")


@app.function(image=image)
def freeze() -> str:
    import subprocess
    import sys

    return subprocess.run([sys.executable, "-m", "pip", "freeze"], capture_output=True, text=True, check=True).stdout


@app.local_entrypoint()
def lock() -> None:
    out = HERE.parent / "requirements.lock"
    out.write_text(freeze.remote(), encoding="utf-8")
    print(f"Tersimpan: {out}")


@app.function(image=image, secrets=[secrets])
def replay_failed_writes() -> None:
    import os

    from app.persistence import SupabaseRest

    dead = modal.Dict.from_name(DEAD_LETTER, create_if_missing=True)
    rest = SupabaseRest(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"])
    done = 0
    for request_id, payload in list(dead.items()):
        rest.rpc("record_turn", {"p": payload})
        dead.pop(request_id)
        done += 1
    print(f"{done} giliran ditulis ulang")
