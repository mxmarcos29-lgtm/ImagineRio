// Análise automática dos registros:
//  1. agrupa registros em "entidades" (pessoas, firmas, instituições);
//  2. detecta possíveis duplicatas e erros de digitação;
//  3. detecta vínculos (sociedades, sucessões, firmas reorganizadas);
//  4. gera a fila de sugestões para a revisão dos administradores.
// Nada aqui apaga decisões já tomadas pelos administradores.

import { nameKey, nameTokens, significantTokens, similarity, compatibleNames, slugify, stripAccents } from './text.js';
import { now } from '../db.js';
import { categoryInfo } from './categories.js';

const EMPTY_NAME = /^\s*\**\s*$/;

// ---------------------------------------------------------------------------
// Tipo de entidade
// ---------------------------------------------------------------------------
const PRODUCT_RE = /^(agua|água|aguas|balsamo|bálsamo|pilulas|pílulas|xarope|pomada|oleo|óleo|vinho|elixir|cerveja|bolos|pó |pós |pastilhas|capsulas|cápsulas|essencia|essência|remedio|remédio|remedios|licor|tintura|unguento|injec|opiato|chocolate|pasta|graos|grãos|papel|cigarr|extracto|sabonete|vinagre|tisana|panacea|salsaparrilha|rob |especifico|específico|liquido|líquido|dragea|drágea|perolas|pérolas|sabão|sabao|vermifugo|vermífugo|lictor|odontalgico|tonico|tônico|depurativo|peitoral|purgativo|po de|pós de|antidoto|antídoto|cosmetico|cosmético|tinta|oleos|óleos|xaropes|fumigação|cha |chá )/i;
const INSTITUTION_RE = /casa de sa[uú]de|hospital|hosp[ií]cio|\bordem\b|irmandade|consult[oó]rio|companhia|\bimperial\b|instituto|sociedade|laborat[oó]rio|pharmacia|farm[aá]cia|botica|dep[oó]sito|ag[eê]ncia|f[aá]brica|estabelecimento|gabinete|enfermaria|escola|associa[cç]|santa casa|dispens[aá]rio|empreza|empresa|clinica|cl[ií]nica|policlinica|asylo|asilo|recolhimento|lazaros/i;
const FIRM_TAIL_RE = /(?:,?\s*(?:&|\be)\s*(?:c\.?\s*[ªa]?\.?|cia\.?|comp\.?|companhia)\s*)$/i;
const FAMILY_RE = /\b(irm[aã]os?|filhos?|sobrinhos?|s[oó]cios?|successores|sucessores|genro)\b/i;

export function isFirmName(name) {
  const n = name.trim();
  if (/&/.test(n) || FIRM_TAIL_RE.test(n)) return true;
  if (/\b(irm[aã]os|filhos|sobrinhos|successores|sucessores)\b/i.test(n)) return true;
  const m = n.split(/\s+e\s+/i);
  if (m.length === 2 && !/\b(dr|d|m\.?me|madame)\.?\s/i.test(n)) {
    const l = m[0].trim().split(/\s+/).length;
    const r = m[1].trim().split(/\s+/).length;
    if (l <= 2 && r <= 3) return true;
  }
  return false;
}

export function detectKind(name, category) {
  if (!name || EMPTY_NAME.test(name)) return 'pessoa';
  if (category === 'Depósito de Drogas' && PRODUCT_RE.test(stripAccents(name).toLowerCase() + ' ')) return 'produto';
  if (PRODUCT_RE.test(name + ' ') && category === 'Depósito de Drogas') return 'produto';
  if (isFirmName(name)) return 'firma';
  if (INSTITUTION_RE.test(name) || category === 'Casa de Saúde') return 'instituicao';
  return 'pessoa';
}

/** Sócios citados no nome de uma firma: "Vieira Braga Filho & Faria" -> ["Vieira Braga Filho", "Faria"]. */
export function firmParts(name) {
  let n = name.replace(/\(.*?\)/g, ' ').replace(FIRM_TAIL_RE, '').trim();
  const hasCompany = n !== name.replace(/\(.*?\)/g, ' ').trim();
  const raw = n.split(/\s*&\s*|\s*,\s*|\s+e\s+/i).map((s) => s.trim()).filter(Boolean);
  const parts = [];
  for (let p of raw) {
    const widow = /^vi[uú]va\s+/i.test(p);
    p = p.replace(/^vi[uú]va\s+/i, '');
    if (FAMILY_RE.test(p) && p.split(/\s+/).length <= 2 && !/\w+\s+filho$/i.test(p)) continue; // "Filhos", "Irmão"
    if (/^(c\.?ª?|cia\.?|comp\.?|companhia)$/i.test(p)) continue;
    const key = nameKey(p);
    if (!key || key.length < 3) continue;
    parts.push({ text: p, key, tokens: significantTokens(p), widow });
  }
  return { parts, hasCompany, hasFamily: FAMILY_RE.test(name) };
}

