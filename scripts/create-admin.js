// Cria ou atualiza um usuário administrador.
// Uso: npm run admin:create -- <usuario> <senha>
import { openDb, closeDb } from '../server/db.js';
import { createUser } from '../server/lib/auth.js';

const [user, pass] = process.argv.slice(2);
if (!user || !pass || pass.length < 8) {
  console.error('Uso: npm run admin:create -- <usuario> <senha com 8+ caracteres>');
  process.exit(1);
}
openDb();
createUser(user, pass);
// encerra sessões abertas com a senha antiga
openDb().prepare('DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE username = ?)').run(user);
if (user !== 'admin') {
  // remove o usuário de desenvolvimento padrão, se existir
  openDb().prepare("DELETE FROM users WHERE username = 'admin' AND ? != 'admin'").run(user);
}
console.log(`Administrador "${user}" salvo.`);
closeDb();
