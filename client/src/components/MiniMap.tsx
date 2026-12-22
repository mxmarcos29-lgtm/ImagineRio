// Mapa pequeno com a trajetória de uma entidade (página de perfil).
import { useEffect, useRef } from 'react';
import * as L from 'leaflet';
import { BASE_LAYERS, RIO_CENTER } from '../config';
import type { Period } from '../lib/types';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export default function MiniMap({ periods, color = '#1f3a4a', active, onSelect }: { periods: Period[]; color?: string; active?: number | null; onSelect?: (i: number) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const group = useRef<L.LayerGroup | null>(null);
  const onSel = useRef(onSelect);
  onSel.current = onSelect;

  useEffect(() => {
    if (!el.current) return;
    const base = BASE_LAYERS[0];
    const m = L.map(el.current, { center: RIO_CENTER, zoom: 15, scrollWheelZoom: false, zoomControl: true });
    L.tileLayer(base.url, { attribution: base.attribution, subdomains: base.subdomains, maxZoom: 19 }).addTo(m);
    map.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current);
    return () => { ro.disconnect(); m.stop(); m.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    group.current?.remove();
    const g = L.layerGroup();
    const pts = periods.map((p, i) => ({ p, i })).filter(({ p }) => p.lat != null);
    if (pts.length > 1) {
      L.polyline(pts.map(({ p }) => [p.lat!, p.lng!] as [number, number]), { color: '#fff', weight: 7, opacity: 0.9 }).addTo(g);
      L.polyline(pts.map(({ p }) => [p.lat!, p.lng!] as [number, number]), { color, weight: 3.5, dashArray: '1 7', lineCap: 'round' }).addTo(g);
    }
    for (const { p, i } of pts) {
      const mk = L.marker([p.lat!, p.lng!], {
        icon: L.divIcon({ className: `stop${active === i ? ' stop--current' : ''}`, html: `<span style="--c:${color}">${i + 1}</span>`, iconSize: [24, 24] }),
        zIndexOffset: active === i ? 1000 : 0,
      });
      mk.bindTooltip(`<strong>${p.from === p.to ? p.from : `${p.from}–${p.to}`}</strong><br>${esc(p.addressText)}`, { direction: 'top', offset: [0, -10] });
      mk.on('click', () => onSel.current?.(i));
      mk.addTo(g);
    }
    g.addTo(m);
    group.current = g;
    if (pts.length === 1) m.setView([pts[0].p.lat!, pts[0].p.lng!], 17);
    else if (pts.length > 1) m.fitBounds(L.latLngBounds(pts.map(({ p }) => [p.lat!, p.lng!] as [number, number])), { padding: [36, 36], maxZoom: 17 });
  }, [periods, color, active]);

  return <div ref={el} className="minimap" role="region" aria-label="Mapa da trajetória" />;
}
