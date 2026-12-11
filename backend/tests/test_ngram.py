import random

from app.ngram import GeneratedNgramBan


def brute(generated, n):
    """Definisi no_repeat_ngram_size transformers, diterapkan pada token jawaban saja."""
    if len(generated) < n - 1:
        return set()
    prefix = tuple(generated[len(generated) - n + 1:])
    return {generated[i + n - 1] for i in range(len(generated) - n + 1) if tuple(generated[i:i + n - 1]) == prefix}


def test_matches_bruteforce_step_by_step():
    rng = random.Random(7)
    for n in (3, 6):
        for _ in range(30):
            seq = [rng.randrange(5) for _ in range(120)]   # alfabet kecil supaya banyak pengulangan
            ban = GeneratedNgramBan(n)
            for t in range(len(seq) + 1):
                assert ban.banned(seq[:t]) == brute(seq[:t], n), (n, t)


def test_prompt_is_ignored_and_basic_case():
    ban = GeneratedNgramBan(3)
    # jawaban "a b c a b" -> "c" terlarang (a b c sudah ada); konteks tidak ikut dipindai sama sekali
    assert ban.banned([1, 2, 3, 1, 2]) == {3}
    assert GeneratedNgramBan(3).banned([1, 2]) == set()
