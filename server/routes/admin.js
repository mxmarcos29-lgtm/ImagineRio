import { Router } from 'express';
import { openDb, now, audit, tx } from '../db.js';
import { login, logout, currentUser, requireAdmin, loginAllowed, loginFailed } from '../lib/auth.js';
import { invalidate, buildProfile, relLabel } from '../lib/profile.js';
import { rebuildLocations } from '../lib/geocode.js';
import { analyze, mergeEntities, refreshEntityName, detectKind } from '../lib/analysis.js';
import { streetKey } from '../lib/address.js';
import { categoryInfo } from '../lib/categories.js';
import { slugify, stripAccents, nameKey } from '../lib/text.js';

const router = Router();

// ---------------------------------------------------------------- sessão
router.post('/login', (req, res) => {
  if (!loginAllowed(req.ip)) return res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos.' });
  const { username, password } = req.body || {};
  const u = login(res, req, String(username || ''), String(password || ''));
  if (!u) {
    loginFailed(req.ip);
    return res.status(401).json({ error: 'Usuário ou senha incorretos.' });
  }
  audit(u.username, 'login');
  res.json({ user: u });
});

router.post('/logout', (req, res) => {
  logout(req, res);
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  const u = currentUser(req);
  if (!u) return res.status(401).json({ error: 'Não autenticado.' });
  res.json({ user: u });
});

router.use(requireAdmin);

const json = (s, fb = {}) => { try { return JSON.parse(s); } catch { return fb; } };
const fold = (s) => stripAccents(String(s || '')).toLowerCase();

function entitySummary(db, id) {
  const e = db.prepare('SELECT id, slug, name, kind FROM entities WHERE id = ?').get(id);
  if (!e) return null;
  const recs = db.prepare(`SELECT r.id, r.year, r.category, r.name, r.address FROM records r WHERE r.entity_id = ? AND r.hidden = 0 ORDER BY r.year, r.id`).all(id);
  const years = recs.map((r) => r.year).filter(Boolean);
  return {
    ...e,
    firstYear: years.length ? Math.min(...years) : null,
    lastYear: years.length ? Math.max(...years) : null,
    records: recs.length,
    categories: [...new Set(recs.map((r) => r.category))],
    names: [...new Set(recs.map((r) => r.name))].slice(0, 6),
    sample: recs.slice(0, 40),
  };
}

function afterChange(db, { relocate = null, reanalyze = false } = {}) {
  if (relocate) rebuildLocations(db, relocate === 'all' ? null : relocate);
  if (reanalyze) analyze(db);
  invalidate();
}

// ---------------------------------------------------------------- painel
router.get('/stats', (req, res) => {
  const db = openDb();
  const pending = db.prepare("SELECT type, COUNT(*) n FROM suggestions WHERE status = 'pendente' GROUP BY type").all();
  const resolved = db.prepare("SELECT status, COUNT(*) n FROM suggestions WHERE status != 'pendente' GROUP BY status").all();
  const parts = db.prepare('SELECT COUNT(*) n, SUM(lat IS NOT NULL) located, SUM(street_id IS NULL) unmatched FROM locations').get();
  res.json({
    records: db.prepare('SELECT COUNT(*) n FROM records').get().n,
    hidden: db.prepare('SELECT COUNT(*) n FROM records WHERE hidden = 1').get().n,
    edited: db.prepare("SELECT COUNT(*) n FROM records WHERE name != orig_name OR address != orig_address OR IFNULL(year,0) != IFNULL(orig_year,0)").get().n,
    entities: db.prepare('SELECT COUNT(*) n FROM entities').get().n,
    streets: db.prepare('SELECT COUNT(*) n FROM streets').get().n,
    relationships: db.prepare('SELECT status, COUNT(*) n FROM relationships GROUP BY status').all(),
    pending: Object.fromEntries(pending.map((p) => [p.type, p.n])),
    resolved: Object.fromEntries(resolved.map((p) => [p.status, p.n])),
    locations: parts,
    recent: db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 12').all().map((a) => ({ ...a, detail: json(a.detail, null) })),
  });
});

