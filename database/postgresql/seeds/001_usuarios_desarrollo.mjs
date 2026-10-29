// Ejecución manual: solo crea cuentas de aplicación de pruebas; nunca credenciales PostgreSQL.
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { hashPassword } from '../../../backend/src/security/password.js';
process.loadEnvFile(fileURLToPath(new URL('../../../backend/.env',import.meta.url)));
if(process.env.DB_NAME!=='fastrestaurant_v2_dev'||process.env.DB_USER!=='fastrestaurant_v2_app')throw new Error('Esta semilla solo admite fastrestaurant_v2_dev con el usuario autorizado.');
const {pool,verificarConexion}=await import('../../../backend/src/config/database.js');
const client=await pool.connect();
try{
 const identity=await verificarConexion();
 if(identity.base_de_datos!=='fastrestaurant_v2_dev'||identity.usuario!=='fastrestaurant_v2_app')throw new Error('Destino no autorizado');
 await client.query('BEGIN');
 await client.query("SELECT pg_advisory_xact_lock(hashtextextended('fastrestaurant-v2-usuarios-desarrollo',0))");
 await client.query("SELECT set_config('app.motivo','Cuentas de desarrollo autorizadas por el propietario',true)");
 const existing=(await client.query('SELECT count(*)::int AS total FROM empresas')).rows[0].total;
 let company=(await client.query("SELECT id FROM empresas WHERE nombre='Restaurante de pruebas v2'")).rows;
 if(company.length>1 || (!company.length && existing>0))throw new Error('Hay organizaciones existentes no reconocidas. Revisar antes de crear pruebas.');
 if(!company.length)company=(await client.query("INSERT INTO empresas(nombre) VALUES('Restaurante de pruebas v2') RETURNING id")).rows;
 const companyId=company[0].id;
 let branch=(await client.query("SELECT id FROM sucursales WHERE empresa_id=$1 AND codigo='PRUEBAS-CENTRO'",[companyId])).rows[0];
 if(!branch)branch=(await client.query("INSERT INTO sucursales(empresa_id,codigo,nombre) VALUES($1,'PRUEBAS-CENTRO','Sucursal Centro · pruebas') RETURNING id",[companyId])).rows[0];
 const codes=['dashboard.ver','dashboard.finanzas.ver','pedidos.ver_sucursal','pedidos.ver_propios'];
 const permissions={};
 for(const code of codes){
  const p=(await client.query('INSERT INTO permisos(empresa_id,codigo,descripcion) VALUES($1,$2,$3) ON CONFLICT(empresa_id,codigo) DO NOTHING RETURNING id',[companyId,code,`Acceso inicial: ${code}`])).rows[0]
    ?? (await client.query('SELECT id FROM permisos WHERE empresa_id=$1 AND codigo=$2',[companyId,code])).rows[0];
  permissions[code]=p.id;
 }
 const created=[];
 for(const account of [
  {user:'admin.prueba',name:'Administrador de pruebas',role:'administrador',label:'Administrador',permissions:['dashboard.ver','dashboard.finanzas.ver','pedidos.ver_sucursal']},
  {user:'mesero.prueba',name:'Mesero de pruebas',role:'mesero',label:'Mesero',permissions:['dashboard.ver','pedidos.ver_propios']},
  {user:'cajero.prueba',name:'Cajero de pruebas',role:'cajero',label:'Cajero',permissions:['dashboard.ver','dashboard.finanzas.ver','pedidos.ver_sucursal']},
 ]){
  let role=(await client.query('SELECT id FROM roles WHERE empresa_id=$1 AND codigo=$2',[companyId,account.role])).rows[0];
  if(!role)role=(await client.query('INSERT INTO roles(empresa_id,codigo,nombre,descripcion) VALUES($1,$2,$3,$4) RETURNING id',[companyId,account.role,account.label,'Rol inicial de desarrollo; solo funciones implementadas.'])).rows[0];
  for(const permission of account.permissions)await client.query('INSERT INTO roles_permisos(empresa_id,rol_id,permiso_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[companyId,role.id,permissions[permission]]);
  let user=(await client.query('SELECT id FROM usuarios WHERE empresa_id=$1 AND lower(nombre_usuario)=lower($2)',[companyId,account.user])).rows[0];
  if(!user){
    const password=randomBytes(15).toString('base64url');
    const encoded=await hashPassword(password);
    user=(await client.query('INSERT INTO usuarios(empresa_id,nombre_usuario,nombre_completo,correo,hash_contrasena) VALUES($1,$2,$3,$4,$5) RETURNING id',[companyId,account.user,account.name,account.user+'@fastrestaurant.test',encoded])).rows[0];
    created.push({usuario:account.user,contrasena:password,rol:account.label});
  }
  await client.query('INSERT INTO usuarios_sucursales_roles(empresa_id,sucursal_id,usuario_id,rol_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[companyId,branch.id,user.id,role.id]);
 }
 await client.query('COMMIT');
 console.log(JSON.stringify({base:identity.base_de_datos,creadas:created,nota:'Las claves se muestran una vez; repetir no restablece claves existentes.'},null,2));
}catch(error){await client.query('ROLLBACK');console.error('Semilla cancelada:',error.code||error.message);process.exitCode=1;}finally{client.release();await pool.end();}
