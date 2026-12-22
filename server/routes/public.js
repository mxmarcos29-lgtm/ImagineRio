import { Router } from 'express';
import { entryKey, openDb, now } from '../db.js';
import { getCache, buildProfile } from '../lib/profile.js';
import { categoryInfo } from '../lib/categories.js';
import { stripAccents } from '../lib/text.js';
import { FILE_NAMES, compareYears, publicCsv, stats } from '../lib/stats.js';
import { TRADES } from '../lib/categories.js';
import { search } from '../lib/search.js';

const router = Router();

function sendCached(req, res, body, etag) {
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', 'no-cache');
  if (req.headers['if-none-match'] === etag) return res.status(304).end();
  res.type('application/json').send(body);
}

router.get('/meta', (req, res) => {
  const c = getCache(openDb());
  sendCached(req, res, c.metaJson, c.etag);
});

router.get('/points', (req, res) => {
  const c = getCache(openDb());
  sendCached(req, res, c.pointsPayload, c.etag);
});

router.get('/streets', (req, res) => {
  const c = getCache(openDb());
  sendCached(req, res, c.streetsJson, c.etag);
});

const fold = (s) => stripAccents(String(s || '')).toLowerCase();

// Diretório de pessoas, firmas e instituições
router.get('/entities', (req, res) => {
  const db = openDb();
  const q = fold(req.query.q).trim();
  const cat = req.query.cat ? String(req.query.cat) : null;
  const kind = req.query.kind ? String(req.query.kind) : null;
  const sort = String(req.query.sort || 'nome');
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(5, Number(req.query.limit) || 30));
  const rows = db.prepare(`SELECT e.id, e.slug, e.name, e.kind, MIN(r.year) first, MAX(r.year) last, COUNT(DISTINCT ${entryKey('r')}) n,
      GROUP_CONCAT(DISTINCT r.category) cats, GROUP_CONCAT(DISTINCT r.name) names
    FROM entities e JOIN records r ON r.entity_id = e.id AND r.hidden = 0 GROUP BY e.id`).all();
  let list = rows;
  if (q) {
    const terms = q.split(/\s+/);
    list = list.filter((r) => {
      const hay = fold(`${r.name} ${r.names}`);
      return terms.every((t) => hay.includes(t));
    });
  }
  if (cat) list = list.filter((r) => r.cats.split(',').includes(cat));
  if (kind) list = list.filter((r) => r.kind === kind);
  const { entChanges } = getCache(db);
  if (req.query.mudou === '1') list = list.filter((r) => entChanges.has(r.id));
  const coll = new Intl.Collator('pt-BR', { sensitivity: 'base' });
  const bare = (n) => n.replace(/^(dr\.?|m\.?\s?me|mme\.?|madame|d\.)\s+/i, '');
  const sorters = {
    nome: (a, b) => coll.compare(bare(a.name), bare(b.name)),
    inicio: (a, b) => (a.first ?? 9999) - (b.first ?? 9999) || coll.compare(a.name, b.name),
    registros: (a, b) => b.n - a.n || coll.compare(a.name, b.name),
  };
  list.sort(sorters[sort] || sorters.nome);
  const total = list.length;
  const items = list.slice((page - 1) * limit, page * limit).map((r) => ({
    id: r.id, slug: r.slug, name: r.name, kind: r.kind, firstYear: r.first, lastYear: r.last, records: r.n,
    categories: r.cats.split(',').map((c) => categoryInfo(c)),
    professionChanges: entChanges.get(r.id)?.length || 0,
  }));
  res.json({ total, page, limit, items });
});

router.get('/entities/:id', (req, res) => {
  const p = buildProfile(openDb(), req.params.id);
  if (!p) return res.status(404).json({ error: 'Registro não encontrado.' });
  res.json(p);
});

// Busca (autocompletar da barra de pesquisa)
router.get('/search', (req, res) => {
  res.json(search(openDb(), req.query.q, { limit: Math.min(300, Number(req.query.limit) || 8) }));
});

// Página de um lugar (logradouro): quem esteve ali e quando
router.get('/places/:id', (req, res) => {
  const db = openDb();
  const s = db.prepare('SELECT id, name, current_name, certainty, geom, notes FROM streets WHERE id = ?').get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Lugar não encontrado.' });
  const rows = db.prepare(`SELECT r.year, r.category, r.entity_id, ${entryKey('r')} AS entry, l.number, l.suffix, l.street_text, l.lat, l.lng, e.name, e.slug, e.kind
    FROM locations l JOIN records r ON r.id = l.record_id JOIN entities e ON e.id = r.entity_id
    WHERE l.street_id = ? AND r.hidden = 0 ORDER BY r.year`).all(s.id);
  const people = new Map();
  const years = {};
  const seen = new Set();
  const names = new Map();
  for (const r of rows) {
    // o mesmo verbete, transcrito em várias abas ou com dois números, conta uma vez
    if (r.year && !seen.has(r.entry)) { seen.add(r.entry); years[r.year] = (years[r.year] || 0) + 1; }
    if (r.year) {
      const t = r.street_text;
      const n = names.get(t) || { label: t, from: r.year, to: r.year, n: 0 };
      n.from = Math.min(n.from, r.year); n.to = Math.max(n.to, r.year); n.n++;
      names.set(t, n);
    }
    if (!people.has(r.entity_id)) people.set(r.entity_id, { id: r.entity_id, name: r.name, slug: r.slug, kind: r.kind, years: new Set(), numbers: new Set(), categories: new Set(), lat: r.lat, lng: r.lng });
    const p = people.get(r.entity_id);
    if (r.year) p.years.add(r.year);
    if (r.number != null) p.numbers.add(`${r.number}${r.suffix || ''}`);
    p.categories.add(r.category);
  }
  res.json({
    place: { id: s.id, name: s.name, current: s.current_name, certainty: s.certainty, geom: JSON.parse(s.geom || '[]'), notes: s.notes },
    names: [...names.values()].filter((n) => n.n >= 2).sort((a, b) => b.n - a.n).slice(0, 8),
    years,
    people: [...people.values()].map((p) => ({
      ...p, years: [...p.years].sort((a, b) => a - b), numbers: [...p.numbers], categories: [...p.categories].map(categoryInfo),
    })).sort((a, b) => (a.years[0] ?? 9999) - (b.years[0] ?? 9999)),
  });
});

