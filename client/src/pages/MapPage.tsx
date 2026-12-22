import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type * as L from 'leaflet';
import MapView, { type FlyTarget, type Move, type TrajectoryStop } from '../components/MapView';
import Timeline from '../components/Timeline';
import EntityPanel from '../components/EntityPanel';
import PlacePanel from '../components/PlacePanel';
import FiltersPanel, { type ToggleState } from '../components/FiltersPanel';
import ResultsList, { type ResultItem, type SortKey } from '../components/ResultsList';
import SearchBar from '../components/SearchBar';
import Spinner from '../components/Spinner';
import Logo from '../components/Logo';
import { IconArrowLeft, IconChevronDown, IconChevronUp, IconCrosshair, IconExpand, IconEye, IconEyeOff, IconFilter, IconHeart, IconLayers, IconMinus, IconMove, IconPlus, IconSwap } from '../components/Icons';
import { ResultCard } from '../components/ResultsList';
import { BASE_LAYERS, HISTORICAL_LAYERS, RIO_CENTER, RIO_ZOOM } from '../config';
import { useMapData } from '../lib/useMapData';
import { getPlace, getProfile, getStreets, searchAll } from '../lib/api';
import { fold, plural, yearSpan } from '../lib/format';
import { useAuth } from '../lib/auth';
import type { Kind, MapPoint, PlaceDetail, Profile, Street } from '../lib/types';

type Sheet = 'peek' | 'half' | 'full';

const catSlug = (k: string) => fold(k).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const isNarrow = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 899px)').matches;

