// Categorias (abas da planilha original) com rótulos e cores do mapa.
// As cores são agrupadas por família: medicina (vermelhos), farmácia e
// drogas (azuis/verde-água), barbeiros e sangrias (laranjas/marrons) etc.

export const GROUPS = [
  { key: 'medicina', label: 'Medicina' },
  { key: 'farmacia', label: 'Farmácia e drogas' },
  { key: 'barbeiros', label: 'Barbeiros e sangrias' },
  { key: 'outros', label: 'Outros ofícios' },
];

// Ofício por trás de cada lista. O Almanak mudava comerciantes de drogas entre
// "lojas", "armazéns", "depósitos" e "fábricas" sem que o negócio mudasse; por
// isso só a troca de ofício conta como mudança de profissão.
export const TRADES = {
  medicina: 'medicina', partos: 'partos', enfermagem: 'enfermagem', odontologia: 'odontologia',
  botica: 'botica (farmácia)', drogas: 'comércio de drogas e produtos químicos', sangria: 'barbearia e sangria',
  instrumentos: 'instrumentos cirúrgicos e científicos', veterinaria: 'veterinária', curandeirismo: 'curandeirismo',
};

export const CATEGORIES = [
  { key: 'Médicos e Cirurgiões', label: 'Médicos e cirurgiões', short: 'Médico', color: '#c0392b', group: 'medicina', trade: 'medicina' },
  { key: 'Consultorios', label: 'Consultórios', short: 'Consultório', color: '#ec7063', group: 'medicina', trade: 'medicina' },
  { key: 'Casa de Saúde', label: 'Casas de saúde', short: 'Casa de saúde', color: '#7b241c', group: 'medicina', trade: 'medicina' },
  { key: 'Parteiras', label: 'Parteiras', short: 'Parteira', color: '#d63384', group: 'medicina', trade: 'partos' },
  { key: 'Enfermeira', label: 'Enfermeiras', short: 'Enfermeira', color: '#f1948a', group: 'medicina', trade: 'enfermagem' },
  { key: 'Dentistas', label: 'Dentistas', short: 'Dentista', color: '#7d3c98', group: 'medicina', trade: 'odontologia' },
  { key: 'Boticário', label: 'Boticários', short: 'Boticário', color: '#2471a3', group: 'farmacia', trade: 'botica' },
  { key: 'Lojas de drogas', label: 'Lojas de drogas', short: 'Loja de drogas', color: '#17a589', group: 'farmacia', trade: 'drogas' },
  { key: 'Armazém', label: 'Armazéns de drogas e produtos químicos', short: 'Armazém', color: '#0e6655', group: 'farmacia', trade: 'drogas' },
  { key: 'Depósito de Drogas', label: 'Depósitos de drogas', short: 'Depósito', color: '#45b39d', group: 'farmacia', trade: 'drogas' },
  { key: 'Productos chimicos - pharmaceut', label: 'Fábricas de produtos químicos e farmacêuticos', short: 'Fábrica', color: '#5dade2', group: 'farmacia', trade: 'drogas' },
  { key: 'Vidros para pharmacias', label: 'Vidros para farmácias', short: 'Vidros', color: '#85929e', group: 'farmacia', trade: 'drogas' },
  { key: 'Barbeiros', label: 'Barbeiros', short: 'Barbeiro', color: '#d68910', group: 'barbeiros', trade: 'sangria' },
  { key: 'Sanguessugas', label: 'Sanguessugas', short: 'Sanguessugas', color: '#6e2c00', group: 'barbeiros', trade: 'sangria' },
  { key: 'Ventosas', label: 'Ventosas', short: 'Ventosas', color: '#b9770e', group: 'barbeiros', trade: 'sangria' },
  { key: 'Instrumentos', label: 'Instrumentos cirúrgicos e científicos', short: 'Instrumentos', color: '#566573', group: 'outros', trade: 'instrumentos' },
  { key: 'Veterinário', label: 'Veterinários', short: 'Veterinário', color: '#1e8449', group: 'outros', trade: 'veterinaria' },
  { key: 'Curandeiro das Gallinhas', label: 'Curandeiro das galinhas', short: 'Curandeiro', color: '#9a7d0a', group: 'outros', trade: 'curandeirismo' },
];

const BY_KEY = new Map(CATEGORIES.map((c) => [c.key, c]));

export function categoryInfo(key) {
  return BY_KEY.get(key) || { key, label: key, short: key, color: '#7f8c8d', group: 'outros', trade: key };
}
