// Comprobación HTTP de solo lectura; no crea sesiones ni modifica inventario.
/* Este archivo reúne el funcionamiento de check red local. */
const base = process.env.LAN_BASE_URL || 'http://127.0.0.1:3001';
const url = new URL(base);
if (!['http:', 'https:'].includes(url.protocol)) throw new Error('LAN_BASE_URL debe ser HTTP o HTTPS.');
for (const path of ['/login', '/api/auth/me']) {
 const response = await fetch(new URL(path, url), {signal: AbortSignal.timeout(10000), redirect:'manual'});
 const valid = path === '/login' ? response.status === 200 : [200,401].includes(response.status);
 console.log(`${path}: ${response.status} ${valid ? 'OK' : 'ERROR'}`);
 if (!valid) process.exitCode = 1;
}
