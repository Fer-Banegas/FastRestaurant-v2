// Copia manual expresamente autorizada de las tres cuentas de aplicación de pruebas.
// Dev es solo lectura. No modifica contraseñas, no copia sesiones y no se ejecuta al arrancar.
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(new URL('../../../backend/package.json',import.meta.url));
const {Client}=require('pg');
process.loadEnvFile(fileURLToPath(new URL('../../../backend/.env',import.meta.url)));
if(process.env.DB_NAME!=='fastrestaurant_v2_test'||process.env.DB_USER!=='fastrestaurant_v2_app')throw Error('Se requiere test como destino local y el usuario autorizado.');
const config={host:process.env.DB_HOST,port:Number(process.env.DB_PORT),user:process.env.DB_USER,password:process.env.DB_PASSWORD,connectionTimeoutMillis:5000};
const source=new Client({...config,database:'fastrestaurant_v2_dev'}),target=new Client({...config,database:'fastrestaurant_v2_test'});
const names=['admin.prueba','mesero.prueba','cajero.prueba'];
const tables=['empresas','sucursales','roles','permisos','usuarios','roles_permisos','usuarios_sucursales_roles'];
let sourceTransaction=false,targetTransaction=false;
try{
 await source.connect();await target.connect();
 for(const[client,expected]of [[source,'fastrestaurant_v2_dev'],[target,'fastrestaurant_v2_test']]){
  const {rows:[id]}=await client.query('SELECT current_database() AS base,current_user AS usuario');
  if(id.base!==expected||id.usuario!=='fastrestaurant_v2_app')throw Error('Identidad de conexión inesperada.');
 }
 await source.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');sourceTransaction=true;
 const users=(await source.query('SELECT * FROM usuarios ORDER BY nombre_usuario')).rows;
 if(users.length!==3||users.some(u=>!names.includes(u.nombre_usuario)||!u.activo))throw Error('Las cuentas origen no coinciden con las tres cuentas de prueba esperadas. Revisar.');
 const companyIds=[...new Set(users.map(u=>u.empresa_id))],userIds=users.map(u=>u.id);
 const memberships=(await source.query('SELECT * FROM usuarios_sucursales_roles WHERE usuario_id=ANY($1::uuid[])',[userIds])).rows;
 const roleIds=[...new Set(memberships.map(m=>m.rol_id))],branchIds=[...new Set(memberships.map(m=>m.sucursal_id))];
 const rolePermissions=(await source.query('SELECT * FROM roles_permisos WHERE rol_id=ANY($1::uuid[])',[roleIds])).rows;
 const permissionIds=[...new Set(rolePermissions.map(p=>p.permiso_id))];
 const data={usuarios:users,usuarios_sucursales_roles:memberships,roles_permisos:rolePermissions};
 for(const[table,ids]of [['empresas',companyIds],['sucursales',branchIds],['roles',roleIds],['permisos',permissionIds]])data[table]=(await source.query(`SELECT * FROM ${table} WHERE id=ANY($1::uuid[])`,[ids])).rows;
 if(data.empresas.length!==1||data.empresas[0].nombre!=='Restaurante de pruebas v2'||!memberships.length)throw Error('Organización de prueba no reconocida.');
 await target.query('BEGIN');targetTransaction=true;
 await target.query("SELECT pg_advisory_xact_lock(hashtextextended('fastrestaurant-v2-copia-usuarios-test',0))");
 await target.query(`LOCK TABLE ${tables.join(',')} IN SHARE ROW EXCLUSIVE MODE`);
 for(const table of [...tables,'sesiones_usuario']){
  const {rows:[r]}=await target.query(`SELECT count(*)::int AS total FROM ${table}`);
  if(r.total!==0)throw Error('El destino tiene datos de acceso existentes. No se sobrescriben ni duplican; revisar antes de repetir.');
 }
 await target.query("SELECT set_config('app.motivo','Copia manual autorizada de cuentas de desarrollo a test para probar login',true)");
 for(const table of tables){
  for(const row of data[table]){
   const columns=Object.keys(row),values=columns.map(c=>row[c]);
   await target.query(`INSERT INTO ${table} (${columns.map(c=>'"'+c+'"').join(',')}) VALUES (${columns.map((_,i)=>'$'+(i+1)).join(',')})`,values);
  }
 }
 // Comprobar credenciales copiadas sin imprimirlas y accesos activos antes de confirmar.
 for(const user of users){
  const {rows:[copy]}=await target.query('SELECT hash_contrasena FROM usuarios WHERE id=$1',[user.id]);
  if(copy.hash_contrasena!==user.hash_contrasena)throw Error('No coincide la credencial copiada.');
  const access=(await target.query(`SELECT p.codigo FROM usuarios_sucursales_roles a
   JOIN usuarios u ON u.id=a.usuario_id AND u.activo
   JOIN empresas e ON e.id=a.empresa_id AND e.activa
   JOIN sucursales s ON s.id=a.sucursal_id AND s.empresa_id=a.empresa_id AND s.activa
   JOIN roles r ON r.id=a.rol_id AND r.empresa_id=a.empresa_id AND r.activo
   JOIN roles_permisos rp ON rp.rol_id=r.id AND rp.empresa_id=a.empresa_id
   JOIN permisos p ON p.id=rp.permiso_id AND p.empresa_id=a.empresa_id
   WHERE a.usuario_id=$1 AND a.activo`,[user.id])).rows;
  if(!access.some(p=>p.codigo==='dashboard.ver'))throw Error('Una cuenta no tiene acceso activo al dashboard.');
 }
 await target.query('COMMIT');targetTransaction=false;
 await source.query('COMMIT');sourceTransaction=false;
 console.log(JSON.stringify({origen:'fastrestaurant_v2_dev (solo lectura)',destino:'fastrestaurant_v2_test',usuarios:names,filas:Object.fromEntries(tables.map(t=>[t,data[t].length])),credenciales:'Conservadas y verificadas, sin mostrar valores',sesiones_copiadas:0}));
}catch(error){
 if(targetTransaction)await target.query('ROLLBACK').catch(()=>{});
 if(sourceTransaction)await source.query('ROLLBACK').catch(()=>{});
 console.error('Copia cancelada:',error.code||error.message);process.exitCode=1;
}finally{await Promise.allSettled([source.end(),target.end()]);}
