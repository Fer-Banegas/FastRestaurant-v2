import { assertTarget, readBaseline, readMigrations } from './integrity.mjs';
import { clientFor, runProduction } from './control.mjs';

try {
  const [command, path, ...rest] = process.argv.slice(2);
  if (!['install', 'verify', 'apply'].includes(command) || !path || rest.length) {
    throw new Error('Uso: node production/migrate.mjs install|verify|apply DIRECTORIO_BASE');
  }
  const profile = {
    host: process.env.FR_MIGRATION_HOST,
    port: Number(process.env.FR_MIGRATION_PORT),
    database: process.env.FR_MIGRATION_DATABASE,
    oid: process.env.FR_MIGRATION_DATABASE_OID,
    user: process.env.FR_MIGRATION_USER,
    password: process.env.FR_MIGRATION_PASSWORD,
  };
  if (!profile.password) throw new Error('Falta la credencial del ejecutor.');
  assertTarget(profile);
  const bundle = await readBaseline(path, process.env.FR_BASELINE_MANIFEST_SHA256);
  const migrations = await readMigrations();
  const client = clientFor(profile);
  try {
    await client.connect();
    console.log(JSON.stringify(await runProduction(client, profile, command, bundle, migrations)));
  } finally { await client.end(); }
} catch (error) {
  // Never print server detail, SQL text, connection settings or credentials.
  console.error(error.code ? 'Error de ejecución (' + String(error.code).replace(/[^A-Z0-9_]/gi, '') + ').' : error.message);
  process.exitCode = 1;
}
