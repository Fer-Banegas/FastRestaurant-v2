/* Este archivo reúne el arranque del servidor, la comprobación de PostgreSQL y el cierre ordenado. */
import { databaseProfile, hasCapability } from './config/database-profile.js';
import { createServer } from 'node:http';
import { isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import {assertDatabaseDurability} from './services/database-durability.js';

let pool;
let server;
let stopping = false;
let shutdownPromise;
let inventoryHoldTimer;
let inventoryHoldSweep;

function shutdown(exitCode = 0) {
  process.exitCode = Math.max(process.exitCode || 0, exitCode);
  if (shutdownPromise) return shutdownPromise;
  stopping = true;
  clearInterval(inventoryHoldTimer);
  shutdownPromise = (async () => {
    const deadline = setTimeout(() => {
      console.error('El cierre excedió 10 segundos. Se finalizará el proceso.');
      server?.closeAllConnections();
      process.exit(1);
    }, 10000);
    deadline.unref();
    try {
      if (server?.listening) {
        await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      }
      await inventoryHoldSweep;
      await pool?.end();
      console.log('Backend detenido; conexiones cerradas.');
    } catch {
      process.exitCode = 1;
      console.error('No se pudo completar el cierre del backend.');
    } finally {
      clearTimeout(deadline);
    }
  })();
  return shutdownPromise;
}

async function start() {
  try {
    if (process.env.FASTRESTAURANT_DB_PROFILE !== 'production') process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url)));
  } catch (error) {
    // Un despliegue puede proporcionar el entorno sin archivo local.
    if (error.code !== 'ENOENT') throw new Error('No se pudo cargar backend/.env.');
  }

  const profile = databaseProfile();
  if (profile.production) {
    process.env.DB_PORT = String(profile.port);
    if (hasCapability('pdf-archive') && !isAbsolute(process.env.FASTRESTAURANT_DOCUMENT_ARCHIVE_DIR ?? '')) {
      throw new Error('El archivo productivo de PDF requiere una ruta absoluta privada.');
    }
  }
  for (const name of ['DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD']) {
    if (!process.env[name]?.trim()) throw new Error(`Falta la variable ${name}.`);
  }
  const port = Number(process.env.PORT ?? 3000);
  const dbPort = Number(process.env.DB_PORT);
  for (const [name, value] of [['PORT', port], ['DB_PORT', dbPort]]) {
    if (!Number.isInteger(value) || value < 1 || value > 65535) {
      throw new Error(`${name} debe ser un entero entre 1 y 65535.`);
    }
  }
  const host = process.env.HOST ?? '127.0.0.1';
  if (!host.trim()) throw new Error('HOST no puede estar vacío.');

  // El entorno debe estar cargado y validado antes de construir el Pool.
  const database = await import('./config/database.js');
  pool = database.pool;
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => { void shutdown(); });
  }
  const identity = await database.verificarConexion();
  if (stopping) return;
  if (identity.base_de_datos !== process.env.DB_NAME || identity.usuario !== process.env.DB_USER) {
    throw new Error('La identidad de la conexión PostgreSQL no coincide con la configuración.');
  }
  if (profile.production && identity.production_ready !== true) throw new Error('Esquema productivo no verificado.');
  const { rows } = await pool.query("SELECT current_setting('server_version_num')::integer AS version");
  if (Math.floor(rows[0].version / 10000) !== 18) throw new Error('Se requiere PostgreSQL 18.');
  const durability=(await pool.query("SELECT name,setting FROM pg_settings WHERE name IN ('fsync','full_page_writes','synchronous_commit')")).rows;
  assertDatabaseDurability(Object.fromEntries(durability.map(row=>[row.name,row.setting])));
  if (stopping) return;

  const { sessionHours } = await import('./services/auth.service.js');
  sessionHours();
  const { default: app } = await import('./app.js');
  server = createServer(app);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
  server.on('error', error => {
    console.error(`Error del servidor HTTP (${error.code || 'HTTP_ERROR'}).`);
    void shutdown(1);
  });
  if (stopping) {
    server.close();
    return;
  }
  if (!profile.production && hasCapability('orders')) {
    const { releaseExpiredOrderHolds } = await import('./repositories/order-inventory-hold.repository.js');
    if(stopping)return;
    const sweep = () => {
      if (inventoryHoldSweep) return;
      inventoryHoldSweep = releaseExpiredOrderHolds()
        .catch(() => console.error('No se pudo liberar los apartados de pedido vencidos.'))
        .finally(() => { inventoryHoldSweep = undefined; });
    };
    sweep();
    inventoryHoldTimer = setInterval(sweep, 15000);
    inventoryHoldTimer.unref();
  }
  console.log(`PostgreSQL conectado: ${identity.base_de_datos}; usuario: ${identity.usuario}.`);
  console.log(`Backend escuchando en http://${host}:${port}`);
}

start().catch(async error => {
  // No imprimir objetos de conexión ni mensajes de librerías que puedan contener secretos.
  const code = typeof error.code === 'string' && /^[A-Z0-9_]+$/.test(error.code) ? error.code : null;
  console.error(code ? `No se pudo iniciar el backend (${code}).` : `No se pudo iniciar el backend: ${error.message}`);
  await shutdown(1);
});
