from app.bench_report import check_numbered_lists, check_tables, summarize

GOOD_TABLE = """Berikut tabelnya:

| Aspek | Kualitatif | Kuantitatif |
|---|:---:|---|
| Tujuan | Memahami | Menguji |
| Data | Teks | Angka |

Penutup."""


def test_good_table():
    assert check_tables(GOOD_TABLE) == {"tables": 1, "broken": 0, "problems": []}


def test_table_missing_separator_and_columns():
    text = "| A | B |\n| 1 | 2 |\n| 3 |"
    r = check_tables(text)
    assert r["broken"] == 1
    assert r["problems"][0] == ["baris pemisah hilang", "jumlah kolom tidak konsisten [1, 2]"]


def test_separator_with_spaces_without_outer_pipes_row():
    assert check_tables("| A | B |\n| --- | --- |\n| x | y |")["broken"] == 0


def test_lists():
    assert check_numbered_lists("1. a\n2. b\n3. c")["broken"] == 0
    assert check_numbered_lists("1. a\n2) b\n4. c")["broken"] == 1           # lompat
    assert check_numbered_lists("1. a\n2. b\n1. c")["broken"] == 1           # ulang dari 1
    assert check_numbered_lists("1. a\n    1. sub\n2. b")["broken"] == 0     # sub-daftar diabaikan
    assert check_numbered_lists("Tanpa daftar.") == {"items": 0, "broken": 0, "sequences": []}


def test_summarize():
    base = dict(variant="sft", no_repeat_ngram_size=6, ttft_ms=100, tokens_per_sec=20.0, completion_tokens=500,
                max_new_tokens=1024, total_ms=25_000, gpu_mem_peak_mb=3800)
    results = [{**base, "kind": "table", "text": "| a |\n| b |"},
               {**base, "kind": "list", "text": "1. a\n3. b"},
               {**base, "kind": "prose", "text": "x", "completion_tokens": 1024}]
    [row] = summarize(results, gpu_price_per_sec=0.0005833333)
    assert row["n"] == 3 and row["tables_broken"] == 1 and row["lists_broken"] == 1 and row["truncated"] == 1
    assert row["cost_per_1k_out_usd"] == round(75 * 0.0005833333 / 2024 * 1000, 4)
