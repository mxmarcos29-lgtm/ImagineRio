// Testa pela API: login, validações, mesclagem, desfazer, vínculos e cópias.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'historias-api-'));
const file = path.join(tmp, 't.db');
const PORT = 20000 + (process.pid % 20000);
const base = `http://127.0.0.1:${PORT}/api`;
let srv;
let out = '';
let cookie = '';

async function start(args = [], env = {}) {
  out = '';
  srv = spawn(process.execPath, ['server/index.js', ...args], { cwd: ROOT, env: { ...process.env, NODE_ENV: '', ADMIN_PASSWORD: '', TRUST_PROXY: '', DB_PATH: file, PORT, ...env } });
  srv.stdout.on('data', (d) => { out += d; });
  srv.stderr.on('data', (d) => { out += d; });
  for (let i = 0; i < 200 && !out.includes('rodando em'); i++) await new Promise((r) => setTimeout(r, 50));
  assert.match(out, /rodando em/, out);
}
const stop = () => new Promise((r) => { srv.once('exit', r); srv.kill(); });
async function call(method, url, body, { as = cookie, headers = {} } = {}) {
  const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', 'x-requested-with': 'historias-atlanticas', cookie: as, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, cookie: res.headers.get('set-cookie')?.split(';')[0], data: text && text[0] === '{' ? JSON.parse(text) : text };
}
const login = (username, password, headers) => call('POST', '/auth/login', { username, password }, { as: '', headers });
const TRACKED = ['records', 'entities', 'relationships', 'suggestions', 'streets', 'street_aliases', 'favorites', 'entity_redirects'];
function snapshot() {
  const d = new DatabaseSync(file, { readOnly: true });
  const s = Object.fromEntries(TRACKED.map((t) => [t, JSON.stringify(d.prepare(`SELECT * FROM ${t}`).all().map((r) => JSON.stringify(r)).sort())]));
  d.close();
  return s;
}
const q = (sql, ...a) => { const d = new DatabaseSync(file, { readOnly: true }); const r = d.prepare(sql).all(...a); d.close(); return r; };
const lastAudit = async () => (await call('GET', '/admin/audit')).data.items[0];
const undo = async () => call('POST', `/admin/audit/${(await lastAudit()).id}/undo`);

before(async () => { await start(['--teste']); cookie = (await login('admin', 'admin')).cookie; assert.ok(cookie); });
after(async () => { if (srv.exitCode === null) await stop(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('anos inválidos são recusados sem alterar nada', async () => {
  const old = snapshot();
  for (const year of [3000, 'abc', 1860.5, 0]) assert.equal((await call('PATCH', '/admin/records/1', { year })).status, 400, String(year));
  const [r] = q('SELECT id FROM relationships LIMIT 1');
  assert.equal((await call('PATCH', `/admin/relationships/${r.id}`, { startYear: 1870, endYear: 1860 })).status, 400);
  const [s] = q("SELECT id FROM suggestions WHERE type = 'ano' LIMIT 1");
  assert.equal((await call('POST', `/admin/suggestions/${s.id}/approve`, { value: 3000 })).status, 400);
  assert.deepEqual(snapshot(), old);
});

test('mesclar leva favoritos e links; desfazer devolve tudo', async () => {
  const [s] = q("SELECT id, payload FROM suggestions WHERE type = 'duplicata' ORDER BY confidence DESC LIMIT 1");
  const { a, b } = JSON.parse(s.payload);
  const [{ slug }] = q('SELECT slug FROM entities WHERE id = ?', b);
  const ana = (await call('POST', '/auth/register', { name: 'Ana', email: 'ana@ex.com', password: 'senha-longa' }, { as: '' })).cookie;
  const bia = (await call('POST', '/auth/register', { name: 'Bia', email: 'bia@ex.com', password: 'senha-longa' }, { as: '' })).cookie;
  for (const [who, id, note] of [[ana, b, "nota d'Ana"], [bia, a, 'um'], [bia, b, 'dois']]) {
    await call('PUT', '/me/favorites', { kind: 'entity', target: b === id ? b : a }, { as: who });
    await call('PATCH', `/me/favorites/entity/${id}`, { note }, { as: who });
  }
  const old = snapshot();
  assert.equal((await call('POST', `/admin/suggestions/${s.id}/approve`, { keep: a })).status, 200);
  const favs = async (who) => (await call('GET', '/me/favorites', undefined, { as: who })).data.items;
  assert.deepEqual((await favs(ana)).map((f) => [f.target, f.note]), [[String(a), "nota d'Ana"]]);
  assert.deepEqual((await favs(bia)).map((f) => [f.target, f.note]), [[String(a), 'um\ndois']]);
  assert.equal((await call('GET', `/entities/${slug}`)).data.entity.id, a);
  assert.equal((await call('GET', `/entities/${b}`)).data.entity.id, a);

  // anotação escrita depois da mesclagem não pode ser perdida ao desfazer
  await call('PATCH', `/me/favorites/entity/${a}`, { note: 'escrita depois' }, { as: ana });
  assert.equal((await undo()).status, 200);
  assert.deepEqual((await favs(ana)).map((f) => [f.target, f.note]), [[String(b), 'escrita depois']]);
  assert.deepEqual((await favs(bia)).map((f) => f.target).sort(), [String(a), String(b)].sort());
  const now = snapshot();
  for (const t of TRACKED.filter((x) => x !== 'favorites')) assert.equal(now[t], old[t], t);
});

test('cada ação da administração pode ser desfeita', async () => {
  const [rel] = q("SELECT id, a_id, b_id FROM relationships WHERE type = 'socio' LIMIT 1");
  const [big] = q('SELECT entity_id id, COUNT(*) n FROM records GROUP BY entity_id ORDER BY n DESC LIMIT 1');
  const [one] = q('SELECT MIN(id) id, entity_id FROM records GROUP BY entity_id HAVING COUNT(*) = 1 LIMIT 1');
  const recs = q('SELECT id FROM records WHERE entity_id = ? LIMIT 2', big.id).map((r) => r.id);
  const pend = (t) => q("SELECT id FROM suggestions WHERE type = ? AND status = 'pendente' LIMIT 1", t)[0].id;
  const steps = [
    ['PATCH', '/admin/records/1', { name: "D'Ávila; \"x\"", address: 'Rua do Ouvidor, n.º 9', year: 1850 }],
    ['PATCH', `/admin/records/${one.id}`, { entityId: big.id }],
    ['PATCH', '/admin/records/1', { entityId: 'novo' }],
    ['PATCH', `/admin/entities/${big.id}`, { name: 'Outro', notes: 'linha 1\nlinha 2' }],
    ['POST', `/admin/entities/${big.id}/split`, { recordIds: recs }],
    ['POST', '/admin/relationships', { aId: 1, bId: 2, type: 'familia', startYear: 1850 }],
    ['PATCH', `/admin/relationships/${rel.id}`, { type: 'outro' }],
    ['DELETE', `/admin/relationships/${rel.id}`],
    ['POST', '/admin/streets', { name: 'Rua Nova de Teste', geom: [[-22.9, -43.18]], aliasKeys: ['rua mangeiras'] }],
    ['PATCH', '/admin/streets/rua-direita', { geom: [[-22.9, -43.18], [-22.905, -43.175]] }],
    ['POST', '/admin/streets/rua-direita/aliases', { label: 'Rua Torta' }],
    ['POST', `/admin/suggestions/${pend('ano')}/approve`, {}],
    ['POST', `/admin/suggestions/${pend('logradouro')}/reject`, {}],
    ['POST', `/admin/suggestions/${pend('repetido')}/approve`, {}],
    ['POST', `/admin/suggestions/${pend('vinculo')}/approve`, { relType: 'outro' }],
  ];
  const old = snapshot();
  for (const [m, u, b] of steps) {
    const r = await call(m, u, b);
    assert.ok(r.status < 300, `${m} ${u}: ${JSON.stringify(r.data)}`);
    assert.notDeepEqual(snapshot(), old, `${m} ${u} não alterou nada`);
    const un = await undo();
    assert.equal(un.status, 200, `${m} ${u}: ${JSON.stringify(un.data)}`);
    assert.deepEqual(snapshot(), old, `${m} ${u} não voltou ao que era`);
  }
});

test('desfazer exige começar pela alteração mais nova', async () => {
  await call('PATCH', '/admin/records/5', { name: 'Primeiro' });
  const first = (await lastAudit()).id;
  await call('PATCH', '/admin/records/5', { name: 'Segundo' });
  assert.equal((await call('POST', `/admin/audit/${first}/undo`)).status, 409);
  assert.equal((await undo()).status, 200);
  assert.equal((await call('POST', `/admin/audit/${first}/undo`)).status, 200);
  assert.equal((await call('POST', `/admin/audit/${first}/undo`)).status, 409);
});

test('vínculo recusado ou corrigido não volta na reanálise', async () => {
  const [x, y] = q("SELECT id, a_id, b_id FROM relationships WHERE type = 'socio' AND status = 'sugerida' LIMIT 2");
  await call('PATCH', `/admin/relationships/${x.id}`, { type: 'outro' });
  await call('PATCH', `/admin/relationships/${x.id}`, { status: 'rejeitada' });
  await call('PATCH', `/admin/relationships/${y.id}`, { swap: true });
  assert.equal((await call('POST', '/admin/reanalyze')).status, 200);
  for (const r of [x, y]) assert.equal(q('SELECT id FROM relationships WHERE (a_id = ? AND b_id = ?) OR (a_id = ? AND b_id = ?)', r.a_id, r.b_id, r.b_id, r.a_id).length, 1);
});

test('cópia de segurança, download restrito e restauração', async () => {
  const { data } = await call('POST', '/admin/backups');
  assert.equal((await call('GET', `/admin/backups/${data.name}`, undefined, { as: '' })).status, 401);
  assert.equal((await call('GET', '/admin/backups/..%2Ft.db')).status, 404);
  assert.equal((await call('GET', `/admin/backups/${data.name}`)).status, 200);
  await call('PATCH', '/admin/records/9', { name: 'Depois da cópia' });
  await stop();
  const r = spawnSync(process.execPath, ['scripts/restore.js', data.name], { cwd: ROOT, env: { ...process.env, DB_PATH: file } });
  assert.equal(r.status, 0, String(r.stderr));
  assert.notEqual(q('SELECT name FROM records WHERE id = 9')[0].name, 'Depois da cópia');
});

test('fora do modo de teste admin/admin não entra e o limite não é burlável', async () => {
  await start();
  const pass = out.match(/Nova senha do usuário "admin": (\S+)/)?.[1];
  assert.ok(pass, out);
  assert.equal((await call('GET', '/admin/stats')).status, 401, 'sessão antiga encerrada');
  assert.equal((await login('admin', 'admin')).status, 401);
  assert.equal((await login('admin', pass)).status, 200);
  const codes = [];
  for (let i = 0; i < 9; i++) codes.push((await login('x', 'y', { 'x-forwarded-for': `10.0.0.${i}` })).status);
  assert.equal(codes.at(-1), 429);
  const bad = await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{x' });
  assert.equal(bad.status, 400);
});
