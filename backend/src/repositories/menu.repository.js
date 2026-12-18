import { matchesCapability } from '../config/database-profile.js';
/* Este archivo reúne la consulta y gestión del catálogo del menú. */
import {validateMenuPhoto} from '../services/menu-photo.validation.js';
import {pool} from '../config/database.js';
import {hasSupplyPermission} from './inventory-supply.repository.js';
import {inventoryRecipeCatalog} from './inventory.repository.js';
import {menuStockStatus} from '../services/menu-stock.js';
import {isControlledMenuIngredient,menuIngredientName} from '../services/menu-ingredients.js';
import {ReceiptError} from '../services/inventory-receipt.validation.js';
/* Define las opciones de categorías que se usan en esta sección. */
const categories={entradas:'Entradas',alimentos:'Platos fuertes',bebidas:'Bebidas',postres:'Postres',extras:'Extras'};
/* Prepara los datos de identificador único que usa esta operación. */
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
/* Valida los datos que corresponden a menú, producto. */
export function validateMenuProduct(body,previous){
 if(!body||!uuid(body.id)||!categories[body.category]||typeof body.name!=='string'||!body.name.trim()||body.name.length>120||!Number.isSafeInteger(body.price)||body.price<0||typeof body.active!=='boolean'||typeof body.description!=='string'||body.description.length>2000||typeof body.recipe!=='string'||body.recipe.length>4000||!Array.isArray(body.ingredients)||body.ingredients.length>60||body.ingredients.some(r=>!uuid(r.supplyId)||!Number.isSafeInteger(r.portions)||r.portions<1||r.portions>100000)||new Set(body.ingredients.map(r=>r.supplyId)).size!==body.ingredients.length||!(body.version===null||Number.isSafeInteger(body.version)&&body.version>0))throw new ReceiptError(400,'Revisa nombre, precio, categoría y porciones del platillo.');
 if(body.price>999900)throw new ReceiptError(400,'El precio máximo es L 9,999.00.');
 if(body.category==='entradas'&&(previous?.category!==body.category||previous?.name!==body.name)&&!/^[\p{L}\p{N} ]{1,50}$/u.test(body.name))throw new ReceiptError(400,'El nombre de la entrada admite hasta 50 caracteres entre letras, números y espacios.');
 if(body.isvRate!==undefined&&body.isvRate!==null&&![15,18].includes(body.isvRate))throw new ReceiptError(400,'Selecciona una opción válida de ISV.');
 return {isvRate:body.isvRate,photo:validateMenuPhoto(body.photo),id:body.id,name:body.name.trim(),category:body.category,price:body.price,active:body.active,description:body.description.trim(),recipe:body.recipe.trim(),ingredients:body.ingredients.map(r=>({supplyId:r.supplyId,portions:r.portions})),version:body.version};
}
/* Abre una transacción para agrupar los cambios y revertirlos juntos si falla uno de los pasos. */
async function transaction(s,write,fn,connection){
 const c=connection??await pool.connect();
 try{
  if(!connection)await c.query(write?'BEGIN':'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const identity=(await c.query('select current_database() db,current_user usuario')).rows[0];
  if (!matchesCapability('menu', identity.db, identity.usuario)
      && (write || identity.db !== 'fastrestaurant_v2_dev' || identity.db !== process.env.DB_NAME
          || identity.usuario !== 'fastrestaurant_v2_app')) throw new ReceiptError(403,'Destino no autorizado.');
  const rows=async(sql,args)=>(await c.query(sql,args)).rows;
  const canManage=await hasSupplyPermission(rows,s,'menu.gestionar')||await hasSupplyPermission(rows,s,'inventario.insumos.editar');
  const orderRead={requiresInventoryRead:false};
  if(!canManage&&(write||!await hasSupplyPermission(rows,s,'pedidos.ver_propios',orderRead)&&!await hasSupplyPermission(rows,s,'pedidos.ver_sucursal',orderRead)))throw new ReceiptError(403,'No tienes permiso para consultar o gestionar el menú.');
  if(write){
   await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['menu:'+s.empresa_id]);
   await c.query("select set_config('app.usuario_id',$1,true),set_config('app.sesion_id',$2,true),set_config('app.motivo','Guardar platillo y receta persistentes',true)",[s.usuario_id,s.id||'']);
  }
  const result=await fn(c);if(!connection)await c.query('COMMIT');return result;
 }catch(e){if(!connection)await c.query('ROLLBACK');throw e}finally{if(!connection)c.release()}
}
/* Prepara los datos de productos que usa esta operación. */
async function products(c,s,includePhotos=true){
 const {rows}=await c.query(`SELECT pm.id,pm.codigo code,pm.nombre name,pm.descripcion description,CASE WHEN $3::boolean THEN pm.fotografia END photo,cat.nombre category,
 jsonb_path_query_first(ps.configuracion_impuestos,'$[*] ? (@.codigo == "ISV" && (@.tasa == 15 || @.tasa == 18))') -> 'tasa' AS "isvRate",
 ps.version::int,round(ps.precio*100)::text price,(pm.activo AND ps.activo AND ps.disponible_manual) active,
 coalesce(r.instrucciones,'') recipe,coalesce((SELECT jsonb_agg(jsonb_build_object('supplyId',ri.insumo_id,'portions',ri.cantidad::int,'name',i.nombre,'code',i.codigo,'supplyCategory',ic.nombre,'inventory',true) ORDER BY ri.creado_en,ri.id)
 FROM recetas_ingredientes ri JOIN insumos i ON (i.empresa_id,i.id)=(ri.empresa_id,ri.insumo_id) JOIN categorias_insumos ic ON (ic.empresa_id,ic.id)=(i.empresa_id,i.categoria_id) WHERE ri.empresa_id=pm.empresa_id AND ri.receta_id=r.id),'[]'::jsonb) ingredients
 FROM productos_sucursales ps JOIN productos_menu pm ON (pm.empresa_id,pm.id)=(ps.empresa_id,ps.producto_id)
 JOIN categorias_menu cat ON (cat.empresa_id,cat.id)=(pm.empresa_id,pm.categoria_id)
 LEFT JOIN recetas r ON (r.empresa_id,r.id)=(ps.empresa_id,ps.receta_id)
 WHERE ps.empresa_id=$1 AND ps.sucursal_id=$2 ORDER BY pm.codigo,pm.id`,[s.empresa_id,s.sucursal_id,includePhotos]);
 return rows.map(r=>({...r,ingredients:r.ingredients.map(i=>({...i,name:menuIngredientName(i.name)})),photo:r.photo?{name:r.photo.name,src:r.photo.src}:null,price:Number(r.price),category:Object.keys(categories).find(key=>categories[key]===r.category)||'alimentos',description:r.description||'',options:[]}));
}
/* Lee los datos que corresponden a menú. */
export const readMenu=(s,c)=>transaction(s,false,async c=>{
 const menu=await products(c,s);
 const active=menu.filter(product=>product.active);
 const {supplies}=active.some(product=>product.ingredients.length)
  ? await inventoryRecipeCatalog(s,c) : {supplies:[]};
 const portions=new Map(supplies.map(supply=>[supply.id,Number(supply.whole_portions)]));
 for(const product of active){
  const status=menuStockStatus(product,portions);
  if(product.category==='bebidas'){
   if(product.ingredients.length)product.outOfStock=status==='out_of_stock';
  }else product.stockStatus=status;
  if(!status&&product.ingredients.length){
   const required=new Map();
   for(const {supplyId,portions} of product.ingredients){
    required.set(supplyId,(required.get(supplyId)??0)+portions);
   }
   const units=Math.min(...Array.from(required,([id,quantity])=>Math.floor(portions.get(id)/quantity)));
   if(Number.isInteger(units)&&units>=0&&units<5)product.lowStockUnits=units;
  }
 }
 return {products:menu};
},c);
/* Guarda los datos que corresponden a menú, producto. */
export const saveMenuProduct=(s,input,c)=>transaction(s,true,async c=>{
 const company=s.empresa_id,branch=s.sucursal_id;
 const old=(await products(c,s)).find(p=>p.id===input?.id);
 const body=validateMenuProduct(input,old);
 if(body.photo===undefined)body.photo=old?.photo??null;
 if(body.isvRate===undefined)body.isvRate=old?.isvRate??null;
 // Reintento exacto tras perder la respuesta: no crea otra receta ni otro producto.
 if(old&&JSON.stringify({...body,version:undefined})===JSON.stringify({...body,...Object.fromEntries(['name','category','price','active','description','recipe','photo','isvRate'].map(k=>[k,old[k]])),ingredients:old.ingredients.map(({supplyId,portions})=>({supplyId,portions})),version:undefined}))return {products:await products(c,s)};
 if(old?old.version!==body.version:body.version!==null)throw new ReceiptError(409,'El platillo cambió en otro dispositivo. Actualiza antes de guardar.');
 if(!old&&(await c.query('select 1 from productos_menu where id=$1',[body.id])).rowCount)throw new ReceiptError(409,'El identificador pertenece a otra configuración.');
 const available=new Map((await inventoryRecipeCatalog(s,c)).supplies.map(p=>[p.id,p]));
 const prior=new Map(old?.ingredients.map(i=>[i.supplyId,i])||[]);
 if(body.ingredients.some(i=>!available.has(i.supplyId)&&!prior.has(i.supplyId)))throw new ReceiptError(409,'Selecciona insumos con porciones disponibles en ubicaciones porcionadas o mixtas.');
 if(body.ingredients.some(({supplyId})=>{
  const supply=available.get(supplyId) ?? prior.get(supplyId);
  return !isControlledMenuIngredient(supply.nombre ?? supply.name,supply.supplyCategory,body.category);
 })) {
  throw new ReceiptError(400,'Usa insumos principales porcionados y registra las bebidas en su propia categoría.');
 }
 let category=(await c.query('select id from categorias_menu where empresa_id=$1 and nombre=$2 and activa',[company,categories[body.category]])).rows[0];
 if(!category)category=(await c.query('insert into categorias_menu(empresa_id,nombre) values($1,$2) returning id',[company,categories[body.category]])).rows[0];
 let code=old?.code;
 if(old)await c.query('update productos_menu set nombre=$3,descripcion=$4,categoria_id=$5,fotografia=$6::jsonb,actualizado_en=clock_timestamp() where empresa_id=$1 and id=$2',[company,body.id,body.name,body.description,category.id,body.photo?JSON.stringify(body.photo):null]);
 else{
  const n=(await c.query("select coalesce(max(substring(codigo from '^MEN-([0-9]+)$')::bigint),0)+1 n from productos_menu where empresa_id=$1",[company])).rows[0].n;
  code='MEN-'+String(n).padStart(3,'0');
  await c.query('insert into productos_menu(id,empresa_id,categoria_id,codigo,nombre,descripcion,fotografia) values($1,$2,$3,$4,$5,$6,$7::jsonb)',[body.id,company,category.id,code,body.name,body.description,body.photo?JSON.stringify(body.photo):null]);
 }
 let recipe=null;
 if(body.ingredients.length||body.recipe){
  const unit=(await c.query("select id from unidades_medida where empresa_id=$1 and codigo='UNIDAD' and activa",[company])).rows[0];
  if(!unit)throw new ReceiptError(409,'No se encontró la unidad de rendimiento del platillo.');
  const version=(await c.query('select coalesce(max(version),0)+1 n from recetas where empresa_id=$1 and producto_id=$2',[company,body.id])).rows[0].n;
  recipe=(await c.query('insert into recetas(empresa_id,producto_id,nombre,version,rendimiento,unidad_rendimiento_id,instrucciones,creado_por) values($1,$2,$3,$4,1,$5,$6,$7) returning id',[company,body.id,'Receta '+code,version,unit.id,body.recipe,s.usuario_id])).rows[0].id;
  for(const ingredient of body.ingredients){
   const unit=(await c.query("select i.unidad_base_id id from insumos i join unidades_medida m on (m.empresa_id,m.id)=(i.empresa_id,i.unidad_base_id) where i.empresa_id=$1 and i.id=$2 and m.codigo='PORCION'",[company,ingredient.supplyId])).rows[0];
   if(!unit)throw new ReceiptError(409,'El insumo debe controlar porciones.');
   await c.query('insert into recetas_ingredientes(empresa_id,receta_id,insumo_id,unidad_id,cantidad,factor_a_base) values($1,$2,$3,$4,$5,1)',[company,recipe,ingredient.supplyId,unit.id,ingredient.portions]);
  }
 }
 const isv=body.isvRate===null?[]:[{codigo:'ISV',tasa:body.isvRate}];
 await c.query(`insert into productos_sucursales(empresa_id,sucursal_id,producto_id,precio,modalidad,receta_id,disponible_manual,configuracion_impuestos,impuesto_incluido)
 values($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$10::boolean)
 on conflict(empresa_id,sucursal_id,producto_id) do update set precio=excluded.precio,modalidad=excluded.modalidad,
 receta_id=excluded.receta_id,disponible_manual=excluded.disponible_manual,
 configuracion_impuestos=case when $9::boolean then coalesce((
   select jsonb_agg(impuesto order by posicion)
   from jsonb_array_elements(productos_sucursales.configuracion_impuestos) with ordinality as impuestos(impuesto,posicion)
   where not impuesto @> '{"codigo":"ISV","tasa":15}' and not impuesto @> '{"codigo":"ISV","tasa":18}'
 ),'[]'::jsonb) || excluded.configuracion_impuestos else productos_sucursales.configuracion_impuestos end,
 impuesto_incluido=CASE WHEN $9::boolean THEN excluded.impuesto_incluido ELSE productos_sucursales.impuesto_incluido END,
 version=productos_sucursales.version+1,actualizado_en=clock_timestamp()`,
 [company,branch,body.id,(body.price/100).toFixed(2),recipe?'directa':'sin_control',recipe,body.active,JSON.stringify(isv),body.isvRate!==old?.isvRate,body.isvRate!==null]);
 return {products:await products(c,s)};
},c);

