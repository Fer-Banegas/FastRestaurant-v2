import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createServer } from 'node:net';
import { clientFor, identity, migrationTable, requireEmpty, runProduction, structuralCatalog, transaction } from './control.mjs';
import { database, decodeText, migrator, owner, policy, readMigrations, sha256, through, validateManifest } from './integrity.mjs';

const exec = promisify(execFile);
const port = 55434;
const host = '127.0.0.1';
const sourceDatabase = 'fastrestaurant_v2_test';
const legacyOwner = 'fastrestaurant_v2_app';
const root = fileURLToPath(new URL('../../../', import.meta.url));
const maxBuffer = 16 * 1024 * 1024;
const environment = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^PG/i.test(key)));
const marker = 'FastRestaurantBaseline034';
const exe = process.platform === 'win32' ? '.exe' : '';
let directory, control, startAttempted = false;
const password = () => randomBytes(32).toString('hex');

function withoutPsqlCommands(text) {
  const lines = text.split('\n');
  const start = lines.indexOf('\\restrict ' + marker);
  const end = lines.indexOf('\\unrestrict ' + marker);
  if (start < 0 || end <= start || lines.some((line,i) => line.startsWith('\\') && i !== start && i !== end)) {
    throw new Error('Formato de salida de pg_dump inesperado.');
  }
  return lines.filter((_,i) => i !== start && i !== end).join('\n');
}

async function withClient(profile, run) {
  const client = clientFor(profile);
  try { await client.connect(); return await run(client); }
  finally { await client.end(); }
}

async function checkPort() {
  const listener = createServer();
  await new Promise((ok, fail) => {
    listener.once('error', fail);
    listener.listen({host,port,exclusive:true}, () => listener.close(error => error ? fail(error) : ok()));
  });
}

