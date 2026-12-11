import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { num, usd } from "../lib/format";

interface Point {
  day: string;
  cost: number;
  answers: number;
}

const H = 200;
const PAD = { top: 24, right: 12, bottom: 28, left: 64 };

function niceMax(v: number) {
  if (v <= 0) return 0.01;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v)!;
}

const dayLabel = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "UTC" });

/** Satu seri: biaya GPU aktif per hari. Accent dari brief; batang yang disorot berubah navy.
 *  Kontras accent terhadap putih rendah, jadi nilai tertinggi diberi label dan tabel tersedia. */
export function DailyBars({ data }: { data: Point[] }) {
  const [hover, setHover] = useState<number | null>(null);
  // Lebar viewBox = lebar wadah, supaya teks sumbu tetap 12px di ponsel (tidak ikut mengecil).
  const wrap = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(720);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setW(Math.max(280, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const max = niceMax(Math.max(...data.map((d) => d.cost)));
  const iw = W - PAD.left - PAD.right;
  const ih = H - PAD.top - PAD.bottom;
  const slot = iw / data.length;
  const bw = Math.min(24, slot - 2);
  const y = (v: number) => PAD.top + ih - (v / max) * ih;
  const peak = data.reduce((best, d, i) => (d.cost > (data[best]?.cost ?? 0) ? i : best), 0);
  const ticks = [0, max / 2, max];
  const labelEvery = Math.ceil(data.length / Math.max(3, Math.floor(iw / 80)));
  const total = data.reduce((a, d) => a + d.cost, 0);
  const active = hover ?? null;

  return (
    <figure className="m-0">
      <div ref={wrap} className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto w-full"
          role="img"
          aria-label={`Biaya pesan per hari, ${data.length} hari, total ${usd(total)}. Rincian ada di tabel.`}
          onPointerLeave={(e) => e.pointerType !== "touch" && setHover(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--color-line)" strokeWidth={1} />
              <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="tabular fill-ink-soft text-[0.8125rem]">
                {usd(t)}
              </text>
            </g>
          ))}
          {data.map((d, i) => {
            const x = PAD.left + i * slot + (slot - bw) / 2;
            const h = PAD.top + ih - y(d.cost);
            const r = Math.min(4, h, bw / 2);
            return (
              <g key={d.day}>
                {d.cost > 0 && (
                  <path
                    d={`M${x},${PAD.top + ih} V${PAD.top + ih - h + r} Q${x},${PAD.top + ih - h} ${x + r},${PAD.top + ih - h} H${x + bw - r} Q${x + bw},${PAD.top + ih - h} ${x + bw},${PAD.top + ih - h + r} V${PAD.top + ih} Z`}
                    fill={active === i ? "var(--color-primary)" : "var(--color-accent)"}
                  />
                )}
                {i === peak && d.cost > 0 && active !== peak && (
                  // Dekat tepi kanan: rata kanan ke ujung batang supaya label tidak terpotong.
                  <text
                    x={x + bw / 2 > W - PAD.right - 40 ? x + bw : x + bw / 2}
                    y={y(d.cost) - 6}
                    textAnchor={x + bw / 2 > W - PAD.right - 40 ? "end" : "middle"}
                    className="tabular fill-ink text-[0.8125rem] font-semibold"
                  >
                    {usd(d.cost)}
                  </text>
                )}
                {i % labelEvery === 0 && (
                  <text x={x + bw / 2} y={H - 8} textAnchor="middle" className="fill-ink-soft text-[0.8125rem]">
                    {dayLabel(d.day)}
                  </text>
                )}
                {/* Area sentuh selebar slot, lebih besar dari batangnya. */}
                <rect
                  x={PAD.left + i * slot}
                  y={PAD.top}
                  width={slot}
                  height={ih}
                  fill="transparent"
                  onPointerEnter={(e) => e.pointerType !== "touch" && setHover(i)}
                  // Sentuh: ketuk untuk membuka, ketuk lagi untuk menutup (tidak tertinggal setelah jari diangkat).
                  onPointerUp={(e) => e.pointerType === "touch" && setHover((h) => (h === i ? null : i))}
                />
              </g>
            );
          })}
        </svg>
        {active !== null && (
          <div
            className="pointer-events-none absolute top-0 whitespace-nowrap rounded-md bg-primary px-2.5 py-1.5 text-[0.8125rem] text-white"
            // Di samping batang (tidak pernah menutupinya): kiri batang bila di separuh kanan, kanan batang bila di separuh kiri.
            style={(() => {
              const barX = PAD.left + active * slot + (slot - bw) / 2;
              return barX + bw / 2 > W / 2
                ? { left: barX - 8, transform: "translateX(-100%)" }
                : { left: barX + bw + 8 };
            })()}
          >
            <p className="font-semibold">{dayLabel(data[active].day)}</p>
            <p className="tabular">
              {usd(data[active].cost)} · {num(data[active].answers)} jawaban
            </p>
          </div>
        )}
      </div>
      <details className="group mt-2 text-sm">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1 font-medium text-primary [&::-webkit-details-marker]:hidden">
          Tampilkan sebagai tabel
          <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="mt-2 max-h-64 overflow-y-auto rounded-md border border-line">
          <table className="w-full text-left">
            <thead className="sticky top-0 bg-page">
              <tr>
                <th className="px-3 py-1.5 font-semibold">Tanggal</th>
                <th className="px-3 py-1.5 text-right font-semibold">Jawaban</th>
                <th className="px-3 py-1.5 text-right font-semibold">Biaya</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.day} className="border-t border-line">
                  <td className="px-3 py-1.5">{dayLabel(d.day)}</td>
                  <td className="tabular px-3 py-1.5 text-right">{num(d.answers)}</td>
                  <td className="tabular px-3 py-1.5 text-right">{usd(d.cost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