// Datos mínimos para personalizar un pedido: no envía costos ni saldos exactos al mesero.
/* Lee los datos que corresponden a insumos. */
export const readCustomizationSupplies=(s,c,productId,composition=null,otherSelections=[],includePhotos=true)=>transaction(s,false,async c=>{
 if(productId!==undefined&&!uuid(productId))throw new ReceiptError(400,'Identificador de platillo inválido.');
 const catalog=(await inventoryRecipeCatalog(s,c)).supplies;
 const stocks=new Map(catalog.map(({id,whole_portions})=>[id,Number(whole_portions)]));
 const supplies=catalog.filter(({nombre})=>isControlledMenuIngredient(nombre)).map(({id,nombre})=>({id,name:menuIngredientName(nombre)}));
 const menu=await products(c,s,includePhotos);
 const extras=menu.filter(p=>p.category==='extras'&&p.active&&p.ingredients.length===1&&p.ingredients[0].portions===1).map(p=>{
  const availablePortions=stocks.get(p.ingredients[0].supplyId)??0;
  return {...p,available:availablePortions>=1,availablePortions};
 });
 const product=menu.find(item=>item.id===productId&&item.active);
 if(!product?.ingredients.length)return {supplies,extras,availability:null};
 if(!Array.isArray(otherSelections)||otherSelections.length>99)throw new ReceiptError(400,'Revisa las unidades seleccionadas.');
 const original=new Map(product.ingredients.map(i=>[i.supplyId,i]));
 const allowedExtras=new Map(extras.map(p=>[p.ingredients[0].supplyId,p.ingredients[0].name]));
 function ingredientsFor(selection){
  if(selection===null)return product.ingredients;
  if(Array.isArray(selection)&&!selection.length)throw new ReceiptError(400,'Conserva al menos un ingrediente del platillo.');
  if(!Array.isArray(selection)||selection.length>60||
    selection.some(i=>!i||!uuid(i.supplyId)||!Number.isSafeInteger(i.portions)||i.portions<1||i.portions>100000)||
    new Set(selection.map(i=>i.supplyId)).size!==selection.length)throw new ReceiptError(400,'Revisa los ingredientes seleccionados.');
  return selection.map(({supplyId,portions})=>{
   const base=original.get(supplyId);
   if(portions>(base?.portions??0)&&!allowedExtras.has(supplyId))throw new ReceiptError(409,'Un ingrediente seleccionado ya no está habilitado como extra.');
   return {supplyId,portions,name:base?.name??allowedExtras.get(supplyId)};
  });
 }
 const selected=ingredientsFor(composition);
 const missing=new Map();
 for(const selection of otherSelections)for(const {supplyId,name,portions} of ingredientsFor(selection)){
  const remaining=(stocks.get(supplyId)??0)-portions;
  stocks.set(supplyId,remaining);
  if(remaining<0)missing.set(supplyId,name);
 }
 if(!selected.length)return {supplies,extras,availability:null};
 const ingredients=selected.map(({supplyId,name,portions})=>({
  supplyId,name,capacity:Math.max(0,Math.floor((stocks.get(supplyId)??0)/portions)),
 }));
 const capacity=missing.size?0:Math.min(...ingredients.map(ingredient=>ingredient.capacity));
 const limitingIngredients=missing.size?[...new Set(missing.values())]:ingredients.filter(ingredient=>ingredient.capacity===capacity).map(ingredient=>ingredient.name);
 return {supplies,extras,availability:{capacity,limitingIngredients,
  ingredientLimits:ingredients.map(({supplyId,capacity})=>({supplyId,capacity})),
  insufficientSupplyIds:[...missing.keys()]}};
},c);
