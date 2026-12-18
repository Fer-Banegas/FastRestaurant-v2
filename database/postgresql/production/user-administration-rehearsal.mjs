import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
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
let conexionesSesion;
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
  const probarFaseTres = extra.length === 1 && extra[0] === '--fase-3';
  const probarFaseDos = probarFaseTres || (extra.length === 1 && extra[0] === '--fase-2');
  if (confirmacion !== '--solo-cluster-temporal' || !carpetaBin || (extra.length && !probarFaseDos)) {
    throw new Error('Se requiere --solo-cluster-temporal y el directorio bin de PostgreSQL 18');
  }
  const bin = resolve(carpetaBin);
  const ejecutarPg = (nombre, argumentos) => ejecutar(join(bin, nombre), argumentos, { env: entorno });
  assert.match((await ejecutarPg('postgres', ['--version'])).stdout, /PostgreSQL\) 18\./);
  const disponibles = await readMigrations();
  const migraciones = disponibles.filter(migracion => migracion.version <= '037');
  assert.equal(migraciones.at(-1).version, '037');
  const candidata = migraciones.at(-1);
  const anteriores = migraciones.slice(0, 36);
  const base = new URL('./baseline-034/', import.meta.url);
  const manifiesto = await readFile(new URL('manifest.json', base));
  const paquete = await readBaseline(fileURLToPath(base), sha256(manifiesto));

  directorio = await mkdtemp(join(tmpdir(), 'fr-usuarios-037-'));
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
    assert.deepEqual((await runProduction(cliente, perfilMigrador, 'apply', paquete, anteriores)).applied, ['035', '036']);
    assert.ok((await runProduction(cliente, perfilMigrador, 'verify', paquete, anteriores)).security.sha256);
  });
  escenarioOk('001–034 equivalentes a la línea base; 035 y 036 productivas instaladas y verificadas');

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
    assert.deepEqual((await runProduction(cliente, perfilMigrador, 'apply', paquete, migraciones)).applied, ['037']);
    assert.deepEqual((await runProduction(cliente, perfilMigrador, 'verify', paquete, migraciones)).pending, []);
    const { rows: historialDespues } = await comoPropietario(cliente, c => c.query("SELECT version, archivo, sha256 FROM schema_migrations WHERE version<'037' ORDER BY version"));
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
  escenarioOk('037 aplicada, verificada por ejecutor productivo, historial anterior y privilegios del rol habitual intactos');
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

  if (probarFaseDos) {
    const requerirBackend = createRequire(new URL('../../../backend/package.json', import.meta.url));
    const express = requerirBackend('express');
    // Se cargan las conexiones del backend solo después de verificar el destino temporal.
    Object.assign(process.env, {
      DB_HOST: perfilHabitual.host,
      DB_PORT: String(perfilHabitual.port),
      DB_NAME: perfilHabitual.database,
      DB_USER: perfilHabitual.user,
      DB_PASSWORD: perfilHabitual.password,
    });
    ({ pool: conexionesSesion } = await import('../../../backend/src/config/database.js'));
    const { crearRutasGestionUsuarios } = await import('../../../backend/src/routes/gestion-usuarios.routes.js');
    const { crearRepositorioGestionUsuarios } = await import('../../../backend/src/repositories/gestion-usuarios.repository.js');
    const { verifyPassword } = await import('../../../backend/src/security/password.js');
    escenario = 'migración 038 y privilegios efectivos';
    let rolOperativo;
    await conCliente(perfilMigrador, async cliente => {
      const privilegiosAntes = await privilegiosDeObjetos(cliente);
      const hastaFaseDos = disponibles.filter(migracion => migracion.version <= '038');
      assert.deepEqual((await runProduction(cliente, perfilMigrador, 'apply', paquete, hastaFaseDos)).applied, ['038']);
      assert.deepEqual((await runProduction(cliente, perfilMigrador, 'verify', paquete, hastaFaseDos)).pending, []);
      const privilegiosDespues = await privilegiosDeObjetos(cliente);
      assert.deepEqual(privilegiosDespues.filter(fila => fila.autorizado), privilegiosAntes.filter(fila => fila.autorizado));
      const { rows: puertas } = await cliente.query(`
        SELECT rutina.proname, rutina.prosecdef, rutina.proconfig,
               pg_get_userbyid(rutina.proowner) AS propietario,
               has_function_privilege($1,rutina.oid,'EXECUTE') AS acceso,
               EXISTS (SELECT 1 FROM aclexplode(rutina.proacl) AS permiso
                 WHERE permiso.grantee=0 AND permiso.privilege_type='EXECUTE') AS publica
        FROM pg_proc AS rutina JOIN pg_namespace AS esquema ON esquema.oid=rutina.pronamespace
        WHERE esquema.nspname='public' AND rutina.proname IN
          ('usuarios_visibles_gestion','ficha_gestion_usuario','consultar_gestion_usuarios','guardar_gestion_usuario')
        ORDER BY rutina.proname`, [rolAdministrativo]);
      assert.equal(puertas.length, 4);
      for (const puerta of puertas) {
        const esEntrada = ['consultar_gestion_usuarios','guardar_gestion_usuario'].includes(puerta.proname);
        assert.equal(puerta.propietario,owner);
        assert.equal(puerta.prosecdef,esEntrada);
        assert.equal(puerta.acceso,esEntrada);
        assert.equal(puerta.publica,false);
        assert.ok(puerta.proconfig.includes('search_path=pg_catalog, pg_temp'));
      }
      await comoPropietario(cliente, async c => {
        await c.query(`INSERT INTO public.roles_permisos(empresa_id,rol_id,permiso_id)
          SELECT $1,$2,id FROM public.permisos WHERE empresa_id=$1 AND codigo IN ('usuarios.crear','usuarios.editar')`, [empresa, rol]);
        const { rows:[fila] } = await c.query(
          "INSERT INTO public.roles(empresa_id,codigo,nombre) VALUES($1,'OPERATIVO','Operativo sintético') RETURNING id",
          [empresa],
        );
        rolOperativo = fila.id;
        await c.query(
          'INSERT INTO public.usuarios_sucursales_roles(empresa_id,sucursal_id,usuario_id,rol_id) VALUES($1,$2,$3,$4)',
          [empresa,sucursal,sinPermiso,rolOperativo],
        );
      });
    });
    const consultar = (cliente, token = tokens[0], sede = sucursal, tipo = 'lista', objetivo = null) =>
      cliente.query('SELECT public.consultar_gestion_usuarios($1,$2,$3,$4,1) AS resultado', [token,sede,tipo,objetivo]);
    const guardar = (cliente, nombreUsuario, correo = null) => cliente.query(
      'SELECT public.guardar_gestion_usuario($1,$2,null,null,$3) AS resultado',
      [tokens[0],sucursal,{nombre_usuario:nombreUsuario,nombre_completo:'Cuenta sintética',correo}],
    );
    for (const perfil of [perfilHabitual, perfilAjeno]) {
      await conCliente(perfil, cliente => rechazar(() => consultar(cliente), '42501'));
    }
    await conCliente(perfilAdministrativo, async cliente => {
      for (const sql of [
        'SELECT * FROM public.usuarios_pendientes_alta',
        'UPDATE public.usuarios SET activo=true',
        'INSERT INTO public.usuarios_pendientes_alta VALUES(null,null,null)',
        'SELECT * FROM public.usuarios_visibles_gestion(null,null)',
      ]) {
        await rechazar(() => cliente.query(sql), '42501');
      }
      for (const token of tokens.slice(1,4)) {
        await rechazar(() => consultar(cliente,token), '42501');
      }
      await rechazar(() => consultar(cliente,tokens[0],sucursalAjena), '42501');
    });
    escenarioOk('038 aplicada sobre 037, permisos habituales idénticos y ejecución restringida');

    escenario = 'API HTTP de gestión de usuarios';
    let cuenta;
    await conCliente(perfilAdministrativo, async cliente => {
      const aplicacion = express();
      aplicacion.use(express.json());
      aplicacion.use('/api/administracion', crearRutasGestionUsuarios({
        repositorio: crearRepositorioGestionUsuarios(cliente),
      }));
      const servidor = aplicacion.listen(0, localhost);
      await new Promise((resolver, rechazar) => {
        servidor.once('listening', resolver);
        servidor.once('error', rechazar);
      });
      const raizApi = 'http://' + localhost + ':' + servidor.address().port + '/api/administracion';
      async function pedir(ruta, estado, { token = tokens[0], metodo = 'GET', datos, intencion = true } = {}) {
        const headers = {};
        if (token) {
          headers.Cookie = 'fr_session=' + token;
        }
        if (datos) {
          headers['Content-Type'] = 'application/json';
          if (intencion) {
            headers['X-FastRestaurant-Request'] = '1';
          }
        }
        const respuesta = await fetch(raizApi + ruta, {method:metodo, headers, body:JSON.stringify(datos)});
        assert.equal(respuesta.status, estado, metodo + ' ' + ruta);
        if (estado !== 401) {
          const cuerpo = await respuesta.json();
          assert.doesNotMatch(JSON.stringify(cuerpo), /hash_contrasena|hash_token|!{32}/);
          return cuerpo;
        }
      }
      try {
        await pedir('/usuarios',401,{token:null});
        await pedir('/usuarios',401,{token:tokens[1]});
        await pedir('/usuarios',401,{token:tokens[2]});
        await pedir('/usuarios',403,{token:tokens[3]});
        const visibles = (await pedir('/usuarios',200)).usuarios.map(usuario => usuario.id);
        assert.deepEqual(new Set(visibles),new Set([actor,sinPermiso]));
        assert.deepEqual((await pedir('/sucursales',200)).map(sede => sede.id),[sucursal]);
        assert.deepEqual((await pedir('/sucursales',200,{token:tokens[4]})).map(sede => sede.id),[otraSucursal]);
        assert.deepEqual((await pedir('/roles',200)).map(fila => fila.id),[rol,rolOperativo]);
        await pedir('/usuarios/' + datosPrueba.colision,404);
        const alta = {nombre_usuario:' ALTA_SINTETICA ',nombre_completo:'Cuenta sintética'};
        await pedir('/usuarios',403,{metodo:'POST',datos:alta,intencion:false});
        await pedir('/usuarios',403,{metodo:'POST',datos:alta,token:tokens[3]});
        cuenta = await pedir('/usuarios',201,{metodo:'POST',datos:alta});
        assert.equal(cuenta.nombre_usuario,'alta_sintetica');
        assert.equal(cuenta.correo,null);
        assert.equal(cuenta.activo,false);
        assert.equal(cuenta.pendiente_alta,true);
        assert.deepEqual(await pedir('/usuarios/' + cuenta.id,200),cuenta);
        await rechazar(() => consultar(cliente,tokens[4],otraSucursal,'detalle',cuenta.id),'P0002');
        await pedir('/usuarios',409,{metodo:'POST',datos:alta});
        await pedir('/usuarios',409,{metodo:'POST',datos:{
          ...alta,nombre_usuario:'colision_sintetica',
        }});
        const edicion = {metodo:'PATCH',datos:{version:cuenta.version,correo:' ALTA@EJEMPLO.INVALID '}};
        const actualizada = await pedir('/usuarios/' + cuenta.id,200,edicion);
        assert.equal(actualizada.correo,'alta@ejemplo.invalid');
        assert.notEqual(actualizada.version,cuenta.version);
        await pedir('/usuarios/' + cuenta.id,409,edicion);
        await pedir('/usuarios/' + cuenta.id,400,{metodo:'PATCH',datos:{version:actualizada.version,activo:true}});
        await pedir('/usuarios/' + cuenta.id,409,{metodo:'PATCH',datos:{
          version:actualizada.version,nombre_usuario:'actor_sintetico',
        }});
        assert.deepEqual(await pedir('/usuarios/' + cuenta.id,200),actualizada);
        const fichaActor = await pedir('/usuarios/' + actor,200);
        await pedir('/usuarios/' + actor,403,{metodo:'PATCH',datos:{version:fichaActor.version,nombre_completo:'Cambio sintético'}});
      } finally {
        await new Promise(resolver => servidor.close(resolver));
      }
    });
    escenarioOk('seis endpoints HTTP, permisos, aislamiento, alta inactiva sin correo, edición y versión obsoleta');

    escenario = 'atomicidad, concurrencia y auditoría de altas';
    await conCliente(perfilAdministrativo, primero => conCliente(perfilAdministrativo, segundo => conCliente(perfilRaizProducto, async vigilar => {
      await primero.query('BEGIN');
      try {
        const { rows:[{resultado:temporal}] } = await guardar(primero,'alta_concurrente');
        const rechazo = rechazar(() => guardar(segundo,'ALTA_CONCURRENTE'),'23505');
        rechazo.catch(() => {});
        await esperarBloqueo(vigilar,segundo.processID,primero.processID);
        await primero.query('COMMIT');
        await rechazo;
        await assert.rejects(() => transaction(primero, async () => {
          await guardar(primero,'alta_revertida');
          throw new Error('Rollback sintético');
        }), /Rollback sintético/);
        const { rows:[conteo] } = await vigilar.query(`SELECT
          (SELECT count(*)::int FROM public.usuarios WHERE nombre_usuario='alta_concurrente') AS concurrentes,
          (SELECT count(*)::int FROM public.usuarios_pendientes_alta WHERE usuario_id=$1) AS pendientes,
          (SELECT count(*)::int FROM public.usuarios WHERE nombre_usuario='alta_revertida') AS revertidas,
          (SELECT count(*)::int FROM public.auditoria_eventos WHERE datos_nuevos->>'nombre_usuario'='alta_revertida') AS auditoria_revertida`,
        [temporal.id]);
        assert.deepEqual(conteo,{concurrentes:1,pendientes:1,revertidas:0,auditoria_revertida:0});
      } finally {
        await primero.query('ROLLBACK');
      }
      const { rows:auditoria } = await vigilar.query(`
        SELECT accion,usuario_id,sesion_id,motivo,datos_nuevos,datos_anteriores
        FROM public.auditoria_eventos WHERE entidad='usuarios' AND registro_id=$1 ORDER BY ocurrido_en`, [cuenta.id]);
      assert.deepEqual(auditoria.map(fila => fila.accion),['INSERT','UPDATE']);
      for (const fila of auditoria) {
        assert.equal(fila.usuario_id,actor);
        assert.ok(fila.sesion_id);
        assert.match(fila.motivo,/^usuarios\.(crear|editar)$/);
        assert.doesNotMatch(JSON.stringify(fila),/hash_contrasena|hash_token|!{32}/);
      }
      const { rows:[credencial] } = await vigilar.query('SELECT activo, hash_contrasena FROM public.usuarios WHERE id=$1',[cuenta.id]);
      assert.equal(credencial.activo,false);
      assert.equal(credencial.hash_contrasena,'!'.repeat(32));
      assert.equal(await verifyPassword(generarSecreto(),credencial.hash_contrasena),false);
      const { rows:[{total:asignaciones}] } = await vigilar.query(
        'SELECT count(*)::int AS total FROM public.usuarios_sucursales_roles WHERE usuario_id=$1',[cuenta.id],
      );
      assert.equal(asignaciones,0);
    })));
    escenarioOk('altas concurrentes, rollback completo y auditoría atribuida sin secretos');
    if (probarFaseTres) {
      escenario = '039, permisos y datos sintéticos de fase 3';
      const tokenPar = generarSecreto();
      const tokenOperativo = generarSecreto();
      secretosDePrueba.push(tokenPar, tokenOperativo, huella(tokenPar), huella(tokenOperativo));
      // Forma aceptada por el verificador. Son marcadores sintéticos, sin contraseña asociada.
      const marcadorScrypt = ['scrypt', '131072', '8', '1', 'a'.repeat(32), 'b'.repeat(128)].join('$');
      let datosFaseTres;
      await conCliente(perfilMigrador, async cliente => {
        const privilegiosAntes = await privilegiosDeObjetos(cliente);
        assert.deepEqual((await runProduction(cliente,perfilMigrador,'apply',paquete,disponibles)).applied,['039']);
        assert.deepEqual((await runProduction(cliente,perfilMigrador,'verify',paquete,disponibles)).pending,[]);
        assert.deepEqual((await privilegiosDeObjetos(cliente)).filter(fila => fila.autorizado),
          privilegiosAntes.filter(fila => fila.autorizado));
        await comoPropietario(cliente, async c => {
          for (const empresaId of [empresa, otraEmpresa]) {
            await c.query(`INSERT INTO public.permisos(empresa_id,codigo,descripcion)
              VALUES($1,'dashboard.ver','Inicio sintético'),($1,'ensayo.reservado','Reservado sintético')
              ON CONFLICT DO NOTHING`,[empresaId]);
          }
          await c.query(`INSERT INTO public.roles_permisos(empresa_id,rol_id,permiso_id)
            SELECT $1,$2,id FROM public.permisos WHERE empresa_id=$1
              AND codigo IN ('usuarios.asignar','usuarios.cambiar_estado','dashboard.ver')`,[empresa,rol]);
          await c.query(`INSERT INTO public.roles_permisos(empresa_id,rol_id,permiso_id)
            SELECT $1,$2,id FROM public.permisos WHERE empresa_id=$1 AND codigo='dashboard.ver'`,[empresa,rolOperativo]);

          async function crearRol(empresaId, codigo) {
            const { rows:[fila] } = await c.query('INSERT INTO public.roles(empresa_id,codigo,nombre) VALUES($1,$2,$2) RETURNING id',[empresaId,codigo]);
            return fila.id;
          }
          const rolReservado = await crearRol(empresa,'RESERVADO');
          const rolAjeno = await crearRol(otraEmpresa,'AJENO');
          await c.query(`INSERT INTO public.roles_permisos(empresa_id,rol_id,permiso_id)
            SELECT $1,$2,id FROM public.permisos WHERE empresa_id=$1 AND codigo='ensayo.reservado'`,[empresa,rolReservado]);
          await c.query('UPDATE public.usuarios SET hash_contrasena=$1 WHERE id=$2',[marcadorScrypt,sinPermiso]);
          await c.query('INSERT INTO public.usuarios_sucursales_roles(empresa_id,sucursal_id,usuario_id,rol_id) VALUES($1,$2,$3,$4)',
            [empresa,sucursal,sinPermiso,rol]);

          const { rows:[operativo] } = await c.query(`INSERT INTO public.usuarios
            (empresa_id,nombre_usuario,nombre_completo,hash_contrasena) VALUES($1,'operativo_fase_tres','Operativo ensayo',$2)
            RETURNING id`,[empresa,marcadorScrypt]);
          await c.query('INSERT INTO public.usuarios_sucursales_roles(empresa_id,sucursal_id,usuario_id,rol_id) VALUES($1,$2,$3,$4)',
            [empresa,sucursal,operativo.id,rolOperativo]);
          for (const [usuario,token] of [[sinPermiso,tokenPar],[operativo.id,tokenOperativo]]) {
            await c.query(`INSERT INTO public.sesiones_usuario(empresa_id,sucursal_id,usuario_id,hash_token,expira_en)
              VALUES($1,$2,$3,$4,clock_timestamp()+interval '30 minutes')`,[empresa,sucursal,usuario,huella(token)]);
          }
          datosFaseTres = {rolReservado,rolAjeno,operativo:operativo.id};
        });
      });

      const consultaAcceso = async (cliente, usuario, token = tokens[0], sede = sucursal) => {
        const { rows:[fila] } = await cliente.query('SELECT public.consultar_acceso_gestion_usuario($1,$2,$3) AS ficha',[token,sede,usuario]);
        return fila.ficha;
      };
      const modificarAcceso = async (cliente, ficha, operacion, roles = null, token = tokens[0], sede = sucursal) => {
        const { rows:[fila] } = await cliente.query('SELECT public.modificar_acceso_gestion_usuario($1,$2,$3,$4,$5,$6) AS ficha',
          [token,sede,ficha.id,ficha.version,operacion,roles]);
        return fila.ficha;
      };
      for (const perfil of [perfilHabitual, perfilAjeno]) {
        await conCliente(perfil,c => rechazar(() => consultaAcceso(c,cuenta.id),'42501'));
        await conCliente(perfil,c => rechazar(() => modificarAcceso(c,cuenta,'asignar_roles',[rolOperativo]),'42501'));
      }

      escenario = 'asignaciones, alcance, versión y desactivación';
      await conCliente(perfilAdministrativo, async cliente => {
        const perfilCuenta = await consultaAcceso(cliente,cuenta.id);
        await rechazar(() => modificarAcceso(cliente,perfilCuenta,'preparar_activacion'),'22023');
        await rechazar(() => modificarAcceso(cliente,perfilCuenta,'asignar_roles',[rolOperativo,rolOperativo]),'22023');
        await rechazar(() => modificarAcceso(cliente,perfilCuenta,'asignar_roles',[datosFaseTres.rolReservado]),'42501');
        await rechazar(() => modificarAcceso(cliente,perfilCuenta,'asignar_roles',[datosFaseTres.rolAjeno]),'42501');
        await rechazar(() => modificarAcceso(cliente,perfilCuenta,'asignar_roles',[rolOperativo],tokenOperativo),'42501');
        await rechazar(() => modificarAcceso(cliente,perfilCuenta,'asignar_roles',[rolOperativo],tokens[4],otraSucursal),'P0002');
        await rechazar(() => modificarAcceso(cliente,perfilCuenta,'asignar_roles',[rolOperativo],tokens[0],sucursalAjena),'42501');
        await rechazar(() => modificarAcceso(cliente,perfilCuenta,'asignar_roles',[rolOperativo],tokens[0],otraSucursal),'42501');
        await rechazar(() => modificarAcceso(cliente,{ id: actor, version: 'cualquiera' },'asignar_roles',[rol]),'42501');
        await rechazar(() => cliente.query('UPDATE public.usuarios_sucursales_roles SET activo=true'),'42501');
        await rechazar(() => cliente.query('UPDATE public.usuarios_pendientes_alta SET preparado_en=now()'),'42501');
        await rechazar(() => cliente.query('SELECT public.puede_delegar_rol_usuario(null,null,null,null)'),'42501');

        const asignada = await modificarAcceso(cliente,perfilCuenta,'asignar_roles',[rolOperativo]);
        assert.deepEqual(asignada.roles,[rolOperativo]);
        assert.equal(asignada.activo,false);
        await rechazar(() => modificarAcceso(cliente,perfilCuenta,'retirar_sucursal'),'40001');
        const preparada = await modificarAcceso(cliente,asignada,'preparar_activacion');
        assert.equal(preparada.activacion_preparada,true);
        assert.equal(preparada.activo,false);
        assert.equal((await consultaAcceso(cliente,cuenta.id)).activacion_preparada,true);
        const retirada = await modificarAcceso(cliente,preparada,'retirar_sucursal');
        assert.deepEqual(retirada.roles,[]);
        assert.equal((await consultaAcceso(cliente,cuenta.id)).activacion_preparada,false);

        const fichaPar = await consultaAcceso(cliente,sinPermiso);
        await rechazar(() => modificarAcceso(cliente,fichaPar,'retirar_sucursal'),'P0038');
        assert.deepEqual(await consultaAcceso(cliente,sinPermiso),fichaPar);
        const fichaOperativa = await consultaAcceso(cliente,datosFaseTres.operativo);
        const desactivada = await modificarAcceso(cliente,fichaOperativa,'desactivar');
        assert.equal(desactivada.activo,false);
        const { authenticate } = await import('../../../backend/src/services/auth.service.js');
        assert.equal(await authenticate(tokenOperativo),null);

        const aplicacion = express();
        aplicacion.use(express.json());
        aplicacion.use('/api/administracion', crearRutasGestionUsuarios({repositorio:crearRepositorioGestionUsuarios(cliente)}));
        const servidor = aplicacion.listen(0,localhost);
        await new Promise((resolver,rechazar) => { servidor.once('listening',resolver); servidor.once('error',rechazar); });
        const ruta = 'http://' + localhost + ':' + servidor.address().port + '/api/administracion/usuarios/' + cuenta.id;
        const headers = { Cookie:'fr_session=' + tokens[0], 'Content-Type':'application/json', 'X-FastRestaurant-Request':'1' };
        async function pedir(sufijo, metodo, estado, datos) {
          const respuesta = await fetch(ruta + sufijo,{method:metodo,headers,body:JSON.stringify(datos)});
          assert.equal(respuesta.status,estado,metodo+' '+sufijo);
          return respuesta.json();
        }
        try {
          const acceso = await pedir('/acceso','GET',200);
          const reasignada = await pedir('/roles','PUT',200,{version:acceso.version,roles:[rolOperativo]});
          const lista = await pedir('/preparar-activacion','POST',200,{version:reasignada.version});
          assert.equal(lista.activo,false);
          const sinAcceso = await pedir('/acceso','DELETE',200,{version:lista.version});
          assert.deepEqual(sinAcceso.roles,[]);
          const inactiva = await pedir('/desactivar','POST',200,{version:sinAcceso.version});
          assert.equal(inactiva.activo,false);
        } finally {
          await new Promise(resolver => servidor.close(resolver));
        }
      });
      escenario = 'inicio concurrente con la retirada de acceso';
      const claveNuevaSesion = generarSecreto();
      const hashNuevaSesion = huella(claveNuevaSesion);
      secretosDePrueba.push(claveNuevaSesion,hashNuevaSesion);
      await conCliente(perfilMigrador,c => comoPropietario(c,async cliente => {
        // Restablece solo la cuenta sintética para ensayar otra carrera independiente.
        await cliente.query('UPDATE public.usuarios SET activo=true WHERE id=$1',[datosFaseTres.operativo]);
      }));
      await conCliente(perfilAdministrativo, administracion =>
        conCliente(perfilHabitual, ingreso => conCliente(perfilRaizProducto, async vigilar => {
          const fichaOperativa = await consultaAcceso(administracion,datosFaseTres.operativo);
          await administracion.query('BEGIN');
          try {
            await modificarAcceso(administracion,fichaOperativa,'retirar_sucursal');
            const apertura = rechazar(() => transaction(ingreso,async () => {
              await ingreso.query("SELECT set_config('app.usuario_id',$1,true)",[fichaOperativa.id]);
              await ingreso.query(`INSERT INTO public.sesiones_usuario(empresa_id,sucursal_id,usuario_id,hash_token,expira_en)
                VALUES($1,$2,$3,$4,clock_timestamp()+interval '30 minutes')`,
              [empresa,sucursal,fichaOperativa.id,hashNuevaSesion]);
            }),'P0039');
            apertura.catch(() => {});
            await esperarBloqueo(vigilar,ingreso.processID,administracion.processID);
            await administracion.query('COMMIT');
            await apertura;
            const { rows:[fila] } = await vigilar.query('SELECT count(*)::int AS total FROM public.sesiones_usuario WHERE hash_token=$1',[hashNuevaSesion]);
            assert.equal(fila.total,0);
          } finally {
            await administracion.query('ROLLBACK');
          }
        })));
      const sesionAntesDelRetiro = generarSecreto();
      const hashAntesDelRetiro = huella(sesionAntesDelRetiro);
      secretosDePrueba.push(sesionAntesDelRetiro,hashAntesDelRetiro);
      await conCliente(perfilAdministrativo, cliente => conCliente(perfilHabitual, ingreso =>
        conCliente(perfilRaizProducto, async vigilar => {
          const retirada = await consultaAcceso(cliente,datosFaseTres.operativo);
          const restablecida = await modificarAcceso(cliente,retirada,'asignar_roles',[rolOperativo]);
          await ingreso.query('BEGIN');
          try {
            await ingreso.query("SELECT set_config('app.usuario_id',$1,true)",[restablecida.id]);
            await ingreso.query(`INSERT INTO public.sesiones_usuario(empresa_id,sucursal_id,usuario_id,hash_token,expira_en)
              VALUES($1,$2,$3,$4,clock_timestamp()+interval '30 minutes')`,
            [empresa,sucursal,restablecida.id,hashAntesDelRetiro]);
            const retiro = modificarAcceso(cliente,restablecida,'retirar_sucursal');
            retiro.catch(() => {});
            await esperarBloqueo(vigilar,cliente.processID,ingreso.processID);
            await ingreso.query('COMMIT');
            await retiro;
            const { rows:[fila] } = await vigilar.query(
              'SELECT revocada_en IS NOT NULL AS revocada FROM public.sesiones_usuario WHERE hash_token=$1',[hashAntesDelRetiro],
            );
            assert.equal(fila.revocada,true);
          } finally {
            await ingreso.query('ROLLBACK');
          }
        })));
      escenarioOk('inicio concurrente: la sesión se rechaza o revoca según el orden de los bloqueos');
      escenarioOk('cinco endpoints, autoelevación, delegación, alcance, versiones y alta inactiva verificados');

      escenario = 'protección concurrente del último administrador';
      await conCliente(perfilMigrador,c => comoPropietario(c,cliente =>
        cliente.query('UPDATE public.usuarios SET hash_contrasena=$1 WHERE id=$2',[marcadorScrypt,actor])));
      await conCliente(perfilAdministrativo,primero => conCliente(perfilAdministrativo,segundo => conCliente(perfilRaizProducto,async vigilar => {
        const fichaPar = await consultaAcceso(primero,sinPermiso);
        const fichaActor = await consultaAcceso(segundo,actor,tokenPar);
        await primero.query('BEGIN');
        try {
          await modificarAcceso(primero,fichaPar,'retirar_sucursal');
          const contraria = rechazar(() => modificarAcceso(segundo,fichaActor,'retirar_sucursal',null,tokenPar),'42501');
          contraria.catch(() => {});
          await esperarBloqueo(vigilar,segundo.processID,primero.processID);
          await primero.query('COMMIT');
          await contraria;
        } finally {
          await primero.query('ROLLBACK');
        }

        const { rows:[estado] } = await vigilar.query(`SELECT
          public.es_administrador_valido_usuario($1,$2,$3) AS queda_admin,
          (SELECT revocada_en IS NOT NULL FROM public.sesiones_usuario WHERE hash_token=$4) AS revocada,
          (SELECT count(*)::int FROM public.auditoria_eventos
            WHERE usuario_id=$3 AND sesion_id IS NOT NULL AND motivo='usuarios.retirar_sucursal'
              AND entidad='usuarios_sucursales_roles' AND NOT (datos_nuevos->>'activo')::boolean) AS auditoria`,
        [empresa,sucursal,actor,huella(tokenPar)]);
        assert.equal(estado.queda_admin,true);
        assert.equal(estado.revocada,true);
        assert.ok(estado.auditoria >= 2);
        const { authenticate } = await import('../../../backend/src/services/auth.service.js');
        assert.equal(await authenticate(tokenPar),null);
      })));
      escenarioOk('retiros concurrentes serializados, último acceso preservado, rollback y revocación auditados');
    }

  }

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
  if (conexionesSesion) {
    await conexionesSesion.end();
  }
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
