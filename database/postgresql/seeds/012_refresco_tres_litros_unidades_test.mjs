// Autorización expresa: nueva ficha en unidades; no convierte el historial B0001 en litros.
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
process.loadEnvFile(fileURLToPath(new URL('../../../backend/.env',import.meta.url)));
if(process.env.DB_NAME!=='fastrestaurant_v2_test'||process.env.DB_USER!=='fastrestaurant_v2_app')throw Error('Destino no autorizado');
const {pool}=await import('../../../backend/src/config/database.js');
const {createSupply}=await import('../../../backend/src/repositories/inventory-supply.repository.js');
const c=await pool.connect();
try{
 await c.query('BEGIN');
 const {rows:[identity]}=await c.query('SELECT current_database() db,current_user usuario');
 if(identity.db!=='fastrestaurant_v2_test'||identity.usuario!=='fastrestaurant_v2_app')throw Error('Identidad inesperada');
 const {rows:actors}=await c.query(`SELECT DISTINCT u.id usuario_id,u.empresa_id,a.sucursal_id FROM usuarios u JOIN empresas e ON e.id=u.empresa_id JOIN usuarios_sucursales_roles a ON (a.empresa_id,a.usuario_id)=(u.empresa_id,u.id) WHERE u.nombre_usuario='admin.prueba' AND u.activo AND a.activo AND e.nombre='Restaurante de pruebas v2'`);
 if(actors.length!==1)throw Error('Actor ambiguo');const session=actors[0];
 const {rows:originals}=await c.query(`SELECT i.id,i.perecedero,u.codigo unidad FROM insumos i JOIN unidades_medida u ON (u.empresa_id,u.id)=(i.empresa_id,i.unidad_base_id) WHERE i.empresa_id=$1 AND i.codigo='B0001'`,[session.empresa_id]);
 if(originals.length!==1||originals[0].unidad!=='L')throw Error('Ficha histórica inesperada');
 const before=(await c.query('SELECT * FROM existencias WHERE empresa_id=$1 ORDER BY id',[session.empresa_id])).rows;
 const name='Coca Cola 3 litros (unidades)';
 const {rows:existing}=await c.query('SELECT id,codigo FROM insumos WHERE empresa_id=$1 AND nombre=$2',[session.empresa_id,name]);
 if(existing.length>1)throw Error('Ficha ambigua');
 const product=existing[0]??await createSupply(session,{operation:randomUUID(),name,category:'Refrescos',prefix:'VREF-',unit:'ML',dimension:'volumen',softDrinkVolume:'3000',stockMode:'bruto',minimum:'',perishable:originals[0].perecedero,provider:'',description:'Botella de 3 litros. Saldo, cantidades y mínimo en unidades individuales. Ficha independiente de B0001; no se convierten sus existencias históricas.'},c);
 const after=(await c.query('SELECT * FROM existencias WHERE empresa_id=$1 ORDER BY id',[session.empresa_id])).rows;
 if(JSON.stringify(before)!==JSON.stringify(after))throw Error('Cambió un saldo de inventario');
 await c.query('COMMIT');console.log(JSON.stringify({base:identity.db,ficha:product.codigo,nombre:name,creada:!existing.length,historial:'B0001 y existencias conservadas'}));
}catch(error){await c.query('ROLLBACK');console.error(error.message);process.exitCode=1}finally{c.release();await pool.end()}
