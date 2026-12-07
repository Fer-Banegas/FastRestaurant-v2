import { hasCapability, matchesCapability } from '../config/database-profile.js';
/* Este archivo reúne las consultas y cambios del catálogo de inventario. */
import {createHash,randomUUID} from 'node:crypto';
import {pool} from '../config/database.js';
import {ReceiptError} from '../services/inventory-receipt.validation.js';
import {validateSupplyConservation} from '../services/inventory-conservation.js';
import {supplyUnitDefinitions} from '../services/inventory-supply-units.js';
import {createSupply,hasSupplyPermission} from './inventory-supply.repository.js';
const fail=message=>{throw new ReceiptError(400,message)};
export async function catalogTransaction(session,permission,work){
 if(!hasCapability('inventory'))throw new ReceiptError(403,'Catálogo operativo habilitado para este entorno.');
 const c=await pool.connect();
 try{
  /* Inicia una transacción para que los cambios de esta operación se guarden juntos. */
  await c.query('BEGIN');
  const {rows:[identity]}=await c.query('select current_database() as db,current_user as usuario');
  if(!matchesCapability('inventory', identity.db, identity.usuario))throw new ReceiptError(403,'Destino no autorizado.');
  await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['inventario-recepcion:'+session.empresa_id]);
  if(!await hasSupplyPermission(async(sql,args)=>(await c.query(sql,args)).rows,session,permission))throw new ReceiptError(403,'Sin permiso para administrar el catálogo.');
  await c.query("select set_config('app.usuario_id',$1,true),set_config('app.sesion_id',$2,true),set_config('app.motivo','Administración de catálogo persistente',true)",[session.usuario_id,session.id||'']);
  const result=await work(c);/* Confirma la transacción después de completar las comprobaciones y escrituras. */ await c.query('COMMIT');return result;
 }catch(e){/* Revierte los cambios pendientes cuando la operación falla. */ await c.query('ROLLBACK');throw e}finally{c.release()}
}
/* Guarda los datos que corresponden a categoría. */
export async function saveCategory(c,session,input,{importing=false}={}){
 const name=String(input.name||'').trim().replace(/\s+/g,' '),mode=input.mode;
 const unit=String(input.unit||'').toUpperCase(),comments=String(input.comments||'');
 if(!name||name.length>80||(!importing&&/[^\p{L}\p{M}\p{N} ]/u.test(name))||!['bruto','porcionado'].includes(mode)||!supplyUnitDefinitions[unit]?.modes.includes(mode)||(!importing&&comments.length>150))fail('Revisa el nombre, modalidad, unidad y comentarios de la categoría.');
 const conservation=validateSupplyConservation(input.conservation);
 const company=session.empresa_id;
 const existing=input.id?(await c.query('select * from configuracion_categorias_insumos where empresa_id=$1 and id=$2 for update',[company,input.id])).rows[0]:null;
 if(existing&&(!input.version||new Date(input.version).getTime()!==new Date(existing.actualizado_en).getTime()))throw new ReceiptError(409,'La categoría cambió. Actualiza antes de guardar.');
 if(input.id&&!existing)throw new ReceiptError(404,'Categoría no encontrada.');
 if(existing&&existing.modalidad_stock!==mode)fail('La modalidad de la categoría no puede cambiarse.');
 let category=(await c.query('select id from categorias_insumos where empresa_id=$1 and lower(nombre)=lower($2)',[company,name])).rows;
 if(category.length>1)fail('Categoría ambigua.');
 category=category[0]||(await c.query('insert into categorias_insumos(empresa_id,nombre) values($1,$2) returning id',[company,name])).rows[0];
 const duplicate=(await c.query('select id from configuracion_categorias_insumos where empresa_id=$1 and categoria_id=$2 and modalidad_stock=$3',[company,category.id,mode])).rows[0];
 if(duplicate&&duplicate.id!==existing?.id)throw new ReceiptError(409,'Ya existe una categoría con este nombre en esta modalidad.');
 if(existing){
  if(existing.categoria_id!==category.id){
   const {rows:[used]}=await c.query('select count(*)::int as n from insumos where empresa_id=$1 and categoria_id=$2 and modalidad_stock=$3',[company,existing.categoria_id,mode]);
   if(used.n)await c.query('update insumos set categoria_id=$4 where empresa_id=$1 and categoria_id=$2 and modalidad_stock=$3',[company,existing.categoria_id,mode,category.id]);
  }
  return (await c.query('update configuracion_categorias_insumos set categoria_id=$3,unidad=$4,tipos_conservacion=$5,comentarios=$6,activa=$7,actualizado_en=clock_timestamp() where empresa_id=$1 and id=$2 returning *',[company,existing.id,category.id,unit,conservation,comments,input.active??existing.activa])).rows[0];
 }
 const code=input.code||'CAT-'+randomUUID().slice(0,8).toUpperCase();
 return (await c.query('insert into configuracion_categorias_insumos(empresa_id,categoria_id,modalidad_stock,codigo,unidad,tipos_conservacion,comentarios,activa) values($1,$2,$3,$4,$5,$6,$7,$8) returning *',[company,category.id,mode,code,unit,conservation,comments,input.active!==false])).rows[0];
}
/* Importa los datos que corresponden a vista previa. */
export async function importPreview(session,payload){
 if(!payload||!Array.isArray(payload.categories)||!Array.isArray(payload.supplies)||payload.categories.length>500||payload.supplies.length>5000)fail('Respaldo de vista previa inválido.');
 const fingerprint=createHash('sha256').update(JSON.stringify(payload)).digest('hex');
 // El respaldo se confirma antes de importar. Un fallo conserva el original íntegro.
 await catalogTransaction(session,'inventario.recibir',c=>c.query('insert into importaciones_catalogo_preview(empresa_id,sucursal_id,usuario_id,huella,contenido) values($1,$2,$3,$4,$5) on conflict do nothing',[session.empresa_id,session.sucursal_id,session.usuario_id,fingerprint,payload]));
 return catalogTransaction(session,'inventario.recibir',async c=>{
  const {rows:[backup]}=await c.query('select * from importaciones_catalogo_preview where empresa_id=$1 and sucursal_id=$2 and usuario_id=$3 and huella=$4 for update',[session.empresa_id,session.sucursal_id,session.usuario_id,fingerprint]);
  if(backup.resultado)return backup.resultado;
  const result={...await importCatalogRows(c,session,payload),backup:backup.id};
  await c.query('update importaciones_catalogo_preview set resultado=$2 where id=$1',[backup.id,result]);
  return result;
 });
}