export default function MapPage() {
  const { data, error } = useMapData();
  const { user, favorites } = useAuth();
  const [params, setParams] = useSearchParams();

  // ---------------- estado sincronizado com a URL (links compartilháveis)
  const years = data?.meta.years ?? [];
  const yearParam = Number(params.get('ano'));
  const year = years.includes(yearParam) ? yearParam : years.find((y) => y === 1860) ?? years[0] ?? 1860;
  const offCats = useMemo(() => new Set((params.get('ocultar') || '').split(',').filter(Boolean)), [params]);
  const selectedId = params.get('e') ? Number(params.get('e')) : null;
  const placeId = params.get('lugar');
  const kind = (params.get('tipo') || '') as Kind | '';
  // modo foco: só a pessoa selecionada e sua trajetória
  const focus = !!selectedId && params.get('foco') === '1';
  const q = params.get('q') || '';
  const narrow = isNarrow();
  const toggles: ToggleState = {
    moves: params.get('mudancas') ? params.get('mudancas') === '1' : !narrow,
    onlyMovers: params.get('so-mudancas') === '1',
    onlyProfession: params.get('so-atividade') === '1',
    onlyFavorites: params.get('favoritos') === '1',
    cluster: params.get('agrupar') !== '0',
    streets: params.get('ruas') === '1',
  };
  const areaOnly = params.get('area') !== '0';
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
  const [sheet, setSheet] = useState<Sheet>('peek');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const histLayer = HISTORICAL_LAYERS.find((h) => h.id === params.get('antigo'))?.id ?? null;
  const [histOpacity, setHistOpacity] = useState(0.85);
  const [streets, setStreets] = useState<Street[] | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [place, setPlace] = useState<PlaceDetail | null>(null);
  const [flyTo, setFlyTo] = useState<FlyTarget | null>(null);
  const [bounds, setBounds] = useState<L.LatLngBounds | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [sort, setSort] = useState<SortKey>('relevancia');
  const [qIds, setQIds] = useState<Set<number> | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [clusterSel, setClusterSel] = useState<{ entityIds: number[]; bounds: L.LatLngBounds; count: number } | null>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    if (toggles.streets && !streets) getStreets().then(setStreets).catch(() => undefined);
  }, [toggles.streets, streets]);

  // busca livre: ids das entidades que combinam com o texto
  useEffect(() => {
    if (!q) { setQIds(null); return; }
    let alive = true;
    searchAll(q, 300).then((r) => alive && setQIds(new Set(r.entities.map((e) => e.id)))).catch(() => undefined);
    return () => { alive = false; };
  }, [q]);

  useEffect(() => {
    setProfile(null);
    setProfileError(null);
    if (!selectedId) return;
    let alive = true;
    getProfile(selectedId).then((p) => {
      if (!alive) return;
      // perfil mesclado: segue para o que ficou no lugar dele
      if (p.entity.id !== selectedId) update({ e: String(p.entity.id) });
      else setProfile(p);
    }).catch((e) => alive && setProfileError(e.message));
    return () => { alive = false; };
  }, [selectedId, update]);

  useEffect(() => {
    setPlace(null);
    if (!placeId) return;
    let alive = true;
    getPlace(placeId).then((p) => {
      if (!alive) return;
      setPlace(p);
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [placeId]);

  useEffect(() => {
    if (selectedId || placeId) setSheet((s) => (s === 'peek' ? 'half' : s));
  }, [selectedId, placeId]);

  // ---------------- dados derivados
  const categories = data?.meta.categories ?? [];
  const catOn = useMemo(() => categories.map((c) => !offCats.has(catSlug(c.key))), [categories, offCats]);
  const yearPoints = useMemo(() => data?.byYear.get(year) ?? [], [data, year]);

  const changesThisYear = useMemo(() => {
    const s = new Set<number>();
    if (!data) return s;
    for (const e of data.raw.entities) if (e[4] && e[4].some((c) => c[0] === year)) s.add(e[0]);
    return s;
  }, [data, year]);

  const catPoints = useMemo(() => yearPoints.filter((p) =>
    catOn[p.cat]
    && (!kind || p.kind === kind)
    && (!qIds || qIds.has(p.entityId))
    && (!toggles.onlyFavorites || favorites.has(`entity:${p.entityId}`))),
  [yearPoints, catOn, kind, qIds, toggles.onlyFavorites, favorites]);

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
    if (!data) return [];
    const out: Move[] = [];
    const seen = new Set<number>();
    for (const p of catPoints) {
      if (p.secondary || p.doubtful || seen.has(p.entityId)) continue;
      seen.add(p.entityId);
      const ys = data.entityYears.get(p.entityId);
      if (!ys) continue;
      const at = data.primary.get(p.entityId)!;
      const prev = ys.filter((y) => y < year).reverse().map((y) => at.get(y)!).find((x) => !x.doubtful);
      if (!prev || year - prev.year > 5) continue;
      // em 1875 as casas parecem ter sido renumeradas: outro número na mesma rua não é mudança
      if (prev.year < 1875 && year >= 1875 && prev.streetIdx >= 0 && prev.streetIdx === p.streetIdx) continue;
      if (Math.hypot(prev.lat - p.lat, (prev.lng - p.lng) * 0.92) < 0.0003) continue;
      out.push({ entityId: p.entityId, from: [prev.lat, prev.lng], to: [p.lat, p.lng], color: categories[p.cat]?.color || '#555' });
    }
    return out;
  }, [data, catPoints, year, categories]);
  const movers = useMemo(() => new Set(allMoves.map((m) => m.entityId)), [allMoves]);

  const visiblePoints = useMemo(() => (focus
    ? yearPoints.filter((p) => p.entityId === selectedId)
    : catPoints.filter((p) =>
      (!toggles.onlyMovers || movers.has(p.entityId) || p.entityId === selectedId)
      && (!toggles.onlyProfession || changesThisYear.has(p.entityId) || p.entityId === selectedId))),
  [focus, yearPoints, catPoints, toggles.onlyMovers, toggles.onlyProfession, movers, changesThisYear, selectedId]);
  const moves = focus ? [] : toggles.moves || toggles.onlyMovers ? allMoves.filter((m) => !toggles.onlyProfession || changesThisYear.has(m.entityId)) : [];

  // um pin por pessoa e lugar, mesmo que o verbete esteja em várias listas
  const pins = useMemo(() => {
    const seen = new Set<string>();
    return visiblePoints.filter((p) => {
      const k = `${p.entityId}:${p.lat}:${p.lng}`;
      return !seen.has(k) && seen.add(k);
    });
  }, [visiblePoints]);

  // agrupamento aberto deixa de valer quando o ano ou os filtros mudam
  const ocultarStr = params.get('ocultar') || '';
  useEffect(() => { setClusterSel(null); }, [year, ocultarStr, kind, q, toggles.onlyMovers, toggles.onlyProfession, toggles.onlyFavorites]);

  // itens da lista (uma linha por entidade)
  const allItems: ResultItem[] = useMemo(() => {
    if (!data) return [];
    const by = new Map<number, ResultItem>();
    for (const p of visiblePoints) {
      const ex = by.get(p.entityId);
      if (ex) {
        if (!ex.cats.includes(p.cat)) ex.cats.push(p.cat);
        if (ex.street == null && p.streetIdx >= 0) ex.street = data.raw.streets[p.streetIdx]?.[1] ?? null;
        continue;
      }
      const ys = data.entityYears.get(p.entityId) ?? [];
      by.set(p.entityId, {
        entityId: p.entityId, name: p.name, kind: p.kind, cat: p.cat, cats: [p.cat], lat: p.lat, lng: p.lng,
        street: p.streetIdx >= 0 ? data.raw.streets[p.streetIdx]?.[1] ?? null : null,
        moved: movers.has(p.entityId), profession: changesThisYear.has(p.entityId),
        firstYear: ys[0] ?? null, lastYear: ys[ys.length - 1] ?? null,
      });
    }
    return [...by.values()];
  }, [data, visiblePoints, movers, changesThisYear]);

  const items = useMemo(() => {
    let list = allItems;
    if (areaOnly && bounds) {
      const b = bounds.pad(-0.02);
      list = list.filter((it) => b.contains([it.lat, it.lng]));
    }
    const coll = new Intl.Collator('pt-BR', { sensitivity: 'base' });
    const bare = (n: string) => n.replace(/^(dr\.?|m\.?\s?me|mme\.?|d\.)\s+/i, '');
    const span = (it: ResultItem) => (data?.entityYears.get(it.entityId)?.length ?? 0);
    const sorted = [...list];
    if (sort === 'nome') sorted.sort((a, b) => coll.compare(bare(a.name), bare(b.name)));
    else if (sort === 'mudancas') sorted.sort((a, b) => Number(b.moved) + Number(b.profession) - (Number(a.moved) + Number(a.profession)) || span(b) - span(a));
    else sorted.sort((a, b) => span(b) - span(a) || coll.compare(a.name, b.name));
    return sorted;
  }, [allItems, areaOnly, bounds, sort, data]);

  const placeItems = useMemo(() => {
    if (!place || !data) return [];
    const idx = data.raw.streets.findIndex((s) => s[0] === place.place.id);
    const ids = new Set(yearPoints.filter((p) => p.streetIdx === idx).map((p) => p.entityId));
    return allItems.filter((it) => ids.has(it.entityId)).concat(
      // entidades filtradas fora pelos filtros também aparecem no painel do lugar
      [...ids].filter((id) => !allItems.some((it) => it.entityId === id)).map((id) => {
        const p = yearPoints.find((x) => x.entityId === id)!;
        return { entityId: id, name: p.name, kind: p.kind, cat: p.cat, cats: [p.cat], lat: p.lat, lng: p.lng, street: place.place.name, moved: movers.has(id), profession: changesThisYear.has(id), firstYear: null, lastYear: null };
      }),
    );
  }, [place, data, yearPoints, allItems, movers, changesThisYear]);

  const clusterItems = useMemo(() => {
    if (!clusterSel) return [];
    const ids = new Set(clusterSel.entityIds);
    const span = (it: ResultItem) => (data?.entityYears.get(it.entityId)?.length ?? 0);
    return allItems.filter((it) => ids.has(it.entityId)).sort((a, b) => span(b) - span(a));
  }, [clusterSel, allItems, data]);

  const trajectory: TrajectoryStop[] | null = useMemo(() => {
    if (!profile) return null;
    return profile.periods.filter((p) => p.lat != null && p.lng != null).map((p) => ({
      lat: p.lat!, lng: p.lng!, year: p.from, label: `${yearSpan(p.from, p.to)} · ${p.addressText}`, current: year >= p.from && year <= p.to,
    }));
  }, [profile, year]);

  // ---------------- ações
  const selectEntity = useCallback((id: number | null, opts: { goYear?: boolean; fly?: boolean } = {}) => {
    const changes: Record<string, string | null> = { e: id ? String(id) : null };
    if (id && data) {
      const ys = data.entityYears.get(id) ?? [];
      let target = year;
      if (opts.goYear && ys.length && !ys.includes(year)) {
        target = ys.reduce((a, b) => (Math.abs(b - year) < Math.abs(a - year) ? b : a), ys[0]);
        changes.ano = String(target);
      }
      const pt = data.primary.get(id)?.get(target);
      if (pt && (opts.fly || opts.goYear)) setFlyTo({ lat: pt.lat, lng: pt.lng, nonce: Date.now() });
    }
    update(changes, false);
    if (id) setSheet('half');
  }, [data, year, update]);

  const selectPlace = useCallback((id: string | null, center?: [number, number] | null) => {
    update({ lugar: id, e: null }, false);
    if (center) setFlyTo({ lat: center[0], lng: center[1], zoom: 17, nonce: Date.now() });
  }, [update]);

  useEffect(() => {
    // centraliza no lugar quando o traçado chega
    if (place && place.place.geom.length && mapRef.current) {
      const g = place.place.geom;
      if (g.length === 1) setFlyTo({ lat: g[0][0], lng: g[0][1], zoom: 17, nonce: Date.now() });
      else mapRef.current.fitBounds(g, { padding: [60, 60], maxZoom: 17 });
    }
  }, [place]);

  // ao ligar o modo foco, enquadra a trajetória inteira
  useEffect(() => {
    if (!focus || !profile || !mapRef.current) return;
    const pts = profile.periods.filter((p) => p.lat != null).map((p) => [p.lat!, p.lng!] as [number, number]);
    if (pts.length === 1) setFlyTo({ lat: pts[0][0], lng: pts[0][1], zoom: 17, nonce: Date.now() });
    else if (pts.length > 1) mapRef.current.fitBounds(pts, fitPadding());
  }, [focus, profile]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggleFocus = () => {
    // no celular, recolhe a gaveta para a trajetória ficar visível
    if (!focus && isNarrow()) setSheet('peek');
    update({ foco: focus ? null : '1' });
  };

  /** margens para enquadrar algo sem ficar atrás da busca, da linha do tempo ou da gaveta */
  function fitPadding(): L.FitBoundsOptions {
    const h = mapRef.current?.getSize().y ?? 600;
    return isNarrow()
      ? { paddingTopLeft: [40, 150], paddingBottomRight: [40, Math.min(h * 0.45, 260)], maxZoom: 17 }
      : { paddingTopLeft: [60, 140], paddingBottomRight: [60, 150], maxZoom: 17 };
  }

  const onSelectPoint = useCallback((p: MapPoint) => {
    setPlaying(false);
    update({ e: String(p.entityId), lugar: null }, false);
    setSheet('half');
    if (isNarrow()) setFlyTo({ lat: p.lat, lng: p.lng, nonce: Date.now() });
  }, [update]);

  const toggleCat = (i: number) => {
    const s = new Set(offCats);
    const k = catSlug(categories[i].key);
    if (s.has(k)) s.delete(k); else s.add(k);
    update({ ocultar: [...s].join(',') || null });
  };
  const setGroup = (group: string | null, on: boolean) => {
    const s = new Set(offCats);
    categories.forEach((c) => {
      if (group && c.group !== group) return;
      if (on) s.delete(catSlug(c.key)); else s.add(catSlug(c.key));
    });
    update({ ocultar: [...s].join(',') || null });
  };
  /** Mostra só um grupo (chips do topo); clicar de novo volta a mostrar tudo. */
  const onlyGroup = (group: string) => {
    const only = categories.every((c, i) => (c.group === group) === catOn[i]);
    if (only) update({ ocultar: null });
    else update({ ocultar: categories.filter((c) => c.group !== group).map((c) => catSlug(c.key)).join(',') });
  };
  const onlyCategory = (key: string) => update({ ocultar: categories.filter((c) => c.key !== key).map((c) => catSlug(c.key)).join(',') });
  const setToggle = (k: keyof ToggleState, v: boolean) => {
    const map: Record<keyof ToggleState, [string, string | null, string | null]> = {
      moves: ['mudancas', '1', '0'], onlyMovers: ['so-mudancas', '1', null], onlyProfession: ['so-atividade', '1', null],
      onlyFavorites: ['favoritos', '1', null], cluster: ['agrupar', null, '0'], streets: ['ruas', '1', null],
    };
    const [param, onV, offV] = map[k];
    update({ [param]: v ? onV : offV });
  };

  // teclado: setas mudam o ano, Esc fecha a seleção
  const keyRef = useRef({ year, years, selectedId, placeId });
  keyRef.current = { year, years, selectedId, placeId };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
      const { year: y, years: ys } = keyRef.current;
      if (e.key === 'ArrowRight') { const n = ys.find((v) => v > y); if (n) setYear(n); }
      else if (e.key === 'ArrowLeft') { const n = [...ys].reverse().find((v) => v < y); if (n) setYear(n); }
      else if (e.key === 'Escape' && (keyRef.current.selectedId || keyRef.current.placeId)) update({ e: null, lugar: null }, false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setYear, update]);

  if (error) return <div className="page page--narrow"><h1>Não foi possível carregar o mapa</h1><p>{error}</p></div>;
  if (!data) return <Spinner label="Carregando o Almanak…" />;

  const yearTotal = data.meta.yearCounts[year] ?? 0;
  const catLabel = (k: string) => categories.find((c) => c.key === k)?.short || k;
  const groupActive = (g: string) => categories.some((c) => c.group === g) && categories.every((c, i) => (c.group === g) === catOn[i]);
  const filterCount = offCats.size + (kind ? 1 : 0) + (toggles.onlyMovers ? 1 : 0) + (toggles.onlyProfession ? 1 : 0) + (toggles.onlyFavorites ? 1 : 0);

  const filters = (
    <FiltersPanel
      categories={categories} groups={data.meta.groups} catOn={catOn} counts={countsByCat} year={year} kind={kind}
      toggles={toggles} movesCount={allMoves.length} professionCount={changesThisYear.size} loggedIn={!!user}
      baseLayer={baseLayer} histLayer={histLayer} histOpacity={histOpacity}
      onToggleCat={toggleCat} onGroup={setGroup} onKind={(k) => update({ tipo: k || null })} onToggle={setToggle}
      onBase={(id) => update({ base: id === BASE_LAYERS[0].id ? null : id })} onHist={(id) => update({ antigo: id })} onHistOpacity={setHistOpacity}
      onClose={() => setFiltersOpen(false)}
    />
  );

  let side;
  if (selectedId) {
    side = (
      <EntityPanel
        profile={profile} error={profileError} year={year} categories={categories}
        onBack={() => update({ e: null, foco: null }, false)}
        backLabel={clusterSel ? 'Voltar ao grupo' : 'Voltar aos resultados'}
        focus={focus} onToggleFocus={toggleFocus}
        onYear={(y) => { setPlaying(false); setYear(y); }}
        onFocus={(lat, lng) => setFlyTo({ lat, lng, nonce: Date.now() })}
        onSelectEntity={(id) => selectEntity(id, { goYear: true })}
        onSelectPlace={(sid) => selectPlace(sid)}
      />
    );
  } else if (placeId) {
    side = (
      <PlacePanel place={place} year={year} items={placeItems} categories={categories} onBack={() => update({ lugar: null }, false)}
        onSelect={(it) => selectEntity(it.entityId, { fly: true })} onHover={setHover} />
    );
  } else if (clusterSel) {
    side = (
      <div className="side__body">
        <button className="link-btn" onClick={() => setClusterSel(null)}><IconArrowLeft width={16} /> Voltar aos resultados</button>
        <div className="grouphead">
          <span className="grouphead__icon" aria-hidden="true">{clusterSel.count}</span>
          <div>
            <h2>{clusterItems.length === 1 ? '1 pessoa ou estabelecimento' : `${clusterItems.length} pessoas e estabelecimentos`} neste grupo</h2>
            <p className="muted small">{clusterSel.count} registros próximos em {year}, marcados em laranja no mapa.</p>
          </div>
        </div>
        <div className="btn-row mb">
          <button className="pill pill--dark pill--sm" onClick={() => { if (isNarrow()) setSheet('peek'); mapRef.current?.fitBounds(clusterSel.bounds.pad(0.3), { ...fitPadding(), maxZoom: 19 }); }}><IconPlus width={14} /> Aproximar neste grupo</button>
        </div>
        <div className="results__grid results__grid--compact">
          {clusterItems.map((it) => <ResultCard key={it.entityId} it={it} categories={categories} onSelect={(x) => selectEntity(x.entityId, { fly: true })} onHover={setHover} />)}
        </div>
      </div>
    );
  } else {
    side = (
      <div className="side__body">
        {visiblePoints.some((p) => p.doubtful) && <p className="notice notice--warn">Na planilha, os endereços dos barbeiros de {year} estão fora de ordem e não correspondem aos nomes. Os pontos deles aqui não são confiáveis.</p>}
        <ResultsList
          items={items} total={allItems.length} year={year} categories={categories} sort={sort} onSort={setSort}
          onSelect={(it) => selectEntity(it.entityId, { fly: true })} onHover={setHover}
          filterLabel={q || null} onClearFilter={() => update({ q: null })} areaOnly={areaOnly}
        />
      </div>
    );
  }

  const chips = [
    ...data.meta.groups.map((g) => ({ key: g.key, label: g.label, on: groupActive(g.key), act: () => onlyGroup(g.key), icon: null as React.ReactNode })),
    ...HISTORICAL_LAYERS.map((h) => ({ key: `h${h.id}`, label: `Mapa de ${h.year}`, on: histLayer === h.id, act: () => update({ antigo: histLayer === h.id ? null : h.id }), icon: <IconLayers width={14} /> })),
    { key: 'mov', label: 'Mudaram de endereço', on: toggles.onlyMovers, act: () => setToggle('onlyMovers', !toggles.onlyMovers), icon: <IconMove width={14} /> },
    { key: 'prof', label: 'Mudaram de ofício', on: toggles.onlyProfession, act: () => setToggle('onlyProfession', !toggles.onlyProfession), icon: <IconSwap width={14} /> },
    ...(user ? [{ key: 'fav', label: 'Favoritos', on: toggles.onlyFavorites, act: () => setToggle('onlyFavorites', !toggles.onlyFavorites), icon: <IconHeart width={14} /> }] : []),
  ];

  return (
    <div className={`mapshell sheet--${sheet} ${filtersOpen ? 'filters-open' : ''} ${expanded ? 'is-expanded' : ''} ${selectedId || placeId ? 'has-selection' : ''}`}>
      <h1 className="sr-only">Mapa do Almanak em {year}</h1>
      <aside className="mapshell__filters" aria-label="Filtros">{filters}</aside>
      {filtersOpen && <div className="scrim" onClick={() => setFiltersOpen(false)} />}

      <section className="mapcard" aria-label="Mapa e linha do tempo">
        <MapView
          points={pins} categories={categories} cluster={toggles.cluster} moves={moves}
          trajectory={trajectory} trajectoryColor={profile?.categories[0]?.color}
          streets={toggles.streets ? streets : null} year={year} selectedEntityId={selectedId}
          baseLayer={baseLayer} historicalLayer={histLayer} historicalOpacity={histOpacity} flyTo={flyTo}
          onSelect={onSelectPoint} onTrajectoryClick={(y) => { setPlaying(false); setYear(y); }}
          hoverEntityId={hover} placeGeom={place?.place.geom ?? null}
          clusterHighlight={focus ? null : clusterSel?.bounds ?? null}
          onClusterClick={(c) => { setPlaying(false); setClusterSel(c); update({ e: null, lugar: null, foco: null }, false); setSheet('half'); }}
          onBoundsChange={setBounds} onReady={(m) => { mapRef.current = m; }}
        />

        <div className="maptop">
          <SearchBar
            initial={q}
            placeholder={narrow ? 'Buscar pessoa, rua ou ano' : undefined}
            categoryLabel={catLabel}
            leading={<Link to="/" className="searchbar__home" aria-label="Início"><Logo size={26} /></Link>}
            trailing={
              <button className="searchbar__filters" onClick={() => setFiltersOpen(true)} aria-label="Abrir filtros">
                <IconFilter width={18} />{filterCount > 0 && <span className="dotbadge">{filterCount}</span>}
              </button>
            }
            onPickEntity={(e) => selectEntity(e.id, { goYear: true })}
            onPickStreet={(s) => selectPlace(s.id, s.center)}
            onPickCategory={onlyCategory}
            onPickYear={(y) => setYear(years.reduce((a, b) => (Math.abs(b - y) < Math.abs(a - y) ? b : a), years[0]))}
            onSubmitText={(t) => update({ q: t, e: null, lugar: null })}
            onClear={() => q && update({ q: null })}
          />
          <div className="chiprow" role="toolbar" aria-label="Filtros rápidos">
            {chips.map((c) => (
              <button key={c.key} className={`qchip ${c.on ? 'is-on' : ''}`} aria-pressed={c.on} onClick={c.act}>{c.icon}{c.label}</button>
            ))}
          </div>
        </div>

        <div className="mapctl mapctl--tr">
          <button className="ctl" onClick={() => setExpanded((x) => !x)} title={expanded ? 'Recolher mapa' : 'Expandir mapa'} aria-pressed={expanded}><IconExpand width={18} /></button>
        </div>
        <div className="mapctl mapctl--bl">
          <div className="ctl-stack">
            <button className="ctl" onClick={() => mapRef.current?.zoomIn()} aria-label="Aproximar"><IconPlus width={18} /></button>
            <button className="ctl" onClick={() => mapRef.current?.zoomOut()} aria-label="Afastar"><IconMinus width={18} /></button>
          </div>
          <button className="ctl" onClick={() => setFlyTo({ lat: RIO_CENTER[0], lng: RIO_CENTER[1], zoom: RIO_ZOOM, nonce: Date.now() })} aria-label="Centralizar no Centro do Rio"><IconCrosshair width={18} /></button>
        </div>
        {selectedId && (
          <button className={`focuspill ${focus ? 'is-on' : ''}`} aria-pressed={focus} onClick={toggleFocus}>
            {focus ? <IconEye width={16} /> : <IconEyeOff width={16} />}
            {focus ? 'Mostrar todos os pontos' : 'Mostrar só esta pessoa'}
          </button>
        )}
        <label className={`areapill ${selectedId ? 'is-hidden' : ''}`}>
          <input type="checkbox" checked={areaOnly} onChange={(e) => update({ area: e.target.checked ? null : '0' })} />
          <span className="areapill__box" aria-hidden="true" />
          Listar só o que está visível no mapa
        </label>

        <Timeline
          years={years} counts={data.meta.yearCounts} value={year} onChange={setYear}
          playing={playing} onPlayingChange={setPlaying} speed={speed} onSpeedChange={setSpeed}
          summary={`${plural(yearTotal, 'registro', 'registros')} · ${plural(new Set(visiblePoints.map((p) => p.entityId)).size, 'no mapa', 'no mapa')}`}
        />
      </section>

      <aside className="side" aria-label="Resultados">
        <div className="side__grip">
          <button className="side__grip-btn" onClick={() => setSheet(sheet === 'full' ? 'half' : sheet === 'half' ? 'full' : 'half')} aria-label={sheet === 'full' ? 'Recolher' : 'Expandir'}>
            <span className="grip" />
          </button>
          <span className="side__peek">
            {selectedId ? (profile?.entity.name ?? 'Carregando…') : placeId ? (place?.place.name ?? 'Carregando…') : clusterSel ? `${clusterItems.length} neste grupo` : `${items.length.toLocaleString('pt-BR')} resultados em ${year}`}
          </span>
          <button className="side__toggle" onClick={() => setSheet(sheet === 'peek' ? 'half' : 'peek')} aria-label={sheet === 'peek' ? 'Mostrar lista' : 'Mostrar mapa'}>
            {sheet === 'peek' ? <IconChevronUp width={18} /> : <IconChevronDown width={18} />}
          </button>
        </div>
        {side}
      </aside>
    </div>
  );
}
