import pytest

from app.rules import container_cost, final_status, message_cost, validate_settings

ROW = {"repetition_penalty": "1.10", "no_repeat_ngram_size": 6, "max_new_tokens": 1024,
       "budget_limit_usd": 25, "gpu_price_per_sec": 0.0005833333,
       "cpu_price_per_core_sec": 0.0000131, "mem_price_per_gib_sec": 0.00000222}
EOS = [248046, 248044]


def test_settings_valid_and_numeric_strings():
    s = validate_settings(ROW)
    assert (s.repetition_penalty, s.no_repeat_ngram_size, s.max_new_tokens) == (1.1, 6, 1024)


@pytest.mark.parametrize("key,value", [
    ("repetition_penalty", 0.99), ("repetition_penalty", 1.31),
    ("no_repeat_ngram_size", 2), ("no_repeat_ngram_size", 9), ("no_repeat_ngram_size", 6.5),
    ("no_repeat_ngram_size", True),
    ("max_new_tokens", 63), ("max_new_tokens", 2049),
    ("budget_limit_usd", 31), ("gpu_price_per_sec", -1),
])
def test_settings_out_of_range(key, value):
    with pytest.raises(ValueError):
        validate_settings({**ROW, key: value})


@pytest.mark.parametrize("value", [0, 3, 8])
def test_ngram_edges_allowed(value):
    assert validate_settings({**ROW, "no_repeat_ngram_size": value}).no_repeat_ngram_size == value


def test_costs():
    s = validate_settings(ROW)
    assert message_cost(12_000, s) == pytest.approx(0.007, abs=1e-6)        # 12 detik A100
    assert message_cost(0, s) == 0
    hour = container_cost(3600, s, cpu_cores=2, memory_gib=12)
    assert hour == pytest.approx(2.10 + 2 * 0.04716 + 12 * 0.007992, abs=1e-3)   # ~ $2,29/jam
    assert container_cost(-5, s, 2, 12) == 0


@pytest.mark.parametrize("kwargs,expected", [
    (dict(error=True, stop_requested=False, output_ids=[1, 2]), "error"),
    (dict(error=False, stop_requested=False, output_ids=[1, 248046]), "selesai"),
    (dict(error=False, stop_requested=True, output_ids=[1, 248044]), "selesai"),     # stop datang setelah selesai
    (dict(error=False, stop_requested=True, output_ids=[1, 2, 3]), "dihentikan"),
    (dict(error=False, stop_requested=True, output_ids=[]), "dihentikan"),
    (dict(error=False, stop_requested=False, output_ids=[7] * 64), "terpotong"),
    (dict(error=False, stop_requested=True, output_ids=[7] * 64), "terpotong"),
    (dict(error=False, stop_requested=False, output_ids=[7] * 63 + [248046]), "selesai"),
])
def test_final_status(kwargs, expected):
    assert final_status(max_new_tokens=64, eos_ids=EOS, **kwargs) == expected
