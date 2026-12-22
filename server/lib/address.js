// Interpretação dos endereços transcritos do Almanak Laemmert.
// Um mesmo campo pode conter vários lugares, por exemplo:
//   "Consultorio Rua da Candelaria, n.º 32; reside no Andarahy, n.º 5"
// Cada lugar vira uma "parte" com logradouro, número e papel.

import { phonetic, stripAccents } from './text.js';

// Tipos de logradouro e suas abreviações (já sem acento, minúsculas).
const TYPE_WORDS = {
  rua: 'rua', r: 'rua',
  travessa: 'travessa', trav: 'travessa', tr: 'travessa', trv: 'travessa',
  largo: 'largo', l: 'largo', lgo: 'largo',
  praca: 'praca', pr: 'praca', pc: 'praca', 'pça': 'praca',
  praia: 'praia',
  ladeira: 'ladeira', lad: 'ladeira',
  becco: 'beco', beco: 'beco', b: 'beco',
  caes: 'cais', cais: 'cais',
  campo: 'campo', c: 'campo',
  morro: 'morro',
  estrada: 'estrada',
  caminho: 'caminho',
  rocio: 'rocio',
  pateo: 'pateo',
  ilha: 'ilha',
  ponta: 'ponta',
  aterrado: 'aterrado',
};

const TYPE_VALUES = new Set(Object.values(TYPE_WORDS));

