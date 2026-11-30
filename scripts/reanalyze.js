// Recalcula localizações, vínculos automáticos e sugestões sem apagar correções.
import { openDb, closeDb } from '../server/db.js';
import { rebuildLocations } from '../server/lib/geocode.js';
import { analyze } from '../server/lib/analysis.js';

const db = openDb();
rebuildLocations(db);
const r = analyze(db);
console.log(`Reanálise concluída: ${r.suggestions} sugestões (${r.ms} ms).`);
closeDb();
