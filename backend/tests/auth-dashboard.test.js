/* Este archivo reúne las pruebas de autenticación dashboard. */
import { test,after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
process.loadEnvFile(fileURLToPath(new URL('../.env',import.meta.url)));
assert.ok(['fastrestaurant_v2_dev','fastrestaurant_v2_test'].includes(process.env.DB_NAME));
assert.equal(process.env.DB_USER,'fastrestaurant_v2_app');
const {pool,verificarConexion}=await import('../src/config/database.js');
const identity=await verificarConexion();assert.equal(identity.base_de_datos,process.env.DB_NAME);assert.equal(identity.usuario,process.env.DB_USER);
const {default:app}=await import('../src/app.js');
const {dashboard}=await import('../src/repositories/dashboard.repository.js');
const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
const headers={'Content-Type':'application/json','X-FastRestaurant-Request':'1'};
const signin=(identifier,password,extra={})=>fetch(base+'/api/auth/login',{method:'POST',headers,body:JSON.stringify({identifier,password,...extra})});
const cookies=[];
after(async()=>{
 for(const cookie of cookies)await fetch(base+'/api/auth/logout',{method:'POST',headers:{...headers,cookie},body:'{}'});
 await new Promise(resolve=>server.close(resolve));await pool.end();
});
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('API privada rechaza ausencia y falsificación de sesión',async()=>{
 for(const cookie of ['',`fr_session=${'0'.repeat(64)}`]){const r=await fetch(base+'/api/dashboard',{headers:{cookie}});assert.equal(r.status,401);}
});
test('Solicitud de login requiere intención explícita y JSON',async()=>{
 const r=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});assert.equal(r.status,403);
 const cross=await fetch(base+'/api/auth/login',{method:'POST',headers:{...headers,'Sec-Fetch-Site':'cross-site'},body:'{}'});assert.equal(cross.status,403);
});
test('Validación y rechazo de identificador inexistente',async()=>{
 assert.equal((await signin('',123)).status,400);
 const r=await signin('usuario-inexistente-'+randomUUID(),'contraseña-invalida');assert.equal(r.status,401);assert.ok(!(await r.text()).includes('hash'));
});
for(const account of [
 {name:'admin.prueba',password:process.env.TEST_ADMIN_PASSWORD,role:'Administrador',finance:true},
 {name:'mesero.prueba',password:process.env.TEST_MESERO_PASSWORD,role:'Mesero',finance:false},
 {name:'cajero.prueba',password:process.env.TEST_CAJERO_PASSWORD,role:'Cajero',finance:true},
])test(`Login, permisos y revocación: ${account.role}`,{skip:!account.password?'Proporcionar TEST_*_PASSWORD de las cuentas de desarrollo por entorno.':false},async()=>{
 assert.equal((await signin(account.name,'incorrecta')).status,401);
 const r=await signin(account.name,account.password);assert.equal(r.status,200);
 const header=r.headers.get('set-cookie');assert.match(header,/HttpOnly/i);assert.match(header,/SameSite=Lax/i);
 const cookie=header.split(';')[0];cookies.push(cookie);
 const me=await fetch(base+'/api/auth/me',{headers:{cookie}});const profile=await me.json();assert.ok(profile.usuario.roles.includes(account.role));assert.ok(!JSON.stringify(profile).includes('hash'));
 const d=await fetch(base+'/api/dashboard',{headers:{cookie}});assert.equal(d.status,200);const data=await d.json();assert.equal(data.finance!==null,account.finance);
 const finance=await fetch(base+'/api/dashboard/finanzas',{headers:{cookie}});assert.equal(finance.status,account.finance?200:403);
 const invalid=await fetch(base+'/api/dashboard?page=-1',{headers:{cookie}});assert.equal(invalid.status,400);
 const out=await fetch(base+'/api/auth/logout',{method:'POST',headers:{...headers,cookie},body:'{}'});assert.equal(out.status,204);
 assert.equal((await fetch(base+'/api/auth/me',{headers:{cookie}})).status,401);
});
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Repositorio aísla empresa, sucursal y pedidos propios; búsqueda y paginación',async()=>{
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  const companies=[];
  for(let i=0;i<2;i++)companies.push((await client.query('INSERT INTO empresas(nombre) VALUES($1) RETURNING id',[`Prueba transaccional ${randomUUID()}`])).rows[0].id);
  const branches=[];for(let i=0;i<3;i++)branches.push((await client.query('INSERT INTO sucursales(empresa_id,codigo,nombre) VALUES($1,$2,$3) RETURNING id',[companies[i===2?1:0],randomUUID(),'Sucursal transaccional'])).rows[0].id);
  const users=[];for(let i=0;i<3;i++)users.push((await client.query('INSERT INTO usuarios(empresa_id,nombre_usuario,nombre_completo,hash_contrasena) VALUES($1,$2,$3,$4) RETURNING id',[companies[i===2?1:0],randomUUID(),'Usuario transaccional','x'.repeat(64)])).rows[0].id);
  for(let i=0;i<14;i++){
   const otherBranch=i===12,otherCompany=i===13,otherUser=i===11;
   const user=users[otherCompany?2:otherUser?1:0];const company=companies[otherCompany?1:0];const branch=branches[otherCompany?2:otherBranch?1:0];
   await client.query(`INSERT INTO pedidos(empresa_id,sucursal_id,codigo,tipo,creado_por,tomado_por,modificado_por,cliente_nombre,clave_operacion)
     VALUES($1,$2,$3,'delivery',$4,$4,$4,$5,$6)`,[company,branch,'PRUEBA-'+i,user,i===0?'Buscar cliente especial':'Cliente temporal',randomUUID()]);
  }
  const session={empresa_id:companies[0],sucursal_id:branches[0],usuario_id:users[0],branch:{permisos:['pedidos.ver_propios'],zona_horaria:'America/Tegucigalpa'}};
  const filters={search:'',status:'todos',type:'todos',page:1};
  const own=await dashboard(session,filters,client);assert.equal(own.total,11);assert.equal(own.orders.length,10);assert.equal(own.finance,null);
  const page2=await dashboard(session,{...filters,page:2},client);assert.equal(page2.orders.length,1);assert.ok(!own.orders.some(o=>o.id===page2.orders[0].id));
  const search=await dashboard(session,{...filters,search:'Buscar cliente especial'},client);assert.equal(search.total,1);
  const empty=await dashboard(session,{...filters,status:'activos'},client);assert.equal(empty.total,0);
  session.branch.permisos=['pedidos.ver_sucursal'];const all=await dashboard(session,filters,client);assert.equal(all.total,12);
 }finally{await client.query('ROLLBACK');client.release();}
});
test('Auditoría no guarda hashes ni tokens y esquema conserva las 100 tablas vigentes',async()=>{
 const result=await pool.query(`SELECT count(*)::int AS total FROM auditoria_eventos WHERE entidad IN('usuarios','sesiones_usuario')
 AND (coalesce(datos_nuevos,'{}') ?| ARRAY['hash_contrasena','hash_token'] OR coalesce(datos_anteriores,'{}') ?| ARRAY['hash_contrasena','hash_token'])`);assert.equal(result.rows[0].total,0);
 const tables=await pool.query("SELECT count(*)::int AS total FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'");assert.equal(tables.rows[0].total,100);
});
