import { BASE_LAYERS, HISTORICAL_LAYERS } from '../config';
import type { Category, Kind } from '../lib/types';

export interface ToggleState {
  moves: boolean;
  onlyMovers: boolean;
  onlyProfession: boolean;
  onlyFavorites: boolean;
  cluster: boolean;
  streets: boolean;
}

interface Props {
  categories: Category[];
  groups: { key: string; label: string }[];
  catOn: boolean[];
  counts: number[];
  year: number;
  kind: Kind | '';
  toggles: ToggleState;
  movesCount: number;
  professionCount: number;
  loggedIn: boolean;
  baseLayer: string;
  histLayer: string | null;
  histOpacity: number;
  onToggleCat: (i: number) => void;
  onGroup: (group: string | null, on: boolean) => void;
  onKind: (k: Kind | '') => void;
  onToggle: (k: keyof ToggleState, v: boolean) => void;
  onBase: (id: string) => void;
  onHist: (id: string | null) => void;
  onHistOpacity: (v: number) => void;
  onClose?: () => void;
}

const KINDS: { k: Kind | ''; label: string }[] = [
  { k: '', label: 'Todos' },
  { k: 'pessoa', label: 'Pessoas' },
  { k: 'firma', label: 'Firmas' },
  { k: 'instituicao', label: 'Instituições' },
];

function Switch({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <label className={`toggle ${disabled ? 'is-disabled' : ''}`}>
      <span className="toggle__text">{label}{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle__track" aria-hidden="true"><span /></span>
    </label>
  );
}

export default function FiltersPanel(p: Props) {
  return (
    <div className="fpanel">
      <div className="fpanel__head">
        <h2>Filtros</h2>
        {p.onClose && <button className="link-btn" onClick={p.onClose}>Fechar</button>}
      </div>

      <section className="fsec">
        <h3>Tipo</h3>
        <div className="segbtns">
          {KINDS.map((k) => (
            <button key={k.k} className={`segbtn ${p.kind === k.k ? 'is-on' : ''}`} aria-pressed={p.kind === k.k} onClick={() => p.onKind(k.k)}>{k.label}</button>
          ))}
        </div>
      </section>

      <section className="fsec">
        <div className="fsec__row">
          <h3>Categoria</h3>
          <span className="btn-row">
            <button className="link-btn" onClick={() => p.onGroup(null, true)}>Todas</button>
            <button className="link-btn" onClick={() => p.onGroup(null, false)}>Nenhuma</button>
          </span>
        </div>
        {p.groups.map((g) => {
          const cs = p.categories.map((c, i) => ({ c, i })).filter(({ c }) => c.group === g.key);
          if (!cs.length) return null;
          const allOn = cs.every(({ i }) => p.catOn[i]);
          return (
            <div key={g.key} className="cgroup">
              <button className={`cgroup__title ${allOn ? 'is-on' : ''}`} onClick={() => p.onGroup(g.key, !allOn)} aria-pressed={allOn}>{g.label}</button>
              {cs.map(({ c, i }) => (
                <label key={c.key} className={`check ${p.counts[i] ? '' : 'is-empty'}`}>
                  <span className="check__dot" style={{ background: c.color }} />
                  <span className="check__label">{c.label}</span>
                  <span className="check__count">{p.counts[i] || '–'}</span>
                  <input type="checkbox" checked={p.catOn[i]} onChange={() => p.onToggleCat(i)} />
                  <span className="check__box" aria-hidden="true" />
                </label>
              ))}
            </div>
          );
        })}
      </section>

      <section className="fsec">
        <h3>Mostrar</h3>
        <Switch label="Setas de mudança de endereço" hint="do endereço anterior para o deste ano" checked={p.toggles.moves} onChange={(v) => p.onToggle('moves', v)} />
        <Switch label="Só quem mudou de endereço" hint={`${p.movesCount} em ${p.year}`} checked={p.toggles.onlyMovers} onChange={(v) => p.onToggle('onlyMovers', v)} />
        <Switch label="Só quem mudou de atividade" hint={`${p.professionCount} em ${p.year}`} checked={p.toggles.onlyProfession} onChange={(v) => p.onToggle('onlyProfession', v)} />
        <Switch label="Só meus favoritos" hint={p.loggedIn ? undefined : 'entre na sua conta para usar'} disabled={!p.loggedIn} checked={p.toggles.onlyFavorites} onChange={(v) => p.onToggle('onlyFavorites', v)} />
        <Switch label="Agrupar pins próximos" checked={p.toggles.cluster} onChange={(v) => p.onToggle('cluster', v)} />
        <Switch label="Ruas com os nomes da época" hint="traçado provisório" checked={p.toggles.streets} onChange={(v) => p.onToggle('streets', v)} />
      </section>

      <section className="fsec">
        <h3>Mapa de fundo</h3>
        <div className="segbtns segbtns--wrap">
          {BASE_LAYERS.map((b) => (
            <button key={b.id} className={`segbtn ${p.baseLayer === b.id ? 'is-on' : ''}`} aria-pressed={p.baseLayer === b.id} onClick={() => p.onBase(b.id)}>{b.label}</button>
          ))}
        </div>
        {HISTORICAL_LAYERS.length === 0 ? (
          <p className="hint">Mapas históricos aparecerão aqui quando as imagens estiverem georreferenciadas.</p>
        ) : (
          <>
            <h3 className="mt">Mapa histórico</h3>
            <div className="segbtns segbtns--wrap">
              <button className={`segbtn ${!p.histLayer ? 'is-on' : ''}`} onClick={() => p.onHist(null)}>Nenhum</button>
              {HISTORICAL_LAYERS.map((h) => (
                <button key={h.id} className={`segbtn ${p.histLayer === h.id ? 'is-on' : ''}`} onClick={() => p.onHist(h.id)}>{h.label}{h.year ? ` (${h.year})` : ''}</button>
              ))}
            </div>
            {p.histLayer && <label className="range-label">Transparência<input type="range" min={0.1} max={1} step={0.05} value={p.histOpacity} onChange={(e) => p.onHistOpacity(Number(e.target.value))} /></label>}
          </>
        )}
        <p className="hint">As posições são estimativas provisórias a partir da rua e do número.</p>
      </section>
    </div>
  );
}
