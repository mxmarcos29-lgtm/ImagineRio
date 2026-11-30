import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import MapView, { type FlyTarget, type Move, type TrajectoryStop } from '../components/MapView';
import Timeline from '../components/Timeline';
import EntityPanel from '../components/EntityPanel';
import Spinner from '../components/Spinner';
import { IconChevronDown, IconChevronUp, IconClose, IconFilter, IconLayers, IconSearch, KindIcon } from '../components/Icons';
import { BASE_LAYERS, HISTORICAL_LAYERS } from '../config';
import { useMapData } from '../lib/useMapData';
import { getProfile, getStreets } from '../lib/api';
import { fold, plural, yearSpan } from '../lib/format';
import type { MapPoint, Profile, Street } from '../lib/types';

type Sheet = 'closed' | 'peek' | 'open';

const catSlug = (k: string) => fold(k).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export default function MapPage() {
  const { data, error } = useMapData();
  const [params, setParams] = useSearchParams();

  // ---------------- estado sincronizado com a URL (links compartilháveis)
  const years = data?.meta.years ?? [];
  const yearParam = Number(params.get('ano'));
  const year = years.includes(yearParam) ? yearParam : years.find((y) => y === 1860) ?? years[0] ?? 1860;
  const offCats = useMemo(() => new Set((params.get('ocultar') || '').split(',').filter(Boolean)), [params]);
  const selectedId = params.get('e') ? Number(params.get('e')) : null;
  // No celular as setas ficam desligadas por padrão (a tela é pequena demais para tantas linhas).
  const narrow = typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches;
  const showMoves = params.get('mudancas') ? params.get('mudancas') === '1' : !narrow;
  const onlyMovers = params.get('so-mudancas') === '1';
  const showStreets = params.get('ruas') === '1';
  const cluster = params.get('agrupar') !== '0';
  const baseLayer = params.get('base') || BASE_LAYERS[0].id;

  const update = useCallback((changes: Record<string, string | null>, replace = true) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(changes)) {
        if (v == null || v === '') next.delete(k);
        else next.set(k, v);
      }
      return next;
    }, { replace });
  }, [setParams]);

  const setYear = useCallback((y: number) => update({ ano: String(y) }), [update]);

  // ---------------- estado local
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(900);
  const [sheet, setSheet] = useState<Sheet>('closed');
  const [layersOpen, setLayersOpen] = useState(false);
  const [histLayer, setHistLayer] = useState<string | null>(null);
  const [histOpacity, setHistOpacity] = useState(0.7);
  const [streets, setStreets] = useState<Street[] | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [flyTo, setFlyTo] = useState<FlyTarget | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (showStreets && !streets) getStreets().then(setStreets).catch(() => undefined);
  }, [showStreets, streets]);

  // perfil da entidade selecionada
  useEffect(() => {
    setProfile(null);
    setProfileError(null);
    if (!selectedId) return;
    let alive = true;
    getProfile(selectedId).then((p) => alive && setProfile(p)).catch((e) => alive && setProfileError(e.message));
    return () => {
      alive = false;
    };
  }, [selectedId]);

  useEffect(() => {
    if (selectedId) setSheet((s) => (s === 'closed' ? 'peek' : s));
  }, [selectedId]);

  // ---------------- dados derivados
  const categories = data?.meta.categories ?? [];
  const catOn = useMemo(() => categories.map((c) => !offCats.has(catSlug(c.key))), [categories, offCats]);

  const yearPoints = useMemo(() => data?.byYear.get(year) ?? [], [data, year]);
  const catPoints = useMemo(() => yearPoints.filter((p) => catOn[p.cat]), [yearPoints, catOn]);
  const countsByCat = useMemo(() => {
    const c = new Array(categories.length).fill(0);
    const seen = new Set<string>();
    for (const p of yearPoints) {
      const k = `${p.entityId}:${p.cat}`;
      if (seen.has(k)) continue;
      seen.add(k);
      c[p.cat]++;
    }
    return c as number[];
  }, [yearPoints, categories.length]);
  const allMoves: Move[] = useMemo(() => {
    if (!data || (!showMoves && !onlyMovers)) return [];
    const out: Move[] = [];
    const seen = new Set<number>();
    for (const p of catPoints) {
      if (p.secondary || seen.has(p.entityId)) continue;
      seen.add(p.entityId);
      const ys = data.entityYears.get(p.entityId);
      if (!ys) continue;
      const i = ys.indexOf(year);
      if (i <= 0 || year - ys[i - 1] > 5) continue; // só compara com aparições recentes
      const prev = data.primary.get(p.entityId)!.get(ys[i - 1])!;
      const d = Math.hypot(prev.lat - p.lat, (prev.lng - p.lng) * 0.92);
      if (d < 0.0003) continue; // ~30 m: mesmo endereço
      out.push({ entityId: p.entityId, from: [prev.lat, prev.lng], to: [p.lat, p.lng], color: categories[p.cat]?.color || '#555' });
    }
    return out;
  }, [data, catPoints, showMoves, onlyMovers, year, categories]);
  const moves = showMoves || onlyMovers ? allMoves : [];

  const visiblePoints = useMemo(() => {
    if (!onlyMovers) return catPoints;
    const movers = new Set(allMoves.map((m) => m.entityId));
    return catPoints.filter((p) => movers.has(p.entityId) || p.entityId === selectedId);
  }, [catPoints, onlyMovers, allMoves, selectedId]);
  const visibleEntities = useMemo(() => new Set(visiblePoints.map((p) => p.entityId)).size, [visiblePoints]);

  const trajectory: TrajectoryStop[] | null = useMemo(() => {
    if (!profile) return null;
    return profile.periods
      .filter((p) => p.lat != null && p.lng != null)
      .map((p) => ({
        lat: p.lat!, lng: p.lng!, year: p.from,
        label: `${yearSpan(p.from, p.to)} · ${p.addressText}`,
        current: year >= p.from && year <= p.to,
      }));
  }, [profile, year]);

  const selColor = useMemo(() => {
    if (!profile) return undefined;
    return profile.categories[0]?.color;
  }, [profile]);

  // ---------------- busca
  const searchResults = useMemo(() => {
    if (!data || query.trim().length < 2) return [];
    const terms = fold(query).split(/\s+/).filter(Boolean);
    const out: { id: number; name: string; kind: string; years: number[]; inYear: boolean }[] = [];
    for (const [id, name, kind] of data.raw.entities) {
      const f = fold(name);
      if (!terms.every((t) => f.includes(t))) continue;
      const ys = data.entityYears.get(id) ?? [];
      out.push({ id, name, kind, years: ys, inYear: ys.includes(year) });
    }
    out.sort((a, b) => Number(b.inYear) - Number(a.inYear) || b.years.length - a.years.length);
    return out.slice(0, 30);
  }, [data, query, year]);

  // ---------------- ações
  const selectEntity = useCallback((id: number | null, opts: { goYear?: boolean } = {}) => {
    const changes: Record<string, string | null> = { e: id ? String(id) : null };
    if (id && data && opts.goYear) {
      const ys = data.entityYears.get(id) ?? [];
      if (ys.length && !ys.includes(year)) {
        const near = ys.reduce((a, b) => (Math.abs(b - year) < Math.abs(a - year) ? b : a), ys[0]);
        changes.ano = String(near);
      }
      const target = changes.ano ? Number(changes.ano) : year;
      const pt = data.primary.get(id)?.get(target);
      if (pt) setFlyTo({ lat: pt.lat, lng: pt.lng, nonce: Date.now() });
    }
    update(changes, false);
    setSheet(id ? 'peek' : 'closed');
  }, [data, year, update]);

  const onSelectPoint = useCallback((p: MapPoint) => {
    setPlaying(false);
    update({ e: String(p.entityId) }, false);
    setSheet('peek');
    if (window.matchMedia('(max-width: 899px)').matches) setFlyTo({ lat: p.lat, lng: p.lng, nonce: Date.now() });
  }, [update]);

  const toggleCat = (i: number) => {
    const s = new Set(offCats);
    const k = catSlug(categories[i].key);
    if (s.has(k)) s.delete(k);
    else s.add(k);
    update({ ocultar: [...s].join(',') || null });
  };
  const setGroup = (group: string | null, on: boolean) => {
    const s = new Set(offCats);
    categories.forEach((c) => {
      if (group && c.group !== group) return;
      if (on) s.delete(catSlug(c.key));
      else s.add(catSlug(c.key));
    });
    update({ ocultar: [...s].join(',') || null });
  };

  // tecla Esc fecha seleção; setas mudam o ano
  const keyRef = useRef({ year, years, selectedId });
  keyRef.current = { year, years, selectedId };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
      const { year: y, years: ys } = keyRef.current;
      if (e.key === 'ArrowRight') { const n = ys.find((v) => v > y); if (n) setYear(n); }
      else if (e.key === 'ArrowLeft') { const n = [...ys].reverse().find((v) => v < y); if (n) setYear(n); }
      else if (e.key === 'Escape' && keyRef.current.selectedId) selectEntity(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setYear, selectEntity]);

  if (error) return <div className="page page--narrow"><h1>Não foi possível carregar o mapa</h1><p>{error}</p></div>;
  if (!data) return <Spinner label="Carregando o Almanak…" />;

  const yearTotal = data.meta.yearCounts[year] ?? 0;
  const groups = data.meta.groups;

  const explore = (
    <div className="panel__body">
      <div className="panel__section">
        <label className="search">
          <IconSearch />
          <span className="sr-only">Buscar pessoa, firma ou estabelecimento</span>
          <input type="search" placeholder="Buscar nome (ex.: Gary, Durocher…)" value={query} onChange={(e) => setQuery(e.target.value)} />
          {query && <button className="search__clear" onClick={() => setQuery('')} aria-label="Limpar busca"><IconClose width={16} height={16} /></button>}
        </label>
        {query.trim().length >= 2 && (
          <ul className="results" aria-label="Resultados da busca">
            {searchResults.length === 0 && <li className="results__empty">Nenhum nome encontrado.</li>}
            {searchResults.map((r) => (
              <li key={r.id}>
                <button className="results__item" onClick={() => { selectEntity(r.id, { goYear: true }); setQuery(''); }}>
                  <KindIcon kind={r.kind} width={16} height={16} />
                  <span className="results__name">{r.name}</span>
                  <span className={`results__years ${r.inYear ? 'is-now' : ''}`}>{r.years.length ? yearSpan(r.years[0], r.years[r.years.length - 1]) : 'sem local'}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="panel__section">
        <div className="panel__heading">
          <h2>Categorias</h2>
          <div className="btn-row">
            <button className="link-btn" onClick={() => setGroup(null, true)}>Todas</button>
            <button className="link-btn" onClick={() => setGroup(null, false)}>Nenhuma</button>
          </div>
        </div>
        {groups.map((g) => {
          const cs = categories.map((c, i) => ({ c, i })).filter(({ c }) => c.group === g.key);
          if (!cs.length) return null;
          const allOn = cs.every(({ i }) => catOn[i]);
          return (
            <fieldset key={g.key} className="catgroup">
              <legend>
                <button className="catgroup__toggle" onClick={() => setGroup(g.key, !allOn)} aria-pressed={allOn}>{g.label}</button>
              </legend>
              {cs.map(({ c, i }) => (
                <label key={c.key} className={`cat ${countsByCat[i] ? '' : 'cat--empty'}`}>
                  <input type="checkbox" checked={catOn[i]} onChange={() => toggleCat(i)} />
                  <span className="cat__swatch" style={{ background: c.color }} />
                  <span className="cat__label">{c.label}</span>
                  <span className="cat__count" title={`em ${year}`}>{countsByCat[i] || '–'}</span>
                </label>
              ))}
            </fieldset>
          );
        })}
      </div>

      <div className="panel__section">
        <h2>Exibição</h2>
        <label className="switch"><input type="checkbox" checked={showMoves} onChange={(e) => update({ mudancas: e.target.checked ? '1' : '0' })} /><span>Setas de mudança de endereço <small>(do endereço anterior para o deste ano)</small></span></label>
        <label className="switch"><input type="checkbox" checked={onlyMovers} onChange={(e) => update({ 'so-mudancas': e.target.checked ? '1' : null })} /><span>Mostrar só quem mudou de endereço <small>{allMoves.length ? `${allMoves.length} mudança${allMoves.length > 1 ? 's' : ''} em ${year}` : `nenhuma mudança detectada em ${year}`}</small></span></label>
        <label className="switch"><input type="checkbox" checked={cluster} onChange={(e) => update({ agrupar: e.target.checked ? null : '0' })} /><span>Agrupar pins próximos</span></label>
        <label className="switch"><input type="checkbox" checked={showStreets} onChange={(e) => update({ ruas: e.target.checked ? '1' : null })} /><span>Ruas com os nomes da época <small>(traçado provisório)</small></span></label>
        <p className="hint">As posições são <strong>estimativas provisórias</strong> calculadas a partir do nome da rua e do número. <Link to="/sobre#localizacao">Saiba mais</Link>.</p>
      </div>
    </div>
  );

  const panelTitle = selectedId ? 'Detalhes' : 'Explorar';

  return (
    <div className={`mappage sheet--${sheet} ${selectedId ? 'has-selection' : ''}`}>
      <aside className="panel" aria-label={panelTitle}>
        <div className="panel__grip">
          <button className="panel__grip-btn" onClick={() => setSheet(sheet === 'open' ? 'peek' : 'open')} aria-label={sheet === 'open' ? 'Recolher painel' : 'Expandir painel'}>
            <span className="grip" />
            {sheet === 'open' ? <IconChevronDown width={18} /> : <IconChevronUp width={18} />}
          </button>
          <button className="icon-btn panel__close" onClick={() => (selectedId ? selectEntity(null) : setSheet('closed'))} aria-label="Fechar painel"><IconClose /></button>
        </div>
        {selectedId ? (
          <EntityPanel
            profile={profile}
            error={profileError}
            year={year}
            categories={categories}
            onBack={() => selectEntity(null)}
            onYear={(y) => { setPlaying(false); setYear(y); }}
            onFocus={(lat, lng) => { setFlyTo({ lat, lng, nonce: Date.now() }); setSheet('peek'); }}
            onSelectEntity={(id) => selectEntity(id, { goYear: true })}
            onExpand={() => setSheet('open')}
          />
        ) : explore}
      </aside>

      <section className="maparea" aria-label="Mapa e linha do tempo">
        <MapView
          points={visiblePoints}
          categories={categories}
          cluster={cluster}
          moves={moves}
          trajectory={trajectory}
          trajectoryColor={selColor}
          streets={showStreets ? streets : null}
          year={year}
          selectedEntityId={selectedId}
          baseLayer={baseLayer}
          historicalLayer={histLayer}
          historicalOpacity={histOpacity}
          flyTo={flyTo}
          onSelect={onSelectPoint}
          onTrajectoryClick={(y) => { setPlaying(false); setYear(y); }}
        />

        <div className="mapbar">
          <button className="fab fab--filters" onClick={() => { if (selectedId) selectEntity(null); setSheet('open'); }}>
            <IconFilter /> <span>Filtros e busca</span>
            {offCats.size > 0 && <span className="badge">{categories.length - offCats.size}/{categories.length}</span>}
          </button>
        </div>

        <div className="layers">
          <button className="fab fab--icon" aria-expanded={layersOpen} aria-controls="layers-menu" onClick={() => setLayersOpen((o) => !o)} title="Camadas do mapa">
            <IconLayers /><span className="sr-only">Camadas do mapa</span>
          </button>
          {layersOpen && (
            <div id="layers-menu" className="layers__menu" role="dialog" aria-label="Camadas do mapa">
              <h3>Mapa de fundo</h3>
              {BASE_LAYERS.map((b) => (
                <label key={b.id} className="radio"><input type="radio" name="base" checked={baseLayer === b.id} onChange={() => update({ base: b.id === BASE_LAYERS[0].id ? null : b.id })} /> {b.label}</label>
              ))}
              <h3>Mapas históricos</h3>
              {HISTORICAL_LAYERS.length === 0 ? (
                <p className="hint">Nenhum mapa histórico cadastrado ainda. Quando as imagens estiverem georreferenciadas, elas aparecerão aqui.</p>
              ) : (
                <>
                  <label className="radio"><input type="radio" name="hist" checked={!histLayer} onChange={() => setHistLayer(null)} /> Nenhum</label>
                  {HISTORICAL_LAYERS.map((h) => (
                    <label key={h.id} className="radio"><input type="radio" name="hist" checked={histLayer === h.id} onChange={() => setHistLayer(h.id)} /> {h.label}{h.year ? ` (${h.year})` : ''}</label>
                  ))}
                  {histLayer && (
                    <label className="range-label">Transparência
                      <input type="range" min={0.1} max={1} step={0.05} value={histOpacity} onChange={(e) => setHistOpacity(Number(e.target.value))} />
                    </label>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        <Timeline
          years={years}
          counts={data.meta.yearCounts}
          value={year}
          onChange={setYear}
          playing={playing}
          onPlayingChange={setPlaying}
          speed={speed}
          onSpeedChange={setSpeed}
          summary={`${plural(yearTotal, 'registro', 'registros')} · ${plural(visibleEntities, 'no mapa', 'no mapa')}`}
        />
      </section>
    </div>
  );
}
