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

  const { rows: actors } = await client.query(`
    SELECT e.id AS empresa_id,u.id AS usuario_id FROM empresas e
    JOIN usuarios u ON u.empresa_id=e.id AND u.nombre_usuario='admin.prueba' AND u.activo
    WHERE e.nombre='Restaurante de pruebas v2' AND e.activa
  `);
  if (actors.length !== 1) throw new Error('La empresa de prueba o la cuenta de auditoría requieren revisión.');
  const { empresa_id: company, usuario_id: actor } = actors[0];
  const { rows: roles } = await client.query(`
    SELECT id FROM roles WHERE empresa_id=$1 AND activo AND codigo='mesero'
  `, [company]);
  if (roles.length !== 1) throw new Error('El rol de mesero de prueba requiere revisión.');
  await client.query(
    "SELECT set_config('app.usuario_id',$1,true),set_config('app.motivo','Activar envío real de pedidos locales solo en test',true)",
    [actor],
  );
  await client.query(`
    INSERT INTO permisos(empresa_id,codigo,descripcion) VALUES($1,'pedidos.enviar_cocina','Apartar insumos y enviar pedidos locales a cocina')
    ON CONFLICT (empresa_id,codigo) DO NOTHING
  `, [company]);
  await client.query(`
    INSERT INTO roles_permisos(empresa_id,rol_id,permiso_id)
    SELECT $1,$2,p.id FROM permisos p WHERE p.empresa_id=$1 AND p.codigo='pedidos.enviar_cocina'
    ON CONFLICT DO NOTHING
  `, [company, roles[0].id]);
  await client.query('COMMIT');
  console.log('Envío a cocina habilitado para los meseros de la empresa de pruebas, solo en test.');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
  await pool.end();
}
