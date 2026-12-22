// Monta os dados públicos: pontos do mapa, metadados e perfis.
import { RENUMBER_YEAR, issueOf, withoutPartial } from './issues.js';
import { entryKey } from '../db.js';
import { CATEGORIES, GROUPS, TRADES, categoryInfo } from './categories.js';
import { invalidateSearch } from './search.js';
import { streetKey } from './address.js';
import { AREA_IDS } from './geocode.js';

const PREC = { numero: 0, rua: 1, local: 2, aproximada: 3 };

let cache = null;

/** Anos seguidos em que um ofício pode faltar sem que isso conte como abandono. */
const GAP = 2;

/**
 * Atividades de uma entidade ao longo do tempo.
 * - spans: períodos contínuos em cada lista do Almanak;
 * - changes: transições entre aparições consecutivas. `real` indica mudança de
 *   OFÍCIO; mudar só de lista dentro do mesmo ofício (loja -> armazém de
 *   drogas) não conta. Também não contam: listas que não foram transcritas no
 *   ano, listas que só começam a ser transcritas depois (`seriesStart`) e
 *   ausências curtas (até GAP anos) em que a pessoa volta ao mesmo ofício.
 */
export function professionTimeline(yearCats, cov) {
  const years = [...yearCats.keys()].sort((a, b) => a - b);
  const runs = (has) => {
    const out = [];
    let cur = null;
    for (const y of years) {
      if (has(y)) {
        if (cur) cur.to = y;
        else out.push(cur = { from: y, to: y });
      } else cur = null;
    }
    return out;
  };
  const cats = [...new Set(years.flatMap((y) => [...yearCats.get(y)]))];
  const spans = cats.flatMap((c) => runs((y) => yearCats.get(y).has(c)).map((r) => ({ category: c, ...r })));
  spans.sort((a, b) => a.from - b.from || a.category.localeCompare(b.category));

  const tradeOf = (c) => categoryInfo(c).trade;
  const trades = new Map(years.map((y) => [y, new Set([...yearCats.get(y)].map(tradeOf))]));
  for (const t of new Set(cats.map(tradeOf))) {
    const rs = runs((y) => trades.get(y).has(t));
    for (let i = 1; i < rs.length; i++) {
      if (rs[i].from - rs[i - 1].to - 1 > GAP) continue;
      for (const y of years) if (y > rs[i - 1].to && y < rs[i].from) trades.get(y).add(t);
    }
  }

  const changes = [];
  for (let i = 1; i < years.length; i++) {
    const [before, year] = [years[i - 1], years[i]];
    const prev = yearCats.get(before);
    const curr = yearCats.get(year);
    const added = [...curr].filter((c) => !prev.has(c));
    const removed = [...prev].filter((c) => !curr.has(c) && cov.get(c)?.has(year));
    const seriesStart = added.filter((c) => !cov.get(c)?.has(before));
    const tradesAdded = [...trades.get(year)].filter((t) => !trades.get(before).has(t) && added.some((c) => tradeOf(c) === t && !seriesStart.includes(c)));
    const tradesRemoved = [...trades.get(before)].filter((t) => !trades.get(year).has(t) && removed.some((c) => tradeOf(c) === t));
    if (!added.length && !removed.length) continue;
    // listas novas que começam a ser transcritas agora (as demais só faltavam no ano anterior)
    const seriesNew = seriesStart.filter((c) => Math.min(...(cov.get(c)?.keys() || [])) === year);
    changes.push({ seriesNew, year, from: before, added, removed, seriesStart, tradesAdded, tradesRemoved, real: tradesAdded.length + tradesRemoved.length > 0 });
  }
  return { spans, changes };
}

const joinPt = (xs) => xs.join(', ').replace(/, ([^,]*)$/, ' e $1');

