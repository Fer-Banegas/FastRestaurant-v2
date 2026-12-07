import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import app from '../src/app.js';
import { readiness } from '../src/routes/health.routes.js';

const env = { DB_NAME: 'fastrestaurant_v2_test', DB_USER: 'fastrestaurant_v2_app' };
const identity = { base_de_datos: env.DB_NAME, usuario: env.DB_USER };

async function response(t, application, status) {
  const server = application.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const result = await fetch(`http://127.0.0.1:${server.address().port}/api/health/ready`);
  assert.equal(result.status, status);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await result.json(), { ready: status === 200 });
}

for (const [name, check, config, status] of [
  ['identidad esperada', async timeout => { assert.equal(timeout, 2000); return identity; }, env, 200],
  ['base distinta', async () => ({ ...identity, base_de_datos: 'fastrestaurant_v2_dev' }), env, 503],
  ['rol distinto', async () => ({ ...identity, usuario: 'otro' }), env, 503],
  ['consulta sin filas', async () => undefined, env, 503],
  ['error de conexión sin exponer el mensaje', async () => { throw new Error('dato-confidencial-sintético'); }, env, 503],
  ['base no permitida', async () => identity, { ...env, DB_NAME: 'fastrestaurant_v2_prod' }, 503],
  ['usuario no permitido', async () => identity, { ...env, DB_USER: 'otro' }, 503],
]) {
  test(name, async t => {
    let checked = false;
    const api = express();
    api.get('/api/health/ready', readiness((...args) => { checked = true; return check(...args); }, config));
    await response(t, api, status);
    assert.equal(checked, config === env);
  });
}

test('la aplicación monta la ruta y rechaza una configuración ausente', async t => {
  for (const key of ['DB_NAME', 'DB_USER']) {
    const original = process.env[key];
    delete process.env[key];
    t.after(() => { if (original !== undefined) process.env[key] = original; });
  }
  await response(t, app, 503);
});
