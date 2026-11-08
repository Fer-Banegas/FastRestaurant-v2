// Normalización manual autorizada de las ubicaciones de prueba. Nunca al arrancar.
import {fileURLToPath} from 'node:url';import {randomUUID} from 'node:crypto';
process.loadEnvFile(fileURLToPath(new URL('../../../backend/.env',import.meta.url)));
if(process.env.DB_NAME!=='fastrestaurant_v2_test'||process.env.DB_USER!=='fastrestaurant_v2_app')throw Error('Destino no autorizado');
const {pool,verificarConexion}=await import('../../../backend/src/config/database.js');
const {listInventoryLocations,manageInventoryLocation}=await import('../../../backend/src/repositories/inventory-locations.repository.js');
const c=await pool.connect();
try{
 const identity=await verificarConexion();if(identity.base_de_datos!=='fastrestaurant_v2_test'||identity.usuario!=='fastrestaurant_v2_app')throw Error('Identidad inesperada');
 await c.query('begin');
 const users=(await c.query("select distinct u.id usuario_id,u.empresa_id,a.sucursal_id from usuarios u join usuarios_sucursales_roles a on a.usuario_id=u.id and a.activo where u.nombre_usuario='admin.prueba' and u.activo")).rows;
 if(users.length!==1)throw Error('Administrador de pruebas no inequívoco');const s=users[0];
 const locations=(await listInventoryLocations(s,c)).locations;
 const specs={'TEST-ALMACEN-SECOS':['almacen_seco','mixto'],'TEST-COCINA-PRINCIPAL':['cocina','mixto'],'TEST-FREEZER-1':['freezer','bruto'],'TEST-REFRIGERADOR-1':['refrigerador','porcionado']};
 const before=(await c.query('select id,cantidad::text,cantidad_reservada::text from existencias where empresa_id=$1 and sucursal_id=$2 order by id',[s.empresa_id,s.sucursal_id])).rows;
 const changed=[];
 for(const l of locations){const spec=specs[l.codigo];if(!spec)continue;const r=await manageInventoryLocation(s,{action:'update',operation:randomUUID(),source:l.id,expectedUpdate:l.actualizado_en.toISOString(),name:l.nombre,storageClass:spec[0],stockMode:spec[1],comments:l.comentarios,address:l.direccion_fisica||''},c);changed.push({nombre:l.nombre,codigo:r.codigo})}
 const after=(await c.query('select id,cantidad::text,cantidad_reservada::text from existencias where empresa_id=$1 and sucursal_id=$2 order by id',[s.empresa_id,s.sucursal_id])).rows;
 if(JSON.stringify(before)!==JSON.stringify(after))throw Error('Los saldos no coinciden');
 await c.query('commit');console.log(JSON.stringify({base:identity.base_de_datos,ubicaciones:changed,saldos:'Sin cambios'}));
}catch(e){await c.query('rollback');throw e}finally{c.release();await pool.end()}