function changeText(ch) {
  const trade = (ts) => joinPt(ts.map((t) => TRADES[t] || t));
  const lista = (prep, cs) => `${prep}${cs.length > 1 ? 's' : ''} lista${cs.length > 1 ? 's' : ''} ${lists(cs)}`;
  const lists = (cs) => joinPt(cs.map((c) => `“${categoryInfo(c).label}”`));
  const parts = [];
  if (ch.tradesAdded.length && ch.tradesRemoved.length) parts.push(`Muda de ofício: de ${trade(ch.tradesRemoved)} para ${trade(ch.tradesAdded)}.`);
  else if (ch.tradesAdded.length) parts.push(`Passa a atuar também em ${trade(ch.tradesAdded)}.`);
  else if (ch.tradesRemoved.length) parts.push(`Deixa de constar em ${trade(ch.tradesRemoved)}.`);
  // listas que mudaram sem mudança de ofício
  const info = (c) => categoryInfo(c).trade;
  const inn = ch.added.filter((c) => !ch.seriesStart.includes(c) && !ch.tradesAdded.includes(info(c)));
  const outt = ch.removed.filter((c) => !ch.tradesRemoved.includes(info(c)));
  if (inn.length) parts.push(`Entra ${lista('na', inn)}.`);
  if (outt.length) parts.push(`Sai ${lista('da', outt)}.`);
  const late = ch.seriesStart.filter((c) => !ch.seriesNew.includes(c));
  if (ch.seriesNew.length) parts.push(`Aparece ${lista('na', ch.seriesNew)} (transcrição a partir de ${ch.year}).`);
  if (late.length) parts.push(`Aparece ${lista('na', late)} (sem transcrição em ${ch.from}).`);
  if (!ch.real && (inn.length || outt.length)) parts.push('O ofício continua o mesmo.');
  return parts.join(' ');
}
export function invalidate() {
  cache = null;
  invalidateSearch();
}

function coverage(db) {
  const rows = db.prepare('SELECT category, year, COUNT(*) n FROM records WHERE hidden = 0 AND year IS NOT NULL GROUP BY category, year').all();
  const cov = new Map();
  for (const r of rows) {
    if (!cov.has(r.category)) cov.set(r.category, new Map());
    cov.get(r.category).set(r.year, r.n);
  }
  return cov;
}