// Estatísticas e comparação entre dois anos
const tradeParam = (v) => (Object.hasOwn(TRADES, String(v)) ? String(v) : null);
function yearParam(v, fallback) {
  const { years } = getCache(openDb()).meta;
  const n = Number(v);
  return v && Number.isInteger(n) ? Math.min(years.at(-1), Math.max(years[0], n)) : fallback;
}

router.get('/stats', (req, res) => {
  const { years } = getCache(openDb()).meta;
  const [from, to] = [yearParam(req.query.de, years[0]), yearParam(req.query.ate, years.at(-1))].sort((x, y) => x - y);
  res.json(stats({ trade: tradeParam(req.query.oficio), from, to }));
});

router.get('/compare', (req, res) => {
  const [a, b] = [yearParam(req.query.a, 1850), yearParam(req.query.b, 1870)].sort((x, y) => x - y);
  if (a === b) return res.status(400).json({ error: 'Escolha dois anos diferentes.' });
  res.json(compareYears({ a, b, trade: tradeParam(req.query.oficio) }));
});

// Dados abertos
router.get('/download/:file', (req, res) => {
  const name = req.params.file.replace(/\.csv$/, '');
  if (!FILE_NAMES.includes(name)) return res.status(404).json({ error: 'Arquivo não encontrado.' });
  const day = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="historias-atlanticas-${name}-${day}.csv"`);
  res.send(publicCsv(name, req.query.formato === 'excel'));
});

// Destaques para a página de apresentação
router.get('/highlights', (req, res) => {
  const db = openDb();
  const { entChanges } = getCache(db);
  const top = db.prepare(`SELECT e.id, e.slug, e.name, e.kind, MIN(r.year) first, MAX(r.year) last, COUNT(DISTINCT r.year) years,
      GROUP_CONCAT(DISTINCT r.category) cats,
      (SELECT COUNT(*) FROM relationships x WHERE (x.a_id = e.id OR x.b_id = e.id) AND (x.status = 'confirmada' OR x.confidence >= 0.6)) rels
    FROM entities e JOIN records r ON r.entity_id = e.id AND r.hidden = 0 GROUP BY e.id HAVING years >= 12 ORDER BY years DESC LIMIT 60`).all();
  const pick = top.filter((e) => entChanges.has(e.id) || e.rels > 0).slice(0, 8);
  const withLoc = pick.map((e) => {
    const l = db.prepare(`SELECT l.lat, l.lng, l.text FROM records r JOIN locations l ON l.record_id = r.id
      WHERE r.entity_id = ? AND l.lat IS NOT NULL ORDER BY r.year DESC LIMIT 1`).get(e.id);
    return { ...e, categories: e.cats.split(',').map(categoryInfo), lat: l?.lat, lng: l?.lng, address: l?.text, professionChanges: entChanges.get(e.id)?.length || 0 };
  });
  res.json({ items: withLoc });
});

// Relatos de erro enviados pelo público (entram na fila de revisão)
const reportsByIp = new Map();
router.post('/reports', (req, res) => {
  const ip = req.ip;
  const hits = (reportsByIp.get(ip) || []).filter((t) => Date.now() - t < 3600e3);
  if (hits.length >= 10) return res.status(429).json({ error: 'Muitos envios. Tente novamente mais tarde.' });
  const { entityId, recordId, message, contact } = req.body || {};
  const msg = String(message || '').trim();
  if (msg.length < 5) return res.status(400).json({ error: 'Descreva a correção sugerida.' });
  const db = openDb();
  const ent = entityId ? db.prepare('SELECT id, name FROM entities WHERE id = ?').get(Number(entityId)) : null;
  hits.push(Date.now());
  reportsByIp.set(ip, hits);
  const key = `relato:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
  db.prepare(`INSERT INTO suggestions(key, type, title, payload, confidence, status, created_at) VALUES(?, 'relato', ?, ?, 1, 'pendente', ?)`)
    .run(key, `Correção enviada por visitante${ent ? `: ${ent.name}` : ''}`, JSON.stringify({
      entity: ent?.id ?? null, record: recordId ? Number(recordId) : null,
      message: msg.slice(0, 4000), contact: String(contact || '').slice(0, 200),
    }), now());
  res.status(201).json({ ok: true });
});

export default router;
