// Estatísticas, comparação entre dois anos e arquivos públicos.
import { entryKey, openDb } from '../db.js';
import { AREA_IDS } from './geocode.js';
import { CATEGORIES, TRADES, categoryInfo } from './categories.js';
import { getCache, professionTimeline } from './profile.js';
import { streetKey } from './address.js';
import { ADDRESS_ISSUES, PARTIAL_LISTS, RENUMBER_YEAR, issueOf } from './issues.js';

/** Guarda resultados junto do cache geral: qualquer correção na administração os descarta. */
function memo(key, fn) {
  const c = getCache(openDb());
  c.memo ??= new Map();
  if (c.memo.has(key)) return c.memo.get(key);
  const v = fn(c);
  if (c.memo.size >= 60) c.memo.delete(c.memo.keys().next().value);
  c.memo.set(key, v);
  return v;
}

const tradeOf = (cat) => categoryInfo(cat).trade;
export const tradeList = () => Object.entries(TRADES).map(([key, label]) => ({ key, label: label[0].toUpperCase() + label.slice(1), lists: CATEGORIES.filter((c) => c.trade === key).map((c) => c.label) }));

/** Perfis (sem produtos) com o que consta de cada um, ano a ano. */
function people() {
  const c = getCache(openDb());
  if (c.people) return c.people;
  const db = openDb();
  const out = new Map();
  for (const e of db.prepare("SELECT id, slug, name, kind FROM entities WHERE kind != 'produto'").all()) out.set(e.id, { ...e, years: new Map() });
  const recs = new Map();
  for (const r of db.prepare('SELECT id, entity_id, year, category, address, orig_address FROM records WHERE hidden = 0 AND year IS NOT NULL ORDER BY id').all()) {
    const p = out.get(r.entity_id);
    if (!p) continue;
    const rec = { category: r.category, trade: tradeOf(r.category), address: r.address, issue: issueOf(r), places: [] };
    recs.set(r.id, rec);
    if (!p.years.has(r.year)) p.years.set(r.year, []);
    p.years.get(r.year).push(rec);
  }
  for (const l of db.prepare('SELECT record_id, street_id, street_text, number, suffix, lat, lng FROM locations ORDER BY record_id, idx').all()) {
    // em áreas marcadas por um ponto só (Niterói), a rua citada é que distingue
    const street = l.street_id && !AREA_IDS.has(l.street_id) ? l.street_id : `~${streetKey(l.street_text || '')}`;
    recs.get(l.record_id)?.places.push({ street, streetId: l.street_id, number: l.number, suffix: l.suffix || '', lat: l.lat, lng: l.lng });
  }
  return (c.people = [...out.values()].filter((p) => p.years.size));
}

const sameNumber = (a, b) => a.number == null || b.number == null || (a.number === b.number && a.suffix === b.suffix);

/**
 * 'ficou' (mesma rua e número), 'numero' (mesma rua, outro número), 'mudou' (outra rua)
 * ou null quando falta um endereço confiável em um dos anos.
 */
export function movement(ra, rb) {
  const [pa, pb] = [ra, rb].map((rs) => rs.filter((r) => !r.issue).flatMap((r) => r.places));
  if (!pa.length || !pb.length) return null;
  const same = pa.flatMap((x) => pb.filter((y) => x.street === y.street).map((y) => sameNumber(x, y)));
  return same.includes(true) ? 'ficou' : same.length ? 'numero' : 'mudou';
}

/** Lista que reúne mais da metade das linhas do ofício: sem ela, o ano não é comparável. */
function mainLists(cov) {
  const sums = new Map();
  for (const [cat, m] of cov) {
    const t = tradeOf(cat);
    if (!sums.has(t)) sums.set(t, []);
    sums.get(t).push([cat, [...m.values()].reduce((a, b) => a + b, 0)]);
  }
  return new Map([...sums].map(([t, l]) => [t, l.find(([, n]) => n > l.reduce((a, [, x]) => a + x, 0) / 2)?.[0]]));
}

const PERMANENCE = [[1, 1, '1 ano'], [2, 5, '2 a 5 anos'], [6, 10, '6 a 10 anos'], [11, 20, '11 a 20 anos'], [21, 99, '21 anos ou mais']];
const MIN_PAIRS = 20;

