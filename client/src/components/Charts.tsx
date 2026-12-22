// Gráficos em SVG/HTML, sem biblioteca. Cada um tem dica ao passar o mouse, uso pelo
// teclado e uma tabela equivalente.
import { useEffect, useId, useRef, useState } from 'react';

export const fmt = (n: number) => n.toLocaleString('pt-BR');
const fmtPct = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Valor "redondo" logo acima do máximo. */
function niceMax(v: number) {
  const p = 10 ** Math.floor(Math.log10(Math.max(1, v)));
  return Math.max(2, [1, 2, 4, 5, 10].map((k) => k * p).find((k) => k >= v)!);
}

export function Table({ head, rows, caption }: { head: string[]; rows: (string | number)[][]; caption: string }) {
  return (
    <details className="ctable">
      <summary>Ver em tabela</summary>
      <div className="table-wrap" tabIndex={0} role="region" aria-label={caption}>
        <table className="table">
          <caption className="sr-only">{caption}</caption>
          <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} data-label={head[j]}>{typeof c === 'number' ? fmt(c) : c}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </details>
  );
}

export interface LinePoint { year: number; v: number | null; detail?: string }

/** Linha única por ano. Anos sem dado (v = null) interrompem a linha. */
export function LineChart({ points, label, height = 200, pct, compact }: { points: LinePoint[]; label: string; height?: number; pct?: boolean; compact?: boolean }) {
  const [ref, w] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const id = useId();
  const f = pct ? fmtPct : fmt;
  const valid = points.filter((p) => p.v != null) as (LinePoint & { v: number })[];
  const max = niceMax(Math.max(0, ...valid.map((p) => p.v)));
  const [L, R, T, B] = [pct ? 40 : 34, 12, 12, 22];
  const span = Math.max(1, points.length - 1);
  const x = (i: number) => L + (i / span) * Math.max(0, w - L - R);
  const y = (v: number) => T + (1 - v / max) * (height - T - B);

  const runs: string[] = [];
  let cur: string[] = [];
  points.forEach((p, i) => {
    if (p.v == null) { if (cur.length) runs.push(cur.join('L')); cur = []; } else cur.push(`${x(i).toFixed(1)},${y(p.v).toFixed(1)}`);
  });
  if (cur.length) runs.push(cur.join('L'));

  const step = points.length > 25 || (compact && points.length > 12) ? 10 : points.length > 10 ? 5 : points.length > 5 ? 2 : 1;
  const ticks = points.map((p, i) => ({ y: p.year, i })).filter((t) => t.y % step === 0);
  const h = hover == null ? null : points[hover];
  const move = (cx: number) => {
    const r = ref.current!.getBoundingClientRect();
    setHover(Math.min(points.length - 1, Math.max(0, Math.round(((cx - r.left - L) / Math.max(1, w - L - R)) * span))));
  };
  const key = (e: React.KeyboardEvent) => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (d) { e.preventDefault(); setHover((i) => Math.min(points.length - 1, Math.max(0, (i ?? (d > 0 ? -1 : points.length)) + d))); }
    if (e.key === 'Escape') setHover(null);
  };
  const readout = h ? `${h.year}: ${h.v == null ? 'sem dado comparável' : f(h.v)}${h.detail ? `, ${h.detail}` : ''}` : '';

  return (
    <div className="chart" ref={ref} style={{ height }} tabIndex={0} role="group" aria-label={`${label}. Use as setas para percorrer os anos.`}
      onPointerMove={(e) => move(e.clientX)} onPointerDown={(e) => move(e.clientX)} onPointerLeave={() => setHover(null)} onKeyDown={key} onBlur={() => setHover(null)}>
      {w > 0 && (
        <svg width={w} height={height} aria-hidden="true">
          {[0, max / 2, max].map((v) => (
            <g key={v}>
              <line x1={L} x2={w - R} y1={y(v)} y2={y(v)} className="chart__grid" />
              <text x={L - 7} y={y(v) + 4} textAnchor="end" className="chart__txt">{pct ? `${fmt(v)}%` : fmt(v)}</text>
            </g>
          ))}
          {ticks.map((t) => <text key={t.y} x={x(t.i)} y={height - 5} textAnchor="middle" className="chart__txt">{t.y}</text>)}
          {runs.map((r, i) => (r.includes('L') ? <path key={i} d={`M${r}`} className="chart__line" /> : <circle key={i} cx={r.split(',')[0]} cy={r.split(',')[1]} r={3} className="chart__dot" />))}
          {hover != null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={height - B} className="chart__cross" />}
          {hover != null && h!.v != null && <circle cx={x(hover)} cy={y(h!.v)} r={5} className="chart__dot chart__dot--on" />}
        </svg>
      )}
      {h && (
        <div className="chart__tip" style={x(hover!) > w / 2 ? { right: w - x(hover!) + 10 } : { left: x(hover!) + 10 }}>
          <strong>{h.v == null ? 'Sem dado' : f(h.v)}</strong><span>{h.year}</span>{h.detail && <small>{h.detail}</small>}
        </div>
      )}
      <span id={id} className="sr-only" role="status">{readout}</span>
    </div>
  );
}

export interface Bar { key: string; label: React.ReactNode; n: number; note?: string }

/** Barras horizontais de uma série só, com o valor na ponta. */
export function Bars({ items }: { items: Bar[] }) {
  const max = Math.max(1, ...items.map((i) => i.n));
  return (
    <ul className="bars">
      {items.map((i) => (
        <li key={i.key} title={i.note}>
          <span className="bars__label">{i.label}</span>
          <span className="bars__track"><i style={{ width: `calc((100% - 52px) * ${i.n / max})` }} /><b>{fmt(i.n)}</b></span>
        </li>
      ))}
    </ul>
  );
}
