// Alta manual autorizada de ubicación en test. No crea existencias ni traslados.
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
const require=createRequire(new URL('../../../backend/package.json',import.meta.url));const {Client}=require('pg');
process.loadEnvFile(fileURLToPath(new URL('../../../backend/.env',import.meta.url)));
if(process.env.DB_NAME!=='fastrestaurant_v2_test'||process.env.DB_USER!=='fastrestaurant_v2_app')throw Error('Destino no autorizado');
const c=new Client({host:process.env.DB_HOST,port:Number(process.env.DB_PORT),database:process.env.DB_NAME,user:process.env.DB_USER,password:process.env.DB_PASSWORD});await c.connect();
try{await c.query('BEGIN');const identity=(await c.query('select current_database() as db,current_user as usuario')).rows[0];if(identity.db!=='fastrestaurant_v2_test'||identity.usuario!=='fastrestaurant_v2_app')throw Error('Destino inesperado');
 const actors=(await c.query(`select u.id as usuario_id,u.empresa_id,s.id as sucursal_id from usuarios u join sucursales s on s.empresa_id=u.empresa_id where u.nombre_usuario='admin.prueba' and u.activo and s.codigo='PRUEBAS-CENTRO' and s.activa`)).rows;
 if(actors.length!==1)throw Error('Actor o sucursal no inequívocos');const a=actors[0];
 const before=(await c.query('select count(*)::int as n from existencias where empresa_id=$1',[a.empresa_id])).rows[0].n;
 await c.query("select set_config('app.usuario_id',$1,true),set_config('app.motivo',$2,true),set_config('app.clave_operacion',$3,true)",[a.usuario_id,'Alta de Cocina Principal de pruebas autorizada por propietario',randomUUID()]);
 const existing=(await c.query("select id,nombre,tipo from ubicaciones_inventario where empresa_id=$1 and sucursal_id=$2 and (codigo='TEST-COCINA-PRINCIPAL' or nombre='Cocina Principal')",[a.empresa_id,a.sucursal_id])).rows;
 if(existing.length){if(existing.length!==1||existing[0].tipo!=='cocina')throw Error('Ubicación inesperada');console.log('Cocina Principal ya existe. Sin cambios');}
 else{await c.query("insert into ubicaciones_inventario(empresa_id,sucursal_id,codigo,nombre,tipo,direccion_fisica,es_hoja) values($1,$2,'TEST-COCINA-PRINCIPAL','Cocina Principal','cocina','Ubicación de pruebas para futuros traslados internos',true)",[a.empresa_id,a.sucursal_id]);console.log('Creada Cocina Principal en fastrestaurant_v2_test, sin existencias.');}
 if((await c.query('select count(*)::int as n from existencias where empresa_id=$1',[a.empresa_id])).rows[0].n!==before)throw Error('Cambio inesperado de existencias');await c.query('SET CONSTRAINTS ALL IMMEDIATE');await c.query('COMMIT');
}catch(e){await c.query('ROLLBACK');throw e}finally{await c.end()}