function build(db) {
  const allCov = coverage(db);
  const cov = withoutPartial(allCov);
  const totals = db.prepare('SELECT category, COUNT(*) n, COUNT(DISTINCT entity_id) e FROM records WHERE hidden = 0 GROUP BY category').all();
  const tmap = new Map(totals.map((t) => [t.category, t]));
  const keys = [...new Set([...CATEGORIES.map((c) => c.key), ...totals.map((t) => t.category)])].filter((k) => tmap.has(k));
  const cats = keys.map((k) => {
    const years = [...(allCov.get(k)?.keys() || [])].sort((a, b) => a - b);
    return { ...categoryInfo(k), records: tmap.get(k).n, entities: tmap.get(k).e, firstYear: years[0], lastYear: years[years.length - 1], years };
  });
  const catIdx = new Map(cats.map((c, i) => [c.key, i]));

  const allYears = db.prepare(`SELECT year, COUNT(DISTINCT ${entryKey()}) n FROM records WHERE hidden = 0 AND year IS NOT NULL GROUP BY year ORDER BY year`).all();
  const located = db.prepare(`SELECT COUNT(DISTINCT ${entryKey('r')}) n FROM records r WHERE r.hidden = 0
    AND EXISTS(SELECT 1 FROM locations l WHERE l.record_id = r.id AND l.lat IS NOT NULL)`).get().n;

  const ents = db.prepare('SELECT id, name, kind, slug FROM entities ORDER BY id').all();
  const entIdx = new Map(ents.map((e, i) => [e.id, i]));

  const streetRows = db.prepare('SELECT id, name, current_name FROM streets ORDER BY name').all();
  const stIdx = new Map(streetRows.map((st, i) => [st.id, i]));

  // atividades por entidade e ano -> mudanças de profissão
  const yc = new Map();
  for (const r of db.prepare('SELECT entity_id, year, category FROM records WHERE hidden = 0 AND year IS NOT NULL').all()) {
    if (!yc.has(r.entity_id)) yc.set(r.entity_id, new Map());
    const m = yc.get(r.entity_id);
    if (!m.has(r.year)) m.set(r.year, new Set());
    m.get(r.year).add(r.category);
  }
  const entChanges = new Map();
  const products = new Set(ents.filter((e) => e.kind === 'produto').map((e) => e.id));
  for (const [id, m] of yc) {
    if (products.has(id)) continue; // produtos não têm ofício
    const { changes } = professionTimeline(m, cov);
    const real = changes.filter((c) => c.real);
    if (real.length) entChanges.set(id, real.map((c) => [c.year]));
  }

  const rows = db.prepare(`SELECT r.id rid, r.year, r.category, r.address, r.orig_address, r.entity_id, l.idx, l.lat, l.lng, l.precision, l.street_id
    FROM records r JOIN locations l ON l.record_id = r.id
    WHERE r.hidden = 0 AND r.year IS NOT NULL AND l.lat IS NOT NULL ORDER BY r.year, r.id, l.idx`).all();
  const points = [];
  for (const p of rows) {
    const ei = entIdx.get(p.entity_id);
    if (ei == null) continue;
    points.push([p.year, ei, catIdx.get(p.category) ?? 0, Math.round(p.lat * 1e6) / 1e6, Math.round(p.lng * 1e6) / 1e6, p.rid, (PREC[p.precision] ?? 3) + (p.idx > 0 ? 10 : 0) + (issueOf(p) ? 20 : 0), p.street_id ? stIdx.get(p.street_id) ?? -1 : -1]);
  }

  const meta = {
    categories: cats,
    groups: GROUPS,
    years: allYears.map((y) => y.year),
    yearCounts: Object.fromEntries(allYears.map((y) => [y.year, y.n])),
    totals: {
      records: db.prepare(`SELECT COUNT(DISTINCT ${entryKey()}) n FROM records WHERE hidden = 0`).get().n,
      rows: db.prepare('SELECT COUNT(*) n FROM records WHERE hidden = 0').get().n,
      entities: ents.length,
      located,
      relationships: db.prepare("SELECT COUNT(*) n FROM relationships WHERE status = 'confirmada' OR (status = 'sugerida' AND confidence >= 0.6)").get().n,
    },
    updatedAt: new Date().toISOString(),
  };
  const pointsPayload = JSON.stringify({
    entities: ents.map((e) => [e.id, e.name, e.kind, e.slug, entChanges.get(e.id) || 0]),
    streets: streetRows.map((st) => [st.id, st.name, st.current_name]),
    points,
  });
  const streets = buildStreets(db);
  return { meta, metaJson: JSON.stringify(meta), pointsPayload, streetsJson: JSON.stringify(streets), cov, entChanges, etag: `W/"${Date.now().toString(36)}"` };
}

function buildStreets(db) {
  const streets = db.prepare('SELECT id, name, current_name, certainty, geom FROM streets').all();
  // nomes usados ao longo do tempo (para rotular o mapa conforme o ano)
  const usage = db.prepare(`SELECT l.street_id, l.street_key, l.street_text, r.year FROM locations l JOIN records r ON r.id = l.record_id
    WHERE l.street_id IS NOT NULL AND r.year IS NOT NULL AND r.hidden = 0`).all();
  const by = new Map();
  for (const u of usage) {
    if (!by.has(u.street_id)) by.set(u.street_id, new Map());
    const m = by.get(u.street_id);
    if (!m.has(u.street_key)) m.set(u.street_key, { texts: new Map(), years: [] });
    const e = m.get(u.street_key);
    e.years.push(u.year);
    const t = u.street_text.replace(/^(\w)/, (c) => c.toUpperCase());
    e.texts.set(t, (e.texts.get(t) || 0) + 1);
  }
  return streets.map((s) => {
    const names = [];
    for (const [, e] of by.get(s.id) || []) {
      if (e.years.length < 3 || AREA_IDS.has(s.id)) continue;
      e.years.sort((a, b) => a - b);
      const label = [...e.texts.entries()].sort((a, b) => b[1] - a[1])[0][0];
      // período central (descarta 5% extremos para evitar erros isolados)
      const lo = e.years[Math.floor(e.years.length * 0.05)];
      const hi = e.years[Math.ceil(e.years.length * 0.95) - 1];
      names.push({ label, from: lo, to: hi, n: e.years.length });
    }
    names.sort((a, b) => a.from - b.from);
    return { id: s.id, name: s.name, current: s.current_name, certainty: s.certainty, geom: JSON.parse(s.geom || '[]'), names };
  });
}

