// Mapa principal (Leaflet controlado de forma imperativa dentro do React).
import { useEffect, useRef } from 'react';
import * as L from 'leaflet';
import { MarkerClusterGroup } from 'leaflet.markercluster';
import { BASE_LAYERS, HISTORICAL_LAYERS, RIO_CENTER, RIO_ZOOM } from '../config';
import type { Category, MapPoint, Street } from '../lib/types';

export interface Move {
  entityId: number;
  from: [number, number];
  to: [number, number];
  color: string;
}

export interface TrajectoryStop {
  lat: number;
  lng: number;
  label: string;
  current: boolean;
  year: number;
}

export interface FlyTarget {
  lat: number;
  lng: number;
  zoom?: number;
  nonce: number;
}

interface Props {
  points: MapPoint[];
  categories: Category[];
  cluster: boolean;
  moves: Move[];
  trajectory: TrajectoryStop[] | null;
  trajectoryColor?: string;
  streets: Street[] | null;
  year: number;
  selectedEntityId: number | null;
  baseLayer: string;
  historicalLayer: string | null;
  historicalOpacity: number;
  flyTo: FlyTarget | null;
  onSelect: (p: MapPoint) => void;
  onTrajectoryClick?: (year: number) => void;
  /** entidade destacada (ex.: cartão com o mouse em cima na lista) */
  hoverEntityId?: number | null;
  /** traçado do lugar selecionado na busca */
  placeGeom?: [number, number][] | null;
  onBoundsChange?: (b: L.LatLngBounds) => void;
  onReady?: (m: L.Map) => void;
  /** clique num agrupamento: lista das entidades que estão nele */
  onClusterClick?: (c: { entityIds: number[]; bounds: L.LatLngBounds; count: number }) => void;
  /** agrupamento aberto (destacado no mapa) */
  clusterHighlight?: L.LatLngBounds | null;
}