try {
  const [flag, directoryBin, output, ...extra] = process.argv.slice(2);
  if (flag !== '--approved-disposable' || !directoryBin || !output || extra.length || !/^v24\./.test(process.version)) {
    throw new Error('Uso con Node 24 y aprobación: node generate.mjs --approved-disposable PG18_BIN SALIDA_NUEVA');
  }
  const tool = name => join(resolve(directoryBin), name + exe);
  const run = (name, args, env = environment) => exec(tool(name), args, {env,maxBuffer,windowsHide:true});
  const git = args => exec('git', args, {cwd:root,env:environment,maxBuffer});
  const version = async name => (await run(name,['--version'])).stdout.trim();
  const tools = { node: process.version, platform: process.platform, arch: process.arch,
    pgDump: await version('pg_dump'), initdb: await version('initdb'), pgCtl: await version('pg_ctl'),
    git: (await git(['--version'])).stdout.trim() };
  if (![tools.pgDump,tools.initdb,tools.pgCtl].every(value => /\(PostgreSQL\) 18\./.test(value))) {
    throw new Error('Todas las herramientas PostgreSQL deben ser de la versión 18.');
  }
  const sourceCommit = (await git(['rev-parse','HEAD'])).stdout.trim();
  const historical = (await readMigrations()).slice(0, Number(through));
  for (const entry of historical) {
    const {stdout} = await exec('git',['show',sourceCommit + ':database/postgresql/migrations/' + entry.file],{
      cwd:root,env:environment,maxBuffer,encoding:'buffer',
    });
    if (sha256(stdout) !== entry.sha256) throw new Error('La migración no coincide con Git: ' + entry.file);
  }

  await checkPort();
  directory = await mkdtemp(join(tmpdir(),'fastrestaurant-baseline-'));
  const data = join(directory,'data');
  const secretFile = join(directory,'init-secret');
  const bootstrap = { host,port,database:'postgres',user:'bootstrap_' + randomBytes(8).toString('hex'),password:password() };
  const source = {host,port,database:sourceDatabase,user:legacyOwner,password:password()};
  const target = {host,port,database,user:migrator,password:password()};
  await writeFile(secretFile, bootstrap.password + '\n', {mode:0o600,flag:'wx'});
  await run('initdb',['-D',data,'--username='+bootstrap.user,'--pwfile='+secretFile,
    '--auth=scram-sha-256','--encoding=UTF8','--locale=C']);
  await rm(secretFile);
  control = args => run('pg_ctl',['-D',data,...args]);
  startAttempted = true;
  await control(['-l',join(directory,'postgres.log'),'-o',`-h ${host} -p ${port} -c unix_socket_directories= -c timezone=UTC`,'-w','start']);

  await withClient(bootstrap, async client => {
    const id = await identity(client);
    const {rows:[location]} = await client.query('SHOW data_directory');
    const equivalentPath = process.platform === 'win32'
      ? value => value.toLowerCase() : value => value;
    if (id.actor !== bootstrap.user || id.address !== host || id.port !== port ||
        Math.floor(id.version / 10000) !== 18 ||
        equivalentPath(await realpath(location.data_directory)) !== equivalentPath(await realpath(data))) {
      throw new Error('La conexión no corresponde al clúster desechable recién creado.');
    }
    // Identifiers are constants; passwords are generated hex, never supplied by a user.
    await client.query(`CREATE ROLE ${legacyOwner} LOGIN PASSWORD '${source.password}';
      CREATE ROLE ${owner} NOLOGIN;
      CREATE ROLE ${migrator} LOGIN PASSWORD '${target.password}';
      GRANT ${owner} TO ${migrator} WITH INHERIT FALSE, SET TRUE`);
    await client.query(`CREATE DATABASE ${sourceDatabase} OWNER ${legacyOwner} TEMPLATE template0`);
    const {rows:[created]} = await client.query(`CREATE DATABASE ${database} OWNER ${owner} TEMPLATE template0`).then(
      () => client.query('SELECT oid::text AS oid FROM pg_database WHERE datname=$1',[database]));
    target.oid = created.oid;
  });

  const origin = await withClient(source, client => transaction(client, async () => {
    const id = await identity(client);
    if (id.database !== sourceDatabase || id.actor !== legacyOwner || id.login !== legacyOwner ||
        id.address !== host || id.port !== port || Math.floor(id.version / 10000) !== 18) {
      throw new Error('Identidad histórica inesperada.');
    }
    await requireEmpty(client);
    await client.query(migrationTable);
    for (const entry of historical) await client.query(entry.sql);
    return { postgresVersion: id.version, structureSha256: await structuralCatalog(client) };
  }));

  const {stdout} = await run('pg_dump',['--host='+host,'--port='+port,'--username='+legacyOwner,
    '--dbname='+sourceDatabase,'--no-password','--schema-only','--no-owner','--no-privileges',
    '--exclude-table=public.schema_migrations','--restrict-key='+marker,'--encoding=UTF8'],
  {...environment,PGPASSWORD:source.password});
  const artifact = Buffer.from(withoutPsqlCommands(stdout.replace(/\r\n/g,'\n')));
  decodeText(artifact,'baseline.sql');
  const manifest = { format:1, version:'baseline-034', through,
    historicalCommit:policy.sourceCommit, sourceCommit, ...origin, tools,
    provenance:'fresh-initdb/schema-only/restore-compared',
    migrations:policy.migrations, artifact:{file:'baseline.sql',sha256:sha256(artifact)} };
  const manifestBytes = Buffer.from(JSON.stringify(manifest,null,2)+'\n');
  const bundle = {manifest,manifestHash:sha256(manifestBytes),sql:validateManifest(manifest,artifact)};
  await withClient(target, async client => {
    await runProduction(client,target,'install',bundle,historical);
    const verified = await runProduction(client,target,'verify',bundle,historical);
    if (verified.applied !== 0 || verified.pending.length) throw new Error('Historial inicial inesperado.');
    const fixture = (version, sql) => ({ version, file: version + '_ensayo.sql', sha256: sha256(sql), sql });
    const next = fixture('035','CREATE TABLE public.fr_smoke_035 (id integer PRIMARY KEY);');
    const denied = fixture('036','CREATE TABLE public.fr_smoke_036 (id integer PRIMARY KEY); COMMIT;');
    const applied = await runProduction(client,target,'apply',bundle,[...historical,next]);
    if (applied.applied.join() !== '035') throw new Error('No se aplicó el ensayo 035.');
    let transactionRejected = false;
    try { await runProduction(client,target,'apply',bundle,[...historical,next,denied]); }
    catch (error) {
      if (error.code !== '0A000' && error.code !== '2D000') throw error;
      transactionRejected = true;
    }
    const afterFailure = await runProduction(client,target,'verify',bundle,[...historical,next,denied]);
    if (!transactionRejected || afterFailure.applied !== 1 || afterFailure.pending.join() !== '036') {
      throw new Error('No se comprobó la reversión del ensayo 036.');
    }
  });
  await control(['-m','fast','-w','stop']);
  startAttempted = false;
  await rm(directory,{recursive:true});
  directory = undefined;
  await mkdir(output);
  await writeFile(join(output,'baseline.sql'),artifact,{flag:'wx'});
  await writeFile(join(output,'manifest.json'),manifestBytes,{flag:'wx'});
  console.log(JSON.stringify({verified:true,migrations:historical.length,futureRehearsal:'035 aplicada; 036 revertida',manifestSha256:bundle.manifestHash,structureSha256:origin.structureSha256}));
} catch (error) {
  // Child-process messages can contain arguments, and database messages can contain SQL.
  console.error(error.code ? 'Error de generación (' + String(error.code).replace(/[^A-Z0-9_]/gi,'') + ').' : error.message);
  process.exitCode = 1;
} finally {
  if (directory) {
    try {
      if (startAttempted) {
        let running = true;
        try { await control(['status']); }
        catch (error) {
          if (error.code !== 3) throw error;
          running = false;
        }
        if (running) await control(['-m','fast','-w','stop']);
      }
      await rm(directory,{recursive:true});
    } catch {
      console.error('No se pudo completar la limpieza del clúster desechable en ' + directory);
      process.exitCode = 1;
    }
  }
}