export function getCache(db) {
  if (!cache) cache = build(db);
  return cache;
}

// ---------------------------------------------------------------------------
// Perfil de uma entidade
// ---------------------------------------------------------------------------
const REL_LABEL = {
  socio: { a: 'Sócio(a) de', b: 'Sócio(a)', verb: 'sociedade' },
  sucessao: { a: 'Sucedido(a) por', b: 'Sucessor(a) de', verb: 'sucessão' },
  reorganizacao: { a: 'Reorganizada como', b: 'Reorganização de', verb: 'reorganização' },
  responsavel: { a: 'Responsável por', b: 'Dirigido por', verb: 'direção' },
  familia: { a: 'Parente de', b: 'Parente de', verb: 'parentesco' },
  outro: { a: 'Vinculado(a) a', b: 'Vinculado(a) a', verb: 'vínculo' },
};

export function relLabel(type, side) {
  return (REL_LABEL[type] || REL_LABEL.outro)[side];
}

export function buildProfile(db, idOrSlug, { admin = false } = {}) {
  const e = /^\d+$/.test(String(idOrSlug))
    ? db.prepare('SELECT * FROM entities WHERE id = ?').get(Number(idOrSlug))
    : db.prepare('SELECT * FROM entities WHERE slug = ?').get(String(idOrSlug));
  if (!e) {
    // perfil mesclado: segue para o que ficou no lugar dele
    const to = /^\d+$/.test(String(idOrSlug))
      ? db.prepare('SELECT new_id FROM entity_redirects WHERE old_id = ?').get(Number(idOrSlug))
      : db.prepare('SELECT new_id FROM entity_redirects WHERE old_slug = ?').get(String(idOrSlug));
    return to ? buildProfile(db, to.new_id, { admin }) : null;
  }
  const { cov } = getCache(db);
  const recs = db.prepare(`SELECT id, category, year, name, address, ad, reference, notes, orig_name, orig_address, orig_year, hidden, ${entryKey()} AS entry
    FROM records WHERE entity_id = ? ${admin ? '' : 'AND hidden = 0'} ORDER BY year, category, id`).all(e.id);
  const locs = db.prepare(`SELECT l.*, s.name AS street_name, s.current_name, s.certainty FROM locations l
    LEFT JOIN streets s ON s.id = l.street_id WHERE l.record_id IN (SELECT id FROM records WHERE entity_id = ?) ORDER BY l.record_id, l.idx`).all(e.id);
  const locBy = new Map();
  for (const l of locs) {
    if (!locBy.has(l.record_id)) locBy.set(l.record_id, []);
    locBy.get(l.record_id).push({
      idx: l.idx, text: l.text, street: l.street_text, streetId: l.street_id, streetName: l.street_name, currentName: l.current_name,
      number: l.number, suffix: l.suffix, role: l.role, complement: l.complement, lat: l.lat, lng: l.lng, precision: l.precision, match: l.match,
    });
  }
  const records = recs.map((r) => ({ ...r, category: r.category, categoryInfo: categoryInfo(r.category), locations: locBy.get(r.id) || [] }));
  const visible = records.filter((r) => !r.hidden);
  const years = [...new Set(visible.map((r) => r.year).filter(Boolean))].sort((a, b) => a - b);
  const categories = [...new Set(visible.map((r) => r.category))].map(categoryInfo);

  // --- períodos de endereço (endereço principal = 1º lugar citado no registro)
  const byYear = new Map();
  for (const r of visible) {
    if (!r.year) continue;
    if (!byYear.has(r.year)) byYear.set(r.year, []);
    byYear.get(r.year).push(r);
  }
  const periods = [];
  for (const y of years) {
    // endereços sabidamente trocados na planilha não formam períodos nem mudanças
    let rs = byYear.get(y);
    const sure = rs.filter((r) => !issueOf(r));
    if (!sure.length && years.some((x) => byYear.get(x).some((r) => !issueOf(r)))) continue;
    if (sure.length) rs = sure;
    const loc = rs.map((r) => r.locations[0]).find((l) => l && l.lat != null) || rs.map((r) => r.locations[0]).find(Boolean);
    // em áreas representadas por um ponto só (Niterói), a rua citada distingue os endereços
    const spot = loc && (AREA_IDS.has(loc.streetId) || !loc.streetId ? `${loc.streetId || ''}/${streetKey(loc.street)}` : loc.streetId);
    const key = loc ? `${spot}:${loc.number ?? ''}` : `?:${rs[0].address}`;
    const last = periods[periods.length - 1];
    if (last && last.key === key) {
      last.to = y;
      last.years.push(y);
      last.addressText = rs[0].address || last.addressText;
    } else {
      periods.push({
        key, from: y, to: y, years: [y], addressText: rs[0].address, streetId: loc?.streetId || null,
        streetName: loc?.streetName || loc?.street || null, currentName: loc?.currentName || null,
        number: loc?.number ?? null, lat: loc?.lat ?? null, lng: loc?.lng ?? null, precision: loc?.precision || null,
      });
    }
  }

  // --- vínculos
  const rels = db.prepare(`SELECT r.*, ea.name a_name, ea.slug a_slug, ea.kind a_kind, eb.name b_name, eb.slug b_slug, eb.kind b_kind
    FROM relationships r JOIN entities ea ON ea.id = r.a_id JOIN entities eb ON eb.id = r.b_id
    WHERE (r.a_id = ? OR r.b_id = ?) ${admin ? '' : "AND (r.status = 'confirmada' OR (r.status = 'sugerida' AND r.confidence >= 0.6))"}
    ORDER BY COALESCE(r.start_year, 9999)`).all(e.id, e.id);
  const span = db.prepare('SELECT MIN(year) a, MAX(year) b FROM records WHERE entity_id = ? AND hidden = 0');
  const relationships = rels.map((r) => {
    const mine = r.a_id === e.id ? 'a' : 'b';
    const other = mine === 'a'
      ? { id: r.b_id, name: r.b_name, slug: r.b_slug, kind: r.b_kind }
      : { id: r.a_id, name: r.a_name, slug: r.a_slug, kind: r.a_kind };
    const s = span.get(other.id);
    return {
      id: r.id, type: r.type, label: relLabel(r.type, mine), status: r.status, confidence: r.confidence,
      startYear: r.start_year, endYear: r.end_year, evidence: r.evidence, origin: r.origin,
      other: { ...other, firstYear: s.a, lastYear: s.b },
    };
  });

  // --- eventos da linha do tempo
  const events = [];
  const catFirst = new Map();
  for (const r of visible) if (r.year && !catFirst.has(r.category)) catFirst.set(r.category, r.year);
  if (years.length) {
    const firstCats = [...catFirst.entries()].filter(([, y]) => y === years[0]).map(([c]) => categoryInfo(c).label.toLowerCase());
    events.push({ year: years[0], type: 'inicio', text: `Primeiro registro no Almanak (${firstCats.join(', ')}).` });
  }
  const yearCats = new Map();
  for (const r of visible) {
    if (!r.year) continue;
    if (!yearCats.has(r.year)) yearCats.set(r.year, new Set());
    yearCats.get(r.year).add(r.category);
  }
  const professions = professionTimeline(yearCats, cov);
  if (e.kind === 'produto') for (const c of professions.changes) c.real = false;
  for (const ch of professions.changes) {
    events.push({ year: ch.year, type: ch.real ? 'profissao' : 'categoria', text: changeText(ch) });
  }
  for (let i = 1; i < periods.length; i++) {
    const a = periods[i - 1];
    const b = periods[i];
    const same = a.streetName && a.streetName === b.streetName && !AREA_IDS.has(a.streetId);
    events.push({
      year: b.from, type: 'mudanca',
      text: same
        ? `Muda de número na ${b.streetName}: de ${a.number ?? '?'} para ${b.number ?? '?'}.${a.to < RENUMBER_YEAR && b.from >= RENUMBER_YEAR ? ` Em ${RENUMBER_YEAR} muitos números mudam ao mesmo tempo na cidade; pode ser só renumeração da rua.` : ''}`
        : `Muda de endereço: de ${a.addressText || '?'} para ${b.addressText || '?'}.`,
      from: { lat: a.lat, lng: a.lng }, to: { lat: b.lat, lng: b.lng },
    });
  }
  // ausências: anos em que a categoria foi transcrita mas a entidade não aparece
  const entCats = [...catFirst.keys()];
  for (let i = 1; i < years.length; i++) {
    const missing = [];
    for (let y = years[i - 1] + 1; y < years[i]; y++) if (entCats.some((c) => cov.get(c)?.has(y))) missing.push(y);
    if (missing.length) {
      events.push({ year: missing[0], type: 'ausencia', text: missing.length === 1 ? `Não aparece no Almanak de ${missing[0]}.` : `Não aparece no Almanak entre ${missing[0]} e ${missing[missing.length - 1]}.` });
    }
  }
  const seriesEndOf = (cats) => Math.max(...cats.map((c) => Math.max(...(cov.get(c)?.keys() || [0]))));
  for (const r of relationships) {
    const possible = r.status === 'confirmada' ? '' : ' (vínculo possível)';
    if (r.startYear) {
      events.push({ year: r.startYear, type: 'vinculo', relationship: r.id,
        text: `${r.label} ${r.other.name}${possible}${/\.$/.test(r.other.name) && !possible ? '' : '.'} ${r.startYear === r.endYear || !r.endYear ? `Registrado em ${r.startYear}.` : `Registrado de ${r.startYear} a ${r.endYear}.`}` });
    }
    if (r.endYear && r.endYear !== r.startYear && r.endYear < seriesEndOf(entCats)) {
      events.push({ year: r.endYear, type: 'vinculo-fim', relationship: r.id,
        text: `Último ano do vínculo com ${r.other.name}${possible}; depois disso, o vínculo não aparece mais no Almanak.` });
    }
  }
  if (years.length) {
    const lastY = years[years.length - 1];
    const seriesEnd = Math.max(...entCats.map((c) => Math.max(...(cov.get(c)?.keys() || [0]))));
    const note = lastY >= seriesEnd ? ' A transcrição desta categoria termina neste ano, então a atividade pode ter continuado.' : '';
    events.push({ year: lastY, type: 'fim', text: `Último registro no Almanak.${note}` });
  }
  const ORDER = { inicio: 0, profissao: 1, categoria: 1, vinculo: 2, mudanca: 3, ausencia: 4, 'vinculo-fim': 5, fim: 6 };
  events.sort((a, b) => a.year - b.year || ORDER[a.type] - ORDER[b.type]);

  const variants = new Map();
  for (const r of visible) {
    const n = r.name.trim();
    if (!n) continue;
    if (!variants.has(n)) variants.set(n, []);
    variants.get(n).push(r.year);
  }
  const ads = new Map();
  for (const r of visible) {
    if (!r.ad) continue;
    if (!ads.has(r.ad)) ads.set(r.ad, []);
    ads.get(r.ad).push(r.year);
  }
  const yrs = (a) => [...new Set(a.filter(Boolean))].sort((x, y) => x - y);
  return {
    entity: { id: e.id, slug: e.slug, name: e.name, kind: e.kind, notes: e.notes },
    firstYear: years[0] ?? null,
    lastYear: years[years.length - 1] ?? null,
    yearsActive: years,
    categories,
    periods: periods.map(({ key, ...p }) => p),
    addressNote: visible.map(issueOf).find(Boolean)?.text ?? null,
    professions: {
      spans: professions.spans.map((sp) => ({ ...sp, info: categoryInfo(sp.category) })),
      changes: professions.changes.map((c) => ({ ...c, text: changeText(c) })),
    },
    events,
    relationships,
    nameVariants: [...variants.entries()].map(([name, ys]) => ({ name, years: yrs(ys) })),
    ads: [...ads.entries()].map(([text, ys]) => ({ text, years: yrs(ys) })),
    records,
  };
}
