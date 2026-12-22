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
  /** Com `tiles`: menor e maior nível de aproximação gerados. */
  minZoom?: number;
  maxZoom?: number;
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

/** Mapas históricos. Encaixe do de 1867: 28 pontos de controle, erro mediano de 24 m. */
export const HISTORICAL_LAYERS: HistoricalLayer[] = [
  {
    id: '1867',
    label: 'Planta Laemmert',
    year: 1867,
    tiles: '/mapas/1867/{z}/{x}/{y}.webp',
    minZoom: 13,
    maxZoom: 17,
    bounds: [[-22.95607, -43.21419], [-22.88926, -43.16329]],
    attribution: '<a href="https://www.loc.gov/item/2003682769/">Nova planta da cidade do Rio de Janeiro</a>, E. &amp; H. Laemmert, 1867 (Library of Congress)',
  },
];

export const RIO_CENTER: [number, number] = [-22.9045, -43.1815];
export const RIO_ZOOM = 15;

/** Dados exibidos na Política de privacidade. Preencha antes de abrir o site ao público. */
export const PRIVACY = {
  /** Instituição ou pessoa responsável pelo site, ex.: "Laboratório X, Universidade Y" */
  controller: '',
  /** E-mail para pedidos sobre dados pessoais (de preferência institucional) */
  contact: '',
};
