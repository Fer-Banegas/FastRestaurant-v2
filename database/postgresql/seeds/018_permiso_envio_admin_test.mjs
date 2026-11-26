import { fileURLToPath } from 'node:url';

process.loadEnvFile(fileURLToPath(new URL('../../../backend/.env', import.meta.url)));
if (process.env.DB_NAME !== 'fastrestaurant_v2_test' || process.env.DB_USER !== 'fastrestaurant_v2_app') {
  throw new Error('Esta semilla solo admite la base y el usuario de pruebas autorizados.');
}

const { pool } = await import('../../../backend/src/config/database.js');
const client = await pool.connect();
const query = (sql, params) => client.query(sql, params);
try {
  await query('BEGIN');
  const { rows: [identity] } = await query('SELECT current_database() AS db, current_user AS actor');
  if (identity.db !== 'fastrestaurant_v2_test' || identity.actor !== 'fastrestaurant_v2_app') throw new Error('Destino no autorizado.');
  const { rows: scopes } = await query(`
    SELECT u.empresa_id, u.id AS usuario_id, s.id AS sucursal_id, p.id AS permiso_id
    FROM usuarios u JOIN empresas e ON e.id=u.empresa_id AND e.activa
    JOIN sucursales s ON s.empresa_id=e.id AND s.codigo='PRUEBAS-CENTRO' AND s.activa
    JOIN permisos p ON p.empresa_id=e.id AND p.codigo='pedidos.enviar_cocina'
    WHERE u.nombre_usuario='admin.prueba' AND u.activo AND e.nombre='Restaurante de pruebas v2'
      AND EXISTS (SELECT 1 FROM usuarios_sucursales_roles a JOIN roles r
        ON (r.empresa_id,r.id)=(a.empresa_id,a.rol_id)
        WHERE (a.empresa_id,a.sucursal_id,a.usuario_id)=(u.empresa_id,s.id,u.id)
        AND a.activo AND r.activo AND r.codigo='administrador')`);
  if (scopes.length !== 1) throw new Error('No se identificó el administrador de la sucursal de pruebas.');
  const { empresa_id, usuario_id, sucursal_id, permiso_id } = scopes[0];
  await query("SELECT set_config('app.usuario_id',$1,true),set_config('app.motivo','Autorizar envío operativo a admin.prueba en test',true)", [usuario_id]);
  await query(`INSERT INTO roles(empresa_id,codigo,nombre) VALUES($1,'envio-cocina-admin-prueba','Envío a cocina')
    ON CONFLICT (empresa_id,codigo) DO NOTHING`, [empresa_id]);
  const { rows: [role] } = await query(`SELECT id FROM roles WHERE empresa_id=$1 AND codigo='envio-cocina-admin-prueba' AND activo FOR UPDATE`, [empresa_id]);
  if (!role) throw new Error('El rol específico está inactivo.');
  const { rows: [unexpected] } = await query(`
    SELECT 1 FROM usuarios_sucursales_roles WHERE empresa_id=$1 AND rol_id=$2 AND (usuario_id<>$3 OR sucursal_id<>$4)
    UNION ALL SELECT 1 FROM roles_permisos WHERE empresa_id=$1 AND rol_id=$2 AND permiso_id<>$5
    LIMIT 1`, [empresa_id, role.id, usuario_id, sucursal_id, permiso_id]);
  if (unexpected) throw new Error('El rol específico tiene asignaciones inesperadas.');
  await query('INSERT INTO roles_permisos(empresa_id,rol_id,permiso_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [empresa_id, role.id, permiso_id]);
  await query(`INSERT INTO usuarios_sucursales_roles(empresa_id,sucursal_id,usuario_id,rol_id) VALUES($1,$2,$3,$4)
    ON CONFLICT (empresa_id,sucursal_id,usuario_id,rol_id) DO UPDATE SET activo=true WHERE NOT usuarios_sucursales_roles.activo`,
  [empresa_id, sucursal_id, usuario_id, role.id]);
  await query('COMMIT');
  console.log('Envío operativo habilitado para admin.prueba en PRUEBAS-CENTRO (test).');
} catch (error) {
  await query('ROLLBACK');
  throw error;
} finally {
  client.release();
  await pool.end();
}
