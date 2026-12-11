// Jalankan: npm test (node --test, TypeScript dijalankan langsung oleh Node).
import assert from "node:assert/strict";
import { test } from "node:test";
import { dailySeries, summarize, todayMakassar, toCsv, type UsageRow } from "./usage.ts";

const row = (o: Partial<UsageRow>): UsageRow => ({
  user_id: "u", day: "2026-11-15", model_variant: "sft", answers: 1, prompt_tokens: 10, completion_tokens: 100,
  cost_usd: 0.01, avg_ttft_ms: 100, avg_tokens_per_sec: 20, ...o,
});

test("summarize menjumlah dan menimbang rata-rata dengan jumlah jawaban", () => {
  const s = summarize([
    row({ answers: 3, avg_ttft_ms: 100, avg_tokens_per_sec: 20, cost_usd: "0.03" }),
    row({ day: "2026-11-16", answers: 1, avg_ttft_ms: 300, avg_tokens_per_sec: 10, cost_usd: 0.01 }),
    row({ model_variant: "baseline", answers: 2, avg_ttft_ms: null, avg_tokens_per_sec: null, cost_usd: null }),
  ]);
  assert.equal(s.answers, 6);
  assert.equal(s.completionTokens, 300);
  assert.ok(Math.abs(s.cost - 0.04) < 1e-9);
  assert.equal(s.byModel.sft!.ttftMs, 150);          // (100*3 + 300*1) / 4
  assert.equal(s.byModel.sft!.tokensPerSec, 17.5);   // (20*3 + 10*1) / 4
  assert.equal(s.byModel.baseline!.ttftMs, null);
  assert.equal(s.byModel.rlhf, undefined);
});

test("dailySeries mengisi hari kosong dengan nol dan menggabung varian", () => {
  const d = dailySeries([row({ day: "2026-11-14" }), row({ day: "2026-11-14", model_variant: "rlhf" })], "2026-11-15", 3);
  assert.deepEqual(d.map((x) => x.day), ["2026-11-13", "2026-11-14", "2026-11-15"]);
  assert.deepEqual(d.map((x) => x.answers), [0, 2, 0]);
});

test("dailySeries melewati batas bulan", () => {
  assert.deepEqual(dailySeries([], "2026-12-01", 2).map((x) => x.day), ["2026-11-30", "2026-12-01"]);
});

test("todayMakassar memakai UTC+8", () => {
  assert.equal(todayMakassar(new Date("2026-11-15T16:30:00Z")), "2026-11-16");
  assert.equal(todayMakassar(new Date("2026-11-15T15:59:00Z")), "2026-11-15");
});

test("toCsv meng-escape koma, kutip, baris baru, dan JSON", () => {
  const csv = toCsv([{ a: 'kata "kutip", koma', b: "baris\nbaru", c: { x: 1 }, d: null }], ["a", "b", "c", "d"]);
  assert.equal(csv, '﻿a,b,c,d\r\n"kata ""kutip"", koma","baris\nbaru","{""x"":1}",\r\n');
});
