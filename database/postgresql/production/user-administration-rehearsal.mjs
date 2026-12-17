import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { clientFor, identity, migrationTable, runProduction, structuralCatalog, transaction } from './control.mjs';
import { database, migrator, owner, readBaseline, readMigrations, sha256 } from './integrity.mjs';
import { app, provisionRoles } from './roles.mjs';

const ejecutar = promisify(execFile);
const localhost = '127.0.0.1';
const rolAdministrativo = 'fastrestaurant_v2_users_api';
const generarSecreto = () => randomBytes(32).toString('hex');
const huella = valor => createHash('sha256').update(valor).digest('hex');
const entorno = Object.fromEntries(Object.entries(process.env).filter(([nombre]) => !/^PG/i.test(nombre)));

let directorio;
let controlar;
let arranqueIntentado = false;
let escenario = 'preparación';
const secretosDePrueba = [];
const escenarioOk = nombre => console.log('OK ' + nombre);
const rechazar = (operar, codigo) => assert.rejects(operar, error => error.code === codigo);

async function conCliente(perfil, operar) {
  const cliente = clientFor(perfil);
  try {
    await cliente.connect();
    return await operar(cliente);
  } finally {
    await cliente.end();
  }
}

async function puertoDisponible() {
  const servidor = createServer();
  return new Promise((resolver, rechazarPuerto) => {
    servidor.once('error', rechazarPuerto);
    servidor.listen({ host: localhost, port: 0, exclusive: true }, () => {
      const { port } = servidor.address();
      servidor.close(error => error ? rechazarPuerto(error) : resolver(port));
    });
  });
}

const comoPropietario = (cliente, operar) => transaction(cliente, async () => {
  await cliente.query('SET LOCAL ROLE fastrestaurant_v2_owner');
  return operar(cliente);
});

async function privilegiosHabituales(cliente) {
  const { rows } = await cliente.query(`
    SELECT c.relname, a.attname, permiso,
      pg_catalog.has_column_privilege($1, c.oid, a.attnum, permiso) AS autorizado
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
    CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','REFERENCES']) AS permiso
    WHERE n.nspname = 'public' AND c.relkind IN ('r','v','m','p')
    ORDER BY 1, 2, 3`, [app]);
  return rows;
}

async function privilegiosDeObjetos(cliente) {
  const { rows } = await cliente.query(`
    SELECT 'table' AS tipo, c.relname AS objeto, permiso, pg_catalog.has_table_privilege($1,c.oid,permiso) AS autorizado
    FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) AS permiso
    WHERE n.nspname='public' AND c.relkind IN ('r','v','m','p')
    UNION ALL
    SELECT 'sequence', c.relname, permiso, pg_catalog.has_sequence_privilege($1,c.oid,permiso)
    FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    CROSS JOIN unnest(ARRAY['USAGE','SELECT','UPDATE']) AS permiso
    WHERE n.nspname='public' AND c.relkind='S'
    UNION ALL
    SELECT 'routine', p.oid::regprocedure::text, 'EXECUTE', pg_catalog.has_function_privilege($1,p.oid,'EXECUTE')
    FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public'
    ORDER BY 1,2,3`, [app]);
  return rows;
}

async function esperarBloqueo(clienteControl, pidBloqueado, pidBloqueante) {
  for (let intento = 0; intento < 80; intento++) {
    const { rows: [fila] } = await clienteControl.query(
      'SELECT $2::int = ANY(pg_catalog.pg_blocking_pids($1)) AS bloqueado', [pidBloqueado, pidBloqueante],
    );
    if (fila.bloqueado) {
      return;
    }
    await new Promise(resolver => setTimeout(resolver, 25));
  }
  assert.fail('No se observó el bloqueo previsto');
}