export function stats({ trade = null, from, to }) {
  return memo(`stats|${trade}|${from}|${to}`, ({ cov, meta }) => {
    const years = [];
    for (let y = from; y <= to; y++) years.push(y);
    const list = people();
    const main = mainLists(cov);
    const covered = (t, y) => (main.get(t) ? cov.get(main.get(t)).has(y) : [...cov].some(([cat, m]) => tradeOf(cat) === t && m.has(y)));
    const pick = (p, y) => (p.years.get(y) || []).filter((r) => !trade || r.trade === trade);

    // presença por ofício
    const count = new Map();
    for (const p of list) for (const [y, rs] of p.years) for (const t of new Set(rs.map((r) => r.trade))) count.set(`${t}|${y}`, (count.get(`${t}|${y}`) || 0) + 1);
    const trades = tradeList().filter((t) => !trade || t.key === trade).map((t) => ({
      ...t,
      spans: [...cov].filter(([cat]) => tradeOf(cat) === t.key).map(([cat, m]) => ({ label: categoryInfo(cat).label, from: Math.min(...m.keys()), to: Math.max(...m.keys()) })),
      series: years.map((y) => ({ year: y, n: covered(t.key, y) ? count.get(`${t.key}|${y}`) || 0 : null })),
    })).filter((t) => t.series.some((s) => s.n));

    const streets = new Map();
    const perm = PERMANENCE.map(([lo, hi, label]) => ({ lo, hi, label, n: 0 }));
    const move = new Map(years.map((y) => [y, { pairs: 0, moved: 0 }]));
    const kinds = {};
    const changes = new Map();
    let total = 0;
    for (const p of list) {
      const ys = [...p.years.keys()].filter((y) => y >= from && y <= to && pick(p, y).length).sort((a, b) => a - b);
      if (!ys.length) continue;
      total++;
      kinds[p.kind] = (kinds[p.kind] || 0) + 1;
      perm.find((b) => ys.length >= b.lo && ys.length <= b.hi).n++;
      const st = new Set(ys.flatMap((y) => pick(p, y).flatMap((r) => r.places.map((l) => l.streetId))));
      for (const s of st) if (s) streets.set(s, (streets.get(s) || 0) + 1);
      for (const y of ys) {
        if (y === from || !pick(p, y - 1).length) continue;
        const m = movement(pick(p, y - 1), pick(p, y));
        if (!m) continue;
        move.get(y).pairs++;
        if (m === 'mudou') move.get(y).moved++;
      }
      const tl = professionTimeline(new Map([...p.years].map(([y, rs]) => [y, new Set(rs.map((r) => r.category))])), cov);
      for (const c of tl.changes) {
        if (!c.real || c.year < from || c.year > to) continue;
        if (trade && !c.tradesAdded.includes(trade) && !c.tradesRemoved.includes(trade)) continue;
        const k = `${c.tradesRemoved.join('+')}>${c.tradesAdded.join('+')}`;
        if (!changes.has(k)) changes.set(k, { removed: c.tradesRemoved, added: c.tradesAdded, n: 0 });
        changes.get(k).n++;
      }
    }
    const db = openDb();
    const cats = [...cov.keys()].filter((c) => !trade || tradeOf(c) === trade);
    const entries = db.prepare(`SELECT COUNT(DISTINCT ${entryKey()}) n FROM records WHERE hidden = 0 AND year BETWEEN ? AND ? AND category IN (${cats.map(() => '?').join(',') || "''"})`).get(from, to, ...cats).n;
    const st = db.prepare('SELECT id, name, current_name current FROM streets WHERE id = ?');
    const label = (ts) => ts.map((t) => TRADES[t] || t).join(' e ');
    return {
      from, to, trade, years: [meta.years[0], meta.years.at(-1)], options: tradeList(),
      totals: { entries, people: total, kinds, streets: streets.size },
      trades,
      streets: [...streets].filter(([id]) => !AREA_IDS.has(id)).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([id, n]) => ({ ...st.get(id), n })),
      permanence: perm.map(({ label: l, n }) => ({ label: l, n })),
      notes: [...PARTIAL_LISTS, ...ADDRESS_ISSUES].filter((i) => i.year >= from && i.year <= to && (!trade || tradeOf(i.category) === trade)).map((i) => i.text),
      // com poucos pares a porcentagem oscila à toa: fica de fora
      mobility: years.slice(1).map((y) => ({ year: y, ...move.get(y), pct: move.get(y).pairs >= MIN_PAIRS ? (100 * move.get(y).moved) / move.get(y).pairs : null })),
      changes: [...changes.values()].sort((a, b) => b.n - a.n).map((c) => ({
        text: c.removed.length && c.added.length ? `De ${label(c.removed)} para ${label(c.added)}` : c.added.length ? `Passa a atuar também em ${label(c.added)}` : `Deixa de constar em ${label(c.removed)}`, n: c.n,
      })),
    };
  });
}

