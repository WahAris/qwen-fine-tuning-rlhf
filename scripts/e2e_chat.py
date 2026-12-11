"""Uji end-to-end endpoint chat yang sudah di-deploy (dari laptop, seperti browser).

    modal run scripts/e2e_chat.py::main --url https://<workspace>--qwen-akademik-chatmodel-web.<region>.modal.run
    (tambahkan --mode latency untuk mengukur cold start dan latensi dari laptop)

Membuat pengguna uji sementara (non-admin) lewat admin API Supabase, menjalankan skenario,
memeriksa baris di database, lalu menghapus pengguna itu (pesannya ikut terhapus lewat cascade).
Biaya: satu container A100 hidup beberapa menit (~$0,15 sampai $0,25).
"""

import json
import threading
import time
import uuid

import modal

app = modal.App("qwen-akademik-e2e")
image = modal.Image.debian_slim(python_version="3.12").pip_install("httpx==0.28.1")
secrets = modal.Secret.from_name("qwen-akademik-secrets")


@app.function(image=image, secrets=[secrets])
def supabase_admin(action: str, **kw):
    import os

    import httpx

    url, key = os.environ["SUPABASE_URL"].rstrip("/"), os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    headers = {"apikey": key, **({"Authorization": f"Bearer {key}"} if key.startswith("eyJ") else {})}
    with httpx.Client(headers=headers, timeout=20) as c:
        if action == "create_user":
            email, password = kw.get("email") or f"e2e-{uuid.uuid4().hex[:8]}@example.com", uuid.uuid4().hex
            r = c.post(f"{url}/auth/v1/admin/users", json={
                "email": email, "password": password, "email_confirm": True,
                "user_metadata": {"consent": True, "display_name": "Uji E2E"}})
            r.raise_for_status()
            user_id = r.json()["id"]
            r = c.post(f"{url}/auth/v1/token", params={"grant_type": "password"},
                       json={"email": email, "password": password})
            r.raise_for_status()
            return {"user_id": user_id, "token": r.json()["access_token"], "email": email, "password": password}
        if action == "rows":
            ids = ",".join(kw["request_ids"])
            r = c.get(f"{url}/rest/v1/messages", params={
                "select": "request_id,role,status,completion_tokens,ttft_ms,total_ms,gen_config,est_cost_usd,context",
                "request_id": f"in.({ids})"})
            r.raise_for_status()
            return r.json()
        if action in ("last_container", "containers"):
            r = c.get(f"{url}/rest/v1/container_sessions",
                      params={"select": "*", "order": "started_at.desc", "limit": "1" if action == "last_container" else "10"})
            r.raise_for_status()
            return r.json()
        if action == "user_info":
            r = c.get(f"{url}/auth/v1/admin/users", params={"page": 1, "per_page": 1000})
            r.raise_for_status()
            users = r.json().get("users", [])
            u = next((x for x in users if (x.get("email") or "").lower() == kw["email"].lower()), None)
            if not u:
                return {"ada": False, "jumlah_akun": len(users)}
            return {"ada": True, "email_confirmed_at": u.get("email_confirmed_at"), "last_sign_in_at": u.get("last_sign_in_at"),
                    "banned_until": u.get("banned_until"), "providers": u.get("app_metadata", {}).get("providers"),
                    "punya_password": bool(u.get("encrypted_password", True))}
        if action == "delete_user":
            c.delete(f"{url}/auth/v1/admin/users/{kw['user_id']}").raise_for_status()
            return True
    raise ValueError(action)


# ---------------- klien lokal ----------------

def stream(url, token, prompt, variant="baseline", history=(), stop_after_deltas=None, conv=None, rid=None, ctx=None,
           stop_after_events=None):
    """Mengembalikan (status_http, events, request_id). Menutup koneksi setelah N delta bila diminta."""
    import httpx

    rid = rid or str(uuid.uuid4())
    body = {"request_id": rid, "conversation_id": conv or str(uuid.uuid4()), "model_variant": variant,
            "prompt": prompt, "history": list(history), **({"context": ctx} if ctx else {})}
    events, deltas = [], 0
    t0 = time.perf_counter()
    with httpx.stream("POST", f"{url}/v1/chat/stream", json=body, timeout=300,
                      headers={"Authorization": f"Bearer {token}"} if token else {}) as r:
        if r.status_code != 200:
            r.read()
            return r.status_code, [("http", r.json())], rid
        kind = None
        for line in r.iter_lines():
            if line.startswith("event: "):
                kind = line[7:]
            elif line.startswith("data: "):
                events.append((kind, json.loads(line[6:]), round(time.perf_counter() - t0, 2)))
                if stop_after_events and len(events) >= stop_after_events:
                    break
                if kind == "delta":
                    deltas += 1
                    if stop_after_deltas and deltas >= stop_after_deltas:
                        break                     # keluar dari "with": koneksi ditutup = tombol Hentikan
    return 200, events, rid


def check(cond, msg):
    print(("OK    " if cond else "GAGAL ") + msg)
    if not cond:
        check.failed += 1


check.failed = 0