function displayName(names) {
  const c = new Map();
  for (const n of names) {
    const t = n.replace(/\s+/g, ' ').replace(/[\s,.;]+$/, (m) => (m.includes('.') && /\b[A-Z]\.?$/.test(n) ? '.' : '')).trim();
    c.set(t, (c.get(t) || 0) + 1);
  }
  return [...c.entries()].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0][0];
}

// ---------------------------------------------------------------------------
// 1. Agrupamento inicial (executado apenas na criação do banco)
// ---------------------------------------------------------------------------
export function buildEntities(db) {
  const recs = db.prepare('SELECT id, category, year, name, address FROM records').all();
  const locs = db.prepare('SELECT record_id, street_id, street_key, number FROM locations WHERE idx = 0').all();
  const locBy = new Map(locs.map((l) => [l.record_id, l]));

  const keyOf = (r) => {
    if (EMPTY_NAME.test(r.name)) {
      const l = locBy.get(r.id);
      return `anon:${l ? `${l.street_id || l.street_key}:${l.number ?? ''}` : r.address}`;
    }
    return nameKey(r.name) || `raw:${r.name}`;
  };

  // clusters por (chave do nome, categoria)
  const clusters = new Map();
  for (const r of recs) {
    const k = keyOf(r);
    const ck = `${k}\u0000${r.category}`;
    if (!clusters.has(ck)) clusters.set(ck, { key: k, category: r.category, recs: [] });
    clusters.get(ck).recs.push(r);
  }

  // une clusters de categorias diferentes com o mesmo nome quando compartilham endereço
  const byKey = new Map();
  for (const c of clusters.values()) {
    if (!byKey.has(c.key)) byKey.set(c.key, []);
    byKey.get(c.key).push(c);
  }
  const groups = [];
  const homonyms = [];
  for (const [k, cs] of byKey) {
    if (cs.length === 1) { groups.push(cs); continue; }
    const addrSet = (c) => new Set(c.recs.map((r) => {
      const l = locBy.get(r.id);
      return l && l.number != null ? `${l.street_id || l.street_key}:${l.number}` : null;
    }).filter(Boolean));
    const parent = cs.map((_, i) => i);
    const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    const sample = cs[0].recs[0];
    const kind0 = detectKind(sample.name, sample.category);
    // firmas e instituições têm nomes distintivos; pessoas só com nome longo
    const distinctive = significantTokens(k).length >= 4 || k.startsWith('anon:') || kind0 === 'firma' || kind0 === 'instituicao';
    for (let i = 0; i < cs.length; i++) {
      for (let j = i + 1; j < cs.length; j++) {
        const a = addrSet(cs[i]);
        const shared = [...addrSet(cs[j])].some((x) => a.has(x));
        if (shared || distinctive) parent[find(i)] = find(j);
      }
    }
    const g = new Map();
    cs.forEach((c, i) => {
      const root = find(i);
      if (!g.has(root)) g.set(root, []);
      g.get(root).push(c);
    });
    const list = [...g.values()];
    groups.push(...list);
    if (list.length > 1) homonyms.push(list);
  }

  const insE = db.prepare('INSERT INTO entities(slug, name, kind, name_key, created_at, updated_at) VALUES(?,?,?,?,?,?)');
  const upd = db.prepare('UPDATE records SET entity_id = ? WHERE id = ?');
  const slugs = new Set();
  const groupEntity = new Map();
  db.exec('BEGIN');
  try {
    for (const g of groups) {
      const rs = g.flatMap((c) => c.recs);
      const anon = g[0].key.startsWith('anon:');
      const name = anon ? `Sem nome — ${rs[0].address || 'endereço desconhecido'}` : displayName(rs.map((r) => r.name));
      const kinds = rs.map((r) => detectKind(r.name, r.category));
      const kind = ['produto', 'firma', 'instituicao', 'pessoa'].find((k) => kinds.filter((x) => x === k).length * 2 >= kinds.length) || 'pessoa';
      let slug = slugify(name) || 'registro';
      if (slugs.has(slug)) { let i = 2; while (slugs.has(`${slug}-${i}`)) i++; slug = `${slug}-${i}`; }
      slugs.add(slug);
      const t = now();
      const { lastInsertRowid } = insE.run(slug, name, kind, g[0].key, t, t);
      for (const r of rs) upd.run(lastInsertRowid, r.id);
      groupEntity.set(g, Number(lastInsertRowid));
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  // homônimos em categorias diferentes viram sugestões de revisão
  const hom = homonyms.map((list) => list.map((g) => groupEntity.get(g)));
  db.prepare("INSERT INTO meta(key, value) VALUES('homonyms', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify(hom));
  return groups.length;
}

// ---------------------------------------------------------------------------
// Perfil resumido das entidades para a análise
// ---------------------------------------------------------------------------
let STREET_NAMES = new Map();

function loadEntityStats(db) {
  STREET_NAMES = new Map(db.prepare('SELECT id, name FROM streets').all().map((r) => [r.id, r.name]));
  const ents = new Map();
  for (const e of db.prepare('SELECT id, name, kind, name_key FROM entities').all()) {
    ents.set(e.id, { ...e, tokens: significantTokens(e.name), years: new Set(), catYears: new Set(), cats: new Set(), addrs: [], names: new Set(), ads: [] });
  }
  const rows = db.prepare(`SELECT r.id, r.entity_id, r.year, r.category, r.name, r.ad, l.street_id, l.street_key, l.number
    FROM records r LEFT JOIN locations l ON l.record_id = r.id WHERE r.hidden = 0`).all();
  for (const r of rows) {
    const e = ents.get(r.entity_id);
    if (!e) continue;
    if (r.year) { e.years.add(r.year); e.catYears.add(`${r.category}:${r.year}`); }
    e.cats.add(r.category);
    e.names.add(r.name);
    if (r.ad) e.ads.push(r.ad);
    if (r.street_id || r.street_key) e.addrs.push({ s: r.street_id || r.street_key, n: r.number, y: r.year });
  }
  for (const e of ents.values()) {
    const ys = [...e.years].sort((a, b) => a - b);
    e.first = ys[0];
    e.last = ys[ys.length - 1];
  }
  return ents;
}

function sharedAddress(a, b, tol = 2) {
  for (const x of a.addrs) {
    if (x.n == null) continue;
    for (const y of b.addrs) {
      if (x.s === y.s && x.n === y.n && (x.y == null || y.y == null || Math.abs(x.y - y.y) <= tol)) return `${STREET_NAMES.get(x.s) || x.s}, n.º ${x.n}`;
    }
  }
  return null;
}

function coOccur(a, b) {
  for (const cy of a.catYears) if (b.catYears.has(cy)) return true;
  return false;
}

// ---------------------------------------------------------------------------
// 2. Possíveis duplicatas / erros de digitação nos nomes
// ---------------------------------------------------------------------------
function findDuplicates(ents) {
  const list = [...ents.values()].filter((e) => !e.name_key?.startsWith('anon:'));
  const freq = new Map();
  for (const e of list) for (const t of new Set(e.tokens)) freq.set(t, (freq.get(t) || 0) + 1);
  const common = new Set([...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 35).map(([t]) => t));
  const blocks = new Map();
  const add = (k, e) => { if (!blocks.has(k)) blocks.set(k, []); blocks.get(k).push(e); };
  for (const e of list) {
    const toks = new Set(e.tokens);
    for (const t of toks) if (!common.has(t) && t.length >= 3) add(`t:${t}`, e);
    // bloqueio adicional: último sobrenome + inicial do primeiro nome (pega erros no sobrenome raro)
    if (e.tokens.length >= 2) add(`f:${e.tokens[0].slice(0, 3)}:${e.tokens.length}:${e.tokens[e.tokens.length - 1][0]}`, e);
  }
  const seen = new Set();
  const out = [];
  for (const members of blocks.values()) {
    if (members.length > 400) continue;
    for (let i = 0; i < members.length; i++) {
      for (let j = i + 1; j < members.length; j++) {
        const a = members[i];
        const b = members[j];
        if (a.id === b.id) continue;
        const pk = a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
        if (seen.has(pk)) continue;
        seen.add(pk);
        if ((a.kind === 'firma') !== (b.kind === 'firma')) continue;
        if (a.kind === 'produto' || b.kind === 'produto') {
          if (a.kind !== b.kind) continue;
        }
        const ka = a.name_key;
        const kb = b.name_key;
        if (!ka || !kb || ka === kb) continue; // nomes idênticos: tratados como homônimos
        const sim = similarity(ka, kb);
        const compat = compatibleNames(a.tokens, b.tokens);
        if (sim < 0.84 && !compat) continue;
        const shared = sharedAddress(a, b);
        const sameCat = [...a.cats].some((c) => b.cats.has(c));
        const together = coOccur(a, b);
        let conf;
        let reason;
        if (sim >= 0.84 && Math.min(ka.length, kb.length) >= 6) {
          conf = 0.45 + (shared ? 0.35 : 0) + (sameCat ? 0.1 : 0) + (sim >= 0.93 ? 0.1 : 0) - (together && !shared ? 0.35 : 0);
          reason = 'grafia muito parecida (possível erro de digitação)';
        } else if (compat) {
          conf = 0.3 + (shared ? 0.45 : 0) + (sameCat ? 0.1 : 0) - (together && !shared ? 0.35 : 0);
          reason = 'nome abreviado ou incompleto compatível';
        } else continue;
        // primeiro nome totalmente diferente (ex.: Francisco x Graciano): provavelmente parentes
        const fa = a.tokens[0] || '';
        const fb = b.tokens[0] || '';
        if (fa.length > 2 && fb.length > 2 && similarity(fa, fb) < 0.6 && a.tokens.length > 1 && b.tokens.length > 1) conf -= 0.25;
        if (conf < 0.5) continue;
        out.push({ a, b, conf: Math.min(0.98, conf), reason, shared, sim });
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 3. Vínculos: sociedades, sucessões, firmas reorganizadas, responsáveis
// ---------------------------------------------------------------------------
function findRelationships(ents) {
  const byKey = new Map();
  const bySurname = new Map();
  const firmsByPart = new Map();
  for (const e of ents.values()) {
    if (!byKey.has(e.name_key)) byKey.set(e.name_key, []);
    byKey.get(e.name_key).push(e);
    if (e.kind === 'pessoa' && e.tokens.length) {
      const s = e.tokens[e.tokens.length - 1];
      if (!bySurname.has(s)) bySurname.set(s, []);
      bySurname.get(s).push(e);
    }
  }
  const firms = [...ents.values()].filter((e) => e.kind === 'firma');
  for (const f of firms) {
    f.fp = firmParts(f.name);
    for (const p of f.fp.parts) {
      if (!firmsByPart.has(p.key)) firmsByPart.set(p.key, []);
      firmsByPart.get(p.key).push(f);
    }
  }
  const rels = [];
  const push = (r) => rels.push(r);
  const span = (e) => [e.first, e.last];

  for (const f of firms) {
    for (const p of f.fp.parts) {
      // a) pessoa com o nome completo igual à parte do nome da firma
      for (const e of byKey.get(p.key) || []) {
        if (e.id === f.id || e.kind === 'firma') continue;
        const shared = sharedAddress(e, f, 4);
        const single = p.tokens.length < 2;
        let conf = single ? 0.5 : 0.8;
        if (shared) conf += 0.15;
        if (single && !shared && ![...e.cats].some((c) => f.cats.has(c))) continue;
        const type = p.widow ? 'sucessao' : 'socio';
        push({ a: e, b: f, type, conf, evidence: `O nome "${p.text}" aparece na razão social "${f.name}"${shared ? ` e ambos registram o endereço ${shared}` : ''}${p.widow ? ' (viúva que assume o negócio)' : ''}.` });
      }
      // b) pessoa cujo sobrenome é a parte (ex.: "Rocha" em "Rocha & Vieira Braga") e com endereço em comum
      if (p.tokens.length <= 2) {
        const last = p.tokens[p.tokens.length - 1];
        for (const e of bySurname.get(last) || []) {
          if (e.id === f.id || e.name_key === p.key) continue;
          const toks = e.tokens;
          const tail = toks.slice(-p.tokens.length).join(' ');
          if (tail !== p.tokens.join(' ')) continue;
          const shared = sharedAddress(e, f, 3);
          if (!shared) continue;
          push({ a: e, b: f, type: p.widow ? 'sucessao' : 'socio', conf: 0.6, evidence: `O sobrenome "${p.text}" aparece em "${f.name}" e ambos registram o endereço ${shared}.` });
        }
      }
      // c) outras firmas com o mesmo sócio (reorganização / nova sociedade)
      for (const g of firmsByPart.get(p.key) || []) {
        if (g.id <= f.id) continue;
        if (g.name_key === f.name_key) continue;
        const shared = sharedAddress(f, g, 3);
        if (!shared && p.tokens.length < 2) continue;
        const [x, y] = (f.first ?? 0) <= (g.first ?? 0) ? [f, g] : [g, f];
        push({ a: x, b: y, type: 'reorganizacao', conf: shared ? 0.75 : 0.55, evidence: `As firmas "${x.name}" e "${y.name}" compartilham o sócio "${p.text}"${shared ? ` e o endereço ${shared}` : ''}.` });
      }
    }
  }

  // d) consultórios / casas de saúde dirigidos por um médico
  for (const e of ents.values()) {
    if (e.kind !== 'instituicao') continue;
    const m = e.name.match(/(?:\bdo|\bda|\bde|dirigido pel[oa]|a cargo d[oa])\s+(?:dr\.?|doutor|drs\.?)\s+(.+)$/i);
    if (!m) continue;
    const k = nameKey(`Dr. ${m[1]}`);
    const toks = significantTokens(m[1]);
    const cands = (byKey.get(k) || []).filter((x) => x.kind === 'pessoa');
    if (!cands.length && toks.length) {
      for (const x of bySurname.get(toks[toks.length - 1]) || []) {
        if (compatibleNames(toks, x.tokens) && [...x.cats].some((c) => c === 'Médicos e Cirurgiões')) cands.push(x);
      }
    }
    if (cands.length > 3) continue;
    for (const x of cands) {
      push({ a: x, b: e, type: 'responsavel', conf: cands.length === 1 ? 0.8 : 0.55, evidence: `"${e.name}" cita o nome de ${x.name}.` });
    }
  }

  // e) "Successores de ..." nos anúncios
  for (const e of ents.values()) {
    for (const ad of e.ads) {
      const m = ad.match(/success?ores?\s+d[eoa]s?\s+([^.,;()]+)/i);
      if (!m) continue;
      const k = nameKey(m[1]);
      const toks = significantTokens(m[1]);
      const cands = [...(byKey.get(k) || [])];
      if (!cands.length && toks.length === 1) {
        for (const x of ents.values()) if (x.tokens[x.tokens.length - 1] === toks[0] && x.id !== e.id && x.first <= e.first) cands.push(x);
      }
      for (const x of cands.slice(0, 3)) {
        if (x.id === e.id) continue;
        push({ a: x, b: e, type: 'sucessao', conf: 0.7, evidence: `O anúncio de "${e.name}" diz: "${m[0].trim()}".` });
      }
      break;
    }
  }

  // anos do vínculo: período em que a firma/instituição aparece (interseção quando possível)
  return rels.map((r) => {
    const [fa, la] = span(r.a);
    const [fb, lb] = span(r.b);
    let start = fb;
    let end = lb;
    if (r.type === 'reorganizacao' || r.type === 'sucessao') {
      start = fb; end = lb;
    } else if (r.type === 'responsavel') {
      start = Math.max(fa ?? fb, fb); end = Math.min(la ?? lb, lb);
      if (start > end) { start = fb; end = lb; }
    }
    return { ...r, start, end, conf: Math.min(0.97, r.conf) };
  });
}

// ---------------------------------------------------------------------------
// 4. Orquestração: gera/atualiza sugestões e vínculos automáticos
// ---------------------------------------------------------------------------
export function analyze(db) {
  const t0 = Date.now();
  const ents = loadEntityStats(db);
  const generated = new Set();
  const insS = db.prepare(`INSERT INTO suggestions(key, type, title, payload, confidence, status, created_at)
    VALUES(?,?,?,?,?, 'pendente', ?) ON CONFLICT(key) DO UPDATE SET
      payload = CASE WHEN suggestions.status = 'pendente' THEN excluded.payload ELSE suggestions.payload END,
      title = CASE WHEN suggestions.status = 'pendente' THEN excluded.title ELSE suggestions.title END,
      confidence = CASE WHEN suggestions.status = 'pendente' THEN excluded.confidence ELSE suggestions.confidence END`);
  const sug = (key, type, title, payload, conf) => {
    generated.add(key);
    insS.run(key, type, title, JSON.stringify(payload), Math.round(conf * 100) / 100, now());
  };

  db.exec('BEGIN');
  try {
    // --- duplicatas
    for (const d of findDuplicates(ents)) {
      const [x, y] = d.a.name_key < d.b.name_key ? [d.a, d.b] : [d.b, d.a];
      sug(`dup:${x.name_key}|${y.name_key}`, 'duplicata', `"${x.name}" e "${y.name}" podem ser a mesma ${x.kind === 'firma' ? 'firma' : x.kind === 'instituicao' ? 'instituição' : 'pessoa'}`,
        { a: x.id, b: y.id, reason: d.reason, shared: d.shared, similarity: Math.round(d.sim * 100) / 100 }, d.conf);
    }
    // --- homônimos em categorias diferentes (do agrupamento inicial)
    const hom = JSON.parse(db.prepare("SELECT value FROM meta WHERE key = 'homonyms'").get()?.value || '[]');
    for (const ids of hom) {
      const es = ids.map((id) => ents.get(id)).filter(Boolean);
      for (let i = 0; i < es.length; i++) {
        for (let j = i + 1; j < es.length; j++) {
          const [x, y] = es[i].id < es[j].id ? [es[i], es[j]] : [es[j], es[i]];
          sug(`hom:${x.id}|${y.id}`, 'duplicata', `"${x.name}" aparece em categorias diferentes (${[...x.cats].join(', ')} / ${[...y.cats].join(', ')})`,
            { a: x.id, b: y.id, reason: 'mesmo nome em categorias diferentes, sem endereço em comum', shared: null }, 0.5);
        }
      }
    }

    // --- anos divergentes da referência (agrupados por categoria/ano/referência)
    const recs = db.prepare('SELECT id, year, reference, category, name FROM records WHERE hidden = 0').all();
    const yearGroups = new Map();
    for (const r of recs) {
      const m = r.reference.match(/\b(18\d\d)\b/);
      const refYear = m ? Number(m[1]) : null;
      if (!refYear || r.year === refYear) continue;
      const gk = `${r.category}|${r.year ?? 'sem'}|${refYear}`;
      if (!yearGroups.has(gk)) yearGroups.set(gk, { category: r.category, from: r.year ?? null, to: refYear, records: [] });
      yearGroups.get(gk).records.push(r.id);
    }
    for (const [gk, g] of yearGroups) {
      const n = g.records.length;
      const what = n === 1 ? '1 registro' : `${n} registros`;
      const title = g.from == null
        ? `${what} de ${g.category} sem ano: a referência indica ${g.to}`
        : `${what} de ${g.category} com ano ${g.from}, mas a referência cita o Almanak de ${g.to}`;
      const conf = g.from == null ? 0.9 : Math.abs(g.to - g.from) === 1 ? 0.55 : 0.75;
      sug(`ano:${gk}`, 'ano', title, { records: g.records, field: 'year', from: g.from, to: g.to, category: g.category }, conf);
    }

    // --- linhas repetidas: mesma lista, ano, perfil e endereço
    const rows = db.prepare(`SELECT r.id, r.year, r.category, r.name, r.address, r.ad, r.entity_id,
        (SELECT GROUP_CONCAT(k, '|') FROM (SELECT IFNULL(l.street_id, l.street_key) || ':' || IFNULL(l.number, '') || l.suffix || ':' || IFNULL(l.complement, '') k
          FROM locations l WHERE l.record_id = r.id ORDER BY l.idx)) place
      FROM records r WHERE r.hidden = 0 AND r.year IS NOT NULL ORDER BY r.id`).all();
    const reps = new Map();
    for (const r of rows) {
      const k = `${r.category}|${r.year}|${r.entity_id}|${r.place || r.address}`;
      if (!reps.has(k)) reps.set(k, []);
      reps.get(k).push(r);
    }
    for (const g of reps.values()) {
      if (g.length < 2) continue;
      const exact = g.every((r) => r.name === g[0].name && r.address === g[0].address && r.ad === g[0].ad);
      // fica a linha com o anúncio mais completo
      const keep = [...g].sort((a, b) => b.ad.length - a.ad.length || a.id - b.id)[0];
      sug(`rep:${g.map((r) => r.id).join(',')}`, 'repetido', `“${keep.name}” aparece ${g.length} vezes em ${keep.category} de ${keep.year}, no mesmo endereço`,
        { records: g.map((r) => r.id), keep: keep.id, exact }, exact ? 0.95 : 0.75);
    }

    // --- lista inteira copiada na aba de outro ofício (mesmos nomes, endereços e página)
    const entry = new Map();
    const size = new Map();
    for (const r of db.prepare('SELECT id, year, category, name, address, reference FROM records WHERE hidden = 0 AND year IS NOT NULL').all()) {
      const lk = `${r.category}|${r.year}`;
      size.set(lk, (size.get(lk) || 0) + 1);
      const page = r.reference.match(/p\.?\s*(\d+)/)?.[1];
      if (!page) continue;
      const k = `${r.year}|${page}|${r.name}|${r.address}`;
      if (!entry.has(k)) entry.set(k, []);
      entry.get(k).push(r);
    }
    const copies = new Map();
    for (const g of entry.values()) {
      for (const x of g) for (const y of g) {
        if (categoryInfo(x.category).trade === categoryInfo(y.category).trade) continue;
        const k = `${x.year}|${x.category}|${y.category}`;
        if (!copies.has(k)) copies.set(k, { small: x, big: y, ids: [] });
        copies.get(k).ids.push(x.id);
      }
    }
    for (const [k, { small, big, ids }] of copies) {
      const [ns, nb] = [small, big].map((r) => size.get(`${r.category}|${r.year}`));
      if (ids.length < 3 || ids.length < ns * 0.8 || ns >= nb) continue;
      sug(`copia:${k}`, 'repetido', `${ids.length} registros de ${small.category} de ${small.year} são iguais aos de ${big.category}, na mesma página do Almanak`,
        { records: ids, hide: ids, other: big.category }, 0.9);
    }

    // --- logradouros com grafia suspeita (casados por aproximação)
    const fuzzy = db.prepare(`SELECT street_key, street_id, MIN(street_text) AS txt, COUNT(*) AS n FROM locations
      WHERE match = 'aproximado' GROUP BY street_key, street_id`).all();
    const sname = new Map(db.prepare('SELECT id, name FROM streets').all().map((s) => [s.id, s.name]));
    for (const f of fuzzy) {
      sug(`rua:${f.street_key}`, 'logradouro', `"${f.txt}" parece ser "${sname.get(f.street_id)}"`,
        { street_key: f.street_key, street_text: f.txt, street_id: f.street_id, count: f.n }, f.n >= 3 ? 0.7 : 0.6);
    }

    // --- vínculos
    const insR = db.prepare(`INSERT INTO relationships(key, a_id, b_id, type, start_year, end_year, status, confidence, evidence, origin, created_at, updated_at)
      VALUES(?,?,?,?,?,?, 'sugerida', ?, ?, 'auto', ?, ?) ON CONFLICT(key) DO UPDATE SET
        start_year = CASE WHEN relationships.origin = 'auto' AND relationships.status = 'sugerida' THEN excluded.start_year ELSE relationships.start_year END,
        end_year = CASE WHEN relationships.origin = 'auto' AND relationships.status = 'sugerida' THEN excluded.end_year ELSE relationships.end_year END,
        confidence = CASE WHEN relationships.status = 'sugerida' THEN excluded.confidence ELSE relationships.confidence END,
        evidence = CASE WHEN relationships.status = 'sugerida' THEN excluded.evidence ELSE relationships.evidence END`);
    const relKeys = new Set();
    // pares que a equipe recusou ou cujo tipo foi corrigido: não sugerir de novo
    const pair = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);
    const decided = new Set(db.prepare("SELECT a_id, b_id FROM relationships WHERE status = 'rejeitada' OR origin = 'editado'").all().map((r) => pair(r.a_id, r.b_id)));
    const getRel = db.prepare('SELECT id, status FROM relationships WHERE key = ?');
    const TYPE_LABEL = { socio: 'sociedade', sucessao: 'sucessão', reorganizacao: 'reorganização de firma', responsavel: 'responsável' };
    for (const r of findRelationships(ents)) {
      const key = `${r.type}:${r.a.id}:${r.b.id}`;
      if (relKeys.has(key) || decided.has(pair(r.a.id, r.b.id))) continue;
      relKeys.add(key);
      insR.run(key, r.a.id, r.b.id, r.type, r.start ?? null, r.end ?? null, r.conf, r.evidence, now(), now());
      const rel = getRel.get(key);
      if (rel.status === 'sugerida') {
        sug(`rel:${key}`, 'vinculo', `Possível ${TYPE_LABEL[r.type]}: ${r.a.name} → ${r.b.name}`, { relationship: rel.id }, r.conf);
      }
    }
    // remove vínculos automáticos que não são mais detectados (ainda não revisados)
    const autoRels = db.prepare("SELECT id, key FROM relationships WHERE origin = 'auto' AND status = 'sugerida'").all();
    const delR = db.prepare('DELETE FROM relationships WHERE id = ?');
    for (const r of autoRels) if (!relKeys.has(r.key)) delR.run(r.id);

    // --- remove sugestões pendentes que deixaram de valer
    const pend = db.prepare("SELECT id, key FROM suggestions WHERE status = 'pendente' AND type IN ('duplicata','ano','logradouro','vinculo','repetido')").all();
    const delS = db.prepare('DELETE FROM suggestions WHERE id = ?');
    for (const s of pend) if (!generated.has(s.key)) delS.run(s.id);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return { ms: Date.now() - t0, suggestions: generated.size };
}

// ---------------------------------------------------------------------------
// Operações usadas pela administração
// ---------------------------------------------------------------------------
export function mergeEntities(db, keepId, dropId) {
  if (keepId === dropId) return;
  const dropped = db.prepare('SELECT slug FROM entities WHERE id = ?').get(dropId);
  db.prepare('UPDATE records SET entity_id = ? WHERE entity_id = ?').run(keepId, dropId);
  // favoritos dos visitantes acompanham o perfil; se já tinham os dois, junta as anotações
  for (const f of db.prepare("SELECT user_id, note FROM favorites WHERE kind = 'entity' AND target = ?").all(String(dropId))) {
    const kept = db.prepare("SELECT note FROM favorites WHERE user_id = ? AND kind = 'entity' AND target = ?").get(f.user_id, String(keepId));
    if (!kept) {
      db.prepare("UPDATE favorites SET target = ? WHERE user_id = ? AND kind = 'entity' AND target = ?").run(String(keepId), f.user_id, String(dropId));
      continue;
    }
    if (f.note && f.note !== kept.note) {
      db.prepare("UPDATE favorites SET note = ? WHERE user_id = ? AND kind = 'entity' AND target = ?").run([kept.note, f.note].filter(Boolean).join('\n'), f.user_id, String(keepId));
    }
    db.prepare("DELETE FROM favorites WHERE user_id = ? AND kind = 'entity' AND target = ?").run(f.user_id, String(dropId));
  }
  // links antigos (inclusive de mesclagens anteriores) passam a apontar para o perfil mantido
  db.prepare('UPDATE entity_redirects SET new_id = ? WHERE new_id = ?').run(keepId, dropId);
  db.prepare('INSERT OR REPLACE INTO entity_redirects(old_id, old_slug, new_id) VALUES(?,?,?)').run(dropId, dropped?.slug ?? null, keepId);
  for (const r of db.prepare('SELECT * FROM relationships WHERE a_id = ? OR b_id = ?').all(dropId, dropId)) {
    const a = r.a_id === dropId ? keepId : r.a_id;
    const b = r.b_id === dropId ? keepId : r.b_id;
    if (a === b) { db.prepare('DELETE FROM relationships WHERE id = ?').run(r.id); continue; }
    const key = `${r.type}:${a}:${b}`;
    const exists = db.prepare('SELECT id FROM relationships WHERE key = ? AND id != ?').get(key, r.id);
    if (exists) db.prepare('DELETE FROM relationships WHERE id = ?').run(r.id);
    else db.prepare('UPDATE relationships SET a_id = ?, b_id = ?, key = ?, updated_at = ? WHERE id = ?').run(a, b, key, now(), r.id);
  }
  // atualiza sugestões pendentes que citavam a entidade removida
  for (const s of db.prepare("SELECT id, payload FROM suggestions WHERE status = 'pendente' AND type = 'duplicata'").all()) {
    const p = JSON.parse(s.payload);
    if (p.a !== dropId && p.b !== dropId) continue;
    if (p.a === dropId) p.a = keepId;
    if (p.b === dropId) p.b = keepId;
    if (p.a === p.b) db.prepare("UPDATE suggestions SET status = 'aprovada', resolution = 'resolvida por outra mesclagem', resolved_at = ? WHERE id = ?").run(now(), s.id);
    else db.prepare('UPDATE suggestions SET payload = ? WHERE id = ?').run(JSON.stringify(p), s.id);
  }
  db.prepare('DELETE FROM entities WHERE id = ?').run(dropId);
  db.prepare('UPDATE entities SET updated_at = ? WHERE id = ?').run(now(), keepId);
}

/** Cria um perfil sem reaproveitar id ou endereço de um perfil já mesclado. */
export function createEntity(db, name, category) {
  let slug = slugify(name) || 'registro';
  const taken = db.prepare('SELECT 1 FROM entities WHERE slug = ? UNION SELECT 1 FROM entity_redirects WHERE old_slug = ?');
  const base = slug;
  for (let i = 2; taken.get(slug, slug); i++) slug = `${base}-${i}`;
  const { id } = db.prepare('SELECT MAX(IFNULL((SELECT MAX(id) FROM entities), 0), IFNULL((SELECT MAX(old_id) FROM entity_redirects), 0)) + 1 id').get();
  db.prepare('INSERT INTO entities(id, slug, name, kind, name_key, created_at, updated_at) VALUES(?,?,?,?,?,?,?)')
    .run(id, slug, name, detectKind(name, category), nameKey(name), now(), now());
  return id;
}

export function refreshEntityName(db, id) {
  const names = db.prepare("SELECT name FROM records WHERE entity_id = ? AND hidden = 0 AND trim(name) NOT IN ('', '******')").all(id).map((r) => r.name);
  if (!names.length) return;
  return displayName(names);
}

export { displayName, nameTokens };
