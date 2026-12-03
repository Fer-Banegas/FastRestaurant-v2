/* Este archivo reúne las pruebas de inventario read. */
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
process.loadEnvFile(fileURLToPath(new URL('../.env',import.meta.url)));
assert.equal(process.env.DB_NAME,'fastrestaurant_v2_test');assert.equal(process.env.DB_USER,'fastrestaurant_v2_app');
const {pool,verificarConexion}=await import('../src/config/database.js');
assert.equal((await verificarConexion()).base_de_datos,'fastrestaurant_v2_test');
const {inventorySummary,inventoryLocation}=await import('../src/repositories/inventory.repository.js');
const {default:app}=await import('../src/app.js');
const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
const url=`http://127.0.0.1:${server.address().port}`,cookies=[];
const headers={'Content-Type':'application/json','X-FastRestaurant-Request':'1'};
after(async()=>{for(const cookie of cookies)await fetch(url+'/api/auth/logout',{method:'POST',headers:{...headers,cookie},body:'{}'});await new Promise(resolve=>server.close(resolve));await pool.end()});
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Lectura requiere sesión y no acepta token fabricado',async()=>{
 for(const cookie of ['',`fr_session=${'0'.repeat(64)}`])assert.equal((await fetch(url+'/api/inventario',{headers:{cookie}})).status,401);
});
for(const[identifier,key,expected]of [['admin.prueba','TEST_ADMIN_PASSWORD',200],['mesero.prueba','TEST_MESERO_PASSWORD',403],['cajero.prueba','TEST_CAJERO_PASSWORD',403]])test(`Acceso a inventario: ${identifier}`,{skip:!process.env[key]},async()=>{
 const login=await fetch(url+'/api/auth/login',{method:'POST',headers,body:JSON.stringify({identifier,password:process.env[key]})});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];cookies.push(cookie);
 const result=await fetch(url+'/api/inventario?empresa_id=ignorada&sucursal_id=ignorada',{headers:{cookie}});assert.equal(result.status,expected);
 if(expected!==200)return;
 const summary=await result.json();assert.ok(Array.isArray(summary.locations));assert.equal(summary.summary.total,summary.locations.reduce((n,l)=>n+l.total,0));
 const invalid=await fetch(url+'/api/inventario/ubicaciones/no-valida',{headers:{cookie}});assert.equal(invalid.status,400);
 const absent=await fetch(url+'/api/inventario/ubicaciones/'+randomUUID(),{headers:{cookie}});assert.equal(absent.status,404);
 const location=summary.locations[0];if(location){const detail=await(await fetch(url+'/api/inventario/ubicaciones/'+location.id,{headers:{cookie}})).json();assert.equal(detail.products.length,location.total);assert.ok(detail.products.every(p=>typeof p.disponible==='string'&&(p.costo_unitario===null||typeof p.costo_unitario==='string')));}
 assert.match(result.headers.get('cache-control'),/no-store/);
});
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Repositorio aísla empresa/sucursal y calcula vencidos, bloqueados, reservas y mínimos',async()=>{
 const c=await pool.connect();
 const insert=async(table,row)=>{const keys=Object.keys(row);return(await c.query(`INSERT INTO ${table}(${keys.join(',')}) VALUES(${keys.map((_,i)=>'$'+(i+1)).join(',')}) RETURNING id`,Object.values(row))).rows[0].id};
 try{
  await c.query('BEGIN');
  const company=await insert('empresas',{nombre:'Prueba aislada '+randomUUID()});
  const user=await insert('usuarios',{empresa_id:company,nombre_usuario:randomUUID(),nombre_completo:'Actor transaccional',hash_contrasena:'x'.repeat(64)});
  const unit=await insert('unidades_medida',{empresa_id:company,codigo:'KG',nombre:'Kilogramo',dimension:'masa'});
  const category=await insert('categorias_insumos',{empresa_id:company,nombre:'Prueba'});
  const branches=[];for(let i=0;i<2;i++)branches.push(await insert('sucursales',{empresa_id:company,codigo:randomUUID(),nombre:'Sucursal transaccional'}));
  const locations=[];for(const branch of branches)locations.push(await insert('ubicaciones_inventario',{empresa_id:company,sucursal_id:branch,codigo:randomUUID(),nombre:'Zona transaccional',tipo:'freezer'}));
  async function supply(name,quantity,minimum,{expired=false,blocked=false,reserved=0,branch=0}={}){
   const scope={empresa_id:company,sucursal_id:branches[branch]};
   const id=await insert('insumos',{empresa_id:company,categoria_id:category,unidad_base_id:unit,codigo:randomUUID(),nombre:name,tipo:'materia_prima'});
   const lot=await insert('lotes_insumos',{empresa_id:company,insumo_id:id,codigo:randomUUID(),fecha_vencimiento:expired?'2000-01-01':'2099-01-01',bloqueado:blocked});
   const stock=await insert('existencias',{...scope,insumo_id:id,ubicacion_id:locations[branch],lote_id:lot});
   if(minimum!==null)await insert('politicas_stock',{...scope,insumo_id:id,ubicacion_id:locations[branch],stock_minimo:minimum,stock_objetivo:20,creado_por:user,modificado_por:user});
   if(quantity){await insert('movimientos_inventario',{...scope,existencia_id:stock,tipo:'apertura',cantidad_delta:quantity,version_saldo:2,usuario_id:user,motivo:'Prueba transaccional no persistida',clave_operacion:randomUUID(),indice_operacion:1,hash_solicitud:'a'.repeat(64)});await c.query('UPDATE existencias SET cantidad=$1,cantidad_reservada=$2,version=2 WHERE id=$3',[quantity,reserved,stock]);}
  }
  await supply('Normal',10,3);await supply('Bajo en el límite',3,3);await supply('Vencido',10,3,{expired:true});await supply('Bloqueado',10,3,{blocked:true});await supply('Reservado',10,3,{reserved:8});await supply('Sin saldo',0,3);await supply('Sin mínimo',10,null);await supply('Otra sucursal',10,3,{branch:1});
  await c.query('SET CONSTRAINTS ALL IMMEDIATE');
  const scope={empresa_id:company,sucursal_id:branches[0]};
  const summary=await inventorySummary(scope,c);
  assert.deepEqual(summary.summary,{total:6,normal:1,bajo:2,sin_stock:2,sin_minimo:1});
  assert.equal(summary.locations.length,1);
  assert.equal(summary.locations[0].total,6);
  assert.ok(!summary.locations[0].busqueda.some(item=>item.startsWith('Sin saldo ')));
  const detail=await inventoryLocation(scope,locations[0],c);
  assert.equal(detail.location.total,6);
  assert.equal(detail.products.length,6);
  assert.ok(detail.products.every(product=>Number(product.fisico)>0));
  assert.equal(Number(detail.products.find(p=>p.nombre==='Vencido').disponible),0);
  assert.equal(detail.products.find(p=>p.nombre==='Reservado').disponible,'2.000000');
  assert.equal(await inventoryLocation(scope,locations[1],c),null);
  assert.equal((await inventorySummary({empresa_id:randomUUID(),sucursal_id:branches[0]},c)).summary.total,0);
 }finally{await c.query('ROLLBACK');c.release()}
});