/**
 * Compara dois anos. "Saiu" e "entrou" só valem quando a lista da pessoa foi
 * transcrita no outro ano; senão não há como saber ("incerto").
 */
export function compareYears({ a, b, trade = null }) {
  return memo(`cmp|${a}|${b}|${trade}`, ({ cov, meta }) => {
    const inTrade = (rs) => rs.filter((r) => !trade || r.trade === trade);
    const seen = (rs, y) => rs.some((r) => cov.get(r.category)?.has(y));
    const spot = (rs) => {
      const l = rs.filter((r) => !r.issue).flatMap((r) => r.places).find((x) => x.lat != null);
      return l ? [Math.round(l.lat * 1e6) / 1e6, Math.round(l.lng * 1e6) / 1e6] : null;
    };
    const items = [];
    for (const p of people()) {
      const [allA, allB] = [p.years.get(a) || [], p.years.get(b) || []];
      const [ra, rb] = [inTrade(allA), inTrade(allB)];
      if (!ra.length && !rb.length) continue;
      let status;
      if (ra.length && rb.length) status = movement(ra, rb) || 'sem-endereco';
      else if (ra.length) status = allB.length ? 'outro-oficio' : seen(ra, b) ? 'saiu' : 'incerto';
      else status = allA.length ? 'outro-oficio' : seen(rb, a) ? 'entrou' : 'incerto';
      const cats = [...new Set([...ra, ...rb].map((r) => r.category))];
      items.push({ id: p.id, slug: p.slug, name: p.name, kind: p.kind, status, cats, a: spot(ra), b: spot(rb), addressA: ra[0]?.address ?? null, addressB: rb[0]?.address ?? null });
    }
    const coll = new Intl.Collator('pt-BR', { sensitivity: 'base' });
    items.sort((x, y) => coll.compare(x.name, y.name));
    const lists = [...cov].filter(([c]) => !trade || tradeOf(c) === trade);
    const only = (y, z) => lists.filter(([, m]) => m.has(y) && !m.has(z)).map(([c]) => categoryInfo(c).label);
    return {
      a, b, trade, years: meta.years, options: tradeList(),
      counts: items.reduce((o, i) => ({ ...o, [i.status]: (o[i.status] || 0) + 1 }), {}),
      totalA: items.filter((i) => i.addressA != null).length, totalB: items.filter((i) => i.addressB != null).length,
      onlyA: only(a, b), onlyB: only(b, a), items,
      notes: [
        ...[...PARTIAL_LISTS, ...ADDRESS_ISSUES].filter((i) => (i.year === a || i.year === b) && (!trade || tradeOf(i.category) === trade)).map((i) => i.text),
        ...(a < RENUMBER_YEAR && b >= RENUMBER_YEAR ? [`Em ${RENUMBER_YEAR} muitos números mudam ao mesmo tempo na mesma rua, sinal de renumeração. “Mesma rua, outro número” pode ser a mesma casa.`] : []),
      ],
    };
  });
}

// ---------------------------------------------------------------- arquivos públicos
const center = (geom) => {
  const g = JSON.parse(geom || '[]');
  return g.length ? g[Math.floor((g.length - 1) / 2)].map((_, i) => g.reduce((s, p) => s + p[i], 0) / g.length) : [null, null];
};
const PRECISION = { numero: 'número', rua: 'rua', local: 'local', aproximada: 'aproximada' };

