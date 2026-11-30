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

/** Garante que exista ao menos um administrador. */
export function ensureAdmin(log = console) {
  const db = openDb();
  const n = db.prepare("SELECT COUNT(*) n FROM users WHERE role = 'admin'").get().n;
  if (n > 0) return;
  const pass = process.env.ADMIN_PASSWORD;
  const user = process.env.ADMIN_USER || 'admin';
  if (pass) {
    createUser(user, pass, { role: 'admin', name: 'Administração' });
    log.info(`Administrador "${user}" criado a partir de ADMIN_PASSWORD.`);
  } else if (process.env.NODE_ENV !== 'production') {
    createUser('admin', 'admin', { role: 'admin', name: 'Administração' });
    log.warn('ATENÇÃO: criado o usuário de desenvolvimento admin/admin. Troque com "npm run admin:create".');
  } else {
    log.warn('Nenhum administrador cadastrado. Defina ADMIN_PASSWORD ou rode "npm run admin:create".');
  }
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
}
// compatibilidade
export const loginAllowed = (ip) => rateAllowed(ip);
export const loginFailed = (ip) => rateHit(ip);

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
