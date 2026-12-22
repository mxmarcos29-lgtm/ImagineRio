// Contas de visitantes: cadastro, login e favoritos.
import { Router } from 'express';
import { openDb, now } from '../db.js';
import { checkPassword, createUser, currentUser, login, logout, rateAllowed, rateHit, requestReset, requireUser, resetTokenUser, setPassword, startSession, MIN_PASSWORD } from '../lib/auth.js';
import { categoryInfo } from '../lib/categories.js';

const router = Router();
const SHORT = `A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.`;
const shortPassword = (p) => typeof p !== 'string' || p.length < MIN_PASSWORD || p.length > 200;
const BUSY = 'Muitas tentativas. Aguarde alguns minutos.';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.post('/auth/register', (req, res) => {
  if (!rateAllowed(req.ip, 'register', 5)) return res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos.' });
  const { name, email, password } = req.body || {};
  const em = String(email || '').trim().toLowerCase();
  const nm = String(name || '').trim().slice(0, 80);
  if (!nm) return res.status(400).json({ error: 'Informe seu nome.' });
  if (!EMAIL_RE.test(em)) return res.status(400).json({ error: 'Informe um e-mail válido.' });
  if (shortPassword(password)) return res.status(400).json({ error: SHORT });
  const db = openDb();
  if (db.prepare('SELECT 1 FROM users WHERE username = ? COLLATE NOCASE').get(em)) {
    rateHit(req.ip, 'register');
    return res.status(409).json({ error: 'Já existe uma conta com este e-mail. Tente entrar.' });
  }
  rateHit(req.ip, 'register');
  const id = createUser(em, String(password), { role: 'user', name: nm });
  startSession(res, req, id);
  res.status(201).json({ user: { id, username: em, name: nm, role: 'user' } });
});

router.post('/auth/login', (req, res) => {
  const { username, email, password } = req.body || {};
  // limite por endereço e, para quem troca de endereço, também por conta
  const account = String(email || username || '').trim().toLowerCase().slice(0, 200);
  if (!rateAllowed(req.ip) || !rateAllowed(account, 'account', 30)) return res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos.' });
  const u = login(res, req, String(email || username || ''), String(password || ''));
  if (!u) {
    rateHit(req.ip);
    rateHit(account, 'account');
    return res.status(401).json({ error: 'E-mail/usuário ou senha incorretos.' });
  }
  res.json({ user: u });
});

router.post('/auth/logout', (req, res) => {
  logout(req, res);
  res.json({ ok: true });
});

router.get('/auth/me', (req, res) => {
  res.json({ user: currentUser(req) });
});

// ---------------------------------------------------------------- senha
// O site não envia e-mails: o pedido aparece para a equipe, que manda um link
// de uso único ao e-mail da conta. A resposta não revela se a conta existe.
router.post('/auth/forgot', (req, res) => {
  if (!rateAllowed(req.ip, 'forgot', 5)) return res.status(429).json({ error: BUSY });
  rateHit(req.ip, 'forgot');
  const em = String(req.body?.email || '').trim();
  if (!EMAIL_RE.test(em)) return res.status(400).json({ error: 'Informe um e-mail válido.' });
  requestReset(em);
  res.json({ ok: true });
});

router.post('/auth/reset', (req, res) => {
  if (!rateAllowed(req.ip, 'reset', 10)) return res.status(429).json({ error: BUSY });
  const { token, password } = req.body || {};
  if (shortPassword(password)) return res.status(400).json({ error: SHORT });
  const id = resetTokenUser(String(token || ''));
  if (!id) {
    rateHit(req.ip, 'reset');
    return res.status(400).json({ error: 'Este link já foi usado ou expirou. Peça um novo.' });
  }
  setPassword(id, password);
  res.json({ ok: true });
});