// ---------------------------------------------------------------- sugestões
function enrich(db, s) {
  const p = json(s.payload);
  const out = { ...s, payload: p };
  if (s.type === 'duplicata') {
    out.a = entitySummary(db, p.a);
    out.b = entitySummary(db, p.b);
  } else if (s.type === 'vinculo') {
    const r = db.prepare('SELECT * FROM relationships WHERE id = ?').get(p.relationship);
    if (r) out.relationship = { ...r, a: entitySummary(db, r.a_id), b: entitySummary(db, r.b_id), labelA: relLabel(r.type, 'a') };
  } else if (s.type === 'ano') {
    const ids = p.records || (p.record ? [p.record] : []);
    out.records = ids.slice(0, 50).map((id) => db.prepare('SELECT id, year, category, name, address, reference FROM records WHERE id = ?').get(id)).filter(Boolean);
  } else if (s.type === 'logradouro') {
    out.street = db.prepare('SELECT id, name, current_name FROM streets WHERE id = ?').get(p.street_id);
    out.examples = db.prepare(`SELECT r.id, r.year, r.name, r.address FROM locations l JOIN records r ON r.id = l.record_id WHERE l.street_key = ? LIMIT 8`).all(p.street_key);
  } else if (s.type === 'relato') {
    if (p.entity) out.entity = entitySummary(db, p.entity);
  }
  return out;
}

router.get('/suggestions', (req, res) => {
  const db = openDb();
  const status = String(req.query.status || 'pendente');
  const type = req.query.type ? String(req.query.type) : null;
  const q = fold(req.query.q);
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Number(req.query.limit) || 20);
  const order = req.query.order === 'recentes' ? 'id DESC' : 'confidence DESC, id';
  let rows = db.prepare(`SELECT * FROM suggestions WHERE status = ? ${type ? 'AND type = ?' : ''} ORDER BY ${order}`).all(...[status, type].filter(Boolean));
  if (q) rows = rows.filter((r) => fold(r.title).includes(q));
  const counts = Object.fromEntries(db.prepare('SELECT type, COUNT(*) n FROM suggestions WHERE status = ? GROUP BY type').all(status).map((r) => [r.type, r.n]));
  res.json({ total: rows.length, counts, page, items: rows.slice((page - 1) * limit, page * limit).map((s) => enrich(db, s)) });
});

/** Aplica uma sugestão. `body` pode trazer ajustes (ex.: qual nome manter, valor corrigido). */
function applySuggestion(db, s, body, user) {
  const p = json(s.payload);
  let relocate = null;
  let resolution = 'aprovada';
  switch (s.type) {
    case 'duplicata': {
      const keep = Number(body.keep) || p.a;
      const drop = keep === p.a ? p.b : p.a;
      const a = db.prepare('SELECT * FROM entities WHERE id = ?').get(keep);
      const b = db.prepare('SELECT * FROM entities WHERE id = ?').get(drop);
      if (!a || !b) throw new Error('Uma das entidades já não existe (talvez já tenha sido mesclada).');
      mergeEntities(db, keep, drop);
      if (body.name) db.prepare('UPDATE entities SET name = ?, updated_at = ? WHERE id = ?').run(String(body.name).trim(), now(), keep);
      audit(user, 'mesclar', `entidade:${keep}`, { removida: { id: b.id, name: b.name }, mantida: a.name, sugestao: s.id });
      resolution = `mescladas em "${body.name || a.name}"`;
      break;
    }
    case 'vinculo': {
      const r = db.prepare('SELECT * FROM relationships WHERE id = ?').get(p.relationship);
      if (!r) throw new Error('Vínculo não encontrado.');
      const start = body.startYear !== undefined ? body.startYear || null : r.start_year;
      const end = body.endYear !== undefined ? body.endYear || null : r.end_year;
      const type = body.relType || r.type;
      db.prepare("UPDATE relationships SET status = 'confirmada', start_year = ?, end_year = ?, type = ?, updated_at = ? WHERE id = ?").run(start, end, type, now(), r.id);
      audit(user, 'confirmar vínculo', `vinculo:${r.id}`, { type, start, end });
      break;
    }
    case 'ano': {
      const ids = p.records || [p.record];
      const to = body.value !== undefined ? (body.value === '' || body.value == null ? null : Number(body.value)) : p.to;
      const upd = db.prepare('UPDATE records SET year = ?, updated_at = ? WHERE id = ?');
      for (const id of ids) upd.run(to, now(), id);
      audit(user, 'corrigir ano', `registros:${ids.length}`, { de: p.from, para: to, registros: ids });
      resolution = `ano alterado para ${to}`;
      break;
    }
    case 'logradouro': {
      const target = body.streetId || p.street_id;
      db.prepare("INSERT INTO street_aliases(key, street_id, label, source) VALUES(?,?,?, 'admin') ON CONFLICT(key) DO UPDATE SET street_id = excluded.street_id, label = excluded.label, source = 'admin'")
        .run(p.street_key, target, p.street_text);
      audit(user, 'associar logradouro', `rua:${target}`, { grafia: p.street_text });
      relocate = 'all';
      break;
    }
    case 'relato': {
      audit(user, 'resolver relato', `sugestao:${s.id}`, { nota: body.note || '' });
      resolution = body.note ? `resolvido: ${body.note}` : 'resolvido';
      break;
    }
    default:
      throw new Error('Tipo de sugestão desconhecido.');
  }
  db.prepare("UPDATE suggestions SET status = 'aprovada', resolved_at = ?, resolved_by = ?, resolution = ? WHERE id = ?").run(now(), user, resolution, s.id);
  return relocate;
}

