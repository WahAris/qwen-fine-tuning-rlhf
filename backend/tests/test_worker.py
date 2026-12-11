import asyncio
import threading
from datetime import datetime, timezone

from app.worker import GpuWorker, Job


def make_job(loop, rid, user="u1"):
    return Job(request_id=rid, user_id=user, conversation_id="c", variant="sft", prompt="p", messages=[],
               history_pairs=0, history_tokens=0, received_at=datetime.now(timezone.utc), loop=loop)


async def drain(job):
    out = []
    while not job.events.empty():
        out.append(await job.events.get())
    return out


def test_queue_positions_limit_stop_and_order():
    async def main():
        loop = asyncio.get_running_loop()
        release = threading.Event()
        ran = []

        def run_job(job):
            ran.append(job.request_id)
            if job.request_id == "r1":
                release.wait(5)          # r1 menahan GPU
            job.emit("done", {})

        w = GpuWorker(run_job, max_waiting=3)
        jobs = [make_job(loop, f"r{i}") for i in range(1, 6)]
        assert w.submit(jobs[0])
        await asyncio.sleep(0.1)                         # r1 mulai berjalan
        assert all(w.submit(j) for j in jobs[1:4])       # 3 menunggu
        assert not w.submit(jobs[4])                     # ke-5 ditolak (queue_full)
        await asyncio.sleep(0.05)
        assert [e for e in await drain(jobs[1])] == [("queued", {"position": 1})]
        assert [e for e in await drain(jobs[3])] == [("queued", {"position": 3})]

        assert w.stop("r3", "u1")                        # dibatalkan saat menunggu: tidak dijalankan
        assert not w.stop("r2", "orang-lain")            # hanya pemiliknya
        release.set()
        await asyncio.sleep(0.3)
        assert ran == ["r1", "r2", "r4"]
        assert ("queued", {"position": 2}) in await drain(jobs[3])   # posisi diperbarui saat antrean maju

    asyncio.run(main())
