// Busca tolerante a grafias antigas e erros de digitação.
// Procura pessoas/firmas (por todas as grafias registradas), logradouros
// (nomes antigos, atuais e variações) e categorias; reconhece anos (1844–1889).
import { CATEGORIES } from './categories.js';
import { levenshtein, phonetic, stripAccents } from './text.js';

const STOP = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'a', 'o', 'em', 'na', 'no', 'd', 'dr', 'drs', 'mme', 'me', 'madame', 'rua', 'r', 'largo', 'praca', 'travessa', 'sr', 'dona']);

const fold = (s) => stripAccents(String(s || '')).toLowerCase();

function tokensOf(text) {
  const raw = fold(text).replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((t) => t && !STOP.has(t));
  const out = new Set();
  for (const t of raw) {
    out.add(t);
    const p = phonetic(t);
    if (p) out.add(p);
  }
  return [...out];
}

let index = null;

export function invalidateSearch() {
  index = null;
}

export function buildIndex(db) {
  const ents = db.prepare(`SELECT e.id, e.slug, e.name, e.kind, MIN(r.year) first, MAX(r.year) last, COUNT(r.id) n,
      GROUP_CONCAT(DISTINCT r.category) cats, GROUP_CONCAT(DISTINCT r.name) names
    FROM entities e JOIN records r ON r.entity_id = e.id AND r.hidden = 0 GROUP BY e.id`).all();
  const streets = db.prepare(`SELECT s.id, s.name, s.current_name, s.geom,
      (SELECT GROUP_CONCAT(label, '|') FROM street_aliases a WHERE a.street_id = s.id) labels,
      (SELECT COUNT(DISTINCT r.entity_id) FROM locations l JOIN records r ON r.id = l.record_id WHERE l.street_id = s.id AND r.hidden = 0) people
    FROM streets s`).all();
  index = {
    entities: ents.map((e) => ({
      type: 'entity', id: e.id, slug: e.slug, name: e.name, kind: e.kind, firstYear: e.first, lastYear: e.last, records: e.n,
      categories: (e.cats || '').split(','),
      tokens: tokensOf(`${e.name} ${e.names || ''}`),
      folded: fold(`${e.name} | ${e.names || ''}`),
    })),
    streets: streets.map((s) => ({
      type: 'street', id: s.id, name: s.name, current: s.current_name, people: s.people, geom: JSON.parse(s.geom || '[]'),
      tokens: tokensOf(`${s.name} ${s.current_name} ${(s.labels || '').replace(/\|/g, ' ')}`),
      folded: fold(`${s.name} | ${s.current_name} | ${s.labels || ''}`),
    })),
    categories: CATEGORIES.map((c) => ({ ...c, tokens: tokensOf(`${c.label} ${c.short} ${c.key}`) })),
  };
  return index;
}

/** Pontua o quanto `item` combina com os termos da busca (0 = não combina). */
function score(item, terms, phrase) {
  let total = 0;
  for (const t of terms) {
    let best = 0;
    for (const tok of item.tokens) {
      if (tok === t.raw || tok === t.ph) { best = 3; break; }
      if (tok.startsWith(t.raw) || (t.ph && tok.startsWith(t.ph))) best = Math.max(best, 2.2);
      else if (t.raw.length >= 4) {
        // tolera um erro de digitação (dois em palavras longas)
        const max = t.raw.length >= 8 ? 2 : 1;
        const cand = tok.slice(0, t.ph.length + 1);
        if (levenshtein(t.ph, tok, max) <= max || levenshtein(t.ph, cand, max) <= max) best = Math.max(best, 1.2);
      }
    }
    if (!best) return 0;
    total += best;
  }
  if (phrase && item.folded.includes(phrase)) total += 2;
  return total;
}

export function search(db, q, { limit = 8 } = {}) {
  limit = Math.min(300, limit);
  if (!index) buildIndex(db);
  let text = String(q || '').slice(0, 120);
  const ym = text.match(/\b(18[4-8]\d)\b/);
  const year = ym ? Number(ym[1]) : null;
  if (ym) text = text.replace(ym[0], ' ');
  const phrase = fold(text).replace(/\s+/g, ' ').trim();
  const terms = fold(text).replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((t) => t && !STOP.has(t)).map((raw) => ({ raw, ph: phonetic(raw) || raw }));
  if (!terms.length) return { year, query: phrase, entities: [], streets: [], categories: [] };

  const entities = index.entities
    .map((e) => ({ e, s: score(e, terms, phrase) - (e.name.startsWith('Sem nome') ? 3 : 0) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || b.e.records - a.e.records)
    .slice(0, limit)
    .map(({ e, s }) => ({ id: e.id, slug: e.slug, name: e.name, kind: e.kind, firstYear: e.firstYear, lastYear: e.lastYear, records: e.records, categories: e.categories, score: Math.round(s * 10) / 10 }));
  const streets = index.streets
    .map((st) => ({ st, s: score(st, terms, phrase) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || b.st.people - a.st.people)
    .slice(0, 5)
    .map(({ st }) => ({ id: st.id, name: st.name, current: st.current, people: st.people, center: st.geom.length ? st.geom[Math.floor(st.geom.length / 2)] : null }));
  const categories = index.categories
    .map((c) => ({ c, s: score(c, terms, null) }))
    .filter((x) => x.s >= 2 * terms.length)
    .slice(0, 3)
    .map(({ c }) => ({ key: c.key, label: c.label, color: c.color }));
  return { year, query: phrase, entities, streets, categories };
}
