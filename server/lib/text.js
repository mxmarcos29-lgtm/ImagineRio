// Funções de normalização de texto usadas na análise dos registros.
// A grafia oitocentista varia muito (Cattete/Catete, Theresa/Tereza,
// Acclamação/Aclamação...). Para comparar nomes e logradouros usamos
// uma "chave fonética" simplificada, sem alterar o texto original.

export function stripAccents(s = '') {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function slugify(s = '') {
  return stripAccents(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/** Simplificação fonética para grafias antigas do português. */
export function phonetic(s) {
  return s
    .replace(/ph/g, 'f')
    .replace(/th/g, 't')
    .replace(/ch(?=r|l)/g, 'c') // chimica -> cimica, chloro
    .replace(/y/g, 'i')
    .replace(/ç/g, 's')
    .replace(/c(?=[ei])/g, 's')
    .replace(/g(?=[ei])/g, 'j') // Larangeiras -> Laranjeiras
    .replace(/z/g, 's')
    .replace(/k/g, 'c')
    .replace(/qu(?=[ei])/g, 'c')
    .replace(/w/g, 'v')
    .replace(/(^|[^cln])h/g, '$1') // h mudo (mantém ch, lh, nh)
    .replace(/([a-z])\1+/g, '$1') // letras dobradas
    .replace(/mn/g, 'n')
    .replace(/ea\b/g, 'eia') // assemblea -> assembleia
    .replace(/[^a-z0-9 ]/g, '');
}

const NAME_HONORIFICS = new Set([
  'dr', 'drs', 'doutor', 'mme', 'me', 'madame', 'mad', 'mlle', 'mr', 'sr', 'snr', 'd', 'dona', 'professor', 'prof',
  'conselheiro', 'cons', 'commendador', 'com', 'barao', 'visconde', 'cirurgiao', 'mor', 'madama',
]);
const NAME_STOP = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'del', 'des', 'du', 'la', 'le', 'van', 'von']);

/** Tokens normalizados de um nome (sem pronomes de tratamento). */
export function nameTokens(name = '') {
  let s = stripAccents(name).toLowerCase();
  s = s.replace(/\(.*?\)/g, ' ');
  s = s.replace(/\bc\.?\s*[ªa]\b\.?/g, ' c '); // C.ª / C.a -> c
  s = s.replace(/&/g, ' & ');
  s = s.replace(/[^a-z0-9& ]+/g, ' ');
  return s
    .split(/\s+/)
    .filter(Boolean)
    .filter((t, i) => !(i === 0 && NAME_HONORIFICS.has(t)));
}

/** Chave usada para agrupar automaticamente grafias idênticas de um nome. */
export function nameKey(name = '') {
  const toks = nameTokens(name)
    .map((t) => (t === 'e' ? '&' : t))
    .filter((t) => !NAME_STOP.has(t))
    .map((t) => (t === '&' ? '&' : phonetic(t)))
    .filter(Boolean);
  return toks.join(' ').replace(/\s*&\s*/g, ' & ').trim();
}

/** Tokens significativos (sem preposições), já em forma fonética. */
export function significantTokens(name = '') {
  return nameTokens(name)
    .filter((t) => !NAME_STOP.has(t) && t !== '&')
    .map(phonetic)
    .filter(Boolean);
}

export function levenshtein(a, b, max = Infinity) {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  let prev = new Array(lb + 1);
  let cur = new Array(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;
  for (let i = 1; i <= la; i++) {
    cur[0] = i;
    let rowMin = cur[0];
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (cur[j] < rowMin) rowMin = cur[j];
    }
    if (rowMin > max) return max + 1;
    [prev, cur] = [cur, prev];
  }
  return prev[lb];
}

export function similarity(a, b) {
  if (!a.length && !b.length) return 1;
  const d = levenshtein(a, b);
  return 1 - d / Math.max(a.length, b.length);
}

/**
 * Verifica se um nome curto/abreviado é compatível com um nome completo.
 * Ex.: "J. J. de Oliveira" ~ "João José de Oliveira"; "Almeida Rego" ~
 * "Joaquim Marcos de Almeida Rego". Retorna true se cada token do nome
 * menor corresponde (igual ou inicial) a um token do maior, em ordem, e
 * o último sobrenome coincide.
 */
export function compatibleNames(aTokens, bTokens) {
  if (!aTokens.length || !bTokens.length) return false;
  let [short, long] = aTokens.length <= bTokens.length ? [aTokens, bTokens] : [bTokens, aTokens];
  if (short.length === long.length && short.join(' ') === long.join(' ')) return true;
  if (short[short.length - 1] !== long[long.length - 1]) return false;
  let j = 0;
  let full = 0;
  for (const t of short) {
    let found = false;
    while (j < long.length) {
      const l = long[j++];
      if (t === l) { found = true; full++; break; }
      if (t.length === 1 && l.startsWith(t)) { found = true; break; }
    }
    if (!found) return false;
  }
  return full >= 1;
}

export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
