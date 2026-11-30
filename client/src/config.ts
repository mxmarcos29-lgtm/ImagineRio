// Configurações do mapa. Para adicionar um mapa histórico georreferenciado,
// inclua um item em HISTORICAL_LAYERS (veja o README, seção "Mapas históricos").

export interface BaseLayer {
  id: string;
  label: string;
  url: string;
  attribution: string;
  maxZoom?: number;
  subdomains?: string;
  className?: string;
}

export interface HistoricalLayer {
  id: string;
  label: string;
  year?: number;
  /** Camada em mosaico (XYZ), ex.: "https://servidor/{z}/{x}/{y}.png" */
  tiles?: string;
  /** Ou uma imagem única (JPG/PNG) com os cantos sul-oeste e norte-leste. */
  image?: string;
  bounds?: [[number, number], [number, number]];
  attribution?: string;
}

const OSM = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

export const BASE_LAYERS: BaseLayer[] = [
  {
    id: 'claro',
    label: 'Ruas atuais',
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    attribution: `${OSM} &copy; <a href="https://carto.com/attributions">CARTO</a>`,
    subdomains: 'abcd',
    maxZoom: 20,
  },
  {
    id: 'sepia',
    label: 'Ruas atuais (sépia)',
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager_nolabels/{z}/{x}/{y}{r}.png',
    attribution: `${OSM} &copy; <a href="https://carto.com/attributions">CARTO</a>`,
    subdomains: 'abcd',
    maxZoom: 20,
    className: 'tiles-sepia',
  },
  {
    id: 'satelite',
    label: 'Satélite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Imagens &copy; Esri, Maxar, Earthstar Geographics',
    maxZoom: 19,
  },
];

/** Mapas históricos (vazio por enquanto — fotos dos mapas ainda não disponíveis). */
export const HISTORICAL_LAYERS: HistoricalLayer[] = [];

export const RIO_CENTER: [number, number] = [-22.9045, -43.1815];
export const RIO_ZOOM = 15;
