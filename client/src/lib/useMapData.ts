import { useEffect, useState } from 'react';
import { getMeta, getPoints } from './api';
import type { Meta, MapPoint, PointsData } from './types';

export interface MapData {
  meta: Meta;
  points: MapPoint[];
  raw: PointsData;
  /** pontos por ano */
  byYear: Map<number, MapPoint[]>;
  /** anos (com ponto principal) de cada entidade, por id */
  entityYears: Map<number, number[]>;
  /** localização principal de cada entidade por ano */
  primary: Map<number, Map<number, MapPoint>>;
}

let cached: MapData | null = null;

export function resetMapData() {
  cached = null;
}

export function useMapData() {
  const [data, setData] = useState<MapData | null>(cached);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (cached) return;
    let alive = true;
    Promise.all([getMeta(), getPoints()])
      .then(([meta, { raw, points }]) => {
        const byYear = new Map<number, MapPoint[]>();
        const primary = new Map<number, Map<number, MapPoint>>();
        for (const p of points) {
          if (!byYear.has(p.year)) byYear.set(p.year, []);
          byYear.get(p.year)!.push(p);
          if (!p.secondary) {
            if (!primary.has(p.entityId)) primary.set(p.entityId, new Map());
            const m = primary.get(p.entityId)!;
            if (!m.has(p.year)) m.set(p.year, p);
          }
        }
        const entityYears = new Map<number, number[]>();
        for (const [id, m] of primary) entityYears.set(id, [...m.keys()].sort((a, b) => a - b));
        cached = { meta, points, raw, byYear, entityYears, primary };
        if (alive) setData(cached);
      })
      .catch((e) => alive && setError(e.message || 'Falha ao carregar os dados.'));
    return () => {
      alive = false;
    };
  }, []);
  return { data, error };
}
