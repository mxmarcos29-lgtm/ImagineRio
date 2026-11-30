// Faixas mostrando em quais categorias (profissões) a entidade aparece a cada ano.
import type { Category } from '../lib/types';

interface Span { category: string; from: number; to: number; info: Category }

export default function ProfessionLanes({ spans, from, to, year, onYear, compact }: { spans: Span[]; from: number; to: number; year?: number; onYear?: (y: number) => void; compact?: boolean }) {
  const cats = [...new Map(spans.map((s) => [s.category, s.info])).values()];
  const total = Math.max(1, to - from + 1);
  const pos = (y: number) => ((y - from) / total) * 100;
  const ticks: number[] = [];
  const step = total > 25 ? 10 : total > 10 ? 5 : total > 4 ? 2 : 1;
  for (let y = Math.ceil(from / step) * step; y <= to; y += step) ticks.push(y);
  return (
    <div className={`lanes ${compact ? 'lanes--compact' : ''}`}>
      {cats.map((c) => (
        <div key={c.key} className="lane">
          <div className="lane__label"><i style={{ background: c.color }} />{compact ? c.short : c.label}</div>
          <div className="lane__track">
            {spans.filter((s) => s.category === c.key).map((s, i) => (
              <button
                key={i}
                className="lane__bar"
                style={{ left: `${pos(s.from)}%`, width: `${Math.max(1.5, ((s.to - s.from + 1) / total) * 100)}%`, background: c.color }}
                title={`${c.label}: ${s.from === s.to ? s.from : `${s.from}–${s.to}`}`}
                onClick={() => onYear?.(s.from)}
                tabIndex={onYear ? 0 : -1}
              />
            ))}
            {year != null && year >= from && year <= to && <span className="lane__now" style={{ left: `${pos(year) + 50 / total}%` }} />}
          </div>
        </div>
      ))}
      <div className="lane lane--axis">
        <div className="lane__label" />
        <div className="lane__track">
          <span className="lane__tick" style={{ left: 0 }}>{from}</span>
          {ticks.filter((t) => t - from > step / 2 && to - t > step / 2).map((t) => <span key={t} className="lane__tick" style={{ left: `${pos(t)}%` }}>{t}</span>)}
          <span className="lane__tick lane__tick--end">{to}</span>
        </div>
      </div>
    </div>
  );
}
