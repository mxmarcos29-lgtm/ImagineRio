import { Router } from 'express';
import { openDb, now } from '../db.js';
import { getCache, buildProfile } from '../lib/profile.js';
import { categoryInfo } from '../lib/categories.js';
import { stripAccents } from '../lib/text.js';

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
  const rows = db.prepare(`SELECT e.id, e.slug, e.name, e.kind, MIN(r.year) first, MAX(r.year) last, COUNT(*) n,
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
  }));
  res.json({ total, page, limit, items });
});

router.get('/entities/:id', (req, res) => {
  const p = buildProfile(openDb(), req.params.id);
  if (!p) return res.status(404).json({ error: 'Registro não encontrado.' });
  res.json(p);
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