try {
  const [confirmacion, carpetaBin, ...extra] = process.argv.slice(2);
  if (confirmacion !== '--solo-cluster-temporal' || !carpetaBin || extra.length) {
    throw new Error('Se requiere --solo-cluster-temporal y el directorio bin de PostgreSQL 18');
  }
  const bin = resolve(carpetaBin);
  const ejecutarPg = (nombre, argumentos) => ejecutar(join(bin, nombre), argumentos, { env: entorno });
  assert.match((await ejecutarPg('postgres', ['--version'])).stdout, /PostgreSQL\) 18\./);
  const migraciones = await readMigrations();
  assert.equal(migraciones.at(-1).version, '036');
  const candidata = migraciones.at(-1);
  const anteriores = migraciones.slice(0, 35);
  const base = new URL('./baseline-034/', import.meta.url);
  const manifiesto = await readFile(new URL('manifest.json', base));
  const paquete = await readBaseline(fileURLToPath(base), sha256(manifiesto));

  directorio = await mkdtemp(join(tmpdir(), 'fr-usuarios-036-'));
  const datos = join(directorio, 'datos');
  const archivoClave = join(directorio, 'clave-efimera');
  const bitacora = join(directorio, 'postgres.log');
  const port = await puertoDisponible();
  const raiz = { host: localhost, port, database: 'postgres', user: 'ensayo_' + randomBytes(8).toString('hex'), password: generarSecreto() };
  const perfil = (user, nombre = database) => ({ ...raiz, database: nombre, user, password: generarSecreto() });
  const perfilMigrador = perfil(migrator);
  const perfilHabitual = perfil(app);
  const perfilAdministrativo = perfil(rolAdministrativo);
  const perfilAjeno = perfil('fr_ensayo_sin_permiso');
  secretosDePrueba.push(...[raiz, perfilMigrador, perfilHabitual, perfilAdministrativo, perfilAjeno].map(item => item.password));
  await writeFile(archivoClave, raiz.password + '\n', { mode: 0o600, flag: 'wx' });
  try {
    await ejecutarPg('initdb', ['-D', datos, '--username='+raiz.user, '--pwfile='+archivoClave,
      '--auth=scram-sha-256', '--encoding=UTF8', '--locale=C']);
  } finally {
    await rm(archivoClave, { force: true });
  }

  controlar = args => ejecutarPg('pg_ctl', ['-D', datos, ...args]);
  arranqueIntentado = true;
  await controlar(['-l', bitacora, '-o',
    `-h ${localhost} -p ${port} -c unix_socket_directories= -c timezone=UTC -c log_parameter_max_length=0 -c log_parameter_max_length_on_error=0`, '-w', 'start']);

  await conCliente(raiz, async cliente => {
    const identificacion = await identity(cliente);
    const { rows: [ruta] } = await cliente.query('SHOW data_directory');
    assert.equal(await realpath(ruta.data_directory), await realpath(datos));
    assert.equal(identificacion.login, raiz.user);
    assert.equal(identificacion.port, port);
    assert.equal(identificacion.address, localhost);
    assert.equal(Math.floor(identificacion.version / 10000), 18);
    await cliente.query('CREATE DATABASE fastrestaurant_v2_prod TEMPLATE template0');
  });
  console.log('Instancia aislada PostgreSQL 18 en 127.0.0.1:' + port + ' · ' + directorio);

  const perfilRaizProducto = { ...raiz, database };
  await conCliente(perfilRaizProducto, async cliente => {
    perfilMigrador.oid = (await identity(cliente)).oid;
    await provisionRoles(cliente, { ...perfilRaizProducto, oid: perfilMigrador.oid });
    for (const usuario of [perfilAdministrativo, perfilAjeno]) {
      await cliente.query('CREATE ROLE ' + usuario.user + ' LOGIN NOINHERIT');
    }
    // Solo contraseñas aleatorias de este clúster, antes de activar el registro de sentencias.
    for (const usuario of [perfilMigrador, perfilHabitual, perfilAdministrativo, perfilAjeno]) {
      await cliente.query(`ALTER ROLE ${usuario.user} PASSWORD '${usuario.password}'`);
    }
    await cliente.query('GRANT CONNECT ON DATABASE fastrestaurant_v2_prod TO fr_ensayo_sin_permiso');
  });
  escenario = 'migraciones 001–034 y perfil 035';
  // Nombre histórico requerido por 001–003, dentro del clúster desechable cuya ruta ya se verificó.
  const historico = { ...perfilHabitual, database: 'fastrestaurant_v2_test' };
  await conCliente(raiz, cliente => cliente.query('CREATE DATABASE fastrestaurant_v2_test OWNER fastrestaurant_v2_app TEMPLATE template0'));
  await conCliente(historico, cliente => transaction(cliente, async () => {
    assert.equal((await identity(cliente)).port, port);
    await cliente.query(migrationTable);
    for (const migracion of anteriores.slice(0, 34)) {
      await cliente.query(migracion.sql);
    }
    assert.equal(await structuralCatalog(cliente), paquete.manifest.structureSha256);
  }));
  await conCliente(perfilMigrador, async cliente => {
    await runProduction(cliente, perfilMigrador, 'install', paquete, anteriores);
    assert.deepEqual((await runProduction(cliente, perfilMigrador, 'apply', paquete, anteriores)).applied, ['035']);
    assert.ok((await runProduction(cliente, perfilMigrador, 'verify', paquete, anteriores)).security.sha256);
  });
  escenarioOk('001–034 aplicadas por separado y equivalentes a la línea base; 035 instalada y verificada');

  const prepararDatos = cliente => comoPropietario(cliente, async c => {
    const crear = async (sql, params) => (await c.query(sql, params)).rows[0].id;
    const empresa = await crear("INSERT INTO empresas(nombre) VALUES('Empresa sintética A') RETURNING id");
    const otraEmpresa = await crear("INSERT INTO empresas(nombre) VALUES('Empresa sintética B') RETURNING id");
    const sucursal = await crear("INSERT INTO sucursales(empresa_id,codigo,nombre) VALUES($1,'A1','Principal') RETURNING id", [empresa]);
    const otraSucursal = await crear("INSERT INTO sucursales(empresa_id,codigo,nombre) VALUES($1,'A2','Secundaria') RETURNING id", [empresa]);
    const sucursalAjena = await crear("INSERT INTO sucursales(empresa_id,codigo,nombre) VALUES($1,'B1','Ajena') RETURNING id", [otraEmpresa]);
    const hashMarcado = generarSecreto();
    secretosDePrueba.push(hashMarcado);
    const insertar = (empresaId, nombre, correo) => crear(
      "INSERT INTO usuarios(empresa_id,nombre_usuario,nombre_completo,correo,hash_contrasena) VALUES($1,$2,'Personal sintético',$3,$4) RETURNING id",
      [empresaId, nombre, correo, hashMarcado],
    );
    const actor = await insertar(empresa, 'actor_sintetico', null);
    const sinPermiso = await insertar(empresa, 'sin_permiso_sintetico', 'colision_sintetica');
    const colision = await insertar(otraEmpresa, 'COLISION_SINTETICA', null);
    const rol = await crear("INSERT INTO roles(empresa_id,codigo,nombre) VALUES($1,'ENSAYO','Administrador sintético') RETURNING id", [empresa]);
    await c.query('INSERT INTO usuarios_sucursales_roles(empresa_id,sucursal_id,usuario_id,rol_id) VALUES($1,$2,$3,$4),($1,$5,$3,$4)', [empresa,sucursal,actor,rol,otraSucursal]);
    return { empresa, otraEmpresa, sucursal, otraSucursal, sucursalAjena, actor, sinPermiso, colision, rol };
  });
  const datosPrueba = await conCliente(perfilMigrador, prepararDatos);

  escenario = 'rollback por colisión histórica';
  await conCliente(perfilMigrador, async cliente => {
    const antes = await runProduction(cliente,perfilMigrador,'verify',paquete,migraciones);
    await rechazar(() => runProduction(cliente,perfilMigrador,'apply',paquete,migraciones), '23505');
    const despues = await runProduction(cliente,perfilMigrador,'verify',paquete,migraciones);
    assert.deepEqual(despues, antes);
    const { rows: [restos] } = await comoPropietario(cliente, c => c.query(`SELECT to_regclass('public.identificadores_acceso_usuario') AS registro,
      to_regclass('public.permisos_gestion_usuarios') AS permisos,
      to_regprocedure('public.autorizar_gestion_usuarios(text,uuid,text)') AS puerta`));
    assert.deepEqual(restos, { registro: null, permisos: null, puerta: null });
    await comoPropietario(cliente, c => c.query("UPDATE usuarios SET nombre_usuario='otro_sintetico' WHERE id=$1", [datosPrueba.colision]));
  });
  escenarioOk('colisión histórica entre nombre y correo de dos empresas revierte DDL, datos y registro de migración');

  escenario = 'bloqueo de la carga inicial y visibilidad atómica';
  await conCliente(perfilMigrador, primero => conCliente(perfilMigrador, segundo => conCliente(perfilRaizProducto, async vigilar => {
    await primero.query('BEGIN; SET LOCAL ROLE fastrestaurant_v2_owner');
    await segundo.query('BEGIN; SET LOCAL ROLE fastrestaurant_v2_owner');
    try {
      await primero.query(candidata.sql);
      const bloqueo = segundo.query("UPDATE usuarios SET correo='nuevo_sintetico' WHERE id=$1", [datosPrueba.actor]);
      // Registra el rechazo antes de esperar al observador para evitar promesas sin manejador.
      const resultadoBloqueo = bloqueo.then(() => null, error => error);
      const { rows: [estado] } = await vigilar.query("SELECT to_regclass('public.identificadores_acceso_usuario') AS registro");
      assert.equal(estado.registro, null);
      await esperarBloqueo(vigilar, segundo.processID, primero.processID);
      await primero.query('ROLLBACK');
      assert.equal(await resultadoBloqueo, null);
    } finally {
      await Promise.allSettled([primero.query('ROLLBACK'), segundo.query('ROLLBACK')]);
    }
  })));
  escenarioOk('carga bloquea escrituras de usuarios y no expone el registro antes del commit');

  escenario = 'aplicación formal y privilegios';
  await conCliente(perfilMigrador, async cliente => {
    const antes = await privilegiosHabituales(cliente);
    const objetosAntes = await privilegiosDeObjetos(cliente);
    const { rows: historialAntes } = await comoPropietario(cliente, c => c.query("SELECT version, archivo, sha256 FROM schema_migrations ORDER BY version"));
    assert.deepEqual((await runProduction(cliente, perfilMigrador, 'apply', paquete, migraciones)).applied, ['036']);
    assert.deepEqual((await runProduction(cliente, perfilMigrador, 'verify', paquete, migraciones)).pending, []);
    const { rows: historialDespues } = await comoPropietario(cliente, c => c.query("SELECT version, archivo, sha256 FROM schema_migrations WHERE version<'036' ORDER BY version"));
    assert.deepEqual(historialDespues, historialAntes);
    const despues = await privilegiosHabituales(cliente);
    const objetosDespues = await privilegiosDeObjetos(cliente);
    const esNuevo = fila => ['permisos_gestion_usuarios','identificadores_acceso_usuario'].includes(fila.relname ?? fila.objeto)
      || /^(?:public\.)?(autorizar_gestion_usuarios|reservar_identificadores_de_usuario)\(/.test(fila.objeto ?? '');
    assert.deepEqual(despues.filter(fila => !esNuevo(fila)), antes);
    assert.deepEqual(objetosDespues.filter(fila => !esNuevo(fila)), objetosAntes);
    assert.ok([...despues,...objetosDespues].filter(esNuevo).every(fila => !fila.autorizado));
    const { rows: funciones } = await cliente.query(`
      SELECT p.proname, p.prosecdef, p.proconfig, pg_catalog.pg_get_userbyid(p.proowner) AS propietario,
        NOT EXISTS (SELECT 1 FROM pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) WHERE grantee=0) AS privado,
        pg_catalog.has_function_privilege($1,p.oid,'EXECUTE') AS administrativo,
        pg_catalog.has_function_privilege($2,p.oid,'EXECUTE') AS ajeno
      FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.proname IN ('autorizar_gestion_usuarios','reservar_identificadores_de_usuario')
      ORDER BY p.proname`, [rolAdministrativo, perfilAjeno.user]);
    assert.deepEqual(funciones.map(f => [f.proname,f.prosecdef,f.proconfig,f.propietario,f.privado,f.administrativo,f.ajeno]), [
      ['autorizar_gestion_usuarios',true,['search_path=pg_catalog, pg_temp'],owner,true,true,false],
      ['reservar_identificadores_de_usuario',true,['search_path=pg_catalog, pg_temp'],owner,true,false,false],
    ]);
  });
  escenarioOk('036 aplicada, verificada por ejecutor productivo, historial anterior y privilegios del rol habitual intactos');
  escenarioOk('propietario, search_path y EXECUTE ajustados; PUBLIC y terceros excluidos');
  await conCliente(perfilRaizProducto, async cliente => {
    const { rows: [acceso] } = await cliente.query(`
      SELECT pg_catalog.has_database_privilege($1, current_database(), 'CONNECT') AS conectar,
        pg_catalog.has_database_privilege($1, current_database(), 'CREATE,TEMP') AS crear,
        pg_catalog.has_schema_privilege($1, 'public', 'USAGE') AS usar_esquema,
        pg_catalog.has_schema_privilege($1, 'public', 'CREATE') AS crear_en_esquema,
        EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members m
          JOIN pg_catalog.pg_roles r ON r.oid IN (m.member,m.roleid)
          WHERE r.rolname=$1) AS tiene_membresias,
        EXISTS (SELECT 1 FROM pg_catalog.pg_class c
          JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname='public' AND CASE WHEN c.relkind='S' THEN
            pg_catalog.has_sequence_privilege($1,c.oid,'USAGE,SELECT,UPDATE')
          WHEN c.relkind IN ('r','p','v','m','f') THEN
            pg_catalog.has_table_privilege($1,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
            OR pg_catalog.has_any_column_privilege($1,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
          ELSE false END) AS acceso_directo`, [rolAdministrativo]);
    assert.deepEqual(acceso, {
      conectar: true, crear: false, usar_esquema: true, crear_en_esquema: false,
      tiene_membresias: false, acceso_directo: false,
    });
    const { rows: rutinas } = await cliente.query(`
      SELECT p.proname FROM pg_catalog.pg_proc p
      JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND pg_catalog.has_function_privilege($1,p.oid,'EXECUTE')
      ORDER BY p.proname`, [rolAdministrativo]);
    assert.deepEqual(rutinas, [{ proname: 'autorizar_gestion_usuarios' }]);
  });
  escenarioOk('conexión administrativa: CONNECT, USAGE y una sola función, sin membresías ni permisos directos en objetos');

  // A partir de aquí se auditan sentencias en el clúster temporal sin valores de parámetros.
  await conCliente(perfilRaizProducto, async cliente => {
    await cliente.query("ALTER SYSTEM SET log_statement TO 'all'");
    await cliente.query('SELECT pg_reload_conf()');
    for (let intento = 0; intento < 80; intento++) {
      if ((await cliente.query('SHOW log_statement')).rows[0].log_statement === 'all') {
        return;
      }
      await new Promise(resolver => setTimeout(resolver, 25));
    }
    assert.fail('PostgreSQL no aplicó el ajuste temporal de bitácora');
  });

  escenario = 'sesiones y límites de autorización';
  const { empresa, otraEmpresa, sucursal, otraSucursal, sucursalAjena, actor, sinPermiso, rol } = datosPrueba;
  const tokens = Array.from({length: 6}, generarSecreto);
  secretosDePrueba.push(...tokens,...tokens.map(huella));
  await conCliente(perfilMigrador, cliente => comoPropietario(cliente, async c => {
    await c.query("INSERT INTO roles_permisos(empresa_id,rol_id,permiso_id) SELECT $1,$2,id FROM permisos WHERE empresa_id=$1 AND codigo='usuarios.ver'", [empresa,rol]);
    const filas = [[actor,sucursal,'1 hour',false],[actor,sucursal,'-1 minute',false],
      [actor,sucursal,'1 hour',true],[sinPermiso,sucursal,'1 hour',false],[actor,otraSucursal,'1 hour',false]];
    for (const [indice,[usuario,ambito,vida,revocada]] of filas.entries()) {
      await c.query(`INSERT INTO sesiones_usuario(empresa_id,sucursal_id,usuario_id,hash_token,iniciada_en,expira_en,revocada_en)
        VALUES($1,$2,$3,$4,clock_timestamp()-interval '2 hours',clock_timestamp()+$5::interval,CASE WHEN $6::boolean THEN clock_timestamp() END)`,
      [empresa,ambito,usuario,huella(tokens[indice]),vida,revocada]);
    }
  }));
  const invocar = (c, token, ambito, permiso = 'usuarios.ver') => c.query(
    'SELECT * FROM public.autorizar_gestion_usuarios($1,$2,$3)', [token,ambito,permiso],
  );
  await conCliente(perfilAdministrativo, async c => {
    assert.equal((await c.query('SHOW log_statement')).rows[0].log_statement,'all');
    assert.equal((await c.query('SHOW log_parameter_max_length')).rows[0].log_parameter_max_length,'0');
    assert.equal((await c.query('SHOW log_parameter_max_length_on_error')).rows[0].log_parameter_max_length_on_error,'0');
    const { rows: [contexto] } = await invocar(c,tokens[0],sucursal);
    assert.deepEqual([contexto.empresa_id,contexto.sucursal_id,contexto.usuario_id],[empresa,sucursal,actor]);
    escenarioOk('sesión vigente con permiso efectivo devuelve solo contexto de autorización');
    await rechazar(() => invocar(c,tokens[1],sucursal),'42501');
    escenarioOk('sesión vencida rechazada');
    await rechazar(() => invocar(c,tokens[2],sucursal),'42501');
    escenarioOk('sesión revocada rechazada');
    await rechazar(() => invocar(c,tokens[3],sucursal),'42501');
    await rechazar(() => invocar(c,tokens[0],sucursal,'usuarios.crear'),'42501');
    await rechazar(() => invocar(c,tokens[0],sucursal,'dashboard.ver'),'42501');
    await rechazar(() => invocar(c,huella(tokens[0]),sucursal),'42501');
    await assert.rejects(() => invocar(c,tokens[5],sucursal), error => {
      assert.equal(error.code, '42501');
      assert.equal(error.message, 'Acceso administrativo no autorizado');
      assert.ok(secretosDePrueba.every(secreto => ![error.message,error.detail,error.where].join(' ').includes(secreto)));
      return true;
    });
    escenarioOk('sin permiso, código ajeno al catálogo, hash reutilizado y token inexistente rechazados');
    await rechazar(() => invocar(c,tokens[0],otraSucursal),'42501');
    await rechazar(() => invocar(c,tokens[0],sucursalAjena),'42501');
    assert.equal((await invocar(c,tokens[4],otraSucursal)).rows[0].sucursal_id,otraSucursal);
    escenarioOk('aislamiento de empresa y sucursal; un actor con dos asignaciones queda limitado a la sucursal de su sesión');
    for (const sql of ["UPDATE public.usuarios SET activo=false","TRUNCATE public.identificadores_acceso_usuario",
      "INSERT INTO public.roles_permisos(empresa_id,rol_id,permiso_id) VALUES(null,null,null)",
      "UPDATE public.sesiones_usuario SET revocada_en=clock_timestamp()",
      "SELECT hash_token FROM public.sesiones_usuario","SELECT public.reservar_identificadores_de_usuario()"]) {
      await rechazar(() => c.query(sql),'42501');
    }
    escenarioOk('la conexión administrativa carece de escritura SQL directa, lectura de hashes y ejecución del disparador');
  });
  for (const perfil of [perfilHabitual,perfilAjeno]) {
    await conCliente(perfil,c => rechazar(() => invocar(c,tokens[0],sucursal),'42501'));
  }
  escenarioOk('rechazo efectivo desde el rol habitual y desde otro LOGIN de prueba');

  escenario = 'correos opcionales, conflictos e inserción concurrente';
  const hashDeUsuario = generarSecreto();
  secretosDePrueba.push(hashDeUsuario);
  const insertar = (c, empresaId, nombre, correo) => c.query(
    "INSERT INTO usuarios(empresa_id,nombre_usuario,nombre_completo,correo,hash_contrasena) VALUES($1,$2,'Cuenta sintética',$3,$4)",
    [empresaId,nombre,correo,hashDeUsuario],
  );
  await conCliente(perfilMigrador,c => comoPropietario(c, async cliente => {
    await insertar(cliente,empresa,'sin_correo_nuevo',null);
    await insertar(cliente,empresa,'mismo_alias','MISMO_ALIAS');
    const { rows: [fila] } = await cliente.query("SELECT count(*)::int AS total FROM identificadores_acceso_usuario WHERE identificador IN ('sin_correo_nuevo','mismo_alias')");
    assert.equal(fila.total,2);
  }));
  escenarioOk('correo NULL admitido y alias iguales del mismo usuario se reservan una vez');
  await conCliente(perfilMigrador, async c => {
    await rechazar(() => comoPropietario(c,cliente=>insertar(cliente,otraEmpresa,'otro_nuevo','ACTOR_SINTETICO')), '23505');
    await rechazar(() => comoPropietario(c,cliente=>insertar(cliente,otraEmpresa,'COLISION_SINTETICA',null)), '23505');
    await rechazar(() => comoPropietario(c,cliente=>insertar(cliente,otraEmpresa,'actor_sintetico',null)), '23505');
  });
  escenarioOk('colisiones nombre→correo, correo→nombre y nombre→nombre se rechazan entre empresas');
  await conCliente(perfilMigrador, primero => conCliente(perfilMigrador, segundo => conCliente(perfilRaizProducto, async vigilar => {
    await primero.query('BEGIN; SET LOCAL ROLE fastrestaurant_v2_owner');
    await segundo.query('BEGIN; SET LOCAL ROLE fastrestaurant_v2_owner');
    try {
      await insertar(primero,empresa,'concurrencia_sintetica',null);
      const otro = rechazar(() => insertar(segundo,otraEmpresa,'identidad_distinta','CONCURRENCIA_SINTETICA'), '23505');
      await esperarBloqueo(vigilar,segundo.processID,primero.processID);
      await primero.query('COMMIT');
      await otro;
      const { rows:[resultado] } = await vigilar.query("SELECT count(*)::int AS total FROM public.identificadores_acceso_usuario WHERE identificador='concurrencia_sintetica'");
      assert.equal(resultado.total,1);
    } finally {
      await Promise.allSettled([primero.query('ROLLBACK'),segundo.query('ROLLBACK')]);
    }
  })));
  escenarioOk('dos transacciones concurrentes reservan un solo identificador global');

  escenario = 'registro sin secretos';
  const registro = await readFile(bitacora, 'utf8');
  assert.ok(registro.includes('autorizar_gestion_usuarios'));
  assert.ok(registro.includes('Acceso administrativo no autorizado'));
  assert.ok(secretosDePrueba.every(secreto => !registro.includes(secreto)), 'La bitácora contiene un valor sintético sensible');
  escenarioOk('bitácora con sentencias y errores inspeccionada sin valores sensibles');
} catch (error) {
  console.error('FALLÓ ' + escenario + ': ' + (error.code ?? error.name));
  if (error.code) {
    // El SQLSTATE y la ubicación no incluyen parámetros enlazados ni contraseñas.
    const linea = /user-administration-rehearsal\.mjs:(\d+):/.exec(error.stack ?? '')?.[1];
    console.error('Ubicación: ' + (error.routine ?? 'sin rutina') + (error.position ? ' posición ' + error.position : '') + (linea ? ' línea ' + linea : ''));
  }
  process.exitCode = 1;
} finally {
  if (arranqueIntentado) {
    try {
      await controlar(['-m','fast','-w','stop']);
      console.log('Instancia temporal detenida: ' + directorio);
    } catch {
      try {
        await controlar(['status']);
        console.error('La instancia temporal sigue activa: ' + directorio);
        process.exitCode = 1;
      } catch (error) {
        if (error.code === 3) {
          console.log('Instancia temporal sin proceso activo: ' + directorio);
        } else {
          console.error('Estado de la instancia temporal sin confirmar: ' + directorio);
          process.exitCode = 1;
        }
      }
    }
  }
}
