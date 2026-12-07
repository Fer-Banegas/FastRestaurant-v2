import { databaseProfile } from '../config/database-profile.js';
import { verificarConexion } from '../config/database.js';

export function readiness(check = verificarConexion, env = process.env) {
  return async (_req, res) => {
    const { DB_NAME: expectedDatabase, DB_USER: expectedUser } = env;
    let ready = false;
    try {
      const profile = databaseProfile(env);
      const identity = await check(2000);
      ready = identity?.base_de_datos === expectedDatabase && identity?.usuario === expectedUser
        && (!profile.production || identity.production_ready === true);
    } catch {
      // No se exponen errores de configuración o conexión.
    }
    res.set('Cache-Control', 'no-store').status(ready ? 200 : 503).json({ ready });
  };
}
