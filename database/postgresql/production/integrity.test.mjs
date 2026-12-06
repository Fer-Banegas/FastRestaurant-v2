import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { assertTarget, database, decodeText, defaultMigrations, migrator, readBaseline, readMigrations, sha256, validateManifest } from './integrity.mjs';
import { validateHistory } from './control.mjs';

const bundlePath = fileURLToPath(new URL('./baseline-034/', import.meta.url));
const manifestBytes = await readFile(join(bundlePath,'manifest.json'));
const manifest = JSON.parse(manifestBytes);
const artifact = await readFile(join(bundlePath,'baseline.sql'));
const manifestHash = sha256(manifestBytes);

test('verifica el artefacto y las 34 migraciones originales', async () => {
  const entries = await readMigrations();
  assert.deepEqual(entries.slice(0,34).map(({sql,...entry})=>entry),manifest.migrations);
  assert.equal((await readBaseline(bundlePath,manifestHash)).manifest.through,'034');
});

for (const [name, change, expected] of [
  ['SQL alterado', bytes => Buffer.concat([bytes,Buffer.from('-- cambio\n')]), /histórica alterada/],
  ['CRLF', bytes => Buffer.from(bytes.toString().replace(/\n/g,'\r\n')), /UTF-8 sin BOM/],
  ['BOM', bytes => Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),bytes]), /UTF-8 sin BOM/],
]) {
  test('rechaza ' + name + ' en migración histórica', async t => {
    const directory = await mkdtemp(join(tmpdir(),'fr-integrity-'));
    t.after(() => rm(directory,{recursive:true}));
    await cp(defaultMigrations,directory,{recursive:true});
    const path = join(directory,manifest.migrations[0].file);
    await writeFile(path,change(await readFile(path)));
    await assert.rejects(readMigrations(directory),expected);
  });
}

test('rechaza UTF-8 corrupto', () => {
  assert.throws(() => decodeText(Buffer.from([0xff,0x0a]),'invalid.sql'));
});

test('rechaza manifiestos y artefactos alterados', async () => {
  for (const invalid of [
    { ...manifest, through:'035' },
    { ...manifest, sourceCommit:'no-es-un-commit' },
    { ...manifest, postgresVersion:170009 },
    { ...manifest, provenance:'copia-de-test' },
    { ...manifest, migrations:manifest.migrations.slice(1) },
    { ...manifest, migrations:[{...manifest.migrations[0],sha256:'a'.repeat(64)},...manifest.migrations.slice(1)] },
  ]) assert.throws(() => validateManifest(invalid,artifact), /Manifiesto/);
  assert.throws(() => validateManifest(manifest,Buffer.concat([artifact,Buffer.from('\n')])), /Manifiesto/);
  await assert.rejects(readBaseline(bundlePath,'a'.repeat(64)), /canal autorizado/);
});

test('rechaza perfiles y destinos efectivos no autorizados', () => {
  const profile = {host:'127.0.0.1',port:5432,oid:'12345',user:migrator,database};
  const actual = {address:profile.host,port:profile.port,oid:profile.oid,actor:migrator,login:migrator,database,version:180007};
  assert.doesNotThrow(() => assertTarget(profile,actual));
  for (const invalid of [{database:'fastrestaurant_v2_test'},{database:'fastrestaurant_v2_dev'},
    {host:'ARPSERVER'},{port:0},{user:'postgres'},{oid:''}]) {
    assert.throws(() => assertTarget({...profile,...invalid}), /no autorizado/);
  }
  for (const invalid of [{database:'fastrestaurant_v2_test'},{actor:'postgres'},{login:'postgres'},
    {version:170009},{address:'::1'},{port:5433},{oid:'54321'}]) {
    assert.throws(() => assertTarget(profile,{...actual,...invalid}), /no autorizado/);
  }
});

test('reconoce la base 034 y rechaza entradas históricas fingidas o futuras fuera de orden', () => {
  const bundle = {manifest,manifestHash};
  const fingerprint = 'b'.repeat(64);
  const baseline = [{version:'034',manifest_sha256:manifestHash,artifact_sha256:manifest.artifact.sha256,
    source_commit:manifest.sourceCommit,equivalence_sha256:manifest.structureSha256,estructura_sha256:fingerprint}];
  const future = [{version:'035',file:'035_fixture.sql',sha256:'c'.repeat(64)}];
  const record = {version:'035',archivo:future[0].file,sha256:future[0].sha256,estructura_sha256:'d'.repeat(64)};
  assert.equal(validateHistory(baseline,[],future,bundle),fingerprint);
  assert.equal(validateHistory(baseline,[record],future,bundle),record.estructura_sha256);
  for (const invalid of [{...record,version:'001'}, {...record,version:'036'}, {...record,sha256:'a'.repeat(64)}]) {
    assert.throws(() => validateHistory(baseline,[invalid],future,bundle), /Historial/);
  }
  assert.throws(() => validateHistory([{...baseline[0],source_commit:'f'.repeat(40)}],[],future,bundle), /Historial/);
});
