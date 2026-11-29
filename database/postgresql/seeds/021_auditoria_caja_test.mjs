import { fileURLToPath } from 'node:url';

process.loadEnvFile(fileURLToPath(new URL('../../../backend/.env', import.meta.url)));
if (process.env.DB_NAME !== 'fastrestaurant_v2_test' || process.env.DB_USER !== 'fastrestaurant_v2_app') {
  throw Error('Destino no autorizado.');
}
const { pool, verificarConexion } = await import('../../../backend/src/config/database.js');
const client = await pool.connect();
try {
  const identity = await verificarConexion();
  if (identity.base_de_datos !== 'fastrestaurant_v2_test' || identity.usuario !== 'fastrestaurant_v2_app') {
    throw Error('Destino no autorizado.');
  }
  await client.query('BEGIN');
  const { rows: roles } = await client.query(`SELECT r.id,r.empresa_id,u.id AS actor FROM roles r
    JOIN empresas e ON e.id=r.empresa_id AND e.activa
    JOIN usuarios u ON u.empresa_id=e.id AND u.nombre_usuario='admin.prueba' AND u.activo
    WHERE e.nombre='Restaurante de pruebas v2' AND r.codigo='administrador' AND r.activo`);
  if (roles.length !== 1) throw Error('Rol administrador de test requiere revisión.');
  const [role] = roles;
  await client.query("SELECT set_config('app.usuario_id',$1,true),set_config('app.motivo','Autorizar auditoría de Caja en test',true)", [role.actor]);
  await client.query(`INSERT INTO permisos(empresa_id,codigo,descripcion)
    VALUES ($1,'caja.historial_sucursal.ver','Consultar cobros y turnos de otros cajeros en la sucursal')
    ON CONFLICT (empresa_id,codigo) DO NOTHING`, [role.empresa_id]);
  await client.query(`INSERT INTO roles_permisos(empresa_id,rol_id,permiso_id)
    SELECT $1,$2,id FROM permisos WHERE empresa_id=$1 AND codigo='caja.historial_sucursal.ver'
    ON CONFLICT DO NOTHING`, [role.empresa_id,role.id]);
  await client.query('COMMIT');
  console.log('Permiso de auditoría de Caja habilitado para administradores en test.');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
  await pool.end();
}
