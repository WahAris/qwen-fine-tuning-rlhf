"""Pemeriksaan format markdown dan ringkasan benchmark. Murni (tanpa GPU), diuji di tests/test_bench_report.py."""

import re
import statistics
from collections import defaultdict

SEPARATOR = re.compile(r"^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?$")
NUMBERED = re.compile(r"^\s*(\d+)[.)]\s+\S")


def _cells(line: str) -> int:
    return len(line.strip().strip("|").split("|"))


def check_tables(text: str) -> dict:
    """Tabel = blok baris berawalan '|'. Rusak bila baris pemisah kedua hilang atau jumlah kolom berbeda."""
    blocks, cur = [], []
    for line in text.splitlines():
        if line.strip().startswith("|"):
            cur.append(line.strip())
        elif cur:
            blocks.append(cur)
            cur = []
    if cur:
        blocks.append(cur)
    broken = []
    for b in blocks:
        problems = []
        if len(b) < 2 or not SEPARATOR.match(b[1]):
            problems.append("baris pemisah hilang")
        widths = {_cells(line) for line in b}
        if len(widths) > 1:
            problems.append(f"jumlah kolom tidak konsisten {sorted(widths)}")
        if problems:
            broken.append(problems)
    return {"tables": len(blocks), "broken": len(broken), "problems": broken}


def check_numbered_lists(text: str) -> dict:
    """Daftar bernomor terputus bila nomornya tidak naik satu-satu (mis. 1, 2, 4 atau 1, 2, 1)."""
    lists, cur = [], []
    for line in text.splitlines():
        m = NUMBERED.match(line)
        if m and not line.startswith(("    ", "\t")):   # sub-daftar berindentasi diabaikan
            cur.append(int(m.group(1)))
    # shortcut: semua nomor tingkat atas dalam satu jawaban dianggap satu daftar; cukup untuk mendeteksi
    # lompatan atau ulang dari 1. Pisahkan per blok bila jawaban berisi beberapa daftar terpisah.
    if cur:
        lists.append(cur)
    broken = [nums for nums in lists if nums != list(range(nums[0], nums[0] + len(nums)))]
    return {"items": sum(len(n) for n in lists), "broken": len(broken), "sequences": broken}


def to_markdown(meta: dict, rows: list[dict], results: list[dict]) -> str:
    out = [
        "# Hasil benchmark", "",
        f"- GPU: {meta['gpu']}", f"- Revisi model dasar: `{meta['revision']}`",
        f"- Varian: {', '.join(meta['variants'])} (RLHF format {meta['rlhf_format']})",
        f"- Greedy, repetition_penalty {meta['repetition_penalty']}, max_new_tokens {meta['max_new_tokens']}",
        f"- {meta['n_prompts']} prompt ({meta['n_format']} meminta tabel/daftar), dijalankan {meta['created_at']}",
        "- TTFT di sini diukur di GPU (tanpa jaringan dan antrean).", "",
        "## Ringkasan", "",
        "| Varian | ngram | TTFT median (ms) | token/detik median | token keluar rata-rata | terpotong | "
        "memori puncak (MB) | biaya / 1.000 token | tabel rusak | daftar terputus |",
        "|---|---|---|---|---|---|---|---|---|---|",
    ]
    for r in rows:
        out.append(f"| {r['variant']} | {r['ngram']} | {r['ttft_ms_median']:.0f} | {r['tokens_per_sec_median']} | "
                   f"{r['completion_tokens_mean']} | {r['truncated']}/{r['n']} | {r['gpu_mem_peak_mb_max']} | "
                   f"${r['cost_per_1k_out_usd']} | {r['tables_broken']}/{r['tables_total']} | {r['lists_broken']} |")
    out += ["", "## Contoh berdampingan (prompt tabel dan daftar, ngram 0 vs 6)", ""]
    by_key = {(r["prompt_id"], r["variant"], r["no_repeat_ngram_size"]): r for r in results}
    for pid, prompt, kind in sorted({(r["prompt_id"], r["prompt"], r["kind"]) for r in results if r["kind"] != "prose"}):
        out += [f"### {pid}. {prompt}", ""]
        for variant in meta["variants"]:
            a, b = by_key.get((pid, variant, 0)), by_key.get((pid, variant, 6))
            if not (a and b):
                continue
            check = check_tables if kind == "table" else check_numbered_lists
            out += [f"<details><summary>{variant}: ngram 0 rusak {check(a['text'])['broken']}, "
                    f"ngram 6 rusak {check(b['text'])['broken']}</summary>", "",
                    "**ngram 0**", "", a["text"], "", "**ngram 6**", "", b["text"], "", "</details>", ""]
    return "\n".join(out)


def summarize(results: list[dict], gpu_price_per_sec: float) -> list[dict]:
    """Satu baris per (varian, no_repeat_ngram_size)."""
    groups = defaultdict(list)
    for r in results:
        groups[(r["variant"], r["no_repeat_ngram_size"])].append(r)
    rows = []
    for (variant, ng), rs in sorted(groups.items()):
        out_tokens = sum(r["completion_tokens"] for r in rs)
        gen_s = sum(r["total_ms"] for r in rs) / 1000
        rows.append({
            "variant": variant, "ngram": ng, "n": len(rs),
            "ttft_ms_median": statistics.median(r["ttft_ms"] for r in rs),
            "tokens_per_sec_median": round(statistics.median(r["tokens_per_sec"] for r in rs), 1),
            "completion_tokens_mean": round(out_tokens / len(rs)),
            "truncated": sum(r["completion_tokens"] >= r["max_new_tokens"] for r in rs),
            "gpu_mem_peak_mb_max": max(r["gpu_mem_peak_mb"] for r in rs),
            "cost_per_1k_out_usd": round(gen_s * gpu_price_per_sec / out_tokens * 1000, 4) if out_tokens else None,
            "tables_broken": sum(check_tables(r["text"])["broken"] for r in rs if r["kind"] == "table"),
            "tables_total": sum(check_tables(r["text"])["tables"] for r in rs if r["kind"] == "table"),
            "lists_broken": sum(check_numbered_lists(r["text"])["broken"] for r in rs if r["kind"] == "list"),
        })
    return rows
