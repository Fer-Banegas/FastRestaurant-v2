// Ejecución manual autorizada. Solo recodifica los 36 productos ficticios de test.
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
const require=createRequire(new URL('../../../backend/package.json',import.meta.url));
const {Client}=require('pg');
process.loadEnvFile(fileURLToPath(new URL('../../../backend/.env',import.meta.url)));
if(process.env.DB_NAME!=='fastrestaurant_v2_test'||process.env.DB_USER!=='fastrestaurant_v2_app')throw Error('Destino no autorizado');
const c=new Client({host:process.env.DB_HOST,port:Number(process.env.DB_PORT),database:process.env.DB_NAME,user:process.env.DB_USER,password:process.env.DB_PASSWORD});
const prefixes={Carnes:'C',Pescados:'C',Mariscos:'C',Granos:'S',Condimentos:'S','Panificación':'S',Bebidas:'B',Verduras:'V',Frutas:'F','Lácteos':'L'};
await c.connect();
try{
 await c.query('BEGIN');
 const identity=(await c.query('select current_database() as db,current_user as usuario')).rows[0];
 if(identity.db!=='fastrestaurant_v2_test'||identity.usuario!=='fastrestaurant_v2_app')throw Error('Destino inesperado');
 const actors=(await c.query("select id,empresa_id from usuarios where nombre_usuario='admin.prueba' and activo")).rows;
 if(actors.length!==1)throw Error('Actor no inequívoco');
 const actor=actors[0];
 await c.query("select set_config('app.usuario_id',$1,true),set_config('app.motivo',$2,true),set_config('app.clave_operacion',$3,true)",[actor.id,'Recodificación de productos ficticios por grupo autorizada por propietario',randomUUID()]);
 const rows=(await c.query(`select i.id,i.codigo,i.nombre,c.nombre as categoria from insumos i join categorias_insumos c on c.id=i.categoria_id and c.empresa_id=i.empresa_id where i.empresa_id=$1 and c.descripcion like '%PRUEBA-INV-20261027%' order by i.nombre,i.id for update of i`,[actor.empresa_id])).rows;
 if(rows.length!==36)throw Error('Conjunto de prueba inesperado');
 const snapshot=async()=>JSON.stringify((await c.query(`select 'existencias' as tipo,to_jsonb(x) as dato from existencias x where empresa_id=$1 union all select 'lotes',to_jsonb(l) from lotes_insumos l where empresa_id=$1 order by tipo,dato`,[actor.empresa_id])).rows);
 const before=await snapshot(),counts={},mapping=[];
 for(const r of rows){const prefix=prefixes[r.categoria];if(!prefix)throw Error('Categoría sin grupo: '+r.categoria);counts[prefix]=(counts[prefix]??0)+1;const codigo=prefix+String(counts[prefix]).padStart(4,'0');mapping.push({...r,nuevo:codigo});}
 if(rows.every((r,i)=>r.codigo===mapping[i].nuevo)){await c.query('ROLLBACK');console.log('Códigos ya asignados; sin cambios.');}
 else{
  if(rows.some(r=>!/^TEST-INV-\d{3}$/.test(r.codigo)))throw Error('Códigos previos inesperados; revisar antes de cambiar');
  for(const r of mapping){const collision=await c.query('select 1 from insumos where empresa_id=$1 and codigo=$2 and id<>$3',[actor.empresa_id,r.nuevo,r.id]);if(collision.rowCount)throw Error('Código ocupado: '+r.nuevo);}
  for(const r of mapping)await c.query('update insumos set codigo=$1 where id=$2 and empresa_id=$3',[r.nuevo,r.id,actor.empresa_id]);
  if(before!==await snapshot())throw Error('Se alteraron saldos o lotes');
  await c.query('SET CONSTRAINTS ALL IMMEDIATE');
  await c.query('COMMIT');
  console.log(JSON.stringify({base:identity.db,actualizados:mapping.length,grupos:counts,cantidades_y_costos:'sin cambios',productos:mapping.map(r=>({codigo:r.nuevo,nombre:r.nombre}))},null,2));
 }
}catch(e){await c.query('ROLLBACK');throw e}finally{await c.end()}
