import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as L from 'leaflet';
import { api } from '../lib/api';
import Spinner from '../components/Spinner';
import { BASE_LAYERS, RIO_CENTER } from '../config';
import { fold } from '../lib/format';
import { useAdmin } from './AdminApp';

interface StreetRow {
  id: string; name: string; current_name: string; certainty: string; geom: [number, number][]; notes: string; uses: number;
  aliases: { key: string; label: string; source: string }[];
}
interface Unmatched { key: string; n: number; ents: number; first: number; last: number; texts: string[]; example: string }

/** Mapa para desenhar/editar o traçado de um logradouro. */
function GeomEditor({ geom, onChange, others }: { geom: [number, number][]; onChange: (g: [number, number][]) => void; others: StreetRow[] }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const ctx = useRef<L.LayerGroup | null>(null);
  const g = useRef(geom);
  g.current = geom;
  const cb = useRef(onChange);
  cb.current = onChange;

  useEffect(() => {
    if (!el.current) return;
    const m = L.map(el.current, { center: RIO_CENTER, zoom: 15 });
    L.tileLayer(BASE_LAYERS[0].url, { attribution: BASE_LAYERS[0].attribution, subdomains: 'abcd', maxZoom: 20 }).addTo(m);
    m.on('click', (e: L.LeafletMouseEvent) => cb.current([...g.current, [Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6))]]));
    map.current = m;
    return () => { m.remove(); map.current = null; };
  }, []);

  // outros logradouros em cinza, como referência
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    ctx.current?.remove();
    const c = L.layerGroup();
    for (const s of others) {
      if (s.geom.length > 1) L.polyline(s.geom, { color: '#999', weight: 3, opacity: 0.5, interactive: false }).bindTooltip(s.name, { sticky: true }).addTo(c);
      else if (s.geom.length === 1) L.circleMarker(s.geom[0], { radius: 4, color: '#999', weight: 1, interactive: false }).addTo(c);
    }
    c.addTo(m);
    ctx.current = c;
  }, [others]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    layer.current?.remove();
    const lg = L.layerGroup();
    if (geom.length > 1) L.polyline(geom, { color: '#b5452f', weight: 5, opacity: 0.85 }).addTo(lg);
    geom.forEach((pt, i) => {
      const mk = L.marker(pt, { draggable: true, icon: L.divIcon({ className: 'vertex', html: `<span>${i + 1}</span>`, iconSize: [22, 22] }) });
      mk.on('dragend', () => {
        const ll = mk.getLatLng();
        const ng = [...g.current];
        ng[i] = [Number(ll.lat.toFixed(6)), Number(ll.lng.toFixed(6))];
        cb.current(ng);
      });
      mk.on('contextmenu', () => cb.current(g.current.filter((_, j) => j !== i)));
      mk.addTo(lg);
    });
    lg.addTo(m);
    layer.current = lg;
  }, [geom]);

  const fitted = useRef<string>('');
  useEffect(() => {
    const m = map.current;
    const sig = JSON.stringify(geom[0] || null);
    if (!m || !geom.length || fitted.current === sig) return;
    fitted.current = sig;
    if (geom.length === 1) m.setView(geom[0], 17);
    else m.fitBounds(L.latLngBounds(geom), { padding: [40, 40], maxZoom: 17 });
  }, [geom]);

  return <div ref={el} className="geom-map" />;
}

