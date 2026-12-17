import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { autorizarGestionUsuarios, permisosGestionUsuarios } from '../src/services/user-administration-access.js';

const tokenDePrueba = 'a'.repeat(64);
const sucursalDePrueba = 'ced3200e-c420-4bf7-8f73-6758344116e0';

test('rechaza acciones y ámbitos inválidos sin consultar PostgreSQL', async () => {
  const cliente = { query() { assert.fail('No debía consultar'); } };
  for (const [token, sucursal, accion] of [
    [null, sucursalDePrueba, 'crear'],
    [tokenDePrueba + '\n', sucursalDePrueba, 'crear'],
    [tokenDePrueba, sucursalDePrueba + '\n', 'crear'],
    [tokenDePrueba, 'sucursal', 'crear'],
    [tokenDePrueba, sucursalDePrueba, 'constructor'],
    [tokenDePrueba, sucursalDePrueba, 'dashboard.ver'],
    [tokenDePrueba, sucursalDePrueba, { toString: () => 'crear' }],
  ]) {
    assert.equal(await autorizarGestionUsuarios(cliente, token, sucursal, accion), null);
  }
});

test('usa una consulta parametrizada y conserva únicamente un resultado autorizado', async () => {
  const contexto = { sesion_id: 'sesion', empresa_id: 'empresa', sucursal_id: sucursalDePrueba, usuario_id: 'actor' };
  const cliente = {
    async query(sql, parametros) {
      assert.match(sql, /public\.autorizar_gestion_usuarios\(\$1, \$2, \$3\)/);
      assert.ok(!sql.includes(tokenDePrueba));
      assert.deepEqual(parametros, [tokenDePrueba, sucursalDePrueba, 'usuarios.asignar']);
      return { rows: [contexto] };
    },
  };
  assert.deepEqual(await autorizarGestionUsuarios(cliente, tokenDePrueba, sucursalDePrueba, 'asignar'), contexto);
  cliente.query = async () => ({ rows: [contexto, contexto] });
  assert.equal(await autorizarGestionUsuarios(cliente, tokenDePrueba, sucursalDePrueba, 'asignar'), null);
});

test('distingue rechazo de PostgreSQL y oculta los detalles de fallos operativos', async () => {
  const cliente = { async query() { throw { code: '42501', detail: tokenDePrueba }; } };
  assert.equal(await autorizarGestionUsuarios(cliente, tokenDePrueba, sucursalDePrueba, 'consultar'), null);
  cliente.query = async () => { throw new Error(tokenDePrueba); };
  await assert.rejects(
    autorizarGestionUsuarios(cliente, tokenDePrueba, sucursalDePrueba, 'consultar'),
    { message: 'No se pudo verificar el acceso administrativo.' },
  );
});

test('mantiene sincronizado el catálogo de acciones con la migración candidata', async () => {
  const sql = await readFile(new URL('../../database/postgresql/migrations/036_fundamentos_gestion_usuarios.sql', import.meta.url), 'utf8');
  const codigos = Array.from(sql.matchAll(/^  \('(usuarios\.[a-z_]+)',/gm), coincidencia => coincidencia[1]);
  assert.deepEqual(codigos.sort(), Object.values(permisosGestionUsuarios).sort());
  assert.equal((sql.match(/SECURITY DEFINER\nSET search_path = pg_catalog, pg_temp/g) ?? []).length, 2);
  assert.doesNotMatch(sql, /GRANT.+TO fastrestaurant_v2_app\b/i);
  assert.doesNotMatch(sql, /INSERT INTO public\.roles_permisos|UPDATE public\.sesiones_usuario/i);
});