def latency(url: str, token: str) -> None:
    """Cold start (container mati dulu) dan request hangat, diukur di klien (laptop)."""
    prompt = "Apa itu sampel penelitian? Jawab satu kalimat."
    rows = []
    for i in range(3):
        print(f"... menunggu 90 detik supaya container mati (cold start {i + 1}/3)")
        time.sleep(90)
        code, ev, _ = stream(url, token, prompt)
        load_ms = supabase_admin.remote("last_container")[0]["load_ms"]
        rows.append(("cold", ev, load_ms))
    for _ in range(5):
        code, ev, _ = stream(url, token, prompt)
        rows.append(("hangat", ev, None))
    print("\n| jenis | sampai event start (s) | sampai teks pertama (s) | TTFT server (ms) | muat model (ms) |")
    print("|---|---|---|---|---|")
    for kind, ev, load_ms in rows:
        start = next(e[2] for e in ev if e[0] == "start")
        first = next(e[2] for e in ev if e[0] == "delta")
        ttft = ev[-1][1]["metrics"]["ttft_ms"]
        print(f"| {kind} | {start} | {first} | {ttft} | {load_ms or '-'} |")


@app.local_entrypoint()
def context_check(url: str):
    """modal run scripts/e2e_chat.py::context_check --url <endpoint>  (konteks tersimpan dan tercatat)"""
    url = url.rstrip("/")
    u = supabase_admin.remote("create_user")
    try:
        ctx = "Menurut Pedoman Uji 2026, jumlah sampel minimum penelitian survei di kampus ini adalah 137 responden."
        code, ev, rid = stream(url, u["token"], "Berapa jumlah sampel minimum menurut pedoman? Jawab satu kalimat.",
                               "sft", ())
        code2, ev2, rid2 = stream(url, u["token"], "Berapa jumlah sampel minimum menurut pedoman? Jawab satu kalimat.",
                                  "sft", (), ctx=ctx)
        no_ctx, with_ctx = ev[-1][1], ev2[-1][1]
        answer = "".join(e[1]["t"] for e in ev2 if e[0] == "delta")
        check(no_ctx["gen_config"]["context"] is False, "tanpa konteks: gen_config.context = false")
        check(with_ctx["gen_config"]["context"] is True and with_ctx["gen_config"]["context_chars"] == len(ctx),
              f"dengan konteks: gen_config {({k: with_ctx['gen_config'][k] for k in ('context', 'context_chars', 'context_template')})}")
        check(with_ctx["metrics"]["prompt_tokens"] > no_ctx["metrics"]["prompt_tokens"],
              f"token prompt bertambah karena konteks: {no_ctx['metrics']['prompt_tokens']} -> {with_ctx['metrics']['prompt_tokens']}")
        print("      jawaban dengan konteks:", answer.strip()[:160])
        time.sleep(4)
        rows = {(r["request_id"], r["role"]): r for r in supabase_admin.remote("rows", request_ids=[rid, rid2])}
        check(rows.get((rid2, "user"), {}).get("context") == ctx and rows.get((rid, "user"), {}).get("context") is None,
              "konteks tersimpan di baris pesan pengguna (migration 0007)")
    finally:
        supabase_admin.remote("delete_user", user_id=u["user_id"])
    print("SEMUA UJI KONTEKS LULUS" if not check.failed else f"{check.failed} UJI GAGAL")


@app.local_entrypoint()
def make_user(email: str = ""):
    """modal run scripts/e2e_chat.py::make_user [--email admin-uji@example.com]  (hapus dengan drop_user)"""
    u = supabase_admin.remote("create_user", email=email or None)
    print(json.dumps({k: u[k] for k in ("user_id", "email", "password")}))


@app.local_entrypoint()
def user_info(email: str):
    """modal run scripts/e2e_chat.py::user_info --email <email>  (diagnosis login)"""
    print(json.dumps(supabase_admin.remote("user_info", email=email)))


@app.local_entrypoint()
def drop_user(user_id: str):
    supabase_admin.remote("delete_user", user_id=user_id)
    print("pengguna uji dihapus")


@app.local_entrypoint()
def containers():
    """modal run scripts/e2e_chat.py::containers  (10 sesi container terakhir)"""
    from datetime import datetime

    def t(s):
        return datetime.fromisoformat(s) if s else None

    print("| mulai (UTC) | muat (ms) | heartbeat terakhir | berakhir | umur (s) | biaya |")
    print("|---|---|---|---|---|---|")
    for c in supabase_admin.remote("containers"):
        end = t(c["ended_at"]) or t(c["last_heartbeat_at"])
        print(f"| {c['started_at'][:19]} | {c['load_ms']} | {c['last_heartbeat_at'][11:19]} | "
              f"{(c['ended_at'] or '-')[11:19]} | {(end - t(c['started_at'])).total_seconds():.0f} | ${c['est_cost_usd']} |")


