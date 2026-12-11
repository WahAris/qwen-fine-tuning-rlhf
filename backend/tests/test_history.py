from types import SimpleNamespace as P

from app import config
from app.history import PAIR_OVERHEAD_TOKENS, select_history, user_content


def words(text: str) -> int:
    return len(text.split())


def pair(variant, user, assistant, status="selesai"):
    return P(model_variant=variant, user=user, assistant=assistant, status=status)


def test_only_same_variant_and_valid_status():
    pairs = [
        pair("baseline", "b1", "jawab b1"),
        pair("sft", "s1", "jawab s1"),
        pair("sft", "s2", "", "dihentikan"),          # dihentikan tanpa isi: dibuang
        pair("sft", "s3", "jawab s3", "error"),       # error: dibuang
        pair("rlhf", "r1", "jawab r1"),
        pair("sft", "s4", "jawab s4", "dihentikan"),  # dihentikan dengan isi: ikut
        pair("sft", "s5", "jawab s5", "terpotong"),
    ]
    messages, n, _ = select_history(pairs, "sft", words, 1500)
    assert n == 3
    assert [m["content"] for m in messages] == ["s1", "jawab s1", "s4", "jawab s4", "s5", "jawab s5"]
    assert [m["role"] for m in messages] == ["user", "assistant"] * 3


def test_truncation_keeps_newest_whole_pairs():
    pairs = [pair("sft", f"u{i}", "a " * 100) for i in range(10)]   # 1 + 100 + overhead per pasangan
    per_pair = 1 + 100 + PAIR_OVERHEAD_TOKENS
    messages, n, tokens = select_history(pairs, "sft", words, 3 * per_pair + 5)
    assert n == 3 and tokens == 3 * per_pair
    assert [m["content"] for m in messages if m["role"] == "user"] == ["u7", "u8", "u9"]


def test_stops_at_first_pair_over_limit():
    pairs = [pair("sft", "lama", "a"), pair("sft", "besar", "x " * 2000), pair("sft", "baru", "b")]
    messages, n, _ = select_history(pairs, "sft", words, 1500)
    assert n == 1 and messages[0]["content"] == "baru"   # tidak melompati pasangan besar ke yang lebih lama


def test_user_content_with_and_without_context():
    assert user_content("Apa itu sampel?", "", config.CONTEXT_TEMPLATE) == "Apa itu sampel?"
    text = user_content("Apa itu sampel?", "Sampel adalah {bagian} populasi.", config.CONTEXT_TEMPLATE)
    assert text.startswith("Gunakan konteks berikut")
    assert "Konteks:\nSampel adalah {bagian} populasi." in text   # kurung kurawal di konteks tidak diproses
    assert text.endswith("Pertanyaan:\nApa itu sampel?")


def test_empty_history():
    assert select_history([], "baseline", words, 1500) == ([], 0, 0)
