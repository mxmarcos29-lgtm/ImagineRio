// Geocodificação provisória: associa cada endereço a um logradouro do
// dicionário histórico (gazetteer) e estima a posição pelo número da casa,
// interpolando ao longo do traçado aproximado da rua.

import { parseAddress, streetKey } from './address.js';
import { hashString, levenshtein } from './text.js';

const COS_LAT = Math.cos((-22.9 * Math.PI) / 180);

/** Lugares representados por um único ponto, qualquer que seja a rua citada. */
export const AREA_IDS = new Set(['niteroi', 'sao-domingos-niteroi']);

// Ruas homônimas: o lugar citado no endereço decide qual é. Sem indicação, vale
// a primeira (a mais citada), marcada como incerta.
const HOMONYMS = [
  { cajueiros: 'rua-do-principe-cajueiros', catete: 'rua-do-principe-catete' },
  { cajueiros: 'rua-da-princesa-cajueiros', catete: 'rua-da-princesa-catete' },
];

/** Ajusta o logradouro encontrado conforme o lugar citado no endereço. */
function resolveRegion(part, m, gaz, sameEntityRegion) {
  if (part.region === 'niteroi') {
    const id = /domingos/.test(part.key) ? 'sao-domingos-niteroi' : 'niteroi';
    return gaz.streets.has(id) ? { streetId: id, match: 'exato' } : m;
  }
  const h = m && HOMONYMS.find((x) => x.cajueiros === m.streetId);
  // "Rua do Senador Pompeu" e "...dos Cajueiros" já dizem qual é
  if (!h || !/^(rua )?prins(ipe|esa)$/.test(part.key)) return m;
  const region = (h[part.region] && part.region) || sameEntityRegion();
  if (region === 'niteroi') return gaz.streets.has('niteroi') ? { streetId: 'niteroi', match: 'exato' } : m;
  if (!region) return { ...m, match: 'ambiguo' };
  return gaz.streets.has(h[region]) ? { streetId: h[region], match: 'exato' } : m;
}

export function loadGazetteer(db) {
  const streets = new Map();
  for (const s of db.prepare('SELECT * FROM streets').all()) {
    let geom = [];
    try { geom = JSON.parse(s.geom); } catch { /* ignora */ }
    streets.set(s.id, { ...s, geom });
  }
  const aliases = new Map();
  const blocked = new Set();
  for (const a of db.prepare('SELECT key, street_id FROM street_aliases').all()) {
    if (streets.has(a.street_id)) aliases.set(a.key, a.street_id);
    else if (a.street_id === '__nenhum__') blocked.add(a.key);
  }
  return { streets, aliases, blocked, aliasKeys: [...aliases.keys()] };
}

/** Encontra o logradouro correspondente a uma chave normalizada. */
export function matchStreet(key, gaz) {
  if (!key) return null;
  const exact = gaz.aliases.get(key);
  if (exact) return { streetId: exact, match: 'exato' };
  if (gaz.blocked?.has(key)) return null; // grafia marcada pelos administradores como "não associar"
  // Sem o tipo ("rua"), ex.: "Cattete" -> "rua catete"
  const parts = key.split(' ');
  const rest = parts.slice(1).join(' ');
  for (const t of ['rua', 'largo', 'praca', 'travessa']) {
    if (parts.length && gaz.aliases.has(`${t} ${key}`)) return { streetId: gaz.aliases.get(`${t} ${key}`), match: 'aproximado' };
  }
  // Erros de digitação: distância de edição pequena com o mesmo tipo
  let best = null;
  for (const ak of gaz.aliasKeys) {
    const ap = ak.split(' ');
    if (ap[0] !== parts[0]) continue;
    const arest = ap.slice(1).join(' ');
    const max = arest.length >= 10 ? 2 : arest.length >= 5 ? 1 : 0;
    if (!max) continue;
    const d = levenshtein(rest, arest, max);
    if (d <= max && (!best || d < best.d)) best = { d, streetId: gaz.aliases.get(ak), key: ak };
    else if (best && d === best.d && gaz.aliases.get(ak) !== best.streetId) best.ambiguous = true;
  }
  if (best && !best.ambiguous) return { streetId: best.streetId, match: 'aproximado', via: best.key };
  return null;
}

function project(p) {
  return [p[1] * COS_LAT, p[0]];
}

function pointAlong(geom, t) {
  if (geom.length === 1) return { lat: geom[0][0], lng: geom[0][1], dir: [1, 0] };
  const pts = geom.map(project);
  const seg = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    seg.push(d);
    total += d;
  }
  let target = Math.max(0, Math.min(1, t)) * total;
  for (let i = 0; i < seg.length; i++) {
    if (target <= seg[i] || i === seg.length - 1) {
      const f = seg[i] ? target / seg[i] : 0;
      const a = geom[i];
      const b = geom[i + 1];
      const dx = (pts[i + 1][0] - pts[i][0]) / (seg[i] || 1);
      const dy = (pts[i + 1][1] - pts[i][1]) / (seg[i] || 1);
      return { lat: a[0] + (b[0] - a[0]) * f, lng: a[1] + (b[1] - a[1]) * f, dir: [dx, dy] };
    }
    target -= seg[i];
  }
  return { lat: geom[0][0], lng: geom[0][1], dir: [1, 0] };
}

