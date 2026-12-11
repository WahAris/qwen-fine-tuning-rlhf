"""Larangan mengulang n-gram yang hanya memperhitungkan token jawaban (bukan prompt/konteks).

no_repeat_ngram_size bawaan transformers juga memindai prompt, sehingga model tidak bisa menyalin lebih dari
n-1 token berturut-turut dari konteks (contoh nyata: "(2026)" menjadi "(20)"). Logika murni di sini, tanpa torch.
"""


class GeneratedNgramBan:
    """Indeks inkremental: dipanggil tiap langkah dengan token jawaban sejauh ini, mengembalikan token terlarang."""

    def __init__(self, n: int):
        if n < 1:
            raise ValueError("n harus >= 1")
        self.n = n
        self._seen: dict[tuple[int, ...], set[int]] = {}
        self._indexed = 0   # jumlah n-gram (berdasarkan posisi awal) yang sudah diindeks

    def banned(self, generated: list[int]) -> set[int]:
        n = self.n
        while self._indexed + n <= len(generated):
            gram = generated[self._indexed:self._indexed + n]
            self._seen.setdefault(tuple(gram[:-1]), set()).add(gram[-1])
            self._indexed += 1
        if len(generated) < n - 1:
            return set()
        return self._seen.get(tuple(generated[len(generated) - n + 1:]), set())
