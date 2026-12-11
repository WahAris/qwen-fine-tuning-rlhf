"""FastAPI untuk container A100: hanya endpoint chat. Tanpa torch, jadi bisa diuji dengan runtime palsu."""

import asyncio
import json
import math
import uuid
from datetime import datetime, timezone
from typing import Literal

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app import config
from app.auth import AuthError
from app.history import select_history, user_content
from app.worker import Job

Variant = Literal["baseline", "sft", "rlhf"]
LABEL = {"baseline": "Baseline", "sft": "SFT", "rlhf": "RLHF"}


class Pair(BaseModel):
    model_variant: Variant
    user: str = Field(max_length=config.MAX_INPUT_CHARS)
    assistant: str = Field(max_length=20_000)
    status: Literal["selesai", "terpotong", "dihentikan", "error"] | None = None


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    request_id: uuid.UUID
    conversation_id: uuid.UUID
    model_variant: Variant
    prompt: str
    context: str | None = None
    history: list[Pair] = Field(default_factory=list, max_length=config.MAX_HISTORY_PAIRS)


def _err(status: int, code: str, message: str, **extra) -> JSONResponse:
    return JSONResponse({"code": code, "message": message, **extra}, status_code=status)


async def _sse(job: Job):
    try:
        while True:
            kind, data = await job.events.get()
            yield f"event: {kind}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"
            if kind in ("done", "error"):
                return
    finally:
        # Klien menutup koneksi (tombol Hentikan, tutup tab) atau stream selesai: hentikan generasi.
        job.stop.set()


def create_app(rt) -> FastAPI:
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS, allow_methods=["POST"],
                       allow_headers=["authorization", "content-type"], max_age=600)

    async def current_user(request: Request):
        header = request.headers.get("authorization", "")
        if not header.lower().startswith("bearer "):
            raise AuthError("tanpa token")
        return await asyncio.to_thread(rt.verifier.verify, header[7:].strip())

    @app.post("/v1/chat/stream")
    async def chat(request: Request):
        received_at = datetime.now(timezone.utc)
        try:
            user = await current_user(request)
        except AuthError:
            return _err(401, "unauthorized", "Sesi berakhir. Silakan masuk lagi.")

        if int(request.headers.get("content-length") or 0) > config.MAX_BODY_BYTES:
            return _err(413, "invalid_request", "Permintaan terlalu besar.")
        raw = await request.body()
        if len(raw) > config.MAX_BODY_BYTES:
            return _err(413, "invalid_request", "Permintaan terlalu besar.")
        try:
            body = ChatRequest.model_validate_json(raw)
        except ValidationError:
            return _err(422, "invalid_request", "Format permintaan tidak valid.")
        prompt = body.prompt.strip()
        if not prompt:
            return _err(422, "invalid_request", "Pesan tidak boleh kosong.")
        if len(prompt) > config.MAX_INPUT_CHARS:
            return _err(422, "input_too_long", "Pesan maksimal 2.000 karakter.")
        context = (body.context or "").strip()
        if len(context) > config.MAX_CONTEXT_CHARS:
            return _err(422, "input_too_long", "Konteks maksimal 8.000 karakter.")
        if body.model_variant not in rt.variants:
            return _err(404, "variant_unavailable", f"Model {LABEL[body.model_variant]} belum tersedia.")

        if not user.is_admin:
            if rt.budget_used() >= rt.settings.budget_limit_usd:
                return _err(403, "budget_exceeded", "Batas anggaran bulan ini sudah tercapai.")
            retry = rt.limiter.check(user.id)
            if retry is not None:
                wait = math.ceil(retry)
                return _err(429, "rate_limited", f"Terlalu banyak permintaan. Coba lagi dalam {wait} detik.",
                            retry_after_s=wait)

        history, n_pairs, n_tokens = select_history(body.history, body.model_variant, rt.count_tokens,
                                                    config.HISTORY_TOKEN_LIMIT)
        job = Job(request_id=str(body.request_id), user_id=user.id, conversation_id=str(body.conversation_id),
                  variant=body.model_variant, prompt=prompt, context=context,
                  messages=history + [{"role": "user", "content": user_content(prompt, context, config.CONTEXT_TEMPLATE)}],
                  history_pairs=n_pairs, history_tokens=n_tokens, received_at=received_at,
                  loop=asyncio.get_running_loop())
        if not rt.worker.submit(job):
            return _err(429, "queue_full", "Model sedang sibuk. Coba lagi sebentar.")
        return StreamingResponse(_sse(job), media_type="text/event-stream",
                                 headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})

    @app.post("/v1/chat/stop/{request_id}")
    async def stop(request_id: uuid.UUID, request: Request):
        """Cadangan bila proxy tidak meneruskan sinyal klien putus."""
        try:
            user = await current_user(request)
        except AuthError:
            return _err(401, "unauthorized", "Sesi berakhir. Silakan masuk lagi.")
        return {"stopped": rt.worker.stop(str(request_id), user.id)}

    @app.post("/v1/admin/warmup")
    async def warmup(request: Request):
        """Membangunkan container sebelum demo; jawaban baru dikirim setelah model siap."""
        try:
            user = await current_user(request)
        except AuthError:
            return _err(401, "unauthorized", "Sesi berakhir. Silakan masuk lagi.")
        if not user.is_admin:
            return _err(403, "forbidden", "Khusus admin.")
        return {"ready": True, "load_ms": rt.load_ms, "variants": list(rt.variants)}

    return app
