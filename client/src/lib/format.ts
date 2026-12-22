import type { Entry, Kind, RecordRow } from './types';

export const KIND_LABEL: Record<Kind, string> = {
  pessoa: 'Pessoa',
  firma: 'Firma / sociedade',
  instituicao: 'Instituição',
  produto: 'Produto / agência',
};

export const PRECISION_LABEL: Record<string, string> = {
  numero: 'posição estimada pelo número',
  rua: 'algum ponto da rua (sem número)',
  local: 'praça, largo ou bairro',
  aproximada: 'localização aproximada (incerta)',
};

export function yearSpan(a: number | null | undefined, b: number | null | undefined) {
  if (!a) return '—';
  return a === b || !b ? String(a) : `${a}–${b}`;
}

export function plural(n: number, one: string, many: string) {
  return `${n.toLocaleString('pt-BR')} ${n === 1 ? one : many}`;
}

/** Agrupa anos consecutivos: [1850,1851,1852,1855] -> "1850–1852, 1855" */
export function compactYears(years: number[]) {
  const ys = [...new Set(years)].sort((a, b) => a - b);
  const out: string[] = [];
  for (let i = 0; i < ys.length; i++) {
    let j = i;
    while (j + 1 < ys.length && ys[j + 1] === ys[j] + 1) j++;
    out.push(i === j ? String(ys[i]) : `${ys[i]}–${ys[j]}`);
    i = j;
  }
  return out.join(', ');
}

export function fold(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function initials(name: string) {
  const parts = name.replace(/^(dr\.?|m\.?\s?me|mme\.?|d\.)\s+/i, '').split(/[\s&,]+/).filter((p) => p.length > 2 || /^[A-Z]/.test(p));
  return ((parts[0]?.[0] || '') + (parts[parts.length - 1]?.[0] || '')).toUpperCase();
}

/** Junta as linhas que são o mesmo verbete do Almanak, transcrito em várias abas. */
export function groupEntries(records: RecordRow[]): Entry[] {
  const m = new Map<string, Entry>();
  for (const r of records) {
    const k = `${r.entry}|${r.year}|${r.name}|${r.address}`.toLowerCase().replace(/°/g, 'º');
    const e = m.get(k);
    if (!e) m.set(k, { ...r, lists: [r.categoryInfo] });
    else {
      if (!e.lists.some((c) => c.key === r.category)) e.lists.push(r.categoryInfo);
      if (r.ad.length > e.ad.length) e.ad = r.ad;
    }
  }
  return [...m.values()];
}