/** Tabelas para baixar: só o que já é público no site (sem linhas ocultas nem notas internas). */
const FILES = {
  registros: (db) => db.prepare(`SELECT r.id, MIN(r.id) OVER (PARTITION BY ${entryKey('r')}) verbete_id, r.category lista, r.year ano, r.name nome, r.address endereco, r.ad anuncio,
      r.reference referencia, r.orig_name nome_transcrito, r.orig_address endereco_transcrito, r.orig_year ano_transcrito, e.id perfil_id, e.name perfil,
      s.name logradouro, s.current_name logradouro_atual, l.number numero, l.lat latitude, l.lng longitude, l.precision precisao
    FROM records r LEFT JOIN entities e ON e.id = r.entity_id LEFT JOIN locations l ON l.record_id = r.id AND l.idx = 0 LEFT JOIN streets s ON s.id = l.street_id
    WHERE r.hidden = 0 ORDER BY r.year, r.category, r.id`).all().map(({ lista, precisao, ...r }) => {
    const { id, verbete_id, ...rest } = r;
    return { id, verbete_id, lista: categoryInfo(lista).label, oficio: TRADES[tradeOf(lista)] || '', ...rest, precisao: PRECISION[precisao] || precisao };
  }),
  perfis: (db) => db.prepare(`SELECT e.id, e.slug, e.name nome, e.kind tipo, MIN(r.year) primeiro_ano, MAX(r.year) ultimo_ano, COUNT(DISTINCT r.year) anos_com_registro,
      COUNT(DISTINCT ${entryKey('r')}) registros, GROUP_CONCAT(DISTINCT r.category) cats
    FROM entities e JOIN records r ON r.entity_id = e.id AND r.hidden = 0 GROUP BY e.id ORDER BY e.id`).all().map(({ cats, ...r }) => {
    const cs = cats.split(',');
    return { ...r, listas: cs.map((c) => categoryInfo(c).label).join(' | '), oficios: [...new Set(cs.map((c) => TRADES[tradeOf(c)] || ''))].join(' | ') };
  }),
  vinculos: (db) => db.prepare(`SELECT x.a_id perfil_a_id, a.name perfil_a, x.type tipo, x.b_id perfil_b_id, b.name perfil_b, x.start_year inicio, x.end_year fim,
      CASE x.status WHEN 'confirmada' THEN 'confirmado' ELSE 'possível' END situacao, x.evidence evidencia
    FROM relationships x JOIN entities a ON a.id = x.a_id JOIN entities b ON b.id = x.b_id
    WHERE x.status = 'confirmada' OR (x.status = 'sugerida' AND x.confidence >= 0.6) ORDER BY x.id`).all(),
  logradouros: (db) => db.prepare(`SELECT s.id, s.name nome, s.current_name nome_atual, s.certainty certeza_do_tracado, s.geom,
      (SELECT COUNT(DISTINCT r.entity_id) FROM locations l JOIN records r ON r.id = l.record_id WHERE l.street_id = s.id AND r.hidden = 0) perfis
    FROM streets s ORDER BY s.name`).all().map(({ geom, ...s }) => {
    const [latitude, longitude] = center(geom);
    return { ...s, latitude, longitude };
  }),
};
export const FILE_NAMES = Object.keys(FILES);

/** `excel`: ponto e vírgula e vírgula decimal, como o Excel em português espera. */
export function publicCsv(name, excel = false) {
  return memo(`csv|${name}|${excel}`, () => {
    const rows = FILES[name](openDb());
    const cols = Object.keys(rows[0] || {});
    const cell = (v, c) => {
      if (v == null) return '';
      if (c === 'latitude' || c === 'longitude') return excel ? v.toFixed(6).replace('.', ',') : v.toFixed(6);
      const s = String(v);
      return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const sep = excel ? ';' : ',';
    return `\ufeff${[cols.join(sep), ...rows.map((r) => cols.map((c) => cell(r[c], c)).join(sep))].join('\r\n')}\r\n`;
  });
}