/**
 * Posição estimada no logradouro.
 * - número conhecido em rua com traçado: interpolação entre o menor e o
 *   maior número já registrado; lado par/ímpar deslocado alguns metros.
 * - sem número: ponto ao longo da rua (determinístico pelo "salt").
 * - praças/largos/bairros (um ponto): pequeno círculo ao redor.
 */
export function placeOnStreet(street, number, salt, range) {
  const geom = street.geom || [];
  if (!geom.length) return null;
  const h = hashString(String(salt));
  if (geom.length === 1) {
    const ang = ((number ?? h) * 137.5 * Math.PI) / 180;
    const r = 0.00008 + ((h % 1000) / 1000) * 0.00018;
    return {
      lat: geom[0][0] + Math.sin(ang) * r,
      lng: geom[0][1] + (Math.cos(ang) * r) / COS_LAT,
      precision: street.certainty === 'baixa' ? 'aproximada' : 'local',
    };
  }
  let t;
  let precision;
  if (number != null && range && range.max > range.min) {
    t = 0.03 + 0.94 * ((number - range.min) / (range.max - range.min));
    precision = 'numero';
  } else {
    t = 0.2 + ((h % 1000) / 1000) * 0.6;
    precision = 'rua';
  }
  const p = pointAlong(geom, t);
  // lado da rua: ímpares de um lado, pares do outro (~7 m)
  const side = number != null ? (number % 2 ? 1 : -1) : (h % 2 ? 1 : -1);
  const off = 0.00007 * side;
  const nx = -p.dir[1];
  const ny = p.dir[0];
  const jitter = ((h >> 8) % 100) / 100 * 0.00003;
  return {
    lat: p.lat + ny * off + jitter,
    lng: p.lng + (nx * off) / COS_LAT,
    precision: street.certainty === 'baixa' && precision === 'numero' ? 'aproximada' : precision,
  };
}

/**
 * Refaz a tabela de localizações de todos os registros (ou de alguns).
 */
export function rebuildLocations(db, recordIds = null) {
  const gaz = loadGazetteer(db);
  const records = recordIds
    ? recordIds.map((id) => db.prepare('SELECT id, address, entity_id FROM records WHERE id = ?').get(id)).filter(Boolean)
    : db.prepare('SELECT id, address, entity_id FROM records').all();

  // 1ª passada: interpretar e casar logradouros
  const parsed = [];
  const siblings = db.prepare('SELECT address FROM records WHERE entity_id = ? AND id != ?');
  // a mesma pessoa, na mesma rua, em outro ano pode ter o bairro anotado
  const regionOf = (r, p) => {
    if (!r.entity_id) return null;
    const votes = new Map();
    for (const s of siblings.all(r.entity_id, r.id)) {
      for (const q of parseAddress(s.address)) {
        if (q.region && q.key === p.key) votes.set(q.region, (votes.get(q.region) || 0) + (q.number === p.number ? 10 : 1));
      }
    }
    return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  };
  for (const r of records) {
    const parts = parseAddress(r.address);
    parts.forEach((p, idx) => {
      const m = resolveRegion(p, matchStreet(p.key, gaz), gaz, () => regionOf(r, p));
      parsed.push({ record: r, idx, part: p, m });
    });
  }

  // Faixa de numeração por logradouro (considera todos os registros)
  const ranges = new Map();
  if (!recordIds) {
    for (const x of parsed) {
      if (!x.m || x.part.number == null) continue;
      const rg = ranges.get(x.m.streetId) || { min: Infinity, max: -Infinity, n: [] };
      rg.n.push(x.part.number);
      ranges.set(x.m.streetId, rg);
    }
    for (const [id, rg] of ranges) {
      // ignora números isolados muito altos (prováveis erros) usando percentis
      rg.n.sort((a, b) => a - b);
      rg.min = rg.n[Math.floor(rg.n.length * 0.01)];
      rg.max = rg.n[Math.min(rg.n.length - 1, Math.floor(rg.n.length * 0.99))];
      delete rg.n;
      ranges.set(id, rg);
    }
    db.prepare("INSERT INTO meta(key, value) VALUES('street_ranges', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(JSON.stringify(Object.fromEntries(ranges)));
  } else {
    const row = db.prepare("SELECT value FROM meta WHERE key = 'street_ranges'").get();
    if (row) for (const [k, v] of Object.entries(JSON.parse(row.value))) ranges.set(k, v);
  }

  const del = db.prepare('DELETE FROM locations WHERE record_id = ?');
  const ins = db.prepare(`INSERT INTO locations(record_id, idx, text, street_text, street_key, street_id, number, suffix, role, complement, lat, lng, precision, match)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  db.exec('BEGIN');
  try {
    if (recordIds) for (const id of recordIds) del.run(id);
    else db.exec('DELETE FROM locations');
    for (const x of parsed) {
      const { part: p, m, record: r } = x;
      let pos = null;
      if (m) {
        const st = gaz.streets.get(m.streetId);
        const rng = ranges.get(m.streetId);
        const n = p.number != null && rng ? Math.max(rng.min, Math.min(rng.max, p.number)) : p.number;
        pos = placeOnStreet(st, n, `${r.entity_id}:${m.streetId}:${p.number}`, rng);
      }
      ins.run(r.id, x.idx, p.text, p.street, p.key, m?.streetId ?? null, p.number, p.suffix || '', p.role, p.complement || '',
        pos?.lat ?? null, pos?.lng ?? null, pos && m.match === 'ambiguo' ? 'aproximada' : pos?.precision ?? null, m?.match ?? null);
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return parsed.length;
}

export { streetKey };