// Expressões que encontram o início de um logradouro dentro do texto.
const TYPE_WORD_RE = /\b(Rua|Travessa|Trav\.|Trv\.|Largo|Praça|Praca|Praia|Ladeira|Lad\.|Becco|Beco|Caes|Cáes|Cais|Campo|Morro|Estrada|Caminho|Pateo|Páteo)(?=[\s.])/gi;
const TYPE_ABBR_RE = /(?<![A-Za-zÀ-ú.])(R\.|Tr\.|L\.|Pr\.|C\.\s*d['’])(?=\s|[A-Z])/g;

function findStarts(text) {
  const starts = new Set();
  for (const re of [TYPE_WORD_RE, TYPE_ABBR_RE]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) {
      const before = text.slice(Math.max(0, m.index - 6), m.index);
      // "Rua da Praia do Peixe", "Rua do Campo de S. Christovão": não é novo logradouro
      if (/\bd[aoe]s?\s+$|d['’]\s*$/i.test(before)) continue;
      starts.add(m.index);
    }
  }
  return [...starts].sort((a, b) => a - b);
}

const ROLE_RULES = [
  [/resid|reside|mora\b|moradia|residencia/i, 'residência'],
  [/consult|gabinete/i, 'consultório'],
  [/deposit/i, 'depósito'],
  [/fabric|laborat|officina/i, 'fábrica'],
  [/escript|escritorio/i, 'escritório'],
  [/hospital|enfermaria|casa de saude/i, 'hospital'],
  [/loja|botica|pharmacia/i, 'loja'],
];

const ABBREV = [
  [/\bs\.\s*/g, 'sao '],
  [/\bsto\.?\s/g, 'santo '],
  [/\bsta\.?\s/g, 'santa '],
  [/\bn\.\s*(?=de\b|do\b|da\b)/g, 'nova '],
  [/\bd\.\s*/g, 'dom '],
  [/\bdr\.\s*/g, 'doutor '],
  [/\bsr\.\s*/g, 'senhor '],
  [/\bsnr\.\s*/g, 'senhor '],
  [/\bvisc\.\s*/g, 'visconde '],
  [/\bgen\.\s*/g, 'general '],
  [/\bfr\.\s*/g, 'francisco '],
  [/\bfranc\.\s*/g, 'francisco '],
  [/\bmiseric(\.\s*|$)/g, 'misericordia '],
  [/\bacclam(\.\s*|$)/g, 'acclamacao '],
  [/\bcarv\.?\s*º?\s*/g, 'carvalho '],
  [/\bpeq(\.\s*|$)/g, 'pequeno '],
  [/\bnicht(\.\s*|$)/g, 'nictheroy '],
  [/\bouv\.?\s*$/g, 'ouvidor'],
  [/\bconst\.?\s*$/g, 'constituicao'],
  [/\bimp\.\s*/g, 'imperador '],
  [/\bcons\.\s*/g, 'conselheiro '],
];

const STREET_STOP = new Set(['de', 'do', 'da', 'dos', 'das', 'd', 'del', 'e', 'em', 'a']);
const SAINT_WORDS = new Set(['s', 'sao', 'santo', 'santa', 'sta', 'sto', 'san']);

/** Chave normalizada de logradouro: "Rua d'Alfandega" -> "rua alfandega". */
export function streetKey(raw = '') {
  let s = stripAccents(raw).toLowerCase().trim();
  s = s.replace(/[’`´]/g, "'");
  s = s.replace(/^c\.\s*d'/, 'campo da ');
  for (const [re, rep] of ABBREV) s = s.replace(re, rep);
  s = s.replace(/d'\s*/g, 'da ').replace(/-/g, ' ');
  s = s.replace(/[^a-z0-9 ]+/g, ' ');
  let toks = s.split(/\s+/).filter(Boolean);
  if (toks.length && TYPE_WORDS[toks[0]]) toks[0] = TYPE_WORDS[toks[0]];
  toks = toks.filter((t, i) => i === 0 || !STREET_STOP.has(t));
  toks = toks.map((t, i) => (i > 0 && SAINT_WORDS.has(t) ? 'sao' : t));
  return toks.map((t, i) => ((i === 0 && TYPE_VALUES.has(t)) || /^[ivx]+$/.test(t) ? t : phonetic(t))).join(' ').trim();
}

function detectRole(text) {
  for (const [re, role] of ROLE_RULES) if (re.test(text)) return role;
  return null;
}

function cutStreetName(seg) {
  // O nome do logradouro termina na primeira vírgula, ponto-e-vírgula,
  // número, parêntese ou expressão de referência ("esquina", "em frente"...).
  const stop = seg.search(
    /[,;:(]|\s+n\.?\s*[º°o]?\s*\d|\s+n[º°]|\s+\d|\s+(esquina|em frente|defronte|entre|junto|proximo|próximo|perto|canto|entrada|sobrado|loja|onde|com\s|e\s+(?:desta|no|na|em)|reside|mora|das?\s+\d|até)\b/i,
  );
  let name = stop >= 0 ? seg.slice(0, stop) : seg;
  // ponto final de frase (não abreviação de 1-4 letras)
  const m = name.match(/^(.*?[a-zà-ú]{5,})\.\s/i);
  if (m) name = m[1];
  return name.replace(/[.\s]+$/, '').trim();
}

const NUMBER_RE = /n\.?\s*[º°o]?\s*(\d{1,4})(?:\s*([A-Z])(?![a-zA-Z]))?|,\s*(\d{1,4})(?:\s*([A-Z])(?![a-zA-Z]))?(?!\s*º?\s*andar)/;
const PLACE_LEAD = new Set(['consultorio', 'reside', 'residencia', 'mora', 'gabinete', 'deposito', 'escriptorio',
  'recados', 'chamados', 'no', 'na', 'nos', 'nas', 'em', 'tem', 'o', 'seu', 'e', 'a', 'pela', 'pelo']);
function stripPlaceLead(seg) {
  const toks = seg.trim().split(/\s+/);
  while (toks.length > 1 && PLACE_LEAD.has(stripAccents(toks[0]).toLowerCase().replace(/[^a-z]/g, ''))) toks.shift();
  return toks.join(' ');
}

const NITEROI_RE = /\bNi(?:ct|cht)[a-z]*/i;
// "Nictheroy" escrito antes da rua a que se refere: "e Nictheroy, Rua da Praia, n.º 36"
const NITEROI_LEAD_RE = /(?:^|\be\s+|\bem\s+)Ni(?:ct|cht)[a-z]*\W*$/i;

/** Lugar citado junto ao nome da rua, que desfaz homônimos ("Rua do Principe, 5 (Cattete)"). */
function detectRegion(text) {
  if (NITEROI_RE.test(text)) return 'niteroi';
  if (/\bCat(?:t?ete)?\b/i.test(text)) return 'catete';
  if (/\bCaj/i.test(text)) return 'cajueiros';
  return null;
}

// Segundo número do mesmo endereço: "n.º 85 e 87", "17 B, 17 A e 19".
// Não confundir com "57, 1º andar" nem com horários ("das 8 e 10 horas").
const NEXT_NUMBER_RE = /^\s*[A-Z]{0,2}\s*(?:,|e|-)\s*(?:n\.?\s*[º°]?\s*)?(\d{1,4})(?!\d|\s*\.?\s*[ºª°]|\s*(?:andar|horas|[áàa]s|d[ae])\b)(?:\s*([A-Z])(?![a-zA-Z]))?/;
function extraNumbers(part, seg) {
  const first = seg.match(NUMBER_RE);
  if (!first || /horas/i.test(seg)) return [];
  let rest = seg.slice(first.index + first[0].length);
  const out = [];
  let m;
  while ((m = rest.match(NEXT_NUMBER_RE)) && out.length < 4) {
    const number = Number(m[1]);
    const suffix = m[2] || '';
    if (![part, ...out].some((p) => p.number === number && p.suffix === suffix)) out.push({ ...part, text: `${part.street}, n.º ${number}${suffix && ` ${suffix}`}`, number, suffix, complement: '' });
    rest = rest.slice(m[0].length);
  }
  return out;
}

function makePart(seg, ctx, place) {
  const name = cutStreetName(place ? stripPlaceLead(seg) : seg);
  if (!name || name.length < 3) return null;
  const num = seg.match(NUMBER_RE);
  const complement = (seg.match(/(\d+\.?\s*º?\s*andar|sobrado|loja)/i) || [])[0] || '';
  return {
    text: seg.replace(/^[;,.\s]+|[;,.\s]+$/g, '').trim(),
    street: name,
    key: streetKey(name),
    number: num ? Number(num[1] || num[3]) : null,
    suffix: num ? (num[2] || num[4] || '') : '',
    role: detectRole(ctx || '') || (place ? detectRole(seg) : null),
    complement,
    place,
    region: NITEROI_RE.test(seg) ? 'niteroi' : detectRegion(place ? seg : seg.replace(name, ' ')),
  };
}

/**
 * Divide o texto de endereço em partes (um endereço pode citar vários lugares).
 * @returns {{text:string, street:string, key:string, number:number|null, suffix:string, role:string|null, complement:string, place:boolean}[]}
 */
export function parseAddress(raw = '') {
  const text = (raw || '').replace(/\s+/g, ' ').trim();
  if (!text || /^\*+$/.test(text)) return [];
  const parts = [];
  for (const clause of text.split(/;|\.\s+(?=(?:Reside|Mora|Consult|Deposit|Escript|Gabinete))/)) {
    if (!clause.trim()) continue;
    const starts = findStarts(clause);
    if (!starts.length) {
      const p = makePart(clause, clause, true);
      if (p) parts.push(p);
      continue;
    }
    // "S. Domingos (Nictheroy), e Rua de S. José": o lugar vem antes da primeira rua
    const lead = clause.slice(0, starts[0]);
    if (NITEROI_RE.test(lead) && !NITEROI_LEAD_RE.test(lead)) {
      const p = makePart(lead.replace(/,?\s*e\s*$/, ''), lead, true);
      if (p) parts.push(p);
    }
    // Texto antes do primeiro logradouro (ex.: "Consultorio", "reside na")
    for (let i = 0; i < starts.length; i++) {
      let seg = clause.slice(starts[i], i + 1 < starts.length ? starts[i + 1] : undefined);
      if (i + 1 < starts.length) seg = seg.replace(NITEROI_LEAD_RE, '');
      // "Rua do Areal, C, reside em Nictheroy": a residência é outro lugar
      const home = seg.match(/[,.\s(]+((?:reside|mora)\s+(?:em|no|na)\s+[A-ZÀ-Ú].*)$/i);
      if (home) seg = seg.slice(0, home.index);
      const before = clause.slice(i === 0 ? 0 : starts[i - 1], starts[i]);
      const ctx = i === 0 ? before : before.split(/,\s*e\s|\.\s/).pop();
      const p = makePart(seg, ctx, false);
      if (p) {
        if (NITEROI_LEAD_RE.test(before.slice(i === 0 ? 0 : 1))) p.region = 'niteroi';
        parts.push(p, ...extraNumbers(p, seg));
      }
      const h = home && makePart(home[1], home[1], true);
      if (h) parts.push(h);
    }
  }
  return parts.filter((p) => !/^(e|em|no|na)$/i.test(p.street));
}
