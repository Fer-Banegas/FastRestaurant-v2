// Mantenimiento excepcional autorizado el 01/11/2026. Nunca es una baja operativa.
// Solo admite el conjunto original ficticio, sin operaciones adicionales.
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {connect,catalog,hash} from '../db.mjs';
if(process.argv[2]!=='--confirmar-reinicio-demo-test')throw Error('Se requiere confirmación explícita del reinicio ficticio.');
const expected={movimientos_inventario:36,recepciones_detalle:36,recepciones:3,politicas_stock:36,existencias:36,lotes_insumos:36,equivalencias_unidad:0,insumos_proveedores:36,insumos:36,ubicaciones_inventario:4,categorias_insumos:10,proveedores:3};
const tables=Object.keys(expected),q=s=>'"'+s.replaceAll('"','""')+'"';
const c=await connect('fastrestaurant_v2_test'),dev=await connect('fastrestaurant_v2_dev');
let transaction=false;
const fingerprint=async db=>hash(JSON.stringify((await db.query(`SELECT t.table_name,query_to_xml(format('SELECT * FROM public.%I t ORDER BY row_to_json(t)::text',t.table_name),true,false,'')::text AS data FROM information_schema.tables t WHERE t.table_schema='public' AND t.table_type='BASE TABLE' ORDER BY t.table_name`)).rows));
try {
 const devBefore=await fingerprint(dev),schemaBefore=hash(JSON.stringify(await catalog(c)));
 await c.query('BEGIN');transaction=true;
 await c.query("SELECT pg_advisory_xact_lock(hashtextextended('fastrestaurant-inventario-test-semilla',0))");
 const refs=(await c.query(`SELECT DISTINCT conrelid::regclass::text AS child,confrelid::regclass::text AS parent FROM pg_constraint WHERE contype='f' AND confrelid=ANY($1::regclass[])`,[tables])).rows;
 const external=[...new Set(refs.map(r=>r.child).filter(t=>!tables.includes(t)))];
 await c.query(`LOCK TABLE ${[...tables,...external].map(q).join(',')} IN ACCESS EXCLUSIVE MODE`);
 for(const t of external)if((await c.query(`SELECT count(*)::int n FROM ${q(t)}`)).rows[0].n)throw Error('Dependencia externa con datos: '+t);
 const backup={database:'fastrestaurant_v2_test',createdAt:new Date().toISOString(),reason:'Reinicio excepcional de datos ficticios autorizado por el propietario',tables:{}};
 for(const t of tables){const n=(await c.query(`SELECT count(*)::int n FROM ${q(t)}`)).rows[0].n;if(n!==expected[t])throw Error('Cantidad inesperada: '+t);backup.tables[t]=(await c.query(`SELECT row_to_json(t)::text AS row FROM ${q(t)} t ORDER BY id`)).rows.map(r=>r.row);}
 for(const [t,predicate] of [
 ['insumos',"descripcion LIKE 'DATOS DE PRUEBA.%'"],
 ['recepciones',"codigo LIKE 'PRUEBA-INV-20261027-%'"],
 ['lotes_insumos',"codigo LIKE 'PRUEBA-INV-20261027-LOTE-%'"],
 ['categorias_insumos',"descripcion LIKE '%PRUEBA-INV-20261027%'"],
 ['proveedores',"nombre LIKE '%proveedor ficticio de pruebas'"],
 ['ubicaciones_inventario',"codigo IN ('AS 01','FR 01','RF 01','CO 01') AND direccion_fisica ILIKE '%pruebas%'"],
 ['movimientos_inventario',"tipo='recepcion' AND motivo LIKE '%PRUEBA-INV-20261027%'"],
 ['existencias',"version=2 AND cantidad_reservada=0"]]){
 if((await c.query(`SELECT count(*)::int n FROM ${q(t)} WHERE NOT (${predicate})`)).rows[0].n)throw Error('Datos ajenos al conjunto ficticio: '+t);
 }
 const actor=(await c.query("SELECT id FROM usuarios WHERE nombre_usuario='admin.prueba' AND activo")).rows;
 if(actor.length!==1)throw Error('Responsable de pruebas no inequívoco.');
 const authSql=`SELECT md5(string_agg(row_to_json(t)::text,'' ORDER BY id)) AS digest FROM usuarios t`;
 const authBefore=(await c.query(authSql)).rows[0].digest;
 const directory=resolve('tmp','respaldos',new Date().toISOString().replaceAll(':','-'));
 await mkdir(directory,{recursive:true,mode:0o700});
 const file=resolve(directory,'inventario-demo-test.json'),payload=JSON.stringify(backup,null,2)+'\n';
 await writeFile(file,payload,{mode:0o600,flag:'wx'});
 if(hash(await readFile(file,'utf8'))!==hash(payload))throw Error('Respaldo no verificable.');
 await writeFile(resolve(directory,'SHA256.txt'),hash(payload)+'  inventario-demo-test.json\n',{mode:0o600});
 // Se conserva auditar y todas las FK. Solo la protección antiborrado de estas
 // tablas ficticias se suspende transaccionalmente y se restaura antes del COMMIT.
 const triggers=(await c.query(`SELECT c.relname AS tabla,t.tgname,t.tgenabled FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_proc p ON p.oid=t.tgfoid WHERE c.oid=ANY($1::regclass[]) AND p.proname='proteger_historia' AND (t.tgtype::int & 8)<>0`,[tables])).rows;
 if(triggers.some(t=>t.tgenabled!=='O'))throw Error('Protección histórica inesperada.');
 await c.query("SELECT set_config('app.usuario_id',$1,true),set_config('app.motivo',$2,true)",[actor[0].id,'Reinicio excepcional autorizado de datos ficticios de test; respaldo SHA256 '+hash(payload)]);
 for(const t of triggers)await c.query(`ALTER TABLE ${q(t.tabla)} DISABLE TRIGGER ${q(t.tgname)}`);
 for(const t of tables)await c.query(`DELETE FROM ${q(t)}`);
 for(const t of triggers)await c.query(`ALTER TABLE ${q(t.tabla)} ENABLE TRIGGER ${q(t.tgname)}`);
 await c.query('SET CONSTRAINTS ALL IMMEDIATE');
 if(hash(JSON.stringify(await catalog(c)))!==schemaBefore)throw Error('Cambió el catálogo: se revierte.');
 if((await c.query(authSql)).rows[0].digest!==authBefore)throw Error('Cambio inesperado en usuarios.');
 if(await fingerprint(dev)!==devBefore)throw Error('Dev cambió durante la operación; revisar.');
 for(const t of tables)if((await c.query(`SELECT count(*)::int n FROM ${q(t)}`)).rows[0].n!==0)throw Error('Tabla no vacía: '+t);
 await c.query('COMMIT');transaction=false;
 console.log(JSON.stringify({base:'fastrestaurant_v2_test',retirados:expected,respaldo:file,sha256:hash(payload),estructura_intacta:true,usuarios_intactos:true,dev_intacta:true,auditoria_conservada:true},null,2));
} catch(error){if(transaction)await c.query('ROLLBACK');console.error('Reinicio cancelado; transacción revertida:',error.message);process.exitCode=1;}finally{await c.end();await dev.end();}
