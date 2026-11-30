// Categorias (abas da planilha original) com rótulos e cores do mapa.
// As cores são agrupadas por família: medicina (vermelhos), farmácia e
// drogas (azuis/verde-água), barbeiros e sangrias (laranjas/marrons) etc.

export const GROUPS = [
  { key: 'medicina', label: 'Medicina' },
  { key: 'farmacia', label: 'Farmácia e drogas' },
  { key: 'barbeiros', label: 'Barbeiros e sangrias' },
  { key: 'outros', label: 'Outros ofícios' },
];

export const CATEGORIES = [
  { key: 'Médicos e Cirurgiões', label: 'Médicos e cirurgiões', short: 'Médico', color: '#c0392b', group: 'medicina' },
  { key: 'Consultorios', label: 'Consultórios', short: 'Consultório', color: '#ec7063', group: 'medicina' },
  { key: 'Casa de Saúde', label: 'Casas de saúde', short: 'Casa de saúde', color: '#7b241c', group: 'medicina' },
  { key: 'Parteiras', label: 'Parteiras', short: 'Parteira', color: '#d63384', group: 'medicina' },
  { key: 'Enfermeira', label: 'Enfermeiras', short: 'Enfermeira', color: '#f1948a', group: 'medicina' },
  { key: 'Dentistas', label: 'Dentistas', short: 'Dentista', color: '#7d3c98', group: 'medicina' },
  { key: 'Boticário', label: 'Boticários', short: 'Boticário', color: '#2471a3', group: 'farmacia' },
  { key: 'Lojas de drogas', label: 'Lojas de drogas', short: 'Loja de drogas', color: '#17a589', group: 'farmacia' },
  { key: 'Armazém', label: 'Armazéns de drogas e produtos químicos', short: 'Armazém', color: '#0e6655', group: 'farmacia' },
  { key: 'Depósito de Drogas', label: 'Depósitos de drogas', short: 'Depósito', color: '#45b39d', group: 'farmacia' },
  { key: 'Productos chimicos - pharmaceut', label: 'Fábricas de produtos químicos e farmacêuticos', short: 'Fábrica', color: '#5dade2', group: 'farmacia' },
  { key: 'Vidros para pharmacias', label: 'Vidros para farmácias', short: 'Vidros', color: '#85929e', group: 'farmacia' },
  { key: 'Barbeiros', label: 'Barbeiros', short: 'Barbeiro', color: '#d68910', group: 'barbeiros' },
  { key: 'Sanguessugas', label: 'Sanguessugas', short: 'Sanguessugas', color: '#6e2c00', group: 'barbeiros' },
  { key: 'Ventosas', label: 'Ventosas', short: 'Ventosas', color: '#b9770e', group: 'barbeiros' },
  { key: 'Instrumentos', label: 'Instrumentos cirúrgicos e científicos', short: 'Instrumentos', color: '#566573', group: 'outros' },
  { key: 'Veterinário', label: 'Veterinários', short: 'Veterinário', color: '#1e8449', group: 'outros' },
  { key: 'Curandeiro das Gallinhas', label: 'Curandeiro das galinhas', short: 'Curandeiro', color: '#9a7d0a', group: 'outros' },
];

const BY_KEY = new Map(CATEGORIES.map((c) => [c.key, c]));

export function categoryInfo(key) {
  return BY_KEY.get(key) || { key, label: key, short: key, color: '#7f8c8d', group: 'outros' };
}
