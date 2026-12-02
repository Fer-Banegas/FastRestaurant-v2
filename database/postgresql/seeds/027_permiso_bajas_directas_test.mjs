// Concesión temporal y exclusiva para admin.prueba en la sucursal de pruebas.
import {connect} from '../db.mjs'

const code = 'inventario.bajas.aplicar_directa'
const client = await connect('fastrestaurant_v2_test')
try {
 await client.query('BEGIN')
 await client.query("SELECT pg_advisory_xact_lock(hashtextextended('inventario-bajas-directas-test',0))")
 const {rows: accounts} = await client.query(`SELECT DISTINCT u.id,u.empresa_id,a.sucursal_id
  FROM usuarios u JOIN empresas e ON e.id=u.empresa_id
  JOIN usuarios_sucursales_roles a ON (a.empresa_id,a.usuario_id)=(u.empresa_id,u.id)
  JOIN roles r ON (r.empresa_id,r.id)=(a.empresa_id,a.rol_id)
  WHERE e.nombre='Restaurante de pruebas v2' AND u.nombre_usuario='admin.prueba' AND u.activo
    AND a.activo AND r.activo AND r.codigo='administrador'`)
 if (accounts.length !== 1) throw new Error('Cuenta o sucursal de pruebas no inequívocas.')
 const account = accounts[0]
 await client.query("SELECT set_config('app.usuario_id',$1,true),set_config('app.motivo',$2,true)",
  [account.id,'Baja directa autorizada temporalmente para admin.prueba'])
 await client.query(`INSERT INTO permisos(empresa_id,codigo,descripcion)
  VALUES($1,$2,'Aplicar directamente bajas de inventario') ON CONFLICT DO NOTHING`,[account.empresa_id,code])
 await client.query(`INSERT INTO roles(empresa_id,codigo,nombre,descripcion)
  VALUES($1,'bajas_directas_test','Bajas directas de inventario','Concesión individual temporal en pruebas')
  ON CONFLICT DO NOTHING`,[account.empresa_id])
 const {rows:[role]} = await client.query("SELECT id FROM roles WHERE empresa_id=$1 AND codigo='bajas_directas_test' AND activo",[account.empresa_id])
 if (!role) throw new Error('El rol específico de pruebas está inactivo.')
 const shared = await client.query(`SELECT 1 FROM usuarios_sucursales_roles WHERE empresa_id=$1 AND rol_id=$2
  AND (usuario_id,sucursal_id) IS DISTINCT FROM ($3::uuid,$4::uuid)`,[account.empresa_id,role.id,account.id,account.sucursal_id])
 if (shared.rowCount) throw new Error('El rol específico tiene asignaciones ajenas a la cuenta autorizada.')
 await client.query(`INSERT INTO roles_permisos(empresa_id,rol_id,permiso_id)
  SELECT empresa_id,$2,id FROM permisos WHERE empresa_id=$1 AND codigo=$3 ON CONFLICT DO NOTHING`,[account.empresa_id,role.id,code])
 await client.query(`INSERT INTO usuarios_sucursales_roles(empresa_id,sucursal_id,usuario_id,rol_id)
  VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`,[account.empresa_id,account.sucursal_id,account.id,role.id])
 const {rows: holders} = await client.query(`SELECT DISTINCT a.usuario_id,a.sucursal_id,a.empresa_id
  FROM usuarios_sucursales_roles a JOIN roles_permisos rp ON (rp.empresa_id,rp.rol_id)=(a.empresa_id,a.rol_id)
  JOIN permisos p ON (p.empresa_id,p.id)=(rp.empresa_id,rp.permiso_id)
  WHERE p.codigo=$1 AND usuario_tiene_permiso(a.empresa_id,a.sucursal_id,a.usuario_id,$1)`,[code])
 if (holders.length !== 1 || holders[0].usuario_id !== account.id ||
     holders[0].sucursal_id !== account.sucursal_id || holders[0].empresa_id !== account.empresa_id) {
  throw new Error('El permiso efectivo debe pertenecer exclusivamente a admin.prueba en la sucursal de pruebas.')
 }
 await client.query('COMMIT')
 console.log('Baja directa habilitada exclusivamente para admin.prueba en test.')
} catch (error) {
 await client.query('ROLLBACK')
 throw error
} finally {
 await client.end()
}
