import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TextDecoder } from 'node:util';

export const through = '034';
export const database = 'fastrestaurant_v2_prod';
export const owner = 'fastrestaurant_v2_owner';
export const migrator = 'fastrestaurant_v2_migrator';
export const lockKey = 'fastrestaurant_v2:migrations';
export const defaultMigrations = fileURLToPath(new URL('../migrations/', import.meta.url));
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const isHash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
export const policy = JSON.parse(await readFile(new URL('./history-034.json', import.meta.url), 'utf8'));
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

export function decodeText(bytes, label) {
  const text = decoder.decode(bytes);
  if (!text || text.startsWith('\uFEFF') || /[\r\0]/.test(text) || !text.endsWith('\n')) {
    throw new Error(label + ' debe ser UTF-8 sin BOM, con LF y salto final.');
  }
  return text;
}

export async function readMigrations(directory = defaultMigrations) {
  const names = (await readdir(directory)).filter(file => /\.sql$/i.test(file)).sort();
  if (names.length < Number(through)) throw new Error('Faltan migraciones históricas.');
  const entries = [];
  for (const [index, file] of names.entries()) {
    const version = String(index + 1).padStart(3, '0');
    if (!/^[0-9]{3}_[a-z0-9_]+\.sql$/.test(file) || !file.startsWith(version + '_')) {
      throw new Error('Secuencia de migraciones inválida en ' + file);
    }
    const bytes = await readFile(join(directory, file));
    const sql = decodeText(bytes, file);
    const digest = sha256(bytes);
    const expected = policy.migrations[index];
    if (expected && (file !== expected.file || digest !== expected.sha256)) {
      throw new Error('Migración histórica alterada: ' + file);
    }
    entries.push({ version, file, sha256: digest, sql });
  }
  return entries;
}

export function validateManifest(value, sqlBytes) {
  if (value?.format !== 1 || value.version !== 'baseline-034' || value.through !== through ||
      value.historicalCommit !== policy.sourceCommit ||
      typeof value.sourceCommit !== 'string' || !/^[a-f0-9]{40}$/.test(value.sourceCommit) ||
      !Number.isInteger(value.postgresVersion) || Math.floor(value.postgresVersion / 10000) !== 18 ||
      !/^v24\./.test(value.tools?.node ?? '') ||
      !/^pg_dump \(PostgreSQL\) 18\./.test(value.tools?.pgDump ?? '') ||
      !/^initdb \(PostgreSQL\) 18\./.test(value.tools?.initdb ?? '') ||
      !/^pg_ctl \(PostgreSQL\) 18\./.test(value.tools?.pgCtl ?? '') ||
      !/^git version /.test(value.tools?.git ?? '') ||
      value.provenance !== 'fresh-initdb/schema-only/restore-compared' ||
      !isHash(value.structureSha256) ||
      value.artifact?.file !== 'baseline.sql' || value.artifact.sha256 !== sha256(sqlBytes) ||
      !Array.isArray(value.migrations) || value.migrations.length !== policy.migrations.length ||
      policy.migrations.some((entry, i) => {
        const actual = value.migrations[i];
        return actual?.version !== entry.version || actual.file !== entry.file || actual.sha256 !== entry.sha256;
      })) {
    throw new Error('Manifiesto o artefacto de línea base inválido.');
  }
  return decodeText(sqlBytes, 'baseline.sql');
}

export async function readBaseline(directory, expectedManifestHash) {
  const bytes = await readFile(join(directory, 'manifest.json'));
  if (!isHash(expectedManifestHash) || sha256(bytes) !== expectedManifestHash) {
    throw new Error('El manifiesto no coincide con la huella publicada por el canal autorizado.');
  }
  const manifest = JSON.parse(decodeText(bytes, 'manifest.json'));
  const sql = validateManifest(manifest, await readFile(join(directory, 'baseline.sql')));
  return { manifest, sql, manifestHash: expectedManifestHash };
}

export function assertTarget(profile, actual) {
  if (profile.host !== '127.0.0.1' || profile.database !== database || profile.user !== migrator ||
      !Number.isInteger(profile.port) || profile.port < 1 || profile.port > 65535 ||
      !/^[1-9][0-9]{0,9}$/.test(profile.oid ?? '') ||
      (actual && (actual.database !== database || actual.actor !== migrator ||
        actual.login !== migrator || actual.address !== profile.host || actual.port !== profile.port ||
        String(actual.oid) !== profile.oid || Math.floor(actual.version / 10000) !== 18))) {
    throw new Error('Destino productivo no autorizado o identidad inesperada.');
  }
}
