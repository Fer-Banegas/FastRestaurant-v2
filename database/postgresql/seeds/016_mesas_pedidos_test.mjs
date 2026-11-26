import { fileURLToPath } from 'node:url';

process.loadEnvFile(fileURLToPath(new URL('../../../backend/.env', import.meta.url)));
if (process.env.DB_NAME !== 'fastrestaurant_v2_test' || process.env.DB_USER !== 'fastrestaurant_v2_app') {
  throw new Error('Esta semilla solo admite fastrestaurant_v2_test con el usuario autorizado.');
}

const { pool } = await import('../../../backend/src/config/database.js');
const client = await pool.connect();
try {
  await client.query('BEGIN');
  const { rows: [identity] } = await client.query('SELECT current_database() AS db, current_user AS actor');
  if (identity.db !== 'fastrestaurant_v2_test' || identity.actor !== 'fastrestaurant_v2_app') {
    throw new Error('Destino no autorizado.');
  }

  const { rows } = await client.query(`
    SELECT e.id AS empresa_id, s.id AS sucursal_id, u.id AS usuario_id, m.area_id
    FROM empresas e
    JOIN sucursales s ON s.empresa_id = e.id AND s.codigo = 'PRUEBAS-CENTRO' AND s.activa
    JOIN usuarios u ON u.empresa_id = e.id AND u.nombre_usuario = 'admin.prueba' AND u.activo
    JOIN mesas m ON (m.empresa_id, m.sucursal_id) = (e.id, s.id) AND m.numero = '1' AND m.activa
    JOIN areas_mesas a ON (a.empresa_id, a.sucursal_id, a.id) = (e.id, s.id, m.area_id) AND a.activa
    WHERE e.nombre = 'Restaurante de pruebas v2' AND e.activa
    FOR UPDATE OF m, a
  `);
  if (rows.length !== 1) throw new Error('La sucursal, la cuenta de auditoría o el área de la Mesa 1 requieren revisión.');
  const scope = rows[0];
  await client.query(
    "SELECT set_config('app.usuario_id', $1, true), set_config('app.motivo', 'Mesas adicionales para pedidos en test', true)",
    [scope.usuario_id],
  );

  const result = await client.query(`
    INSERT INTO mesas (empresa_id, sucursal_id, area_id, numero, capacidad)
    SELECT $1, $2, $3, numero::text, 4
    FROM generate_series(2, 8) AS numero
    ON CONFLICT (empresa_id, sucursal_id, numero) DO NOTHING
  `, [scope.empresa_id, scope.sucursal_id, scope.area_id]);

  const { rows: tables } = await client.query(`
    SELECT m.numero FROM mesas m
    JOIN areas_mesas a ON (a.empresa_id, a.sucursal_id, a.id) = (m.empresa_id, m.sucursal_id, m.area_id)
    WHERE m.empresa_id = $1 AND m.sucursal_id = $2 AND m.activa AND a.activa
      AND m.numero IN ('1', '2', '3', '4', '5', '6', '7', '8')
    ORDER BY m.numero
  `, [scope.empresa_id, scope.sucursal_id]);
  if (tables.length !== 8) throw new Error('Hay mesas existentes inactivas o con áreas inactivas.');
  await client.query('COMMIT');
  console.log(`Mesas activas verificadas en test: ${tables.map(table => table.numero).join(', ')}. Nuevas: ${result.rowCount}.`);
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
  await pool.end();
}
