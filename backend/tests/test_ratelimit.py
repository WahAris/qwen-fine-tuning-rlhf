from app.ratelimit import SlidingWindowLimiter


def test_sliding_window():
    now = [0.0]
    lim = SlidingWindowLimiter(limit=10, window_s=60, clock=lambda: now[0])
    for i in range(10):
        now[0] = i
        assert lim.check("u1") is None
    now[0] = 30
    assert lim.check("u1") == 30          # request pertama (t=0) keluar jendela di t=60
    assert lim.check("u2") is None        # per pengguna
    now[0] = 60
    assert lim.check("u1") is None        # t=0 sudah keluar
    assert lim.check("u1") == 1           # t=1 baru keluar 1 detik lagi
