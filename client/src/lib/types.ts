export type Kind = 'pessoa' | 'firma' | 'instituicao' | 'produto';

export interface Category {
  key: string;
  label: string;
  short: string;
  color: string;
  group: string;
  records?: number;
  entities?: number;
  firstYear?: number;
  lastYear?: number;
  years?: number[];
}

export interface Meta {
  categories: Category[];
  groups: { key: string; label: string }[];
  years: number[];
  yearCounts: Record<string, number>;
  totals: { records: number; entities: number; located: number; relationships: number };
  updatedAt: string;
}

/** [ano, índiceEntidade, índiceCategoria, lat, lng, idRegistro, flags] */
export type RawPoint = [number, number, number, number, number, number, number];

export interface PointsData {
  entities: [number, string, Kind][];
  points: RawPoint[];
}

export interface MapPoint {
  year: number;
  entityId: number;
  entityIdx: number;
  name: string;
  kind: Kind;
  cat: number;
  lat: number;
  lng: number;
  recordId: number;
  precision: 'numero' | 'rua' | 'local' | 'aproximada';
  secondary: boolean;
}

export interface Street {
  id: string;
  name: string;
  current: string;
  certainty: string;
  geom: [number, number][];
  names: { label: string; from: number; to: number; n: number }[];
}

export interface Location {
  idx: number;
  text: string;
  street: string;
  streetId: string | null;
  streetName: string | null;
  currentName: string | null;
  number: number | null;
  suffix: string;
  role: string | null;
  complement: string;
  lat: number | null;
  lng: number | null;
  precision: string | null;
  match: string | null;
}

export interface RecordRow {
  id: number;
  category: string;
  categoryInfo: Category;
  year: number | null;
  name: string;
  address: string;
  ad: string;
  reference: string;
  notes: string;
  orig_name: string;
  orig_address: string;
  orig_year: number | null;
  hidden: number;
  locations: Location[];
}

export interface Period {
  from: number;
  to: number;
  years: number[];
  addressText: string;
  streetName: string | null;
  currentName: string | null;
  number: number | null;
  lat: number | null;
  lng: number | null;
  precision: string | null;
}

export interface ProfileEvent {
  year: number;
  type: 'inicio' | 'categoria' | 'mudanca' | 'ausencia' | 'vinculo' | 'vinculo-fim' | 'fim';
  text: string;
  relationship?: number;
}

export interface Relationship {
  id: number;
  type: string;
  label: string;
  status: 'sugerida' | 'confirmada' | 'rejeitada';
  confidence: number;
  startYear: number | null;
  endYear: number | null;
  evidence: string;
  origin: string;
  other: { id: number; name: string; slug: string; kind: Kind; firstYear: number | null; lastYear: number | null };
}

export interface Profile {
  entity: { id: number; slug: string; name: string; kind: Kind; notes: string };
  firstYear: number | null;
  lastYear: number | null;
  yearsActive: number[];
  categories: Category[];
  periods: Period[];
  events: ProfileEvent[];
  relationships: Relationship[];
  nameVariants: { name: string; years: number[] }[];
  ads: { text: string; years: number[] }[];
  records: RecordRow[];
}

export interface EntityListItem {
  id: number;
  slug: string;
  name: string;
  kind: Kind;
  firstYear: number | null;
  lastYear: number | null;
  records: number;
  categories: Category[];
}
