process.loadEnvFile(new URL('../../../backend/.env', import.meta.url));
if (process.env.DB_NAME !== 'fastrestaurant_v2_test' || process.env.DB_USER !== 'fastrestaurant_v2_app') {
  throw new Error('Esta carga solo admite fastrestaurant_v2_test con el usuario autorizado.');
}

const names = ['Piscina', 'Bar', 'Piscina 2', 'Salón de eventos'];
const { pool } = await import('../../../backend/src/config/database.js');
try {
  const client = await pool.connect();
  try {
    const { rows: [identity] } = await client.query('SELECT current_database() AS db, current_user AS actor');
    if (identity.db !== 'fastrestaurant_v2_test' || identity.actor !== 'fastrestaurant_v2_app') {
      throw new Error('Destino no autorizado.');
    }

    await client.query('BEGIN');
    const { rows } = await client.query(`
      SELECT e.id AS empresa_id, s.id AS sucursal_id, u.id AS usuario_id
      FROM empresas e
      JOIN sucursales s ON s.empresa_id = e.id AND s.codigo = 'PRUEBAS-CENTRO' AND s.activa
      JOIN usuarios u ON u.empresa_id = e.id AND u.nombre_usuario = 'admin.prueba' AND u.activo
      WHERE e.nombre = 'Restaurante de pruebas v2' AND e.activa
      FOR UPDATE OF s
    `);
    if (rows.length !== 1) throw new Error('La sucursal de pruebas o la cuenta de auditoría requieren revisión.');
    const { empresa_id, sucursal_id, usuario_id } = rows[0];
    await client.query("SELECT set_config('app.usuario_id', $1, true), set_config('app.motivo', 'Alta de ubicaciones de mesas solicitadas en test', true)", [usuario_id]);
    const scope = [empresa_id, sucursal_id, names];
    const created = await client.query(`
      INSERT INTO areas_mesas (empresa_id, sucursal_id, nombre)
      SELECT $1, $2, name FROM unnest($3::text[]) AS names(name)
      ON CONFLICT (empresa_id, sucursal_id, nombre) DO NOTHING
    `, scope);
    const { rows: available } = await client.query(`
      SELECT nombre FROM areas_mesas
      WHERE empresa_id = $1 AND sucursal_id = $2 AND nombre = ANY($3::text[]) AND activa
      ORDER BY array_position($3::text[], nombre)
    `, scope);
    if (available.length !== names.length) throw new Error('Una ubicación solicitada ya existe inactiva.');
    await client.query('COMMIT');
    console.log(`Ubicaciones activas: ${available.map(row => row.nombre).join(', ')}. Nuevas: ${created.rowCount}.`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
