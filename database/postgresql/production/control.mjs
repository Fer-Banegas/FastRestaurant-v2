import { securityMigration, securitySnapshot } from './security.mjs';
import { createRequire } from 'node:module';
import { catalog, inventory } from '../db.mjs';
import { assertTarget, database, isHash, lockKey, migrator, owner, sha256, through } from './integrity.mjs';

const { Client } = createRequire(new URL('../../../backend/package.json', import.meta.url))('pg');
export const clientFor = ({ host, port, database, user, password }) =>
  new Client({ host, port, database, user, password, connectionTimeoutMillis: 5000, application_name: 'fr_baseline_034' });

export async function transaction(client, run, { readOnly = false } = {}) {
  await client.query(readOnly ? 'BEGIN READ ONLY' : 'BEGIN');
  try {
    await client.query("SET LOCAL search_path=public,pg_catalog; SET LOCAL lock_timeout='10s'; SET LOCAL statement_timeout='120s'");
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [lockKey]);
    const result = await run();
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

// Execute a trusted SQL batch inside the outer transaction. SPI rejects SQL transaction
// control inside EXECUTE, so a migration cannot commit before the history row is stored.
async function executeSql(client, sql) {
  const digest = sha256(sql).slice(0, 32);
  const body = `$fr_body_${digest}$`;
  const query = `$fr_sql_${digest}$`;
  if (sql.includes(body) || sql.includes(query)) throw new Error('Delimitador SQL inesperado.');
  await client.query(`DO ${body} BEGIN EXECUTE ${query}${sql}${query}; END ${body}`);
}

export async function identity(client) {
  return (await client.query(`SELECT current_database() AS database, current_user AS actor, session_user AS login,
    host(inet_server_addr()) AS address, inet_server_port() AS port,
    current_setting('server_version_num')::int AS version, oid::text AS oid
    FROM pg_catalog.pg_database WHERE datname=current_database()`)).rows[0];
}

export async function requireEmpty(client) {
  const extras = await client.query(`SELECT EXISTS (
    SELECT 1 FROM pg_namespace WHERE nspname NOT IN ('public','pg_catalog','information_schema','pg_toast')
      AND nspname NOT LIKE 'pg_temp_%' AND nspname NOT LIKE 'pg_toast_temp_%'
    UNION ALL SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace
    UNION ALL SELECT 1 FROM pg_type WHERE typnamespace='public'::regnamespace
    UNION ALL SELECT 1 FROM pg_extension WHERE extname <> 'plpgsql'
    UNION ALL SELECT 1 FROM pg_event_trigger
    UNION ALL SELECT 1 FROM pg_publication
    UNION ALL SELECT 1 FROM pg_subscription WHERE subdbid=(SELECT oid FROM pg_database WHERE datname=current_database())
    UNION ALL SELECT 1 FROM pg_foreign_data_wrapper
    UNION ALL SELECT 1 FROM pg_largeobject_metadata
  ) AS found`);
  if ((await inventory(client)).length || extras.rows[0].found) {
    throw new Error('La base contiene objetos inesperados. Se requiere una base vacía.');
  }
}

export const migrationTable = `CREATE TABLE public.schema_migrations (
  version TEXT PRIMARY KEY, archivo TEXT NOT NULL UNIQUE,
  sha256 TEXT NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  estructura_sha256 TEXT NOT NULL CHECK (estructura_sha256 ~ '^[0-9a-f]{64}$'),
  aplicada_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  duracion_ms BIGINT NOT NULL CHECK (duracion_ms >= 0), ejecutada_por TEXT NOT NULL DEFAULT current_user
)`;

export async function structuralCatalog(client, preserveAcl = false) {
  const snapshot = await catalog(client);
  const excluded = new Set(['schema_migrations', 'schema_baseline']);
  for (const key of ['tablas', 'columnas', 'restricciones', 'indices', 'triggers']) {
    snapshot[key] = snapshot[key].filter(row => !excluded.has(row.relname ?? row.tablename));
  }
  snapshot.secuencias = (await client.query(`SELECT c.relname, s.seqtypid::regtype::text AS tipo,
    s.seqstart::text,s.seqincrement::text,s.seqmax::text,s.seqmin::text,s.seqcache::text,s.seqcycle,
    t.relname AS tabla, a.attname AS columna, d.deptype::text
    FROM pg_sequence s JOIN pg_class c ON c.oid=s.seqrelid
    LEFT JOIN pg_depend d ON d.classid='pg_class'::regclass AND d.objid=c.oid AND d.objsubid=0
      AND d.refclassid='pg_class'::regclass AND d.deptype IN ('a','i')
    LEFT JOIN pg_class t ON t.oid=d.refobjid
    LEFT JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum=d.refobjsubid
    WHERE c.relnamespace='public'::regnamespace ORDER BY c.relname`)).rows;
  if (!preserveAcl) {
    for (const key of ['tablas', 'funciones', 'esquema']) {
      snapshot[key] = snapshot[key].map(({ propietario, permisos, ...shape }) => shape);
    }
  }
  return sha256(JSON.stringify(snapshot));
}

// The local fingerprint also covers migration bookkeeping, and detects local owner/ACL drift.
async function localFingerprint(client) {
  return sha256(JSON.stringify({
    completeCatalog: await catalog(client),
    sequenceShape: await structuralCatalog(client, true),
  }));
}

export function validateHistory(baseline, history, entries, bundle) {
  if (baseline.length !== 1 || baseline[0].version !== through ||
      baseline[0].manifest_sha256 !== bundle.manifestHash ||
      baseline[0].artifact_sha256 !== bundle.manifest.artifact.sha256 ||
      baseline[0].source_commit !== bundle.manifest.sourceCommit ||
      baseline[0].equivalence_sha256 !== bundle.manifest.structureSha256 ||
      !isHash(baseline[0].estructura_sha256) ||
      history.length > entries.length ||
      history.some((row, i) => row.version !== entries[i].version ||
        row.archivo !== entries[i].file || row.sha256 !== entries[i].sha256 ||
        !isHash(row.estructura_sha256))) throw new Error('Historial productivo inesperado.');
  return history.at(-1)?.estructura_sha256 ?? baseline[0].estructura_sha256;
}

export async function runProduction(client, profile, command, bundle, migrations) {
  if (!['install', 'verify', 'apply'].includes(command)) throw new Error('Operación desconocida.');
  return transaction(client, async () => {
    assertTarget(profile, await identity(client));
    const durability = (await client.query(`SELECT name,setting FROM pg_settings
      WHERE name IN ('fsync','full_page_writes','synchronous_commit')`)).rows;
    if (durability.length !== 3 || durability.some(row => row.setting !== 'on')) {
      throw new Error('Se requieren los tres parámetros de durabilidad activos.');
    }
    await client.query('SET LOCAL ROLE ' + owner);
    const effective = await identity(client);
    if (effective.actor !== owner || effective.login !== migrator || effective.database !== database) {
      throw new Error('Propietario de migraciones inesperado.');
    }
    if (command === 'install') {
      await requireEmpty(client);
      await executeSql(client, bundle.sql);
      await client.query('SET LOCAL search_path=public,pg_catalog');
      if (await structuralCatalog(client) !== bundle.manifest.structureSha256) {
        throw new Error('El esquema instalado no es equivalente a la línea base.');
      }
      await client.query(migrationTable);
      await client.query(`CREATE TABLE public.schema_baseline (
        version TEXT PRIMARY KEY CHECK (version='034'),
        manifest_sha256 TEXT NOT NULL CHECK (manifest_sha256 ~ '^[a-f0-9]{64}$'),
        artifact_sha256 TEXT NOT NULL CHECK (artifact_sha256 ~ '^[a-f0-9]{64}$'),
        equivalence_sha256 TEXT NOT NULL CHECK (equivalence_sha256 ~ '^[a-f0-9]{64}$'),
        estructura_sha256 TEXT NOT NULL CHECK (estructura_sha256 ~ '^[a-f0-9]{64}$'),
        source_commit TEXT NOT NULL CHECK (source_commit ~ '^[a-f0-9]{40}$'),
        instalada_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
        instalada_por TEXT NOT NULL DEFAULT session_user
      );
      REVOKE ALL ON public.schema_baseline,public.schema_migrations,public.auditoria_eventos,public.movimientos_inventario,
        public.salidas_materia_prima,public.salidas_materia_prima_detalle FROM PUBLIC`);
      await client.query(`INSERT INTO public.schema_baseline
        (version,manifest_sha256,artifact_sha256,equivalence_sha256,estructura_sha256,source_commit) VALUES($1,$2,$3,$4,$5,$6)`,
      [through,bundle.manifestHash,bundle.manifest.artifact.sha256,bundle.manifest.structureSha256,
        await localFingerprint(client),bundle.manifest.sourceCommit]);
      return { baseline: through, individualHistoricalMigrations: 0 };
    }
    const baseline = (await client.query('SELECT * FROM public.schema_baseline')).rows;
    const history = (await client.query('SELECT * FROM public.schema_migrations ORDER BY version')).rows;
    const future = migrations.filter(entry => entry.version > through);
    if (validateHistory(baseline, history, future, bundle) !== await localFingerprint(client)) {
      throw new Error('Deriva inesperada en el catálogo productivo.');
    }
    let security = history.some(entry => entry.archivo === securityMigration) ? await securitySnapshot(client) : null;
    if (security && history.at(-1).seguridad_sha256 !== security.sha256) {
      throw new Error('Deriva inesperada en propietarios, roles o ACL.');
    }
    const pending = future.slice(history.length);
    if (command === 'verify') return { baseline: through, applied: history.length,
      pending: pending.map(entry => entry.version),
      structuralSha256: await structuralCatalog(client), executor: effective.login, security };
    for (const entry of pending) {
      const started = performance.now();
      await executeSql(client, entry.sql);
      await client.query('SET LOCAL search_path=public,pg_catalog');
      await client.query(`INSERT INTO public.schema_migrations
        (version,archivo,sha256,estructura_sha256,duracion_ms,ejecutada_por) VALUES($1,$2,$3,$4,$5,session_user)`,
      [entry.version,entry.file,entry.sha256,await localFingerprint(client),Math.round(performance.now()-started)]);
      if (security || entry.file === securityMigration) {
        security = await securitySnapshot(client);
        await client.query('UPDATE public.schema_migrations SET seguridad_sha256=$2 WHERE version=$1',[entry.version,security.sha256]);
      }
    }
    return { baseline: through, applied: pending.map(entry => entry.version) };
  }, { readOnly: command === 'verify' });
}
