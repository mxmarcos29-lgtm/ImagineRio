// Mapa da comparação entre dois anos: quem ficou, mudou, entrou e saiu.
import { useEffect, useRef } from 'react';
import * as L from 'leaflet';
import { BASE_LAYERS, RIO_CENTER } from '../config';
import type { CompareItem } from '../lib/types';

export const COLORS = { ficou: '#73736c', mudou: '#7a3fa0', entrou: '#2a78d6', saiu: '#c2410c' };
export type MapStatus = keyof typeof COLORS;
export const mapStatus = (s: CompareItem['status']): MapStatus | null => (s === 'numero' ? 'ficou' : s in COLORS ? (s as MapStatus) : null);

export default function CompareMap({ items, selected, onSelect }: { items: CompareItem[]; selected: number | null; onSelect: (id: number | null) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const canvas = useRef<L.Canvas | null>(null);
  const onSel = useRef(onSelect);
  onSel.current = onSelect;

  useEffect(() => {
    if (!el.current) return;
    const base = BASE_LAYERS[0];
    const m = L.map(el.current, { center: RIO_CENTER, zoom: 14, scrollWheelZoom: false });
    L.tileLayer(base.url, { attribution: base.attribution, subdomains: base.subdomains, maxZoom: 19 }).addTo(m);
    canvas.current = L.canvas({ padding: 0.4, tolerance: 6 });
    m.on('click', () => onSel.current(null));
    map.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current);
    return () => { ro.disconnect(); m.stop(); m.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const g = L.layerGroup();
    const label = (it: CompareItem) => {
      const d = document.createElement('div');
      const b = document.createElement('strong');
      b.textContent = it.name;
      d.append(b);
      for (const t of new Set([it.addressA, it.addressB])) if (t) d.append(document.createElement('br'), t);
      return d;
    };
    const dot = (it: CompareItem, at: [number, number], st: MapStatus, hollow: boolean) => {
      const dim = selected != null && selected !== it.id;
      const on = selected === it.id;
      L.circleMarker(at, {
        renderer: canvas.current!, radius: on ? 8 : st === 'ficou' ? 4 : 5, weight: hollow ? 2.5 : 1.5, color: hollow ? COLORS[st] : '#fff',
        fillColor: hollow ? '#fff' : COLORS[st], fillOpacity: dim ? 0.15 : 1, opacity: dim ? 0.15 : 1, bubblingMouseEvents: false,
      }).bindTooltip(() => label(it), { direction: 'top', offset: [0, -6] }).on('click', () => onSel.current(it.id)).addTo(g);
    };
    const order: MapStatus[] = ['ficou', 'saiu', 'entrou', 'mudou'];
    const sorted = [...items].sort((x, y) => order.indexOf(mapStatus(x.status)!) - order.indexOf(mapStatus(y.status)!));
    for (const it of sorted) {
      const st = mapStatus(it.status);
      if (!st) continue;
      if (st === 'mudou' && it.a && it.b) {
        const dim = selected != null && selected !== it.id;
        L.polyline([it.a, it.b], { renderer: canvas.current!, color: COLORS.mudou, weight: selected === it.id ? 3.5 : 1.5, opacity: dim ? 0.06 : selected === it.id ? 1 : 0.35, interactive: false }).addTo(g);
        dot(it, it.a, st, true);
      }
      const at = st === 'saiu' ? it.a : it.b ?? it.a;
      if (at) dot(it, at, st, st === 'saiu');
    }
    g.addTo(m);
    const sel = items.find((i) => i.id === selected);
    const pts = sel ? ([sel.a, sel.b].filter(Boolean) as [number, number][]) : [];
    if (pts.length) m.fitBounds(L.latLngBounds(pts), { padding: [70, 70], maxZoom: 16 });
    return () => { g.remove(); };
  }, [items, selected]);

  return <div ref={el} className="cmpmap" role="region" aria-label="Mapa da comparação. A lista abaixo tem as mesmas informações." />;
}
