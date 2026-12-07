import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const entry = resolve(process.argv[2] || 'frontend/.output/server/index.mjs');
const host = '127.0.0.1';
const api = createServer((req, res) => {
  if (req.url !== '/api/health/ready') return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': 'application/json' }).end('{"ready":true}');
});
const reservation = createServer();
async function listen(server) {
  server.listen(0, host);
  await once(server, 'listening');
  return server.address().port;
}
const apiPort = await listen(api);
const port = await listen(reservation);
await new Promise(resolveClose => reservation.close(resolveClose));
const child = spawn(process.execPath, [entry], {
  env: { ...process.env, NODE_ENV: 'production', NITRO_HOST: host, NITRO_PORT: String(port),
    NUXT_API_BASE: `http://${host}:${apiPort}` },
  stdio: ['ignore', 'inherit', 'inherit'],
});
const done = once(child, 'exit');
try {
  const origin = `http://${host}:${port}`;
  let page;
  for (let attempt = 0; attempt < 60 && child.exitCode === null; attempt++) {
    page = await fetch(origin, { signal: AbortSignal.timeout(1000) }).catch(() => undefined);
    if (page) break;
    await delay(250);
  }
  assert.equal(page?.status, 200, 'Nitro debe servir la página inicial');
  const html = await page.text();
  assert.match(html, /\/_nuxt\//);
  assert.doesNotMatch(html, /@vite\/client|__vite_ping/);
  const response = await fetch(origin + '/api/health/ready', { signal: AbortSignal.timeout(2000) });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ready: true });
  console.log('Nitro producción: página y proxy API verificados con backend sintético.');
} finally {
  child.kill();
  await done;
  api.close();
}
