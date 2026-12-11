import json
import uuid
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.api import create_app
from app.auth import AuthError, User
from app.ratelimit import SlidingWindowLimiter


class FakeVerifier:
    def verify(self, token):
        if token == "user":
            return User("u1", "mhs@contoh.com", False)
        if token == "admin":
            return User("a1", "admin@contoh.com", True)
        raise AuthError("token salah")


class FakeWorker:
    def __init__(self):
        self.jobs, self.full, self.stopped = [], False, []

    def submit(self, job):
        if self.full:
            return False
        self.jobs.append(job)
        for ev in [("start", {"request_id": job.request_id, "model_variant": job.variant}),
                   ("delta", {"t": "Halo "}), ("delta", {"t": "dunia"}),
                   ("done", {"status": "selesai", "metrics": {}, "gen_config": {}})]:
            job.events.put_nowait(ev)
        return True

    def stop(self, request_id, user_id):
        self.stopped.append((request_id, user_id))
        return True


@pytest.fixture
def rt():
    return SimpleNamespace(verifier=FakeVerifier(), variants=("baseline", "sft", "rlhf"),
                           settings=SimpleNamespace(budget_limit_usd=25.0), used=0.0,
                           limiter=SlidingWindowLimiter(10), worker=FakeWorker(),
                           count_tokens=lambda t: len(t.split()), load_ms=1234)


@pytest.fixture
def client(rt):
    rt.budget_used = lambda: rt.used
    return TestClient(create_app(rt))


def body(**kw):
    return {"request_id": str(uuid.uuid4()), "conversation_id": str(uuid.uuid4()),
            "model_variant": "sft", "prompt": "Apa itu hipotesis?", "history": [], **kw}


def post(client, token="user", **kw):
    return client.post("/v1/chat/stream", json=body(**kw), headers={"Authorization": f"Bearer {token}"})


def parse_sse(text):
    events = []
    for block in text.strip().split("\n\n"):
        lines = dict(line.split(": ", 1) for line in block.split("\n"))
        events.append((lines["event"], json.loads(lines["data"])))
    return events


def test_stream_happy_path_and_history_filter(client, rt):
    history = [{"model_variant": "baseline", "user": "b", "assistant": "jb", "status": "selesai"},
               {"model_variant": "sft", "user": "s", "assistant": "js", "status": "selesai"}]
    r = post(client, history=history)
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/event-stream")
    events = parse_sse(r.text)
    assert [e[0] for e in events] == ["start", "delta", "delta", "done"]
    job = rt.worker.jobs[0]
    assert job.history_pairs == 1
    assert [m["content"] for m in job.messages] == ["s", "js", "Apa itu hipotesis?"]
    assert job.stop.is_set()   # stream selesai: stop disetel (tidak berpengaruh setelah done)


@pytest.mark.parametrize("token", ["", "salah"])
def test_unauthorized(client, token):
    r = client.post("/v1/chat/stream", json=body(), headers={"Authorization": f"Bearer {token}"} if token else {})
    assert r.status_code == 401 and r.json()["code"] == "unauthorized"


@pytest.mark.parametrize("kw,status,code", [
    ({"prompt": "x" * 2001}, 422, "input_too_long"),
    ({"prompt": "   "}, 422, "invalid_request"),
    ({"model_variant": "gpt"}, 422, "invalid_request"),
    ({"extra": 1}, 422, "invalid_request"),
])
def test_validation(client, kw, status, code):
    r = post(client, **kw)
    assert (r.status_code, r.json()["code"]) == (status, code)


def test_context_injected_for_current_turn_only(client, rt):
    history = [{"model_variant": "sft", "user": "s", "assistant": "js", "status": "selesai"}]
    assert post(client, context="  Paragraf konteks.  ", history=history).status_code == 200
    job = rt.worker.jobs[0]
    assert job.context == "Paragraf konteks."
    assert job.messages[0]["content"] == "s"                         # riwayat tanpa konteks
    assert "Konteks:\nParagraf konteks." in job.messages[-1]["content"]
    assert job.messages[-1]["content"].endswith("Apa itu hipotesis?")


def test_context_limits(client, rt):
    assert post(client, context="k" * 8000).status_code == 200
    r = post(client, context="k" * 8001)
    assert (r.status_code, r.json()["code"]) == (422, "input_too_long") and "Konteks" in r.json()["message"]
    assert post(client, context="   ").status_code == 200
    assert rt.worker.jobs[-1].context == "" and rt.worker.jobs[-1].messages[-1]["content"] == "Apa itu hipotesis?"


def test_prompt_2000_chars_ok(client):
    assert post(client, prompt="x" * 2000).status_code == 200


def test_body_too_large(client):
    big = [{"model_variant": "sft", "user": "u", "assistant": "a" * 19_000, "status": "selesai"}] * 20
    assert post(client, history=big).status_code == 413


def test_variant_unavailable(client, rt):
    rt.variants = ("baseline", "sft")
    r = post(client, model_variant="rlhf")
    assert (r.status_code, r.json()["code"]) == (404, "variant_unavailable")


def test_budget_blocks_users_not_admin(client, rt):
    rt.used = 25.0
    assert post(client).json()["code"] == "budget_exceeded"
    assert post(client, token="admin").status_code == 200


def test_rate_limit_users_not_admin(client):
    for _ in range(10):
        assert post(client).status_code == 200
    r = post(client)
    assert (r.status_code, r.json()["code"]) == (429, "rate_limited") and r.json()["retry_after_s"] > 0
    for _ in range(12):
        assert post(client, token="admin").status_code == 200


def test_queue_full(client, rt):
    rt.worker.full = True
    r = post(client)
    assert (r.status_code, r.json()["code"]) == (429, "queue_full")


def test_stop_endpoint(client, rt):
    rid = str(uuid.uuid4())
    r = client.post(f"/v1/chat/stop/{rid}", headers={"Authorization": "Bearer user"})
    assert r.json() == {"stopped": True} and rt.worker.stopped == [(rid, "u1")]


def test_warmup_admin_only(client):
    assert client.post("/v1/admin/warmup", headers={"Authorization": "Bearer user"}).status_code == 403
    r = client.post("/v1/admin/warmup", headers={"Authorization": "Bearer admin"})
    assert r.json() == {"ready": True, "load_ms": 1234, "variants": ["baseline", "sft", "rlhf"]}


def test_cors_preflight(client):
    r = client.options("/v1/chat/stream", headers={"Origin": "http://localhost:5173",
                                                   "Access-Control-Request-Method": "POST",
                                                   "Access-Control-Request-Headers": "authorization,content-type"})
    assert r.status_code == 200 and r.headers["access-control-allow-origin"] == "http://localhost:5173"
    r = client.options("/v1/chat/stream", headers={"Origin": "http://evil.example",
                                                   "Access-Control-Request-Method": "POST"})
    assert "access-control-allow-origin" not in r.headers
