// Carga manual autorizada: completar solo campos vacíos de seis proveedores en test.
// Datos ficticios: identificaciones marcadas, teléfonos no operativos y correos .invalid.
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
process.loadEnvFile(fileURLToPath(new URL('../../../backend/.env',import.meta.url)));
if(process.env.DB_NAME!=='fastrestaurant_v2_test'||process.env.DB_USER!=='fastrestaurant_v2_app')throw Error('Destino no autorizado');
const {pool}=await import('../../../backend/src/config/database.js');
const c=await pool.connect();
const definitions=[
 [1,'Cervecería Hondureña','Cervezas, vinos y licores','Ana Demo'],
 [2,'Cerveceria Hondureña','Bebidas no alcohólicas','Luis Demo'],
 [3,'Carniceria Municipal','Carnes rojas y embutidos','Marta Demo'],
 [4,'Mariscos Sam','Pescados y mariscos','Carlos Demo'],
 [5,'Carniceria','Carnes rojas y embutidos','Elena Demo'],
 [6,'Pollo Rey','Aves y huevos','Pedro Demo']
];
try{
 await c.query('BEGIN');
 const {rows:[identity]}=await c.query('SELECT current_database() db,current_user usuario');
 if(identity.db!=='fastrestaurant_v2_test'||identity.usuario!=='fastrestaurant_v2_app')throw Error('Identidad inesperada');
 const {rows:actors}=await c.query(`SELECT DISTINCT u.id usuario_id,u.empresa_id FROM usuarios u JOIN empresas e ON e.id=u.empresa_id JOIN usuarios_sucursales_roles a ON (a.empresa_id,a.usuario_id)=(u.empresa_id,u.id) WHERE u.nombre_usuario='admin.prueba' AND u.activo AND a.activo AND e.nombre='Restaurante de pruebas v2'`);
 if(actors.length!==1)throw Error('Actor de prueba ambiguo');
 const actor=actors[0];
 await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['inventario-recepcion:'+actor.empresa_id]);
 const {rows:before}=await c.query('SELECT * FROM proveedores WHERE empresa_id=$1 ORDER BY numero FOR UPDATE',[actor.empresa_id]);
 if(before.length!==definitions.length||definitions.some(([number,name])=>!before.some(p=>p.numero===String(number)&&p.nombre===name)))throw Error('Catálogo distinto del autorizado; revisar antes de completar');
 await c.query("SELECT set_config('app.usuario_id',$1,true),set_config('app.motivo',$2,true),set_config('app.clave_operacion',$3,true)",[actor.usuario_id,'Completar campos vacíos con datos FICTICIOS de proveedores, autorizado exclusivamente en test',randomUUID()]);
 const columns=['identificacion_fiscal','giro','telefono','correo','contacto','cargo','direccion','ciudad','departamento'];
 let updated=0;
 for(const [number,,business,contact] of definitions){
  const row=before.find(p=>p.numero===String(number));
  const code=String(number).padStart(6,'0');
  const values=['FICTICIO-'+code,business,'+504 0000-'+String(number).padStart(4,'0'),`proveedor${number}@example.invalid`,contact+' (prueba)','Ejecutivo de ventas (prueba)',`Dirección ficticia ${number}, zona de pruebas`,'Tegucigalpa','Francisco Morazán'];
  if(columns.every(key=>row[key]?.trim()))continue;
  const result=await c.query(`UPDATE proveedores SET ${columns.map((key,i)=>`${key}=CASE WHEN nullif(btrim(${key}),'') IS NULL THEN $${i+1} ELSE ${key} END`).join(',')} WHERE empresa_id=$10 AND id=$11 RETURNING *`,[...values,actor.empresa_id,row.id]);
  const after=result.rows[0];
  for(const key of ['id','numero','nombre','activo','creado_en',...columns.filter(key=>row[key]?.trim())])if(String(after[key])!==String(row[key]))throw Error('Se modificó un dato existente');
  if(columns.some(key=>!after[key]?.trim()))throw Error('Quedaron campos incompletos');
  updated++;
 }
 await c.query('COMMIT');
 console.log(JSON.stringify({base:identity.db,proveedores:before.length,completados:updated,datos:'Ficticios; nombres, códigos y estados conservados'}));
}catch(error){await c.query('ROLLBACK');console.error(error.message);process.exitCode=1}finally{c.release();await pool.end()}
