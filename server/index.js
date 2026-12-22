// Servidor HTTP: API pública, API administrativa e arquivos do site.
import express from 'express';
import compression from 'compression';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { ensureAdmin, TEST_MODE } from './lib/auth.js';
import { scheduleBackups } from './lib/backup.js';
import { schedulePurge } from './lib/privacy.js';
import { initializeDatabase, upgradeDatabase } from './lib/init.js';
import publicRoutes from './routes/public.js';
import adminRoutes from './routes/admin.js';
import accountRoutes from './routes/account.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT) || 3000;

const db = openDb();
if (db.prepare('SELECT COUNT(*) n FROM records').get().n === 0) {
  console.info('Banco vazio: importando a planilha (isso leva alguns segundos)...');
  initializeDatabase(db);
}
upgradeDatabase(db);
ensureAdmin();
scheduleBackups();
schedulePurge();

const app = express();
// Só confiar no endereço informado por um proxy quando houver um de fato
// (ex.: TRUST_PROXY=1 no Render/Railway); senão o limite de tentativas seria burlável.
app.set('trust proxy', Number(process.env.TRUST_PROXY) || false);
app.disable('x-powered-by');
app.use(compression());
app.use(express.json({ limit: '1mb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use('/api/admin', adminRoutes);
app.use('/api', accountRoutes);
app.use('/api', publicRoutes);
app.use('/api', (req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));

if (fs.existsSync(DIST)) {
  app.use(express.static(DIST, { index: false, maxAge: '7d', setHeaders: (res, file) => { if (file.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache'); } }));
  app.get('/{*path}', (req, res) => res.sendFile(path.join(DIST, 'index.html')));
} else {
  app.get('/', (req, res) => res.type('text').send('API no ar. Rode "npm run dev" para o site em desenvolvimento ou "npm run build" para gerar o site.'));
}

app.use((err, req, res, _next) => {
  if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'Requisição inválida.' });
  console.error(err);
  res.status(500).json({ error: 'Erro interno no servidor.' });
});

app.listen(PORT, TEST_MODE ? '127.0.0.1' : process.env.HOST || undefined, () => console.info(`Histórias Atlânticas rodando em http://localhost:${PORT}`));