function rejectSuggestion(db, s, body, user) {
  const p = json(s.payload);
  if (s.type === 'vinculo') {
    db.prepare("UPDATE relationships SET status = 'rejeitada', updated_at = ? WHERE id = ?").run(now(), p.relationship);
  }
  if (s.type === 'logradouro') {
    // impede que a grafia continue sendo casada automaticamente com essa rua
    db.prepare("INSERT INTO street_aliases(key, street_id, label, source) VALUES(?, '__nenhum__', ?, 'admin') ON CONFLICT(key) DO UPDATE SET street_id = '__nenhum__', source = 'admin'")
      .run(p.street_key, p.street_text);
  }
  db.prepare("UPDATE suggestions SET status = 'rejeitada', resolved_at = ?, resolved_by = ?, resolution = ? WHERE id = ?")
    .run(now(), user, body.note ? String(body.note) : 'rejeitada', s.id);
  audit(user, 'rejeitar sugestão', `sugestao:${s.id}`, { titulo: s.title, nota: body.note || '' });
  return s.type === 'logradouro' ? 'all' : null;
}

router.post('/suggestions/:id/:action', (req, res) => {
  if (!['approve', 'reject'].includes(req.params.action)) return res.status(404).json({ error: 'Ação inválida.' });
  const db = openDb();
  const s = db.prepare('SELECT * FROM suggestions WHERE id = ?').get(Number(req.params.id));
  if (!s) return res.status(404).json({ error: 'Sugestão não encontrada.' });
  if (s.status !== 'pendente') return res.status(409).json({ error: 'Esta sugestão já foi resolvida.' });
  try {
    const relocate = tx(() => (req.params.action === 'approve' ? applySuggestion : rejectSuggestion)(db, s, req.body || {}, req.user.username));
    afterChange(db, { relocate });
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.post('/suggestions/bulk', (req, res) => {
  const db = openDb();
  const { ids = [], action } = req.body || {};
  if (!['approve', 'reject'].includes(action)) return res.status(400).json({ error: 'Ação inválida.' });
  let ok = 0;
  const errors = [];
  let relocate = null;
  for (const id of ids.slice(0, 500)) {
    const s = db.prepare("SELECT * FROM suggestions WHERE id = ? AND status = 'pendente'").get(Number(id));
    if (!s) continue;
    try {
      const r = tx(() => (action === 'approve' ? applySuggestion : rejectSuggestion)(db, s, {}, req.user.username));
      relocate = relocate || r;
      ok++;
    } catch (e) {
      errors.push(`${s.title}: ${e.message}`);
    }
  }
  afterChange(db, { relocate });
  res.json({ ok, errors });
});

// ---------------------------------------------------------------- registros
router.get('/records', (req, res) => {
  const db = openDb();
  const q = fold(req.query.q).trim();
  const cat = req.query.cat ? String(req.query.cat) : null;
  const year = req.query.year ? Number(req.query.year) : null;
  const filter = String(req.query.filter || '');
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(200, Number(req.query.limit) || 50);
  let rows = db.prepare(`SELECT r.*, e.name entity_name, e.slug entity_slug,
      (SELECT COUNT(*) FROM locations l WHERE l.record_id = r.id AND l.lat IS NULL) unlocated
    FROM records r LEFT JOIN entities e ON e.id = r.entity_id
    WHERE 1=1 ${cat ? 'AND r.category = ?' : ''} ${year ? 'AND r.year = ?' : ''} ORDER BY r.year, r.category, r.name`).all(...[cat, year].filter((x) => x != null));
  if (q) {
    const terms = q.split(/\s+/);
    rows = rows.filter((r) => { const h = fold(`${r.name} ${r.address} ${r.ad} ${r.reference} ${r.entity_name}`); return terms.every((t) => h.includes(t)); });
  }
  if (filter === 'editados') rows = rows.filter((r) => r.name !== r.orig_name || r.address !== r.orig_address || (r.year ?? 0) !== (r.orig_year ?? 0));
  if (filter === 'ocultos') rows = rows.filter((r) => r.hidden);
  if (filter === 'sem-local') rows = rows.filter((r) => r.unlocated > 0 || !r.address);
  res.json({ total: rows.length, page, items: rows.slice((page - 1) * limit, page * limit) });
});

router.patch('/records/:id', (req, res) => {
  const db = openDb();
  const id = Number(req.params.id);
  const r = db.prepare('SELECT * FROM records WHERE id = ?').get(id);
  if (!r) return res.status(404).json({ error: 'Registro não encontrado.' });
  const b = req.body || {};
  const fields = ['category', 'year', 'name', 'address', 'ad', 'reference', 'notes', 'hidden'];
  const changes = {};
  for (const f of fields) {
    if (b[f] === undefined) continue;
    let v = b[f];
    if (f === 'year') v = v === '' || v == null ? null : Number(v);
    else if (f === 'hidden') v = v ? 1 : 0;
    else v = String(v).trim();
    if (v !== r[f]) changes[f] = v;
  }
  let entityChange = null;
  if (b.entityId !== undefined && Number(b.entityId) !== r.entity_id) entityChange = b.entityId === 'novo' ? 'novo' : Number(b.entityId);
  if (!Object.keys(changes).length && !entityChange) return res.json({ ok: true, unchanged: true });
  try {
    tx(() => {
      if (Object.keys(changes).length) {
        const sets = Object.keys(changes).map((k) => `${k} = ?`).join(', ');
        db.prepare(`UPDATE records SET ${sets}, updated_at = ? WHERE id = ?`).run(...Object.values(changes), now(), id);
      }
      const oldEntity = r.entity_id;
      if (entityChange) {
        let target = entityChange;
        if (target === 'novo') {
          const name = changes.name ?? r.name;
          let slug = slugify(name) || 'registro';
          while (db.prepare('SELECT 1 FROM entities WHERE slug = ?').get(slug)) slug = `${slug}-${Math.random().toString(36).slice(2, 5)}`;
          target = Number(db.prepare('INSERT INTO entities(slug, name, kind, name_key, created_at, updated_at) VALUES(?,?,?,?,?,?)')
            .run(slug, name, detectKind(name, changes.category ?? r.category), nameKey(name), now(), now()).lastInsertRowid);
        } else if (!db.prepare('SELECT 1 FROM entities WHERE id = ?').get(target)) throw new Error('Entidade de destino não existe.');
        db.prepare('UPDATE records SET entity_id = ? WHERE id = ?').run(target, id);
        if (!db.prepare('SELECT 1 FROM records WHERE entity_id = ?').get(oldEntity)) db.prepare('DELETE FROM entities WHERE id = ?').run(oldEntity);
        changes.entity_id = target;
      }
      audit(req.user.username, 'editar registro', `registro:${id}`, { antes: Object.fromEntries(Object.keys(changes).map((k) => [k, r[k]])), depois: changes });
    });
    afterChange(db, { relocate: changes.address !== undefined ? [id] : null });
    res.json({ ok: true, record: db.prepare('SELECT * FROM records WHERE id = ?').get(id) });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ---------------------------------------------------------------- entidades
router.get('/entities', (req, res) => {
  const db = openDb();
  const q = fold(req.query.q).trim();
  const terms = q.split(/\s+/).filter(Boolean);
  const rows = db.prepare(`SELECT e.id, e.slug, e.name, e.kind, MIN(r.year) first, MAX(r.year) last, COUNT(r.id) n, GROUP_CONCAT(DISTINCT r.category) cats
    FROM entities e LEFT JOIN records r ON r.entity_id = e.id GROUP BY e.id ORDER BY e.name`).all();
  const list = terms.length ? rows.filter((r) => { const h = fold(r.name); return terms.every((t) => h.includes(t)); }) : rows;
  res.json({ total: list.length, items: list.slice(0, Number(req.query.limit) || 30) });
});

router.get('/entities/:id', (req, res) => {
  const p = buildProfile(openDb(), req.params.id, { admin: true });
  if (!p) return res.status(404).json({ error: 'Não encontrada.' });
  res.json(p);
});

router.patch('/entities/:id', (req, res) => {
  const db = openDb();
  const id = Number(req.params.id);
  const e = db.prepare('SELECT * FROM entities WHERE id = ?').get(id);
  if (!e) return res.status(404).json({ error: 'Não encontrada.' });
  const { name, kind, notes } = req.body || {};
  const ch = {};
  if (name !== undefined && String(name).trim() && name !== e.name) ch.name = String(name).trim();
  if (kind !== undefined && ['pessoa', 'firma', 'instituicao', 'produto'].includes(kind) && kind !== e.kind) ch.kind = kind;
  if (notes !== undefined && notes !== e.notes) ch.notes = String(notes);
  if (Object.keys(ch).length) {
    db.prepare(`UPDATE entities SET ${Object.keys(ch).map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`).run(...Object.values(ch), now(), id);
    audit(req.user.username, 'editar entidade', `entidade:${id}`, { antes: Object.fromEntries(Object.keys(ch).map((k) => [k, e[k]])), depois: ch });
    invalidate();
  }
  res.json({ ok: true });
});

router.post('/entities/:id/merge', (req, res) => {
  const db = openDb();
  const keep = Number(req.params.id);
  const drop = Number(req.body?.otherId);
  const a = db.prepare('SELECT * FROM entities WHERE id = ?').get(keep);
  const b = db.prepare('SELECT * FROM entities WHERE id = ?').get(drop);
  if (!a || !b || keep === drop) return res.status(400).json({ error: 'Selecione duas entidades diferentes.' });
  tx(() => {
    mergeEntities(db, keep, drop);
    audit(req.user.username, 'mesclar', `entidade:${keep}`, { removida: { id: b.id, name: b.name }, mantida: a.name });
  });
  afterChange(db);
  res.json({ ok: true });
});

router.post('/entities/:id/split', (req, res) => {
  const db = openDb();
  const id = Number(req.params.id);
  const ids = (req.body?.recordIds || []).map(Number);
  const e = db.prepare('SELECT * FROM entities WHERE id = ?').get(id);
  if (!e || !ids.length) return res.status(400).json({ error: 'Selecione os registros a separar.' });
  const total = db.prepare('SELECT COUNT(*) n FROM records WHERE entity_id = ?').get(id).n;
  if (ids.length >= total) return res.status(400).json({ error: 'Deixe ao menos um registro na entidade original.' });
  const newId = tx(() => {
    const first = db.prepare('SELECT name, category FROM records WHERE id = ?').get(ids[0]);
    const name = String(req.body?.name || first.name).trim();
    let slug = slugify(name) || 'registro';
    while (db.prepare('SELECT 1 FROM entities WHERE slug = ?').get(slug)) slug = `${slug}-${Math.random().toString(36).slice(2, 5)}`;
    const nid = Number(db.prepare('INSERT INTO entities(slug, name, kind, name_key, created_at, updated_at) VALUES(?,?,?,?,?,?)')
      .run(slug, name, detectKind(name, first.category), nameKey(name), now(), now()).lastInsertRowid);
    const upd = db.prepare('UPDATE records SET entity_id = ? WHERE id = ? AND entity_id = ?');
    for (const rid of ids) upd.run(nid, rid, id);
    const nn = refreshEntityName(db, id);
    if (nn) db.prepare('UPDATE entities SET name = ? WHERE id = ?').run(nn, id);
    audit(req.user.username, 'separar', `entidade:${id}`, { nova: { id: nid, name }, registros: ids });
    return nid;
  });
  afterChange(db);
  res.json({ ok: true, id: newId, slug: db.prepare('SELECT slug FROM entities WHERE id = ?').get(newId).slug });
});

// ---------------------------------------------------------------- vínculos
const REL_TYPES = ['socio', 'sucessao', 'reorganizacao', 'responsavel', 'familia', 'outro'];
router.post('/relationships', (req, res) => {
  const db = openDb();
  const { aId, bId, type, startYear, endYear, evidence } = req.body || {};
  if (!REL_TYPES.includes(type)) return res.status(400).json({ error: 'Tipo de vínculo inválido.' });
  const a = Number(aId);
  const b = Number(bId);
  if (!a || !b || a === b) return res.status(400).json({ error: 'Escolha duas entidades diferentes.' });
  const key = `${type}:${a}:${b}`;
  try {
    db.prepare(`INSERT INTO relationships(key, a_id, b_id, type, start_year, end_year, status, confidence, evidence, origin, created_at, updated_at)
      VALUES(?,?,?,?,?,?, 'confirmada', 1, ?, 'manual', ?, ?)`).run(key, a, b, type, startYear || null, endYear || null, String(evidence || ''), now(), now());
  } catch {
    return res.status(409).json({ error: 'Este vínculo já existe.' });
  }
  audit(req.user.username, 'criar vínculo', key, { startYear, endYear });
  invalidate();
  res.status(201).json({ ok: true });
});

router.patch('/relationships/:id', (req, res) => {
  const db = openDb();
  const id = Number(req.params.id);
  const r = db.prepare('SELECT * FROM relationships WHERE id = ?').get(id);
  if (!r) return res.status(404).json({ error: 'Não encontrado.' });
  const b = req.body || {};
  const ch = {};
  if (b.type && REL_TYPES.includes(b.type)) ch.type = b.type;
  if (b.startYear !== undefined) ch.start_year = b.startYear || null;
  if (b.endYear !== undefined) ch.end_year = b.endYear || null;
  if (b.status && ['sugerida', 'confirmada', 'rejeitada'].includes(b.status)) ch.status = b.status;
  if (b.evidence !== undefined) ch.evidence = String(b.evidence);
  if (b.swap) { ch.a_id = r.b_id; ch.b_id = r.a_id; }
  if (ch.type || ch.a_id) ch.key = `${ch.type || r.type}:${ch.a_id || r.a_id}:${ch.b_id || r.b_id}`;
  if (!Object.keys(ch).length) return res.json({ ok: true });
  try {
    db.prepare(`UPDATE relationships SET ${Object.keys(ch).map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`).run(...Object.values(ch), now(), id);
  } catch {
    return res.status(409).json({ error: 'Já existe um vínculo igual.' });
  }
  if (ch.status && ch.status !== 'sugerida') {
    db.prepare("UPDATE suggestions SET status = ?, resolved_at = ?, resolved_by = ?, resolution = 'resolvida na página da entidade' WHERE key = ? AND status = 'pendente'")
      .run(ch.status === 'confirmada' ? 'aprovada' : 'rejeitada', now(), req.user.username, `rel:${r.key}`);
  }
  audit(req.user.username, 'editar vínculo', `vinculo:${id}`, ch);
  invalidate();
  res.json({ ok: true });
});

router.delete('/relationships/:id', (req, res) => {
  const db = openDb();
  const r = db.prepare('SELECT * FROM relationships WHERE id = ?').get(Number(req.params.id));
  if (!r) return res.status(404).json({ error: 'Não encontrado.' });
  if (r.origin === 'auto') db.prepare("UPDATE relationships SET status = 'rejeitada', updated_at = ? WHERE id = ?").run(now(), r.id);
  else db.prepare('DELETE FROM relationships WHERE id = ?').run(r.id);
  audit(req.user.username, 'remover vínculo', `vinculo:${r.id}`, { key: r.key });
  invalidate();
  res.json({ ok: true });
});

// ---------------------------------------------------------------- logradouros
router.get('/streets', (req, res) => {
  const db = openDb();
  const streets = db.prepare(`SELECT s.*, (SELECT COUNT(*) FROM locations l WHERE l.street_id = s.id) uses FROM streets s ORDER BY s.name`).all();
  const aliases = db.prepare("SELECT * FROM street_aliases WHERE street_id != '__nenhum__'").all();
  const by = new Map();
  for (const a of aliases) { if (!by.has(a.street_id)) by.set(a.street_id, []); by.get(a.street_id).push(a); }
  res.json(streets.map((s) => ({ ...s, geom: json(s.geom, []), aliases: by.get(s.id) || [] })));
});

router.get('/streets/unmatched', (req, res) => {
  const db = openDb();
  const rows = db.prepare(`SELECT l.street_key key, COUNT(*) n, COUNT(DISTINCT r.entity_id) ents, MIN(r.year) first, MAX(r.year) last,
      GROUP_CONCAT(DISTINCT l.street_text) texts
    FROM locations l JOIN records r ON r.id = l.record_id WHERE l.street_id IS NULL AND l.street_key != '' GROUP BY l.street_key ORDER BY n DESC`).all();
  res.json(rows.map((r) => ({ ...r, texts: r.texts.split(',').slice(0, 5), example: db.prepare('SELECT r.address FROM locations l JOIN records r ON r.id = l.record_id WHERE l.street_key = ? LIMIT 1').get(r.key)?.address })));
});

router.post('/streets', (req, res) => {
  const db = openDb();
  const { name, currentName, certainty, geom, notes, aliasKeys = [] } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Informe o nome do logradouro.' });
  let id = slugify(name);
  while (db.prepare('SELECT 1 FROM streets WHERE id = ?').get(id)) id = `${slugify(name)}-${Math.random().toString(36).slice(2, 5)}`;
  tx(() => {
    db.prepare('INSERT INTO streets(id, name, current_name, certainty, geom, notes, updated_at) VALUES(?,?,?,?,?,?,?)')
      .run(id, String(name).trim(), String(currentName || ''), ['alta', 'media', 'baixa'].includes(certainty) ? certainty : 'baixa', JSON.stringify(Array.isArray(geom) ? geom : []), String(notes || ''), now());
    const ins = db.prepare("INSERT INTO street_aliases(key, street_id, label, source) VALUES(?,?,?, 'admin') ON CONFLICT(key) DO UPDATE SET street_id = excluded.street_id, source = 'admin'");
    ins.run(streetKey(name), id, String(name).trim());
    for (const k of aliasKeys) ins.run(k, id, k);
    audit(req.user.username, 'criar logradouro', `rua:${id}`, { name, geom });
  });
  afterChange(db, { relocate: 'all' });
  res.status(201).json({ ok: true, id });
});

router.patch('/streets/:id', (req, res) => {
  const db = openDb();
  const s = db.prepare('SELECT * FROM streets WHERE id = ?').get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Não encontrado.' });
  const b = req.body || {};
  const ch = {};
  if (b.name !== undefined) ch.name = String(b.name).trim() || s.name;
  if (b.currentName !== undefined) ch.current_name = String(b.currentName);
  if (b.certainty && ['alta', 'media', 'baixa'].includes(b.certainty)) ch.certainty = b.certainty;
  if (b.notes !== undefined) ch.notes = String(b.notes);
  if (Array.isArray(b.geom)) ch.geom = JSON.stringify(b.geom.filter((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)));
  if (Object.keys(ch).length) {
    db.prepare(`UPDATE streets SET ${Object.keys(ch).map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`).run(...Object.values(ch), now(), s.id);
    audit(req.user.username, 'editar logradouro', `rua:${s.id}`, { antes: Object.fromEntries(Object.keys(ch).map((k) => [k, s[k]])), depois: ch });
  }
  afterChange(db, { relocate: ch.geom ? 'all' : null });
  res.json({ ok: true });
});

router.post('/streets/:id/aliases', (req, res) => {
  const db = openDb();
  const s = db.prepare('SELECT * FROM streets WHERE id = ?').get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Não encontrado.' });
  const keys = [].concat(req.body?.keys || []).concat(req.body?.label ? [streetKey(req.body.label)] : []).filter(Boolean);
  const ins = db.prepare("INSERT INTO street_aliases(key, street_id, label, source) VALUES(?,?,?, 'admin') ON CONFLICT(key) DO UPDATE SET street_id = excluded.street_id, source = 'admin'");
  for (const k of keys) ins.run(k, s.id, req.body?.label || k);
  // sugestões de grafia correspondentes ficam resolvidas
  for (const k of keys) {
    db.prepare("UPDATE suggestions SET status = 'aprovada', resolved_at = ?, resolved_by = ?, resolution = 'associada manualmente' WHERE key = ? AND status = 'pendente'").run(now(), req.user.username, `rua:${k}`);
  }
  audit(req.user.username, 'associar grafias', `rua:${s.id}`, { keys });
  afterChange(db, { relocate: 'all' });
  res.json({ ok: true });
});

router.delete('/streets/:id/aliases/:key', (req, res) => {
  const db = openDb();
  db.prepare('DELETE FROM street_aliases WHERE key = ? AND street_id = ?').run(req.params.key, req.params.id);
  audit(req.user.username, 'remover grafia', `rua:${req.params.id}`, { key: req.params.key });
  afterChange(db, { relocate: 'all' });
  res.json({ ok: true });
});

// ---------------------------------------------------------------- histórico, reanálise e exportação
router.get('/audit', (req, res) => {
  const db = openDb();
  const page = Math.max(1, Number(req.query.page) || 1);
  const total = db.prepare('SELECT COUNT(*) n FROM audit').get().n;
  const items = db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 50 OFFSET ?').all((page - 1) * 50).map((a) => ({ ...a, detail: json(a.detail, null) }));
  res.json({ total, page, items });
});

router.post('/reanalyze', (req, res) => {
  const db = openDb();
  rebuildLocations(db);
  const r = analyze(db);
  invalidate();
  audit(req.user.username, 'reanalisar', null, r);
  res.json(r);
});

router.get('/export.csv', (req, res) => {
  const db = openDb();
  const rows = db.prepare(`SELECT r.source_id, r.category, r.year, r.name, r.address, r.ad, r.reference, r.notes, r.hidden,
      r.orig_name, r.orig_address, r.orig_year, e.id entity_id, e.name entity_name, e.kind entity_kind,
      (SELECT l.lat FROM locations l WHERE l.record_id = r.id AND l.idx = 0) lat,
      (SELECT l.lng FROM locations l WHERE l.record_id = r.id AND l.idx = 0) lng,
      (SELECT s.name FROM locations l JOIN streets s ON s.id = l.street_id WHERE l.record_id = r.id AND l.idx = 0) street
    FROM records r LEFT JOIN entities e ON e.id = r.entity_id ORDER BY r.category, r.year, r.id`).all();
  const cols = ['source_id', 'category', 'year', 'name', 'address', 'ad', 'reference', 'notes', 'hidden', 'orig_name', 'orig_address', 'orig_year', 'entity_id', 'entity_name', 'entity_kind', 'street', 'lat', 'lng'];
  const esc = (v) => (v == null ? '' : /[",\n;]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const csv = '﻿' + [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="historias-atlanticas-${new Date().toISOString().slice(0, 10)}.csv"`);
  audit(req.user.username, 'exportar CSV');
  res.send(csv);
});

router.get('/categories', (req, res) => {
  const db = openDb();
  res.json(db.prepare('SELECT DISTINCT category FROM records ORDER BY category').all().map((r) => categoryInfo(r.category)));
});

export default router;
