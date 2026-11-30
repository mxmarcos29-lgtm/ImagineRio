import type { Meta, PointsData, Street, Profile, EntityListItem, MapPoint } from './types';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const headers: Record<string, string> = { ...(rest.headers as Record<string, string>) };
  if (json !== undefined) headers['Content-Type'] = 'application/json';
  if (rest.method && rest.method !== 'GET') headers['X-Requested-With'] = 'imaginerio';
  const res = await fetch(`/api${path}`, { credentials: 'same-origin', ...rest, headers, body: json !== undefined ? JSON.stringify(json) : rest.body });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* resposta não JSON */
  }
  if (!res.ok) throw new ApiError((data as { error?: string })?.error || `Erro ${res.status}`, res.status);
  return data as T;
}

// Cache em memória dos dados grandes (carregados uma vez por sessão)
let metaP: Promise<Meta> | null = null;
let pointsP: Promise<{ raw: PointsData; points: MapPoint[] }> | null = null;
let streetsP: Promise<Street[]> | null = null;

const PREC = ['numero', 'rua', 'local', 'aproximada'] as const;

export function getMeta() {
  return (metaP ??= api<Meta>('/meta').catch((e) => { metaP = null; throw e; }));
}

export function getPoints() {
  return (pointsP ??= api<PointsData>('/points').then((raw) => {
    const points: MapPoint[] = raw.points.map((p) => {
      const ent = raw.entities[p[1]];
      return {
        year: p[0], entityIdx: p[1], entityId: ent[0], name: ent[1], kind: ent[2], cat: p[2], lat: p[3], lng: p[4], recordId: p[5],
        precision: PREC[p[6] % 10] ?? 'aproximada', secondary: p[6] >= 10,
      };
    });
    return { raw, points };
  }).catch((e) => { pointsP = null; throw e; }));
}

export function getStreets() {
  return (streetsP ??= api<Street[]>('/streets').catch((e) => { streetsP = null; throw e; }));
}

/** Descarta os caches (usado após alterações na administração). */
export function invalidateData() {
  metaP = null;
  pointsP = null;
  streetsP = null;
}

export const getProfile = (id: string | number) => api<Profile>(`/entities/${encodeURIComponent(String(id))}`);

export const listEntities = (params: Record<string, string | number | undefined>) => {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== '') as [string, string][]);
  return api<{ total: number; page: number; limit: number; items: EntityListItem[] }>(`/entities?${qs}`);
};

export const sendReport = (body: { entityId?: number; recordId?: number; message: string; contact?: string }) =>
  api<{ ok: true }>('/reports', { method: 'POST', json: body });