function StreetForm({ initial, onDone, all, aliasKeys = [] }: { initial: Partial<StreetRow>; onDone: () => void; all: StreetRow[]; aliasKeys?: string[] }) {
  const { toast, changed } = useAdmin();
  const [f, setF] = useState({ name: initial.name || '', current_name: initial.current_name || '', certainty: initial.certainty || 'baixa', notes: initial.notes || '' });
  const [geom, setGeom] = useState<[number, number][]>(initial.geom || []);
  const [alias, setAlias] = useState('');
  const [busy, setBusy] = useState(false);
  const isNew = !initial.id;
  const others = useMemo(() => all.filter((s) => s.id !== initial.id), [all, initial.id]);

  const save = async () => {
    setBusy(true);
    try {
      if (isNew) await api('/admin/streets', { method: 'POST', json: { name: f.name, currentName: f.current_name, certainty: f.certainty, notes: f.notes, geom, aliasKeys } });
      else await api(`/admin/streets/${initial.id}`, { method: 'PATCH', json: { name: f.name, currentName: f.current_name, certainty: f.certainty, notes: f.notes, geom } });
      toast('Logradouro salvo. As posições no mapa foram recalculadas.');
      changed();
      onDone();
    } catch (e) { toast((e as Error).message, 'error'); } finally { setBusy(false); }
  };

  return (
    <div className="card street-form">
      <h2>{isNew ? 'Novo logradouro' : f.name}</h2>
      <div className="form">
        <div className="form__row">
          <label className="grow">Nome na época<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label className="grow">Nome atual / observação<input value={f.current_name} onChange={(e) => setF({ ...f, current_name: e.target.value })} /></label>
          <label>Certeza<select value={f.certainty} onChange={(e) => setF({ ...f, certainty: e.target.value })}><option value="alta">alta</option><option value="media">média</option><option value="baixa">baixa</option></select></label>
        </div>
        <label>Notas<input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Fonte do traçado, dúvidas…" /></label>
      </div>
      <p className="muted small">
        <strong>Traçado:</strong> clique no mapa para adicionar pontos em ordem (do número mais baixo ao mais alto). Arraste para ajustar,
        clique com o botão direito (ou toque longo) em um ponto para removê-lo. Um único ponto = praça, largo ou bairro.
      </p>
      <GeomEditor geom={geom} onChange={setGeom} others={others} />
      <div className="btn-row">
        <button className="btn btn--small" onClick={() => setGeom(geom.slice(0, -1))} disabled={!geom.length}>Desfazer último ponto</button>
        <button className="btn btn--small" onClick={() => setGeom([...geom].reverse())} disabled={geom.length < 2}>Inverter sentido da numeração</button>
        <button className="btn btn--small" onClick={() => setGeom([])} disabled={!geom.length}>Limpar</button>
      </div>
      {!isNew && (
        <>
          <h3>Grafias associadas</h3>
          <ul className="aliases">
            {initial.aliases?.map((a) => (
              <li key={a.key}><span>{a.label}</span> <code>{a.key}</code>
                <button className="link-btn" onClick={async () => { await api(`/admin/streets/${initial.id}/aliases/${encodeURIComponent(a.key)}`, { method: 'DELETE' }); changed(); onDone(); }}>remover</button>
              </li>
            ))}
          </ul>
          <div className="sugg__form">
            <input className="grow" placeholder="Nova grafia (ex.: Rua do Cattete)" value={alias} onChange={(e) => setAlias(e.target.value)} />
            <button className="btn btn--small" disabled={!alias.trim()} onClick={async () => { await api(`/admin/streets/${initial.id}/aliases`, { method: 'POST', json: { label: alias } }); setAlias(''); toast('Grafia associada.'); changed(); onDone(); }}>Associar</button>
          </div>
        </>
      )}
      <div className="btn-row">
        <button className="btn" onClick={onDone}>Cancelar</button>
        <button className="btn btn--primary" disabled={busy || !f.name.trim()} onClick={save}>{busy ? 'Salvando…' : 'Salvar logradouro'}</button>
      </div>
    </div>
  );
}

