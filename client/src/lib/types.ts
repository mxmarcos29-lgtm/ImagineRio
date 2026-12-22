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
  totals: { records: number; rows: number; entities: number; located: number; relationships: number };
  updatedAt: string;
}

/** [ano, índiceEntidade, índiceCategoria, lat, lng, idRegistro, flags, índiceRua] */
export type RawPoint = [number, number, number, number, number, number, number, number];

/** [ano] de uma mudança de ofício */
export type ProfessionChange = [number];

export interface PointsData {
  /** [id, nome, tipo, slug, mudanças de ofício | 0] */
  entities: [number, string, Kind, string, ProfessionChange[] | 0][];
  /** [id, nome antigo, nome atual] */
  streets: [string, string, string][];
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
  /** endereço sabidamente trocado na planilha */
  doubtful: boolean;
  streetIdx: number;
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
  /** verbete do Almanak (o mesmo em todas as abas em que foi transcrito) */
  entry: string;
  locations: Location[];
}

/** Um verbete do Almanak e todas as listas em que ele foi transcrito. */
export interface Entry extends RecordRow {
  lists: Category[];
}

export interface Period {
  streetId: string | null;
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
  type: 'inicio' | 'categoria' | 'profissao' | 'mudanca' | 'ausencia' | 'vinculo' | 'vinculo-fim' | 'fim';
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
  addressNote: string | null;
  events: ProfileEvent[];
  relationships: Relationship[];
  nameVariants: { name: string; years: number[] }[];
  professions: {
    spans: { category: string; from: number; to: number; info: Category }[];
    changes: { year: number; from: number; added: string[]; removed: string[]; seriesStart: string[]; real: boolean; text: string }[];
  };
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
  professionChanges?: number;
}

export interface User {
  id: number;
  username: string;
  name: string;
  role: 'admin' | 'user';
}

export interface SearchResult {
  year: number | null;
  query: string;
  entities: { id: number; slug: string; name: string; kind: Kind; firstYear: number | null; lastYear: number | null; records: number; categories: string[] }[];
  streets: { id: string; name: string; current: string; people: number; center: [number, number] | null }[];
  categories: { key: string; label: string; color: string }[];
}

export interface PlaceDetail {
  place: { id: string; name: string; current: string; certainty: string; geom: [number, number][]; notes: string };
  names: { label: string; from: number; to: number; n: number }[];
  years: Record<string, number>;
  people: { id: number; name: string; slug: string; kind: Kind; years: number[]; numbers: string[]; categories: Category[]; lat: number | null; lng: number | null }[];
}

export interface Favorite {
  kind: 'entity' | 'street';
  target: string;
  note: string;
  createdAt: string;
  entity?: { id: number; slug: string; name: string; kind: Kind; first: number | null; last: number | null; n: number; categories: Category[] };
  street?: { id: string; name: string; current_name: string; people: number; geom: [number, number][] };
}

export interface TradeOption { key: string; label: string; lists: string[] }

export interface Stats {
  from: number;
  to: number;
  trade: string | null;
  years: [number, number];
  options: TradeOption[];
  notes: string[];
  totals: { entries: number; people: number; kinds: Partial<Record<Kind, number>>; streets: number };
  trades: (TradeOption & { spans: { label: string; from: number; to: number }[]; series: { year: number; n: number | null }[] })[];
  streets: { id: string; name: string; current: string; n: number }[];
  permanence: { label: string; n: number }[];
  mobility: { year: number; pairs: number; moved: number; pct: number | null }[];
  changes: { text: string; n: number }[];
}

export type CompareStatus = 'ficou' | 'numero' | 'mudou' | 'saiu' | 'entrou' | 'outro-oficio' | 'sem-endereco' | 'incerto';

export interface CompareItem {
  id: number;
  slug: string;
  name: string;
  kind: Kind;
  status: CompareStatus;
  cats: string[];
  a: [number, number] | null;
  b: [number, number] | null;
  addressA: string | null;
  addressB: string | null;
}

export interface Comparison {
  a: number;
  b: number;
  trade: string | null;
  years: number[];
  options: TradeOption[];
  counts: Partial<Record<CompareStatus, number>>;
  totalA: number;
  totalB: number;
  onlyA: string[];
  onlyB: string[];
  notes: string[];
  items: CompareItem[];
}
