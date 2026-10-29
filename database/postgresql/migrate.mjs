import { readFile, readdir } from 'node:fs/promises';
import { connect, inventory, catalog, databases, hash, safeError } from './db.mjs';

const [command, flag, database] = process.argv.slice(2);
if (!['inspect', 'apply', 'verify'].includes(command) ||
    (command !== 'verify' && (flag !== '--database' || !databases.includes(database))) ||
    (command === 'verify' && flag !== undefined)) {
  console.error('Uso: node database/postgresql/migrate.mjs inspect|apply --database fastrestaurant_v2_test|fastrestaurant_v2_dev; o migrate.mjs verify');
  process.exitCode = 1;
} else {
  try {
    if (command === 'verify') {
      const snapshots = [];
      for (const name of databases) {
        const client = await connect(name);
        try {
          await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
          const structure = await catalog(client);
          const history = (await client.query('SELECT version, archivo, sha256, estructura_sha256 FROM schema_migrations ORDER BY version')).rows;
          const signature = hash(JSON.stringify(structure));
          if (!history.length || history.at(-1).estructura_sha256 !== signature) throw new Error(`Historial o estructura inesperada en ${name}.`);
          const files=(await readdir(new URL('./migrations/',import.meta.url))).filter(file=>/^\d+_.*\.sql$/.test(file)).sort();
          if(history.length!==files.length) throw new Error(`Hay migraciones pendientes en ${name}.`);
          for(const [index,entry] of history.entries()) {
            if(entry.archivo!==files[index] || entry.version!==String(index+1).padStart(3,'0')) throw new Error(`Secuencia de historial inesperada en ${name}.`);
            const sql=await readFile(new URL(`./migrations/${entry.archivo}`,import.meta.url));
            if(hash(sql)!==entry.sha256) throw new Error(`Huella de migración alterada en ${name}.`);
          }
          if (structure.restricciones.some(row => !row.convalidated)) throw new Error(`Restricciones no validadas en ${name}.`);
          const missing = await client.query(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND NOT EXISTS(SELECT 1 FROM pg_constraint k WHERE k.conrelid=c.oid AND k.contype='p')`);
          if (missing.rows.length) throw new Error(`Tablas sin PK en ${name}.`);
          const counts = Object.fromEntries(['p','f','c','u'].map(type => [type, structure.restricciones.filter(row => row.contype === type).length]));
          // El esquema public ya tenía grants distintos antes de esta entrega:
          // USAGE directo en dev, heredado de PUBLIC en test. No alterarlos.
          // Conservar la huella cruda para drift local y comparar derechos efectivos.
          const privileges=(await client.query(`SELECT current_user AS usuario,
            has_schema_privilege(current_user,'public','USAGE') AS uso,
            has_schema_privilege(current_user,'public','CREATE') AS crear,
            (SELECT array_agg(x.privilege_type ORDER BY x.privilege_type) FROM pg_namespace n,
             LATERAL aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) x
             WHERE n.nspname='public' AND x.grantee=0) AS privilegios_public`)).rows;
          const equivalent={...structure,esquema:structure.esquema.map(({permisos,...rest})=>rest),privilegios_esquema:privileges};
          const equivalentSignature=hash(JSON.stringify(equivalent));
          console.log(JSON.stringify({ base: name, tablas: structure.tablas.filter(row => row.relkind === 'r').length, vistas: structure.vistas.length, restricciones: counts, indices: structure.indices.length, funciones: structure.funciones.length, triggers: structure.triggers.length, catalogo_local_sha256: signature, estructura_equivalente_sha256: equivalentSignature, migraciones: history.length,privilegios_esquema:privileges }));
          snapshots.push({ signature:equivalentSignature, history:history.map(({estructura_sha256,...rest})=>rest) });
          await client.query('COMMIT');
        } finally { await client.end(); }
      }
      if (JSON.stringify(snapshots[0]) !== JSON.stringify(snapshots[1])) throw new Error('Las estructuras o historiales de ambas bases difieren.');
      console.log('Estructuras, permisos efectivos e historial equivalentes en ambas bases. Grants preexistentes de USAGE directo/heredado conservados.');
    } else {
      const client = await connect(database);
      try {
        if (command === 'inspect') {
          await client.query('BEGIN READ ONLY');
          console.log(JSON.stringify({ base: database, objetos: await inventory(client) }));
          await client.query('COMMIT');
        } else {
          await client.query('BEGIN');
          await client.query("SELECT pg_advisory_xact_lock(hashtextextended('fastrestaurant_v2:migrations',0))");
          const files = (await readdir(new URL('./migrations/', import.meta.url))).filter(file => /^\d+_.*\.sql$/.test(file)).sort();
          if (!files.length || files[0] !== '001_estructura_inicial.sql' || files.some((file,i)=>file.split('_')[0]!==String(i+1).padStart(3,'0'))) throw new Error('La secuencia debe comenzar en 001 y no tener huecos ni versiones duplicadas.');
          const manifest=[];
          for(const file of files) {
            const sql=await readFile(new URL(`./migrations/${file}`,import.meta.url),'utf8');
            manifest.push({file,sql,checksum:hash(sql),version:file.split('_')[0]});
          }
          const exists = (await client.query("SELECT to_regclass('public.schema_migrations') AS tabla")).rows[0].tabla;
          let history=[];
          if (exists) {
            history = (await client.query('SELECT * FROM schema_migrations ORDER BY version')).rows;
            if(!history.length || history.length>manifest.length || history.some((entry,i)=>entry.version!==manifest[i].version || entry.archivo!==manifest[i].file || entry.sha256!==manifest[i].checksum)) throw new Error('Historial existente inesperado o migración modificada. Detener y solicitar revisión.');
            if (hash(JSON.stringify(await catalog(client))) !== history.at(-1).estructura_sha256) throw new Error('Diferencias inesperadas en estructura; no ejecutar cambios.');
          } else {
            if ((await inventory(client)).length) throw new Error('Existen objetos de aplicación. Detener y solicitar autorización.');
            const functions = await client.query("SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') LIMIT 1");
            if (functions.rows.length) throw new Error('Existen funciones inesperadas. Detener y solicitar autorización.');
            await client.query(`CREATE TABLE public.schema_migrations (
              version TEXT PRIMARY KEY, archivo TEXT NOT NULL UNIQUE,
              sha256 TEXT NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
              estructura_sha256 TEXT NOT NULL CHECK (estructura_sha256 ~ '^[0-9a-f]{64}$'),
              aplicada_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
              duracion_ms BIGINT NOT NULL CHECK (duracion_ms >= 0), ejecutada_por TEXT NOT NULL DEFAULT current_user
            )`);
          }
          const applied=[];
          for(const entry of manifest.slice(history.length)) {
            const started=performance.now();
            await client.query(entry.sql);
            const signature=hash(JSON.stringify(await catalog(client)));
            await client.query('INSERT INTO public.schema_migrations(version,archivo,sha256,estructura_sha256,duracion_ms) VALUES($1,$2,$3,$4,$5)',[entry.version,entry.file,entry.checksum,signature,Math.round(performance.now()-started)]);
            applied.push(entry.file);
          }
          await client.query('COMMIT');
          console.log(JSON.stringify({base:database,aplicadas:applied.length,archivos:applied,resultado:applied.length?'Migraciones confirmadas':'Sin pendientes; huellas y estructura correctas'}));
        }
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      finally { await client.end(); }
    }
  } catch (error) { console.error(safeError(error)); process.exitCode = 1; }
}
