// Excepción autorizada el 05/11/2026: edición de nombre y observaciones solo para admin.prueba en test.
import {fileURLToPath} from 'node:url';
process.loadEnvFile(fileURLToPath(new URL('../../../backend/.env',import.meta.url)));
if(process.env.DB_NAME!=='fastrestaurant_v2_test'||process.env.DB_USER!=='fastrestaurant_v2_app')throw Error('Destino no autorizado');
const {pool,verificarConexion}=await import('../../../backend/src/config/database.js');
const c=await pool.connect();
try{
 const id=await verificarConexion();if(id.base_de_datos!=='fastrestaurant_v2_test'||id.usuario!=='fastrestaurant_v2_app')throw Error('Identidad inesperada');
 await c.query('BEGIN');await c.query("SELECT pg_advisory_xact_lock(hashtextextended('inventario-edicion-insumos-admin-test',0))");
 const roles=(await c.query(`SELECT r.id,r.empresa_id,u.id AS usuario_id FROM roles r JOIN empresas e ON e.id=r.empresa_id JOIN usuarios u ON u.empresa_id=e.id
 JOIN usuarios_sucursales_roles a ON a.rol_id=r.id AND a.usuario_id=u.id AND a.empresa_id=e.id AND a.activo
 WHERE e.nombre='Restaurante de pruebas v2' AND r.codigo='administrador' AND u.nombre_usuario='admin.prueba' AND u.activo AND r.activo`)).rows;
 if(roles.length!==1)throw Error('Rol/usuario de prueba no inequívocos');
 const r=roles[0];
 const other=(await c.query('SELECT 1 FROM usuarios_sucursales_roles WHERE rol_id=$1 AND usuario_id<>$2 AND activo',[r.id,r.usuario_id])).rows;
 if(other.length)throw Error('El rol de administrador está compartido; revisar autorización');
 await c.query("SELECT set_config('app.usuario_id',$1,true),set_config('app.motivo','Edición de insumos autorizada como excepción solo para administrador de pruebas en test',true)",[r.usuario_id]);
 const p=(await c.query(`INSERT INTO permisos(empresa_id,codigo,descripcion) VALUES($1,'inventario.insumos.editar','Editar nombre y observaciones de insumos con auditoría en test') ON CONFLICT(empresa_id,codigo) DO NOTHING RETURNING id`,[r.empresa_id])).rows[0]??(await c.query("SELECT id FROM permisos WHERE empresa_id=$1 AND codigo='inventario.insumos.editar'",[r.empresa_id])).rows[0];
 await c.query('INSERT INTO roles_permisos(empresa_id,rol_id,permiso_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[r.empresa_id,r.id,p.id]);
 const recipients=(await c.query(`SELECT DISTINCT u.nombre_usuario FROM usuarios u
 JOIN usuarios_sucursales_roles a ON a.empresa_id=u.empresa_id AND a.usuario_id=u.id AND a.activo
 JOIN roles rr ON rr.empresa_id=a.empresa_id AND rr.id=a.rol_id AND rr.activo
 JOIN roles_permisos rp ON rp.empresa_id=rr.empresa_id AND rp.rol_id=rr.id
 JOIN permisos p ON p.empresa_id=rp.empresa_id AND p.id=rp.permiso_id
 WHERE u.empresa_id=$1 AND u.activo AND p.codigo='inventario.insumos.editar'`,[r.empresa_id])).rows;
 if(recipients.length!==1||recipients[0].nombre_usuario!=='admin.prueba')throw Error('El permiso alcanzaría a otras cuentas; revisar autorización');
 await c.query('COMMIT');console.log('Permiso inventario.insumos.editar habilitado solo para administrador de pruebas en test.');
}catch(e){await c.query('ROLLBACK');console.error('Permiso cancelado:',e.code||e.message);process.exitCode=1}finally{c.release();await pool.end()}
