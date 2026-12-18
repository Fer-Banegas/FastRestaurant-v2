import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { mkdtemp, realpath, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { createServer } from 'node:net';
import { createServer as createHttpServer } from 'node:http';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { pdfFromImages } from '../../../shared/raster-pdf.mjs';
import { hashPassword } from '../../../backend/src/security/password.js';
import { clientFor, identity, runProduction, structuralCatalog, transaction } from './control.mjs';
import { database, migrator, owner, readBaseline, readMigrations, sha256 } from './integrity.mjs';
import { app, backup, provisionRoles } from './roles.mjs';
import { securityMigration } from './security.mjs';

const exec = promisify(execFile);
const host = '127.0.0.1';
const port = 55434;
const restoreDatabase = 'fr_security_restore';
const password = () => randomBytes(32).toString('hex');
const environment = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^PG/i.test(name)));
let directory, control, attempted = false;
const results = [];
const mark = label => { results.push(label); console.log('OK ' + label); };
const reject = (work, code) => assert.rejects(work, error => error.code === code);
async function withClient(profile, run) {
  const client = clientFor(profile);
  try { await client.connect(); return await run(client); }
  finally { await client.end(); }
}

try {
  const [flag, bin, baselinePath, manifestHash, ...extra] = process.argv.slice(2);
  if (flag !== '--approved-disposable-2b' || !bin || !baselinePath || !manifestHash || extra.length || !/^v24\./.test(process.version)) {
    throw new Error('Uso: security-rehearsal.mjs --approved-disposable-2b PG18_BIN DIRECTORIO_BASE SHA256_MANIFIESTO');
  }
  const executable = name => join(resolve(bin),name + (process.platform === 'win32' ? '.exe' : ''));
  const run = (name,args,env=environment) => exec(executable(name),args,{env,windowsHide:true,maxBuffer:16*1024*1024});
  const bundle = await readBaseline(baselinePath,manifestHash);
  const migrations = (await readMigrations()).slice(0,36);
  assert.deepEqual(migrations.slice(34).map(({ file, sha256: huella }) => [file, huella]), [
    [securityMigration, '7fc085be2db300a801811e5e299f8710561f106801105a0f6629274c799b53bc'],
    ['036_runtime_y_reimpresion.sql', '5352df0b63500c86c0b2408fd937708187cf81de760d5c501fa93f7ee35aa8be'],
  ]);
  for (const tool of ['initdb','pg_ctl','pg_dump','pg_restore']) {
    const {stdout} = await run(tool,['--version']);
    if (!/\(PostgreSQL\) 18\./.test(stdout)) throw new Error('Herramienta PostgreSQL incompatible.');
  }
  const listener = createServer();
  await new Promise((ok,fail) => {
    listener.once('error',fail);
    listener.listen({host,port,exclusive:true},() => listener.close(error=>error ? fail(error) : ok()));
  });
  directory = await mkdtemp(join(tmpdir(),'fr-security-2b-'));
  const data = join(directory,'data');
  const key = join(directory,'bootstrap-secret');
  const admin = {host,port,database:'postgres',user:'bootstrap_'+randomBytes(8).toString('hex'),password:password()};
  const profile = user => ({host,port,database,user,password:password()});
  const maintenance = profile(migrator), runtime = profile(app), reader = profile(backup), noLogin = profile(owner);
  await writeFile(key,admin.password+'\n',{mode:0o600,flag:'wx'});
  await run('initdb',['-D',data,'--username='+admin.user,'--pwfile='+key,'--auth=scram-sha-256','--encoding=UTF8','--locale=C']);
  await rm(key);
  control = args => run('pg_ctl',['-D',data,...args]);
  attempted = true;
  await control(['-l',join(directory,'postgres.log'),'-o','-h 127.0.0.1 -p 55434 -c unix_socket_directories=','-w','start']);
  await withClient(admin,async client => {
    const id = await identity(client);
    const {rows:[location]} = await client.query('SHOW data_directory');
    const path = async value => {
      const resolved = await realpath(value);
      return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
    };
    assert.equal(await path(location.data_directory),await path(data));
    assert.equal(id.login,admin.user);
    assert.equal(id.address,host);
    assert.equal(id.port,port);
    assert.equal(Math.floor(id.version/10000),18);
    await client.query('CREATE DATABASE fastrestaurant_v2_prod TEMPLATE template0');
    await client.query('CREATE DATABASE fr_security_restore TEMPLATE template0');
  });
  const provisioning = {...admin,database};
  await withClient(provisioning,async client => {
    provisioning.oid = (await identity(client)).oid;
    await assert.rejects(provisionRoles(client,{...provisioning,database:'fastrestaurant_v2_test'}),/no autorizado/);
    await assert.rejects(provisionRoles(client,{...provisioning,oid:'1'}),/inesperada/);
    await provisionRoles(client,provisioning);
    for (const account of [maintenance,runtime,reader,noLogin]) {
      await client.query('ALTER ROLE ' + account.user + " PASSWORD '" + account.password + "'");
    }
    maintenance.oid = provisioning.oid;
  });
  mark('aprovisionamiento y rechazo de destino/OID');
  await reject(withClient(noLogin,async()=>{}),'28000');
  mark('propietario NOLOGIN');

  await withClient(maintenance,async client => {
    await reject(client.query('CREATE TABLE public.migrador_sin_asumir (id integer)'),'42501');
    await runProduction(client,maintenance,'install',bundle,migrations);
    const result = await runProduction(client,maintenance,'apply',bundle,migrations);
    assert.deepEqual(result.applied,['035','036']);
    assert.ok((await runProduction(client,maintenance,'verify',bundle,migrations)).security.privilegesSha256);
  });
  mark('migrador restringido, instalación 034, aplicación y verificación 035/036');

  const appPassword = password();
  const fixture = await withClient(maintenance,client=>transaction(client,async()=>{
    await client.query('SET LOCAL ROLE fastrestaurant_v2_owner');
    const make = async (sql,args=[]) => (await client.query(sql,args)).rows[0].id;
    const company = await make("INSERT INTO empresas(nombre) VALUES('Ensayo 2B') RETURNING id");
    const branch = await make("INSERT INTO sucursales(empresa_id,codigo,nombre) VALUES($1,'SEG','Ensayo') RETURNING id",[company]);
    const user = await make("INSERT INTO usuarios(empresa_id,nombre_usuario,nombre_completo,hash_contrasena) VALUES($1,'ensayo','Ensayo',$2) RETURNING id",[company,await hashPassword(appPassword)]);
    const role = await make("INSERT INTO roles(empresa_id,codigo,nombre) VALUES($1,'ensayo','Ensayo') RETURNING id",[company]);
    await client.query('INSERT INTO usuarios_sucursales_roles(empresa_id,sucursal_id,usuario_id,rol_id) VALUES($1,$2,$3,$4)',[company,branch,user,role]);
    const permission = await make("INSERT INTO permisos(empresa_id,codigo,descripcion) VALUES($1,'dashboard.ver','Ensayo') RETURNING id",[company]);
    await client.query('INSERT INTO roles_permisos(empresa_id,rol_id,permiso_id) VALUES($1,$2,$3)',[company,role,permission]);
    for (const codigo of ['dashboard.finanzas.ver','pedidos.ver_sucursal']) {
      await make("INSERT INTO permisos(empresa_id,codigo,descripcion) VALUES($1,$2,'Ensayo') RETURNING id",[company,codigo]);
    }
    const inventory = await make("INSERT INTO permisos(empresa_id,codigo,descripcion) VALUES($1,'inventario.ver','Ensayo') RETURNING id",[company]);
    await client.query('INSERT INTO roles_permisos(empresa_id,rol_id,permiso_id) VALUES($1,$2,$3)',[company,role,inventory]);
    const station = await make("INSERT INTO estaciones_cocina(empresa_id,sucursal_id,nombre) VALUES($1,$2,'Cocina') RETURNING id",[company,branch]);
    const order = await make(`INSERT INTO pedidos(empresa_id,sucursal_id,codigo,tipo,creado_por,tomado_por,modificado_por,clave_operacion)
      VALUES($1,$2,'ENSAYO-HIST','pickup',$3,$3,$3,gen_random_uuid()) RETURNING id`,[company,branch,user]);
    const command = await make(`INSERT INTO comandas(empresa_id,sucursal_id,pedido_id,estacion_id,enviado_por,enviado_en,revision,clave_operacion)
      VALUES($1,$2,$3,$4,$5,clock_timestamp(),1,gen_random_uuid()) RETURNING id`,[company,branch,order,station,user]);
    const tableSession = await make(`INSERT INTO sesiones_mesa(empresa_id,sucursal_id,abierta_por,personas)
      VALUES($1,$2,$3,1) RETURNING id`,[company,branch,user]);
    const local = await make(`INSERT INTO pedidos(empresa_id,sucursal_id,codigo,tipo,sesion_mesa_id,
      creado_por,tomado_por,modificado_por,clave_operacion)
      VALUES($1,$2,'ENSAYO-PRE','local',$4,$3,$3,$3,gen_random_uuid()) RETURNING id`,
    [company,branch,user,tableSession]);
    const drafts = [];
    for (const real of [false,true]) {
      drafts.push((await client.query(`INSERT INTO borradores_pedido
        (empresa_id,sucursal_id,usuario_id,estado,resultado)
        VALUES($1,$2,$3,'finalizado',$4) RETURNING operacion`,
      [company,branch,user,{real,impresion:{real,number:'ENSAYO',groups:[],count:0}}])).rows[0].operacion);
    }
    return {company,branch,user,order,command,local,drafts};
  }));
  await withClient(runtime,async client=>{
    assert.equal((await client.query('SELECT public.fastrestaurant_runtime_ready() AS ready')).rows[0].ready,true);
    for (const [table,column] of Object.entries({cajas:'id',cajas_usuarios:'caja_id',cajas_metodos_pago:'caja_id',
      metodos_pago:'id',estaciones_cocina:'id',lotes_insumos:'id'})) {
      await client.query(`SELECT ${column} FROM public.${table} FOR SHARE`);
      await reject(client.query(`UPDATE public.${table} SET ${column}=${column} WHERE false`),'42501');
    }
    for (const sql of ['CREATE TABLE public.prohibida(id int)','CREATE TEMP TABLE prohibida(id int)',
      'ALTER TABLE public.areas_mesas DISABLE TRIGGER auditar','DROP TABLE public.areas_mesas',
      'TRUNCATE public.areas_mesas','SET ROLE fastrestaurant_v2_owner','SELECT public.auditar_cambio()',
      'INSERT INTO public.auditoria_eventos DEFAULT VALUES','UPDATE public.auditoria_eventos SET motivo=NULL',
      'DELETE FROM public.auditoria_eventos','TRUNCATE public.auditoria_eventos',
      'UPDATE public.movimientos_inventario SET cantidad_delta=0',
      'UPDATE public.schema_migrations SET version=version','DELETE FROM public.schema_baseline',
      'SELECT datos_nuevos FROM public.auditoria_eventos','SELECT telefono FROM public.usuarios',
      "SET session_replication_role='replica'"]) await reject(client.query(sql),'42501');
    const {rows} = await client.query('SELECT u.id,u.empresa_id,u.hash_contrasena FROM usuarios u JOIN empresas e ON e.id=u.empresa_id AND e.activa WHERE u.activo AND lower(u.nombre_usuario)=lower($1) LIMIT 2',['ensayo']);
    assert.equal(rows[0].id,fixture.user);
    const session = await transaction(client,async()=>{
      await client.query("SELECT set_config('app.usuario_id',$1,true)",[fixture.user]);
      return (await client.query(`INSERT INTO sesiones_usuario(empresa_id,sucursal_id,usuario_id,hash_token,expira_en,ip,dispositivo)
        VALUES($1,$2,$3,repeat('a',64),clock_timestamp()+interval '1 hour',NULL,'ensayo') RETURNING id`,
      [fixture.company,fixture.branch,fixture.user])).rows[0].id;
    });
    await transaction(client,async()=>{
      await client.query("SELECT set_config('app.usuario_id',$1,true),set_config('app.sesion_id',$2,true)",[fixture.user,session]);
      await client.query("INSERT INTO areas_mesas(empresa_id,sucursal_id,nombre) VALUES($1,$2,'Fila autorizada')",[fixture.company,fixture.branch]);
      await client.query('UPDATE sesiones_usuario SET revocada_en=clock_timestamp() WHERE id=$1',[session]);
    });
    await reject(transaction(client,async()=>{
      await client.query("SELECT set_config('app.usuario_id',$1,true),set_config('app.sesion_id',$2,true)",[fixture.user,session]);
      await client.query("INSERT INTO areas_mesas(empresa_id,sucursal_id,nombre) VALUES($1,$2,'Revertida')",[fixture.company,fixture.branch]);
    }),'42501');
    assert.equal((await client.query("SELECT count(*)::int AS total FROM areas_mesas WHERE nombre IN ('Fila autorizada','Revertida')")).rows[0].total,1);
  });
  mark('consultas y escrituras como backend, restricciones, actor, sesión y rollback de auditoría');

  await withClient(provisioning,async client=>{
    await client.query('REVOKE INSERT ON public.auditoria_eventos FROM fastrestaurant_v2_audit');
  });
  await withClient(runtime,async client=>{
    await reject(transaction(client,async()=>{
      await client.query("SELECT set_config('app.usuario_id',$1,true)",[fixture.user]);
      await client.query("INSERT INTO areas_mesas(empresa_id,sucursal_id,nombre) VALUES($1,$2,'Auditoría indisponible')",
        [fixture.company,fixture.branch]);
    }),'42501');
    assert.equal((await client.query("SELECT count(*)::int AS total FROM areas_mesas WHERE nombre='Auditoría indisponible'")).rows[0].total,0);
  });
  await withClient(provisioning,async client=>{
    await client.query('SET ROLE fastrestaurant_v2_owner');
    await client.query('GRANT INSERT ON public.auditoria_eventos TO fastrestaurant_v2_audit');
  });
  mark('rollback ante falta real de permiso de escritura del auditor');

  const kitchenSecret = password(), prebillSecret = password();
  const config = [
    {company:fixture.company,branch:fixture.branch,destination:'kitchen',sha256:sha256(kitchenSecret)},
    {company:fixture.company,branch:fixture.branch,destination:'prebill',sha256:sha256(prebillSecret)},
  ];
  const archiveDirectory = join(directory,'pdf');
  Object.assign(process.env,{NODE_ENV:'production',HOST:host,DB_HOST:host,DB_PORT:String(port),DB_NAME:database,
    DB_USER:runtime.user,DB_PASSWORD:runtime.password,FASTRESTAURANT_DB_PROFILE:'production',
    FASTRESTAURANT_PRODUCTION_CAPABILITIES:'orders,printing,pdf-archive',FASTRESTAURANT_PRINT_AGENTS:JSON.stringify(config),
    FASTRESTAURANT_DOCUMENT_ARCHIVE_DIR:archiveDirectory});
  const reservaHttp = createHttpServer();
  reservaHttp.listen(0,host);
  await once(reservaHttp,'listening');
  const puertoHttp = reservaHttp.address().port;
  await new Promise(resolveClose => reservaHttp.close(resolveClose));
  const entrada = fileURLToPath(new URL('../../../backend/src/server.js',import.meta.url));
  const proceso = spawn(process.execPath,[entrada],{
    env: {...process.env,PORT:String(puertoHttp)},
    stdio: 'ignore',
  });
  const salida = once(proceso,'exit');
  salida.catch(() => {});
  try {
    const apiReal = 'http://'+host+':'+puertoHttp+'/api';
    let disponible = false;
    for (let intento=0;intento<80 && !disponible;intento++) {
      if (proceso.exitCode !== null) break;
      const respuesta = await fetch(apiReal+'/health/ready').catch(() => null);
      disponible = respuesta?.status === 200;
      if (!disponible) await new Promise(resolveWait => setTimeout(resolveWait,50));
    }
    assert.ok(disponible,'El backend productivo debe arrancar sobre 036');
    assert.equal((await fetch(apiReal+'/administracion/usuarios')).status,404);
    proceso.kill('SIGTERM');
    assert.deepEqual(await salida,[0,null]);
    mark('arranque real sobre 034–036 y API administrativa deshabilitada');
  } finally {
    if (proceso.exitCode === null && proceso.signalCode === null) proceso.kill('SIGTERM');
    await salida;
  }
  const {pool} = await import('../../../backend/src/config/database.js');
  const {default: api} = await import('../../../backend/src/app.js');
  const printer = await import('../../../backend/src/repositories/kitchen-print.repository.js');
  const http = createHttpServer(api);
  try {
    http.listen(0,host);
    await once(http,'listening');
    const url = 'http://'+host+':'+http.address().port+'/api';
    assert.equal((await fetch(url+'/health/ready')).status,200);
    const headers = {'Content-Type':'application/json','X-FastRestaurant-Request':'1'};
    const login = await fetch(url+'/auth/login',{method:'POST',headers,
      body:JSON.stringify({identifier:'ensayo',password:appPassword})});
    assert.equal(login.status,200);
    const cookie = login.headers.get('set-cookie');
    assert.match(cookie,/HttpOnly/i);
    assert.match(cookie,/Secure/i);
    assert.equal((await fetch(url+'/auth/me',{headers:{Cookie:cookie.split(';')[0]}})).status,200);
    assert.equal((await fetch(url+'/pedidos/caja/turnos',{headers:{Cookie:cookie.split(';')[0]}})).status,403);
    assert.deepEqual(await (await fetch(url+'/pedidos/piloto/estado',{headers:{Cookie:cookie.split(';')[0]}})).json(),{product:null});
    mark('HTTP readiness, autenticación, cookie Secure y rechazo de Caja desactivada y del piloto');

    const actor = {empresa_id:fixture.company,sucursal_id:fixture.branch,usuario_id:fixture.user};
    const key = randomUUID();
    for (let attempt=0;attempt<2;attempt++) {
      assert.deepEqual(await printer.queueHistoricalKitchenCopy(actor,fixture.order,fixture.command,key,['ENSAYO']),{queued:true});
    }
    const claim = secret => fetch(url+'/impresion/agente/siguiente',{method:'POST',headers:{Authorization:'Bearer '+secret}});
    assert.equal((await claim(prebillSecret)).status,204);
    const kitchen = await claim(kitchenSecret);
    assert.equal(kitchen.status,200);
    const job = await kitchen.json();
    assert.ok(Buffer.from(job.payload,'base64').includes(Buffer.from('REIMPRESION')));
    await pool.query("UPDATE cola_comandas_lan SET tomado_en=clock_timestamp()-interval '3 minutes' WHERE id=$1",[job.id]);
    assert.equal((await claim(kitchenSecret)).status,204);
    assert.equal((await pool.query('SELECT estado FROM cola_comandas_lan WHERE id=$1',[job.id])).rows[0].estado,'incierto');
    const currentPrint = operation => fetch(url+'/pedidos/comandas/imprimir',{method:'POST',
      headers:{...headers,Cookie:cookie.split(';')[0]},
      body:JSON.stringify({operation,destination:'kitchen',key:randomUUID()})});
    assert.equal((await currentPrint(fixture.drafts[0])).status,404);
    assert.equal((await currentPrint(fixture.drafts[1])).status,200);
    const currentKitchen = await claim(kitchenSecret);
    assert.equal(currentKitchen.status,200);
    assert.ok(Buffer.from((await currentKitchen.json()).payload,'base64').includes(Buffer.from('ORDEN DE COCINA')));

    const prebill = await printer.queuePrebillStationTicket(pool,actor,fixture.local,randomUUID(),['PRECUENTA ENSAYO']);
    assert.equal((await claim(kitchenSecret)).status,204);
    const prebillClaim = await claim(prebillSecret);
    assert.equal(prebillClaim.status,200);
    assert.equal((await prebillClaim.json()).id,prebill.id);
    const finish = secret => fetch(url+'/impresion/agente/'+prebill.id+'/resultado',{method:'POST',
      headers:{...headers,Authorization:'Bearer '+secret},body:JSON.stringify({status:'enviado',spoolJob:1})});
    assert.equal((await finish(kitchenSecret)).status,409);
    assert.equal((await finish(prebillSecret)).status,204);
    assert.equal((await finish(prebillSecret)).status,204);
    mark('Cocina histórica, reintento idempotente, recuperación incierta y precuenta con destino separado');

    const pdf = Buffer.from(await pdfFromImages([{width:1,height:1,bytes:Uint8Array.of(255,216,255,217)}]).arrayBuffer());
    const archive = section => fetch(url+'/documentos/pdf/'+section,{method:'POST',headers:{
      ...headers,'Content-Type':'application/pdf',Cookie:cookie.split(';')[0],
    },body:pdf});
    assert.equal((await archive('comprobantes-internos-de-cobro')).status,403);
    assert.equal((await archive('inventario-ingresos')).status,204);
    const files = (await readdir(archiveDirectory,{recursive:true})).filter(file=>file.endsWith('.pdf'));
    assert.equal(files.length,1);
    assert.deepEqual(await readFile(join(archiveDirectory,files[0])),pdf);
    mark('PDF HTTP privado por sucursal, bytes conservados y permiso prohibido rechazado');

    await withClient(maintenance,cliente=>transaction(cliente,async()=>{
      await cliente.query('SET LOCAL ROLE fastrestaurant_v2_owner');
      await cliente.query(`INSERT INTO public.roles_permisos(empresa_id,rol_id,permiso_id)
        SELECT $1,roles.id,permisos.id
        FROM public.roles AS roles CROSS JOIN public.permisos AS permisos
        WHERE roles.empresa_id=$1 AND roles.codigo='ensayo' AND permisos.empresa_id=$1
          AND permisos.codigo IN ('dashboard.finanzas.ver','pedidos.ver_sucursal')`,[fixture.company]);
    }));
    process.env.FASTRESTAURANT_PRODUCTION_CAPABILITIES += ',inventory,cashier';
    const autenticada = {headers:{Cookie:cookie.split(';')[0]}};
    for (const ruta of ['/inventario', '/pedidos/cuentas', '/pedidos/caja/turnos', '/pedidos/caja/pendientes']) {
      const lectura = await fetch(url+ruta,autenticada);
      assert.equal(lectura.status,200,ruta);
      await lectura.json();
    }
    mark('Inventario, cuentas y Caja consultan datos sintéticos con capacidades y permisos habilitados');
  } finally {
    await new Promise(resolveClose=>http.close(resolveClose));
    await pool.end();
  }

  const later = {version:'037',file:'037_ensayo_seguridad.sql',sql:'CREATE TABLE public.fr_security_future(id int PRIMARY KEY);'};
  later.sha256=sha256(later.sql);
  const future = [...migrations,later];
  await withClient(maintenance,async client=>{
    await runProduction(client,maintenance,'apply',bundle,future);
    await runProduction(client,maintenance,'verify',bundle,future);
    await transaction(client,async()=>{
      await client.query('SET LOCAL ROLE fastrestaurant_v2_owner');
      await client.query('GRANT SELECT ON public.fr_security_future TO PUBLIC');
    });
    await assert.rejects(runProduction(client,maintenance,'verify',bundle,future),/Deriva|seguridad/);
    await transaction(client,async()=>{
      await client.query('SET LOCAL ROLE fastrestaurant_v2_owner');
      await client.query('REVOKE SELECT ON public.fr_security_future FROM PUBLIC');
    });
    await runProduction(client,maintenance,'verify',bundle,future);
    await transaction(client,async()=>{
      await client.query('SET LOCAL ROLE fastrestaurant_v2_owner');
      await client.query('GRANT SELECT (telefono) ON public.usuarios TO PUBLIC');
    });
    await assert.rejects(runProduction(client,maintenance,'verify',bundle,future),/seguridad/);
    await transaction(client,async()=>{
      await client.query('SET LOCAL ROLE fastrestaurant_v2_owner');
      await client.query('REVOKE SELECT (telefono) ON public.usuarios FROM PUBLIC');
    });
    await runProduction(client,maintenance,'verify',bundle,future);
  });
  mark('migración futura 037 y detección de PUBLIC en tabla y columna');

  await withClient(reader,async client=>{
    await reject(client.query('INSERT INTO public.fr_security_future VALUES (1)'),'42501');
    await reject(client.query('CREATE TEMP TABLE prohibida(id integer)'),'42501');
    assert.equal((await client.query("SELECT count(*)::int AS total FROM auditoria_eventos WHERE entidad='areas_mesas'")).rows[0].total,1);
    assert.equal((await client.query('SELECT count(*)::int AS total FROM fr_security_future')).rows[0].total,0);
  });
  const dump = join(directory,'proof.dump');
  const reason = ['--host='+host,'--port='+port,'--no-password'];
  await run('pg_dump',[...reason,'--username='+backup,'--dbname='+database,'--format=custom','--file='+dump],
    {...environment,PGPASSWORD:reader.password});
  await run('pg_restore',[...reason,'--username='+admin.user,'--dbname='+restoreDatabase,'--exit-on-error',dump],
    {...environment,PGPASSWORD:admin.password});
  const verification = client => transaction(client,async()=>({
    shape:await structuralCatalog(client,true),
    users:(await client.query('SELECT count(*)::int AS total FROM usuarios')).rows[0].total,
    audit:(await client.query('SELECT count(*)::int AS total FROM auditoria_eventos')).rows[0].total,
    history:(await client.query('SELECT version,sha256,seguridad_sha256 FROM schema_migrations ORDER BY version')).rows,
  }),{readOnly:true});
  assert.deepEqual(await withClient(provisioning,verification),await withClient({...admin,database:restoreDatabase},verification));
  mark('respaldo completo sin escritura y restauración con esquema, auditoría e historial equivalentes');

  await control(['-m','fast','-w','stop']);
  attempted = false;
  await rm(directory,{recursive:true});
  directory = undefined;
  console.log(JSON.stringify({checks:results.length,cleaned:true}));
} catch(error) {
  console.error(error.code ? 'Error del ensayo ('+String(error.code).replace(/[^a-z0-9_]/gi,'')+').' :
    error.code === 'ERR_ASSERTION' ? 'Falló una comprobación.' : error.message);
  process.exitCode=1;
} finally {
  if (directory) {
    try {
      if (attempted) {
        let running = true;
        try { await control(['status']); }
        catch(error) { if (error.code !== 3) throw error; running=false; }
        if (running) await control(['-m','fast','-w','stop']);
      }
      await rm(directory,{recursive:true});
    } catch {
      console.error('Revisar limpieza manual del clúster desechable en '+directory);
      process.exitCode=1;
    }
  }
}