function streetLabel(s: Street, year: number) {
  const hit = s.names.find((n) => year >= n.from && year <= n.to);
  if (hit) return hit.label;
  if (!s.names.length) return s.name;
  const near = [...s.names].sort((a, b) => Math.min(Math.abs(a.from - year), Math.abs(a.to - year)) - Math.min(Math.abs(b.from - year), Math.abs(b.to - year)))[0];
  return near.label;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

const isActivate = (e: KeyboardEvent) => {
  if (e.key !== 'Enter' && e.key !== ' ') return false;
  e.preventDefault();
  return true;
};

/**
 * No toque, a área invisível de um pin pode cobrir o vizinho: vale o pin
 * visível cujo centro está mais perto do dedo.
 */
function nearestMarker(hit: L.Marker, all: L.Marker[], ev: MouseEvent) {
  if (!ev?.clientX || !matchMedia('(pointer: coarse)').matches) return hit;
  let best = hit;
  let min = Infinity;
  for (const mk of all) {
    const el = mk.getElement();
    if (!el?.isConnected) continue;
    const r = el.getBoundingClientRect();
    const d = Math.hypot(r.left + r.width / 2 - ev.clientX, r.top + r.height / 2 - ev.clientY);
    if (d < min) { min = d; best = mk; }
  }
  return best;
}

export default function MapView(props: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layers = useRef<{
    base?: L.TileLayer;
    hist?: L.Layer & { setOpacity?: (o: number) => void };
    markers?: L.Layer;
    place?: L.Layer;
    clusterHl?: L.Layer;
    moves?: L.LayerGroup;
    traj?: L.LayerGroup;
    streets?: L.LayerGroup;
  }>({});
  const cb = useRef(props);
  cb.current = props;
  const markerEls = useRef<Map<number, L.Marker[]>>(new Map());

  // criação do mapa
  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { center: RIO_CENTER, zoom: RIO_ZOOM, zoomControl: false, minZoom: 10, maxZoom: 20, attributionControl: true });
    L.control.scale({ position: 'bottomright', imperial: false }).addTo(m);
    m.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
    const updateZoomClass = () => {
      const z = m.getZoom();
      el.current?.classList.toggle('map--labels', z >= 16);
      el.current?.classList.toggle('map--far', z <= 13);
    };
    m.on('zoomend', updateZoomClass);
    updateZoomClass();
    m.on('moveend', () => cb.current.onBoundsChange?.(m.getBounds()));
    map.current = m;
    cb.current.onReady?.(m);
    setTimeout(() => { if (map.current === m) cb.current.onBoundsChange?.(m.getBounds()); }, 0);
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      m.stop(); // interrompe animações em curso antes de destruir o mapa
      m.remove();
      map.current = null;
      layers.current = {};
    };
  }, []);

  // camada base
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const cfg = BASE_LAYERS.find((b) => b.id === props.baseLayer) || BASE_LAYERS[0];
    layers.current.base?.remove();
    layers.current.base = L.tileLayer(cfg.url, {
      attribution: cfg.attribution, maxZoom: cfg.maxZoom ?? 19, maxNativeZoom: Math.min(cfg.maxZoom ?? 19, 19),
      subdomains: cfg.subdomains ?? 'abc', className: cfg.className, detectRetina: false,
    }).addTo(m);
    layers.current.base.bringToBack();
  }, [props.baseLayer]);

  // mapa histórico sobreposto (quando houver)
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    layers.current.hist?.remove();
    layers.current.hist = undefined;
    const h = HISTORICAL_LAYERS.find((x) => x.id === props.historicalLayer);
    if (!h) return;
    if (h.tiles) layers.current.hist = L.tileLayer(h.tiles, { attribution: h.attribution, opacity: props.historicalOpacity, bounds: h.bounds, minNativeZoom: h.minZoom, maxNativeZoom: h.maxZoom, maxZoom: 20 });
    else if (h.image && h.bounds) layers.current.hist = L.imageOverlay(h.image, h.bounds, { attribution: h.attribution, opacity: props.historicalOpacity });
    layers.current.hist?.addTo(m);
  }, [props.historicalLayer]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    layers.current.hist?.setOpacity?.(props.historicalOpacity);
  }, [props.historicalOpacity]);

  // marcadores
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (layers.current.markers) m.removeLayer(layers.current.markers);
    const cats = props.categories;
    const group: L.LayerGroup | MarkerClusterGroup = props.cluster
      ? new MarkerClusterGroup({
        maxClusterRadius: (z: number) => (z >= 17 ? 22 : z >= 15 ? 38 : 55),
        showCoverageOnHover: false,
        // o clique abre a lista no painel (tratado abaixo), sem zoom automático
        zoomToBoundsOnClick: false,
        spiderfyOnMaxZoom: false,
        spiderLegPolylineOptions: { weight: 2.5, color: '#141414', opacity: 0.55 },
        disableClusteringAtZoom: 19,
        chunkedLoading: true,
        clusterLabel: (c: { getChildCount: () => number }) => `${c.getChildCount()} registros neste local`,
        iconCreateFunction: (c: { getAllChildMarkers: () => L.Marker[] }) => {
          const children = c.getAllChildMarkers();
          const counts = new Map<number, number>();
          let sel = false;
          for (const mk of children) {
            const o = mk.options as L.MarkerOptions & { catIdx: number; entityId: number };
            counts.set(o.catIdx, (counts.get(o.catIdx) || 0) + 1);
            if (o.entityId === cb.current.selectedEntityId) sel = true;
          }
          const total = children.length;
          let acc = 0;
          const stops = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([ci, n]) => {
            const a0 = (acc / total) * 360;
            acc += n;
            return `${cats[ci]?.color || '#888'} ${a0}deg ${(acc / total) * 360}deg`;
          });
          const size = total < 10 ? 30 : total < 50 ? 36 : total < 200 ? 44 : 52;
          return L.divIcon({
            html: `<div class="cluster${sel ? ' cluster--sel' : ''}" style="--pie: conic-gradient(${stops.join(',')})" title="Ver os ${total} registros deste grupo"><span>${total}</span></div>`,
            className: 'cluster-wrap',
            iconSize: [size, size],
          });
        },
      })
      : L.layerGroup();
    const sel = props.selectedEntityId;
    const markers: L.Marker[] = [];
    const points = new Map<L.Marker, MapPoint>();
    markerEls.current = new Map();
    for (const p of props.points) {
      const color = cats[p.cat]?.color || '#888';
      const isSel = p.entityId === sel;
      const cls = `pin pin--${p.precision}${p.secondary ? ' pin--secondary' : ''}${isSel ? ' pin--sel' : ''}${sel && !isSel ? ' pin--dim' : ''}`;
      const size = isSel ? 22 : p.secondary ? 10 : 14;
      const mk = L.marker([p.lat, p.lng], {
        icon: L.divIcon({ className: cls, html: `<span style="--c:${color}"></span>`, iconSize: [size, size] }),
        keyboard: true,
        title: p.name,
        alt: p.name,
        riseOnHover: true,
        zIndexOffset: isSel ? 1000 : 0,
        // dados extras usados pelo agrupamento
        ...({ catIdx: p.cat, entityId: p.entityId } as object),
      });
      mk.bindTooltip(`<strong>${escapeHtml(p.name)}</strong><br><span>${escapeHtml(cats[p.cat]?.short || '')}</span>`, { direction: 'top', offset: [0, -8], opacity: 0.95 });
      mk.on('click', (e) => cb.current.onSelect(points.get(nearestMarker(mk, markers, e.originalEvent)) ?? p));
      mk.on('keydown', (e) => { if (isActivate(e.originalEvent)) cb.current.onSelect(p); });
      points.set(mk, p);
      markers.push(mk);
      if (!markerEls.current.has(p.entityId)) markerEls.current.set(p.entityId, []);
      markerEls.current.get(p.entityId)!.push(mk);
    }
    if (group instanceof MarkerClusterGroup) {
      group.addLayers(markers);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const openCluster = (e: { layer: any }) => {
        const c = e.layer;
        const children: L.Marker[] = c.getAllChildMarkers();
        const ids = [...new Set(children.map((mk) => (mk.options as { entityId: number }).entityId))];
        cb.current.onClusterClick?.({ entityIds: ids, bounds: c.getBounds(), count: children.length });
        // registros no mesmo endereço (não se separam com zoom): abre em leque
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        if ((group as any)._neverSplits?.(c) || m.getZoom() >= 18) c.spiderfy();
      };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (group as any).on('clusterclick', openCluster);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (group as any).on('clusterkeydown', (e: { layer: any; originalEvent: KeyboardEvent }) => { if (isActivate(e.originalEvent)) openCluster(e); });
    }
    else markers.forEach((mk) => group.addLayer(mk));
    m.addLayer(group as unknown as L.Layer);
    layers.current.markers = group as unknown as L.Layer;
  }, [props.points, props.categories, props.cluster, props.selectedEntityId]);

  // destaque ao passar o mouse sobre um cartão da lista
  useEffect(() => {
    const id = props.hoverEntityId;
    if (!id) return;
    const mks = markerEls.current.get(id) || [];
    mks.forEach((mk) => mk.getElement()?.classList.add('pin--hover'));
    return () => mks.forEach((mk) => mk.getElement()?.classList.remove('pin--hover'));
  }, [props.hoverEntityId, props.points]);

  // agrupamento aberto: círculo laranja ao redor (tamanho em pixels, sempre visível)
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const b = props.clusterHighlight;
    const draw = () => {
      if (layers.current.clusterHl) m.removeLayer(layers.current.clusterHl);
      layers.current.clusterHl = undefined;
      if (!b) return;
      const z = m.getZoom();
      const diag = m.project(b.getSouthWest(), z).distanceTo(m.project(b.getNorthEast(), z));
      const layer = L.circleMarker(b.getCenter(), {
        radius: Math.max(34, diag / 2 + 22), color: '#ff6b3d', weight: 3, dashArray: '6 6',
        fillColor: '#ff6b3d', fillOpacity: 0.12, interactive: false, className: 'cluster-hl',
      });
      layer.addTo(m);
      layer.bringToBack();
      layers.current.clusterHl = layer;
    };
    draw();
    m.on('zoomend', draw);
    return () => { m.off('zoomend', draw); };
  }, [props.clusterHighlight]);

  // lugar escolhido na busca
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (layers.current.place) m.removeLayer(layers.current.place);
    layers.current.place = undefined;
    const g = props.placeGeom;
    if (!g || !g.length) return;
    const layer = g.length === 1
      ? L.circleMarker(g[0], { radius: 26, color: '#ff6b3d', weight: 3, fillColor: '#ff6b3d', fillOpacity: 0.12, interactive: false })
      : L.polyline(g, { color: '#ff6b3d', weight: 10, opacity: 0.45, lineCap: 'round', interactive: false });
    layer.addTo(m);
    layers.current.place = layer;
  }, [props.placeGeom]);

  // mudanças de endereço (seta do endereço anterior para o atual)
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    layers.current.moves?.remove();
    const g = L.layerGroup();
    for (const mv of props.moves) {
      L.polyline([mv.from, mv.to], { color: mv.color, weight: 1.6, opacity: 0.55, dashArray: '3 5', interactive: false, className: 'move-line' }).addTo(g);
      L.circleMarker(mv.from, { radius: 2.5, color: mv.color, weight: 1.2, opacity: 0.7, fillColor: '#fff', fillOpacity: 1, interactive: false }).addTo(g);
      // ponta de seta orientada
      const p1 = m.project(mv.from);
      const p2 = m.project(mv.to);
      const ang = (Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180) / Math.PI;
      L.marker(mv.to, {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({ className: 'move-head', html: `<span style="--c:${mv.color};transform:rotate(${ang}deg)"></span>`, iconSize: [14, 14] }),
      }).addTo(g);
    }
    g.addTo(m);
    layers.current.moves = g;
  }, [props.moves]);

  // trajetória da entidade selecionada
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    layers.current.traj?.remove();
    layers.current.traj = undefined;
    const t = props.trajectory;
    if (!t || !t.length) return;
    const g = L.layerGroup();
    const color = props.trajectoryColor || '#1f3a4a';
    if (t.length > 1) {
      L.polyline(t.map((s) => [s.lat, s.lng] as [number, number]), { color: '#fff', weight: 7, opacity: 0.9, interactive: false }).addTo(g);
      L.polyline(t.map((s) => [s.lat, s.lng] as [number, number]), { color, weight: 3.5, opacity: 0.95, interactive: false, dashArray: '1 7', lineCap: 'round' }).addTo(g);
    }
    t.forEach((s, i) => {
      const mk = L.marker([s.lat, s.lng], {
        zIndexOffset: s.current ? 2000 : 1500,
        icon: L.divIcon({ className: `stop${s.current ? ' stop--current' : ''}`, html: `<span style="--c:${color}">${i + 1}</span>`, iconSize: [24, 24] }),
        title: s.label,
      });
      mk.bindTooltip(escapeHtml(s.label), { direction: 'right', offset: [10, 0] });
      mk.on('click', () => cb.current.onTrajectoryClick?.(s.year));
      mk.on('keydown', (e) => { if (isActivate(e.originalEvent)) cb.current.onTrajectoryClick?.(s.year); });
      mk.addTo(g);
    });
    g.addTo(m);
    layers.current.traj = g;
  }, [props.trajectory, props.trajectoryColor]);

  // ruas históricas (traçado provisório)
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    layers.current.streets?.remove();
    layers.current.streets = undefined;
    if (!props.streets) return;
    const g = L.layerGroup();
    for (const s of props.streets) {
      if (!s.geom.length) continue;
      const label = streetLabel(s, props.year);
      const tip = `${escapeHtml(label)}${s.current && s.current !== label ? `<small>hoje: ${escapeHtml(s.current)}</small>` : ''}`;
      if (s.geom.length === 1) {
        L.circleMarker(s.geom[0], { radius: 9, color: '#7a5c3a', weight: 1.5, dashArray: '2 3', fillOpacity: 0.06, interactive: true })
          .bindTooltip(tip, { permanent: true, direction: 'center', className: 'street-label street-label--place' })
          .addTo(g);
      } else {
        L.polyline(s.geom, { color: '#7a5c3a', weight: 6, opacity: 0.28, lineCap: 'round', className: `street street--${s.certainty}` })
          .bindTooltip(tip, { permanent: true, direction: 'center', className: 'street-label' })
          .addTo(g);
      }
    }
    g.addTo(m);
    (g as L.LayerGroup).eachLayer((l) => (l as L.Path).bringToBack?.());
    layers.current.streets = g;
  }, [props.streets, props.year]);

  // deslocar a visão
  useEffect(() => {
    const m = map.current;
    const f = props.flyTo;
    if (!m || !f) return;
    const z = f.zoom ?? Math.max(m.getZoom(), 16);
    // no celular o painel inferior cobre parte do mapa: desloca o alvo para cima
    const narrow = m.getSize().x < 900;
    const offset = narrow ? Math.min(170, m.getSize().y * 0.25) : 0;
    const target = m.unproject(m.project([f.lat, f.lng], z).add([0, offset]), z);
    m.flyTo(target, z, { duration: 0.6 });
  }, [props.flyTo]);

  return <div ref={el} className="map" role="region" aria-label="Mapa do Rio de Janeiro" />;
}