export default function Streets() {
  const { toast, changed } = useAdmin();
  const [tab, setTab] = useState<'sem' | 'dic'>('sem');
  const [streets, setStreets] = useState<StreetRow[] | null>(null);
  const [unmatched, setUnmatched] = useState<Unmatched[] | null>(null);
  const [editing, setEditing] = useState<{ street: Partial<StreetRow>; aliasKeys?: string[] } | null>(null);
  const [q, setQ] = useState('');
  const [assign, setAssign] = useState<Record<string, string>>({});

  const load = useCallback(() => {
    api<StreetRow[]>('/admin/streets').then(setStreets);
    api<Unmatched[]>('/admin/streets/unmatched').then(setUnmatched);
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!streets || !unmatched) return <Spinner />;
  if (editing) return <StreetForm initial={editing.street} aliasKeys={editing.aliasKeys} all={streets} onDone={() => { setEditing(null); load(); }} />;

  const fq = fold(q);
  const total = unmatched.reduce((a, u) => a + u.n, 0);

  return (
    <div>
      <h1>Logradouros</h1>
      <div className="seg" role="tablist">
        <button role="tab" aria-selected={tab === 'sem'} className={`seg__btn ${tab === 'sem' ? 'is-active' : ''}`} onClick={() => setTab('sem')}>Sem localização <span className="badge badge--soft">{unmatched.length}</span></button>
        <button role="tab" aria-selected={tab === 'dic'} className={`seg__btn ${tab === 'dic' ? 'is-active' : ''}`} onClick={() => setTab('dic')}>Dicionário de ruas <span className="badge badge--soft">{streets.length}</span></button>
      </div>
      <div className="toolbar">
        <input type="search" placeholder="Filtrar…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filtrar" />
        {tab === 'dic' && <button className="btn btn--primary btn--small" onClick={() => setEditing({ street: {} })}>Novo logradouro</button>}
      </div>

      {tab === 'sem' ? (
        <>
          <p className="muted">{total.toLocaleString('pt-BR')} trechos de endereço citam {unmatched.length} nomes que ainda não estão no dicionário. Associe cada nome a uma rua existente ou cadastre uma nova rua; o mapa é atualizado em seguida.</p>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Grafia</th><th>Ocorrências</th><th>Anos</th><th>Exemplo</th><th>Ação</th></tr></thead>
              <tbody>
                {unmatched.filter((u) => !fq || fold(u.texts.join(' ')).includes(fq)).slice(0, 200).map((u) => (
                  <tr key={u.key}>
                    <td data-label="Grafia"><strong>{u.texts[0]}</strong>{u.texts.length > 1 && <div className="muted small">{u.texts.slice(1).join(' · ')}</div>}</td>
                    <td data-label="Ocorrências">{u.n} <span className="muted small">({u.ents} perfis)</span></td>
                    <td data-label="Anos">{u.first === u.last ? u.first : `${u.first}–${u.last}`}</td>
                    <td data-label="Exemplo" className="small">{u.example}</td>
                    <td data-label="Ação">
                      <div className="assign">
                        <select value={assign[u.key] || ''} onChange={(e) => setAssign({ ...assign, [u.key]: e.target.value })} aria-label="Associar a">
                          <option value="">Associar a…</option>
                          {streets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                        <button className="btn btn--small" disabled={!assign[u.key]} onClick={async () => {
                          await api(`/admin/streets/${assign[u.key]}/aliases`, { method: 'POST', json: { keys: [u.key], label: u.texts[0] } });
                          toast('Grafia associada; mapa atualizado.');
                          changed();
                          load();
                        }}>OK</button>
                        <button className="link-btn" onClick={() => setEditing({ street: { name: u.texts[0] }, aliasKeys: [u.key] })}>ou criar nova</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="table-wrap">
          <table className="table table--click">
            <thead><tr><th>Nome na época</th><th>Hoje</th><th>Certeza</th><th>Usos</th><th>Grafias</th></tr></thead>
            <tbody>
              {streets.filter((s) => !fq || fold(`${s.name} ${s.current_name} ${s.aliases.map((a) => a.label).join(' ')}`).includes(fq)).map((s) => (
                <tr key={s.id} onClick={() => setEditing({ street: s })} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setEditing({ street: s })}>
                  <td data-label="Nome"><strong>{s.name}</strong>{!s.geom.length && <span className="tag tag--warn">sem traçado</span>}</td>
                  <td data-label="Hoje">{s.current_name}</td>
                  <td data-label="Certeza"><span className={`conf conf--${s.certainty}`}>{s.certainty}</span></td>
                  <td data-label="Usos">{s.uses}</td>
                  <td data-label="Grafias" className="small muted">{s.aliases.map((a) => a.label).slice(0, 4).join(' · ')}{s.aliases.length > 4 ? '…' : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
