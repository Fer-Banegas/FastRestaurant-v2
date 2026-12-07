import { verificarConexion } from '../config/database.js';

export function readiness(check = verificarConexion, env = process.env) {
  return async (_req, res) => {
    const { DB_NAME: expectedDatabase, DB_USER: expectedUser } = env;
    let ready = false;
    if (['fastrestaurant_v2_dev', 'fastrestaurant_v2_test'].includes(expectedDatabase)
        && expectedUser === 'fastrestaurant_v2_app') {
      try {
        const identity = await check(2000);
        ready = identity?.base_de_datos === expectedDatabase && identity?.usuario === expectedUser;
      } catch {
        // La respuesta y los registros de esta ruta no incluyen errores de conexión.
      }
    }
    res.set('Cache-Control', 'no-store').status(ready ? 200 : 503).json({ ready });
  };
}
