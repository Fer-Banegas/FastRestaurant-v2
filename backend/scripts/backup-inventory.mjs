// Respaldo manual de negocio; no incluye cuentas, contraseñas ni sesiones.
/* Este archivo reúne la copia de seguridad de inventario y sus comprobaciones. */
import {mkdir,writeFile,open} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
if(process.argv[2]!=='--crear')throw Error('Ejecutar explícitamente con --crear.');
process.loadEnvFile(new URL('../.env',import.meta.url));
assert.equal(process.env.DB_NAME,'fastrestaurant_v2_test');assert.equal(process.env.DB_USER,'fastrestaurant_v2_app');
const {pool}=await import('../src/config/database.js');
const c=await pool.connect();
try{
 const identity=(await c.query('select current_database() db,current_user usuario')).rows[0];assert.equal(identity.db,'fastrestaurant_v2_test');assert.equal(identity.usuario,'fastrestaurant_v2_app');
 await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 const tables={};
 const names=['unidades_medida','categorias_insumos','configuracion_categorias_insumos','insumos','minimos_catalogo_insumos','proveedores','insumos_proveedores','ubicaciones_inventario','politicas_stock','lotes_insumos','existencias','recepciones','recepciones_detalle','movimientos_inventario','salidas_materia_prima','salidas_materia_prima_detalle','borradores_recepcion','borradores_pedido','categorias_menu','productos_menu','productos_sucursales','recetas','recetas_ingredientes'];
 for(const name of names)tables[name]=(await c.query(`select row_to_json(t)::text row from ${name} t order by row_to_json(t)::text`)).rows.map(r=>r.row);
 await c.query('COMMIT');
 const createdAt=new Date().toISOString(),dir=new URL('../../tmp/respaldos/'+createdAt.replace(/[:]/g,'-')+'/',import.meta.url);
 await mkdir(dir,{recursive:true,mode:0o700});
 const payload=JSON.stringify({database:identity.db,createdAt,reason:'Auditoría y protección de persistencia solicitada por el propietario',tables},null,2)+'\n';
 const file=new URL('negocio-persistencia-test.json',dir);await writeFile(file,payload,{mode:0o600,flag:'wx'});
 const handle=await open(file,'r+');try{await handle.sync()}finally{await handle.close()}
 const sha256=createHash('sha256').update(payload).digest('hex');await writeFile(new URL('SHA256.txt',dir),sha256+'  negocio-persistencia-test.json\n',{mode:0o600,flag:'wx'});
 console.log(JSON.stringify({file:fileURLToPath(file),sha256,counts:Object.fromEntries(Object.entries(tables).map(([name,rows])=>[name,rows.length]))}));
}finally{c.release();await pool.end()}