/* Importa los datos que corresponden a filas. */
export async function importCatalogRows(c,session,payload){
  const categoryMap={};
  for(const source of payload.categories){
   const changes=payload.overrides?.[source.id]||{};
   const input={...source,...changes,mode:changes.mode||source.previewMode||source.mode,active:!changes.inactive};
   delete input.id;
   const saved=await saveCategory(c,session,input,{importing:true});
   categoryMap[source.id]={...saved,name:input.name};
  }
  const supplyMap={};
  for(const source of payload.supplies){
   const category=categoryMap[source.category];
   if(!category)fail('No se encontró la categoría de '+source.name+'. El respaldo se conserva.');
   const unit=String(source.unit==='PORCION'?source.contentUnit:source.unit).toUpperCase();
   const product=await createSupply(session,{operation:randomUUID(),category:category.name,categoryId:category.categoria_id,unit,dimension:supplyUnitDefinitions[unit]?.dimension,name:source.name,provider:source.provider||'',description:source.description||null,conservationText:source.conservation||'',perishable:Boolean(source.perishable),minimum:String(source.minimum??'0'),stockMode:source.stockMode,portionSize:String(source.portionSize||''),prefix:'INS-',conservationTypes:validateSupplyConservation(source.conservationTypes||category.tipos_conservacion)},c);
   if(source.inactive)await c.query('update insumos set activo=false where empresa_id=$1 and id=$2',[session.empresa_id,product.id]);
   supplyMap[source.id]=product.id;
  }
  const result={categories:Object.keys(categoryMap).length,supplies:Object.keys(supplyMap).length,categoryMap,supplyMap};

 return result;
}