@app.local_entrypoint()
def main(url: str, mode: str = "full"):
    url = url.rstrip("/")
    u = supabase_admin.remote("create_user")
    if mode == "latency":
        try:
            latency(url, u["token"])
        finally:
            supabase_admin.remote("delete_user", user_id=u["user_id"])
            print("pengguna uji dihapus")
        return
    token, rids = u["token"], []
    try:
        code, ev, _ = stream(url, None, "halo")
        check(code == 401, "tanpa token ditolak 401")

        print("... request pertama (mungkin cold start)")
        code, ev, rid = stream(url, token, "Sebutkan tiga contoh variabel penelitian.", "baseline")
        rids.append(rid)
        kinds = [e[0] for e in ev]
        check(code == 200 and kinds[0] in ("start", "queued") and kinds[-1] == "done", f"streaming baseline: {kinds[:3]}...{kinds[-1:]}")
        done = ev[-1][1]
        check(done["status"] == "selesai" and done["metrics"]["completion_tokens"] > 0,
              f"done: status={done['status']}, metrik={done['metrics']}")

        history = [{"model_variant": "baseline", "user": "Apa itu populasi?", "assistant": "Populasi adalah ...", "status": "selesai"},
                   {"model_variant": "sft", "user": "Apa itu sampel?", "assistant": "Sampel adalah bagian dari populasi.", "status": "selesai"}]
        code, ev, rid = stream(url, token, "Beri satu contoh.", "sft", history)
        rids.append(rid)
        check(ev[-1][1]["gen_config"]["history_pairs_used"] == 1, "riwayat hanya dari model yang sama (SFT: 1 pasangan)")

        code, ev, rid_stop = stream(url, token, "Tuliskan 30 langkah lengkap menyusun skripsi, masing-masing dengan penjelasan panjang.",
                                    "rlhf", stop_after_deltas=5)
        rids.append(rid_stop)
        t_stop = time.perf_counter()
        code, ev, rid = stream(url, token, "Apa itu data primer? Jawab satu kalimat.", "baseline")
        rids.append(rid)
        start_at = next(e[2] for e in ev if e[0] == "start")
        check(start_at < 3, f"request berikutnya langsung berjalan setelah dihentikan (start {start_at} s, "
                            f"{time.perf_counter() - t_stop:.1f} s sejak stop)")

        results = [None] * 5

        def worker(i):
            results[i] = stream(url, token, f"Sebutkan {i + 3} jenis data penelitian.", "sft")

        threads = [threading.Thread(target=worker, args=(i,)) for i in range(5)]
        for t in threads:
            t.start()
            time.sleep(0.05)
        for t in threads:
            t.join()
        codes = [r[0] for r in results]
        rids += [r[2] for r in results if r[0] == 200]
        queued = [e[1]["position"] for r in results if r[0] == 200 for e in r[1] if e[0] == "queued"]
        full = [r[1][0][1]["code"] for r in results if r[0] == 429]
        check(codes.count(200) == 4 and full == ["queue_full"], f"antrean: kode {codes}, ditolak {full}")
        check(bool(queued) and max(queued) == 3, f"event queued dengan posisi {sorted(set(queued))}")

        # Rate limit dengan akun kedua: 10 request cepat (diputus setelah event pertama), lalu ke-11 harus ditolak.
        # Tidak bergantung pada lamanya generasi di atas (jendela 60 detik).
        u2 = supabase_admin.remote("create_user")
        try:
            codes2 = []
            for _ in range(10):
                codes2.append(stream(url, u2["token"], "Jawab satu kata: ya.", "baseline", stop_after_events=1)[0])
                time.sleep(0.5)
            code, ev, _ = stream(url, u2["token"], "Jawab satu kata: ya.", "baseline", stop_after_events=1)
            check(codes2 == [200] * 10 and code == 429 and ev[0][1]["code"] == "rate_limited",
                  f"rate limit: {codes2.count(200)} dari 10 diterima, ke-11 {code} {ev[0][1]}")
        finally:
            supabase_admin.remote("delete_user", user_id=u2["user_id"])

        time.sleep(5)   # beri waktu antrean penulis
        rows = supabase_admin.remote("rows", request_ids=rids)
        assistants = {r["request_id"]: r for r in rows if r["role"] == "assistant"}
        check(len(rows) == 2 * len(rids), f"{len(rows)} baris pesan untuk {len(rids)} request (user + assistant)")
        stopped = assistants.get(rid_stop, {})
        check(stopped.get("status") == "dihentikan" and (stopped.get("completion_tokens") or 9999) < 200,
              f"jawaban dihentikan tersimpan: status={stopped.get('status')}, token={stopped.get('completion_tokens')}")
        check(all(r["gen_config"] and r["status"] for r in assistants.values()), "setiap jawaban punya gen_config dan status")

        c = supabase_admin.remote("last_container")[0]
        check(c["gpu_type"].startswith("NVIDIA A100") and float(c["est_cost_usd"]) > 0,
              f"container_sessions: {c['gpu_type']}, load {c['load_ms']} ms, biaya ${c['est_cost_usd']}")
    finally:
        supabase_admin.remote("delete_user", user_id=u["user_id"])
        print("pengguna uji dihapus")
    print("SEMUA UJI E2E LULUS" if not check.failed else f"{check.failed} UJI GAGAL")
