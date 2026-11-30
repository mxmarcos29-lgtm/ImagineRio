// Autenticação simples para a área administrativa (usuário/senha + sessão em cookie).
import crypto from 'node:crypto';
import { openDb, now } from '../db.js';

const COOKIE = 'irs_session';
const SESSION_DAYS = 14;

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

export function createUser(username, password) {
  const db = openDb();
  db.prepare('INSERT INTO users(username, pass_hash, created_at) VALUES(?,?,?) ON CONFLICT(username) DO UPDATE SET pass_hash = excluded.pass_hash')
    .run(username, hashPassword(password), now());
}

/** Garante que exista ao menos um administrador. */
export function ensureAdmin(log = console) {
  const db = openDb();
  const n = db.prepare('SELECT COUNT(*) n FROM users').get().n;
  if (n > 0) return;
  const pass = process.env.ADMIN_PASSWORD;
  const user = process.env.ADMIN_USER || 'admin';
  if (pass) {
    createUser(user, pass);
    log.info(`Administrador "${user}" criado a partir de ADMIN_PASSWORD.`);
  } else if (process.env.NODE_ENV !== 'production') {
    createUser('admin', 'admin');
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

const failures = new Map();
export function loginAllowed(ip) {
  const f = failures.get(ip);
  if (!f) return true;
  if (Date.now() - f.at > 10 * 60 * 1000) { failures.delete(ip); return true; }
  return f.n < 8;
}
export function loginFailed(ip) {
  const f = failures.get(ip) || { n: 0, at: Date.now() };
  f.n += 1;
  f.at = Date.now();
  failures.set(ip, f);
}

export function login(res, req, username, password) {
  const db = openDb();
  const u = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!u || !verifyPassword(password, u.pass_hash)) return null;
  const token = crypto.randomBytes(32).toString('hex');
  const exp = new Date(Date.now() + SESSION_DAYS * 864e5);
  db.prepare('INSERT INTO sessions(token, user_id, expires_at) VALUES(?,?,?)').run(token, u.id, exp.toISOString());
  const secure = req.secure || process.env.COOKIE_SECURE === '1' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Expires=${exp.toUTCString()}${secure}`);
  return { id: u.id, username: u.username };
}

export function logout(req, res) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (token) openDb().prepare('DELETE FROM sessions WHERE token = ?').run(token);
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`);
}

export function currentUser(req) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (!token) return null;
  const row = openDb().prepare(`SELECT u.id, u.username, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`).get(token);
  if (!row || row.expires_at < new Date().toISOString()) return null;
  return { id: row.id, username: row.username };
}

/** Middleware: exige sessão válida e, em escritas, o cabeçalho anti-CSRF. */
export function requireAdmin(req, res, next) {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: 'Faça login para continuar.' });
  if (req.method !== 'GET' && req.get('x-requested-with') !== 'imaginerio') {
    return res.status(403).json({ error: 'Requisição recusada.' });
  }
  req.user = user;
  next();
}
