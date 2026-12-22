// Contas de usuário (visitantes e administradores) com sessão em cookie.
import crypto from 'node:crypto';
import { openDb, now } from '../db.js';

const COOKIE = 'ha_session';
const SESSION_DAYS = 30;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  const [alg, salt, hash] = String(stored).split(':');
  if (alg !== 'scrypt' || !salt || !hash) return false;
  const test = crypto.scryptSync(password, salt, 64);
  const ref = Buffer.from(hash, 'hex');
  return ref.length === test.length && crypto.timingSafeEqual(ref, test);
}

/** Cria ou atualiza um usuário. `username` é o e-mail para visitantes. */
export function createUser(username, password, { role = 'admin', name = '' } = {}) {
  const db = openDb();
  db.prepare(`INSERT INTO users(username, pass_hash, role, display_name, created_at) VALUES(?,?,?,?,?)
    ON CONFLICT(username) DO UPDATE SET pass_hash = excluded.pass_hash, role = excluded.role`)
    .run(username, hashPassword(password), role, name || username, now());
  return db.prepare('SELECT id FROM users WHERE username = ?').get(username).id;
}

/** Modo de teste local (`--teste`): permite admin/admin e só aceita acesso deste computador. */
export const TEST_MODE = process.argv.includes('--teste');
export const MIN_PASSWORD = 8;

/** Garante um administrador e nunca deixa a senha de teste valer fora do modo de teste. */
export function ensureAdmin(log = console) {
  const db = openDb();
  const production = process.env.NODE_ENV === 'production';
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now());

  const weak = db.prepare("SELECT * FROM users WHERE username = 'admin'").get();
  if (weak && !TEST_MODE && verifyPassword('admin', weak.pass_hash)) {
    const pass = crypto.randomBytes(9).toString('base64url');
    db.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').run(hashPassword(pass), weak.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(weak.id);
    log.warn('A senha de teste admin/admin foi desativada por segurança.');
    if (production) log.warn('Defina uma nova com "npm run admin:create -- <usuario> <senha>".');
    else log.warn(`Nova senha do usuário "admin": ${pass}  (anote; não será mostrada de novo)`);
    return;
  }

  if (db.prepare("SELECT COUNT(*) n FROM users WHERE role = 'admin'").get().n > 0) return;
  const user = process.env.ADMIN_USER || 'admin';
  const env = process.env.ADMIN_PASSWORD;
  if (env && env.length >= MIN_PASSWORD) {
    createUser(user, env, { role: 'admin', name: 'Administração' });
    log.info(`Administrador "${user}" criado a partir de ADMIN_PASSWORD.`);
  } else if (env) {
    log.warn(`ADMIN_PASSWORD ignorada: precisa ter pelo menos ${MIN_PASSWORD} caracteres. Nenhum administrador foi criado.`);
  } else if (TEST_MODE) {
    createUser('admin', 'admin', { role: 'admin', name: 'Administração' });
    log.warn('Modo de teste: usuário admin, senha admin.');
  } else if (production) {
    log.warn('Nenhum administrador cadastrado. Defina ADMIN_PASSWORD ou rode "npm run admin:create".');
  } else {
    const pass = crypto.randomBytes(9).toString('base64url');
    createUser('admin', pass, { role: 'admin', name: 'Administração' });
    log.warn(`Administrador criado. Usuário: admin  Senha: ${pass}  (anote; não será mostrada de novo)`);
  }
}

const RESET_HOURS = 48;
const sha = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');

/** Troca a senha e encerra todas as sessões e links de recuperação da conta. */
export function setPassword(userId, password) {
  const db = openDb();
  db.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').run(hashPassword(password), userId);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(userId);
}

export function checkPassword(userId, password) {
  const u = openDb().prepare('SELECT pass_hash FROM users WHERE id = ?').get(userId);
  return !!u && verifyPassword(password, u.pass_hash);
}

/** Registra um pedido de recuperação. Contas da equipe são recuperadas pelo servidor. */
export function requestReset(email) {
  const db = openDb();
  const u = db.prepare("SELECT id FROM users WHERE username = ? COLLATE NOCASE AND role = 'user'").get(email);
  if (u) db.prepare('INSERT INTO password_resets(user_id, requested_at) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET requested_at = excluded.requested_at').run(u.id, now());
}

/** Cria um link de uso único; o anterior deixa de valer. */
export function createResetToken(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + RESET_HOURS * 3600e3).toISOString();
  openDb().prepare(`INSERT INTO password_resets(user_id, token_hash, expires_at) VALUES(?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET requested_at = NULL, token_hash = excluded.token_hash, expires_at = excluded.expires_at`).run(userId, sha(token), expires);
  return { token, expires };
}

/** Conta a que um link de recuperação ainda válido pertence. */
export function resetTokenUser(token) {
  const r = openDb().prepare("SELECT p.user_id, p.expires_at FROM password_resets p JOIN users u ON u.id = p.user_id WHERE p.token_hash = ? AND u.role = 'user'").get(sha(token));
  return r && r.expires_at > now() ? r.user_id : null;
}

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

// limite simples de tentativas por IP (login e cadastro)
const attempts = new Map();
export function rateAllowed(ip, bucket = 'login', max = 8) {
  const k = `${bucket}:${ip}`;
  const f = attempts.get(k);
  if (!f) return true;
  if (Date.now() - f.at > 10 * 60 * 1000) { attempts.delete(k); return true; }
  return f.n < max;
}
export function rateHit(ip, bucket = 'login') {
  const k = `${bucket}:${ip}`;
  const f = attempts.get(k) || { n: 0, at: Date.now() };
  f.n += 1;
  f.at = Date.now();
  attempts.set(k, f);
  if (attempts.size > 5000) for (const [key, v] of attempts) if (Date.now() - v.at > 10 * 60 * 1000) attempts.delete(key);
}

export function publicUser(u) {
  return { id: u.id, username: u.username, name: u.display_name || u.username, role: u.role };
}

export function startSession(res, req, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const exp = new Date(Date.now() + SESSION_DAYS * 864e5);
  openDb().prepare('INSERT INTO sessions(token, user_id, expires_at) VALUES(?,?,?)').run(token, userId, exp.toISOString());
  const secure = req.secure || process.env.COOKIE_SECURE === '1' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Expires=${exp.toUTCString()}${secure}`);
}

export function login(res, req, username, password) {
  const db = openDb();
  const u = db.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE').get(String(username).trim());
  if (!u || !verifyPassword(password, u.pass_hash)) return null;
  startSession(res, req, u.id);
  return publicUser(u);
}

export function logout(req, res) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (token) openDb().prepare('DELETE FROM sessions WHERE token = ?').run(token);
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`);
}

export function currentUser(req) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (!token) return null;
  const row = openDb().prepare(`SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`).get(token);
  if (!row || row.expires_at < new Date().toISOString()) return null;
  return publicUser(row);
}

function csrfOk(req) {
  return req.method === 'GET' || req.get('x-requested-with') === 'historias-atlanticas';
}

/** Middleware: exige usuário logado (qualquer papel). */
export function requireUser(req, res, next) {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: 'Entre na sua conta para continuar.' });
  if (!csrfOk(req)) return res.status(403).json({ error: 'Requisição recusada.' });
  req.user = user;
  next();
}

/** Middleware: exige administrador. */
export function requireAdmin(req, res, next) {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: 'Faça login para continuar.' });
  if (user.role !== 'admin') return res.status(403).json({ error: 'Acesso restrito à equipe do projeto.' });
  if (!csrfOk(req)) return res.status(403).json({ error: 'Requisição recusada.' });
  req.user = user;
  next();
}
