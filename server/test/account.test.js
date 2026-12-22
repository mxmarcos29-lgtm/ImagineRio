// Testa pela API: troca e recuperação de senha, dados pessoais e revisão.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'historias-conta-'));
const file = path.join(tmp, 't.db');
const PORT = 41000 + (process.pid % 20000);
let srv;
let admin;

async function start() {
  let out = '';
  srv = spawn(process.execPath, ['server/index.js', '--teste'], { cwd: ROOT, env: { ...process.env, NODE_ENV: '', ADMIN_PASSWORD: '', TRUST_PROXY: '1', DB_PATH: file, PORT } });
  srv.stdout.on('data', (d) => { out += d; });
  srv.stderr.on('data', (d) => { out += d; });
  for (let i = 0; i < 400 && !out.includes('rodando em'); i++) await new Promise((r) => setTimeout(r, 50));
  assert.match(out, /rodando em/, out);
}
const stop = () => new Promise((r) => { srv.once('exit', r); srv.kill(); });
async function call(method, url, body, { as = '', ip = '10.0.0.1' } = {}) {
  const res = await fetch(`http://127.0.0.1:${PORT}/api${url}`, { method, headers: { 'content-type': 'application/json', 'x-requested-with': 'historias-atlanticas', 'x-forwarded-for': ip, cookie: as }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, cookie: res.headers.get('set-cookie')?.split(';')[0], data: text[0] === '{' ? JSON.parse(text) : text };
}
const login = (email, password, ip) => call('POST', '/auth/login', { email, password }, { ip });
const q = (sql, ...a) => { const d = new DatabaseSync(file, { readOnly: true }); const r = d.prepare(sql).all(...a); d.close(); return r; };
const register = async (email, ip) => (await call('POST', '/auth/register', { name: 'Ana', email, password: 'senha-antiga' }, { ip })).cookie;

before(async () => { await start(); admin = (await login('admin', 'admin')).cookie; });
after(async () => { if (srv.exitCode === null) await stop(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('trocar a senha exige a atual e desconecta os outros aparelhos', async () => {
  const a = await register('troca@exemplo.br', '10.1.0.1');
  const b = (await login('troca@exemplo.br', 'senha-antiga')).cookie;
  assert.equal((await call('POST', '/me/password', { current: 'errada', password: 'senha-nova-1' }, { as: a })).status, 400);
  assert.equal((await call('POST', '/me/password', { current: 'senha-antiga', password: 'curta' }, { as: a })).status, 400);
  assert.equal((await call('POST', '/me/password', { current: 'senha-antiga', password: 'senha-nova-1' })).status, 401);
  const r = await call('POST', '/me/password', { current: 'senha-antiga', password: 'senha-nova-1' }, { as: a });
  assert.equal(r.status, 200);
  for (const [c, on] of [[a, false], [b, false], [r.cookie, true]]) assert.equal(!!(await call('GET', '/auth/me', undefined, { as: c })).data.user, on);
  assert.equal((await login('troca@exemplo.br', 'senha-antiga')).status, 401);
  assert.equal((await login('troca@exemplo.br', 'senha-nova-1')).status, 200);
});

test('recuperar senha: pedido, link de uso único e prazo', async () => {
  const old = await register('perdi@exemplo.br', '10.1.0.2');
  // a resposta é igual exista ou não a conta, e contas da equipe não entram na lista
  const known = await call('POST', '/auth/forgot', { email: 'PERDI@exemplo.br' }, { ip: '10.2.0.1' });
  const unknown = await call('POST', '/auth/forgot', { email: 'ninguem@exemplo.br' }, { ip: '10.2.0.1' });
  assert.deepEqual(known, unknown);
  assert.equal((await call('GET', '/admin/stats', undefined, { as: admin })).data.resetRequests, 1);
  assert.equal((await call('GET', '/admin/users', undefined, { as: old })).status, 403);
  const { items } = (await call('GET', '/admin/users', undefined, { as: admin })).data;
  assert.equal(items[0].email, 'perdi@exemplo.br');
  const link = async () => (await call('POST', `/admin/users/${items[0].id}/reset-link`, {}, { as: admin })).data.token;
  assert.equal((await call('POST', '/admin/users/1/reset-link', {}, { as: admin })).status, 404, 'conta da equipe');
  const [first, second] = [await link(), await link()];
  const reset = (token, password = 'senha-nova-2') => call('POST', '/auth/reset', { token, password }, { ip: '10.2.0.2' });
  assert.equal((await reset(first)).status, 400, 'o link anterior deixa de valer');
  assert.equal((await reset(second, 'curta')).status, 400);
  assert.equal((await reset(second)).status, 200);
  assert.equal((await reset(second)).status, 400, 'uso único');
  assert.equal((await call('GET', '/auth/me', undefined, { as: old })).data.user, null);
  assert.equal((await login('perdi@exemplo.br', 'senha-nova-2')).status, 200);
  const third = await link();
  assert.equal(q('SELECT 1 FROM password_resets WHERE token_hash = ?', third).length, 0, 'o código não fica no banco');
  await stop();
  const d = new DatabaseSync(file);
  d.exec("UPDATE password_resets SET expires_at = '2020-01-01T00:00:00.000Z'");
  d.close();
  await start();
  assert.equal((await reset(third)).status, 400, 'expirado');
});

test('dados pessoais: baixar, corrigir o nome e excluir a conta', async () => {
  const c = await register('dados@exemplo.br', '10.1.0.3');
  await call('PUT', '/me/favorites', { kind: 'entity', target: '10' }, { as: c });
  await call('PATCH', '/me/favorites/entity/10', { note: 'minha nota' }, { as: c });
  assert.equal((await call('PATCH', '/me', { name: 'Ana Maria' }, { as: c })).data.user.name, 'Ana Maria');
  assert.equal((await call('PATCH', '/me', { name: ' ' }, { as: c })).status, 400);
  const { data } = await call('GET', '/me/export', undefined, { as: c });
  assert.equal(data.conta.nome, 'Ana Maria');
  assert.equal(data.favoritos[0].anotacao, 'minha nota');
  assert.ok(data.favoritos[0].nome);
  assert.doesNotMatch(JSON.stringify(data), /scrypt/);
  const [{ id }] = q("SELECT id FROM users WHERE username = 'dados@exemplo.br'");
  await call('POST', `/admin/users/${id}/reset-link`, {}, { as: admin });
  assert.equal((await call('DELETE', '/me', undefined, { as: c })).status, 200);
  for (const t of ['favorites', 'sessions', 'password_resets']) assert.equal(q(`SELECT 1 FROM ${t} WHERE user_id = ?`, id).length, 0, t);
});

test('contato de relato é apagado 180 dias depois de resolvido', async () => {
  for (const contact of ['antigo@exemplo.br', 'recente@exemplo.br']) await call('POST', '/reports', { message: 'nome errado', contact });
  for (const { id } of q("SELECT id FROM suggestions WHERE type = 'relato'")) await call('POST', `/admin/suggestions/${id}/approve`, {}, { as: admin });
  await stop();
  const d = new DatabaseSync(file);
  d.prepare("UPDATE suggestions SET resolved_at = ? WHERE payload LIKE '%antigo@%'").run(new Date(Date.now() - 181 * 864e5).toISOString());
  d.close();
  await start();
  const all = JSON.stringify([q('SELECT * FROM suggestions'), q('SELECT * FROM undo_log'), q('SELECT * FROM audit')]);
  assert.ok(!all.includes('antigo@exemplo.br'));
  assert.ok(all.includes('recente@exemplo.br'));
});

test('revisão: filtro de confiança, indícios e desfazer em lote', async () => {
  const list = async (s) => (await call('GET', `/admin/suggestions?type=duplicata&limit=100&${s}`, undefined, { as: admin })).data;
  const parts = await Promise.all(['alta', 'media', 'baixa'].map((c) => list(`conf=${c}`)));
  assert.ok(parts[0].items.every((s) => s.confidence >= 0.8) && parts[1].items.every((s) => s.confidence >= 0.6 && s.confidence < 0.8));
  assert.equal(parts.reduce((n, p) => n + p.total, 0), (await list('')).total);
  assert.ok(parts[0].items.every((s) => Number.isInteger(s.clues.places)));
  const before = q('SELECT COUNT(*) n FROM entities')[0].n;
  const ids = parts[0].items.slice(0, 5).map((s) => s.id);
  const r = await call('POST', '/admin/suggestions/bulk', { ids, action: 'approve' }, { as: admin });
  assert.deepEqual(r.data.errors, []);
  assert.equal(r.data.ok, 5);
  assert.equal(r.data.undo.length, 5);
  assert.ok(q('SELECT COUNT(*) n FROM entities')[0].n < before);
  assert.deepEqual((await call('POST', '/admin/audit/undo', { ids: r.data.undo }, { as: admin })).data, { ok: 5, error: null });
  assert.equal((await call('POST', '/admin/audit/undo', { ids: r.data.undo }, { as: admin })).status, 409);
  assert.equal(q('SELECT COUNT(*) n FROM entities')[0].n, before);
});
