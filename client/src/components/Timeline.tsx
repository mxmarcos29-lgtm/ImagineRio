import { useEffect, useMemo } from 'react';
import { IconNext, IconPause, IconPlay, IconPrev } from './Icons';

interface Props {
  years: number[];
  counts: Record<string, number>;
  value: number;
  onChange: (y: number) => void;
  playing: boolean;
  onPlayingChange: (p: boolean) => void;
  speed: number;
  onSpeedChange: (s: number) => void;
  summary?: string;
}

const SPEEDS = [
  { ms: 1600, label: 'Lento' },
  { ms: 900, label: 'Normal' },
  { ms: 450, label: 'Rápido' },
];

export default function Timeline({ years, counts, value, onChange, playing, onPlayingChange, speed, onSpeedChange, summary }: Props) {
  const min = years[0];
  const max = years[years.length - 1];
  const all = useMemo(() => {
    const out: number[] = [];
    for (let y = min; y <= max; y++) out.push(y);
    return out;
  }, [min, max]);
  const peak = Math.max(1, ...Object.values(counts));

  // avanço automático
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => {
      const next = years.find((y) => y > value);
      if (next == null) onPlayingChange(false);
      else onChange(next);
    }, speed);
    return () => clearTimeout(t);
  }, [playing, value, speed, years, onChange, onPlayingChange]);

  const step = (dir: 1 | -1) => {
    const list = dir > 0 ? years.filter((y) => y > value) : years.filter((y) => y < value).reverse();
    if (list.length) onChange(list[0]);
  };

  return (
    <div className="timeline" role="group" aria-label="Linha do tempo">
      <div className="timeline__controls">
        <button className="icon-btn" onClick={() => step(-1)} disabled={value <= min} aria-label="Ano anterior"><IconPrev /></button>
        <button className="icon-btn icon-btn--primary" onClick={() => {
          if (!playing && value >= max) onChange(min);
          onPlayingChange(!playing);
        }} aria-label={playing ? 'Pausar' : 'Reproduzir a linha do tempo'}>
          {playing ? <IconPause /> : <IconPlay />}
        </button>
        <button className="icon-btn" onClick={() => step(1)} disabled={value >= max} aria-label="Próximo ano"><IconNext /></button>
        <div className="timeline__year" aria-live="polite">
          <span className="timeline__year-num">{value}</span>
          {summary && <span className="timeline__summary">{summary}</span>}
        </div>
        <label className="timeline__speed">
          <span className="sr-only">Velocidade</span>
          <select value={speed} onChange={(e) => onSpeedChange(Number(e.target.value))}>
            {SPEEDS.map((s) => <option key={s.ms} value={s.ms}>{s.label}</option>)}
          </select>
        </label>
      </div>
      <div className="timeline__track">
        <div className="timeline__bars" aria-hidden="true">
          {all.map((y) => {
            const n = counts[y] || 0;
            return (
              <button
                key={y}
                tabIndex={-1}
                className={`timeline__bar ${y === value ? 'is-current' : ''} ${n ? '' : 'is-empty'}`}
                style={{ height: `${n ? 12 + Math.sqrt(n / peak) * 88 : 4}%` }}
                onClick={() => n && onChange(y)}
                title={`${y}: ${n.toLocaleString('pt-BR')} registros`}
              />
            );
          })}
        </div>
        <input
          type="range"
          className="timeline__range"
          min={min}
          max={max}
          step={1}
          value={value}
          aria-label="Ano"
          aria-valuetext={`${value}`}
          onChange={(e) => {
            const y = Number(e.target.value);
            // salta para o ano com registros mais próximo
            const near = years.reduce((a, b) => (Math.abs(b - y) < Math.abs(a - y) ? b : a), years[0]);
            onChange(near);
          }}
        />
        <div className="timeline__ticks" aria-hidden="true">
          {all.filter((y) => y === min || y === max || (y % 5 === 0 && y - min > 3 && max - y > 3)).map((y) => (
            <span key={y} style={{ left: `${((y - min) / (max - min)) * 100}%` }} className={y % 10 === 0 || y === min || y === max ? 'is-major' : ''}>{y}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