router.post('/me/password', requireUser, (req, res) => {
  const { current, password } = req.body || {};
  if (!rateAllowed(req.user.id, 'password')) return res.status(429).json({ error: BUSY });
  if (shortPassword(password)) return res.status(400).json({ error: SHORT });
  if (!checkPassword(req.user.id, String(current || ''))) {
    rateHit(req.user.id, 'password');
    return res.status(400).json({ error: 'A senha atual não confere.' });
  }
  setPassword(req.user.id, password); // encerra as sessões em outros aparelhos
  startSession(res, req, req.user.id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------- dados pessoais
router.patch('/me', requireUser, (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 80);
  if (!name) return res.status(400).json({ error: 'Informe seu nome.' });
  openDb().prepare('UPDATE users SET display_name = ? WHERE id = ?').run(name, req.user.id);
  res.json({ user: { ...req.user, name } });
});

/** Cópia de tudo o que o site guarda sobre a pessoa. */
router.get('/me/export', requireUser, (req, res) => {
  const db = openDb();
  const u = db.prepare('SELECT username, display_name, created_at FROM users WHERE id = ?').get(req.user.id);
  const favs = db.prepare(`SELECT f.kind, f.note, f.created_at, COALESCE(e.name, s.name) name FROM favorites f
    LEFT JOIN entities e ON f.kind = 'entity' AND e.id = CAST(f.target AS INTEGER)
    LEFT JOIN streets s ON f.kind = 'street' AND s.id = f.target WHERE f.user_id = ? ORDER BY f.created_at`).all(req.user.id);
  const sessions = db.prepare('SELECT expires_at FROM sessions WHERE user_id = ?').all(req.user.id);
  res.setHeader('Content-Disposition', 'attachment; filename="meus-dados.json"');
  res.type('json').send(JSON.stringify({
    conta: { nome: u.display_name, email: u.username, criada_em: u.created_at },
    favoritos: favs.map((f) => ({ tipo: f.kind === 'entity' ? 'pessoa ou estabelecimento' : 'lugar', nome: f.name, anotacao: f.note, salvo_em: f.created_at })),
    sessoes_abertas: sessions.map((s) => ({ expira_em: s.expires_at })),
  }, null, 2));
});

// ---------------------------------------------------------------- favoritos
const KINDS = new Set(['entity', 'street']);

router.get('/me/favorites', requireUser, (req, res) => {
  const db = openDb();
  const favs = db.prepare('SELECT kind, target, note, created_at FROM favorites WHERE user_id = ? ORDER BY created_at DESC').all(req.user.id);
  const ent = db.prepare(`SELECT e.id, e.slug, e.name, e.kind, MIN(r.year) first, MAX(r.year) last, COUNT(r.id) n, GROUP_CONCAT(DISTINCT r.category) cats
    FROM entities e LEFT JOIN records r ON r.entity_id = e.id AND r.hidden = 0 WHERE e.id = ? GROUP BY e.id`);
  const st = db.prepare(`SELECT s.id, s.name, s.current_name, s.geom, (SELECT COUNT(DISTINCT r.entity_id) FROM locations l JOIN records r ON r.id = l.record_id WHERE l.street_id = s.id) people
    FROM streets s WHERE s.id = ?`);
  const items = [];
  for (const f of favs) {
    if (f.kind === 'entity') {
      const e = ent.get(Number(f.target));
      if (e) items.push({ kind: 'entity', target: f.target, note: f.note, createdAt: f.created_at, entity: { ...e, categories: (e.cats || '').split(',').filter(Boolean).map(categoryInfo) } });
    } else {
      const s = st.get(f.target);
      if (s) items.push({ kind: 'street', target: f.target, note: f.note, createdAt: f.created_at, street: { ...s, geom: JSON.parse(s.geom || '[]') } });
    }
  }
  res.json({ items });
});

router.put('/me/favorites', requireUser, (req, res) => {
  const { kind, target } = req.body || {};
  if (!KINDS.has(kind) || !target) return res.status(400).json({ error: 'Favorito inválido.' });
  const db = openDb();
  const exists = kind === 'entity'
    ? db.prepare('SELECT 1 FROM entities WHERE id = ?').get(Number(target))
    : db.prepare('SELECT 1 FROM streets WHERE id = ?').get(String(target));
  if (!exists) return res.status(404).json({ error: 'Não encontrado.' });
  const count = db.prepare('SELECT COUNT(*) n FROM favorites WHERE user_id = ?').get(req.user.id).n;
  if (count >= 2000) return res.status(400).json({ error: 'Limite de favoritos atingido.' });
  db.prepare('INSERT OR IGNORE INTO favorites(user_id, kind, target, created_at) VALUES(?,?,?,?)').run(req.user.id, kind, String(target), now());
  res.json({ ok: true });
});

router.patch('/me/favorites/:kind/:target', requireUser, (req, res) => {
  const note = String(req.body?.note ?? '').slice(0, 2000);
  openDb().prepare('UPDATE favorites SET note = ? WHERE user_id = ? AND kind = ? AND target = ?').run(note, req.user.id, req.params.kind, req.params.target);
  res.json({ ok: true });
});

router.delete('/me/favorites/:kind/:target', requireUser, (req, res) => {
  openDb().prepare('DELETE FROM favorites WHERE user_id = ? AND kind = ? AND target = ?').run(req.user.id, req.params.kind, req.params.target);
  res.json({ ok: true });
});

router.delete('/me', requireUser, (req, res) => {
  if (req.user.role === 'admin') return res.status(400).json({ error: 'Contas de administração não podem ser excluídas por aqui.' });
  const db = openDb();
  db.prepare('DELETE FROM favorites WHERE user_id = ?').run(req.user.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(req.user.id);
  db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(req.user.id);
  db.prepare('DELETE FROM users WHERE id = ?').run(req.user.id);
  logout(req, res);
  res.json({ ok: true });
});

export default router;
