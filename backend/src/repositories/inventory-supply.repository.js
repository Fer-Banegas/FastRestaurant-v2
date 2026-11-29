/* Este archivo reúne las operaciones sobre las fichas de insumos. */
import { assertAvailableSupplyName } from './inventory-supply-name.repository.js';
import {isBottledDrinkCategory,validDrinkVolume} from '../services/soft-drink-volumes.js';
import {supplyUnitDefinitions} from '../services/inventory-supply-units.js';
import {pool} from '../config/database.js';
import {saveSupplyMinimum,validateSupplyMinimum} from './inventory-supply-stock.repository.js';
import {ReceiptError} from '../services/inventory-receipt.validation.js';

export const portionedFoodsCategory='Alimentos Porcionados';

/* Registra los datos que corresponden a categoría. */
export async function registerPortionedFoodsCategory(session){
 if(process.env.DB_NAME!=='fastrestaurant_v2_test')throw new ReceiptError(403,'El alta de categorías está habilitada únicamente en test.');
 const {empresa_id:company,usuario_id:actor}=session;
 const client=await pool.connect();
 const rows=async(sql,params)=>(await client.query(sql,params)).rows;
 try{
  /* Inicia una transacción para que los cambios de esta operación se guarden juntos. */
  await client.query('BEGIN');
  const [identity]=await rows('SELECT current_database() AS db,current_user AS usuario');
  if(identity.db!=='fastrestaurant_v2_test'||identity.usuario!=='fastrestaurant_v2_app')throw new ReceiptError(403,'Destino no autorizado.');
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['inventario-recepcion:'+company]);
  if(!await hasSupplyPermission(rows,session,'inventario.recibir'))throw new ReceiptError(403,'No tienes permiso para registrar categorías.');
  const matches=await rows('SELECT id,nombre,activa FROM categorias_insumos WHERE empresa_id=$1 AND lower(nombre)=lower($2)',[company,portionedFoodsCategory]);
  if(matches.length>1||matches[0]?.activa===false)throw new ReceiptError(409,'Categoría ambigua o inactiva.');
  let category=matches[0];
  if(!category){
   await client.query("SELECT set_config('app.usuario_id',$1,true),set_config('app.motivo',$2,true),set_config('app.sesion_id',$3,true)",[actor,'Alta de categoría de alimentos porcionados',session.id||'']);
   [category]=await rows('INSERT INTO categorias_insumos(empresa_id,nombre) VALUES($1,$2) RETURNING id,nombre,activa',[company,portionedFoodsCategory]);
  }
  /* Confirma la transacción después de completar las comprobaciones y escrituras. */
  await client.query('COMMIT');
  return category;
 }catch(error){
  /* Revierte los cambios pendientes cuando la operación falla. */
  await client.query('ROLLBACK');
  throw error;
 }finally{
  client.release();
 }
}

/* Comprueba los datos que corresponden a insumo, permiso. */
export async function hasSupplyPermission(rows,session,permission,{requiresInventoryRead=true}={}){
 const {empresa_id:company,sucursal_id:branch,usuario_id:actor}=session;
 const [access]=await rows(`SELECT 1 FROM usuarios_sucursales_roles a
   JOIN usuarios u ON (u.empresa_id,u.id)=(a.empresa_id,a.usuario_id) AND u.activo
   JOIN roles r ON (r.empresa_id,r.id)=(a.empresa_id,a.rol_id) AND r.activo
   JOIN sucursales s ON (s.empresa_id,s.id)=(a.empresa_id,a.sucursal_id) AND s.activa
   JOIN empresas e ON e.id=a.empresa_id AND e.activa
   JOIN roles_permisos rp ON (rp.empresa_id,rp.rol_id)=(a.empresa_id,a.rol_id)
   JOIN permisos p ON (p.empresa_id,p.id)=(rp.empresa_id,rp.permiso_id)
   WHERE a.empresa_id=$1 AND a.sucursal_id=$2 AND a.usuario_id=$3 AND a.activo
   AND p.codigo=ANY($4::text[]) GROUP BY a.empresa_id HAVING count(DISTINCT p.codigo)=$5`,
   [company,branch,actor,requiresInventoryRead?['inventario.ver',permission]:[permission],requiresInventoryRead?2:1]);
 return Boolean(access);
}

/* Crea los datos que corresponden a insumo. */
export async function createSupply(session,input,connection){
 if(process.env.DB_NAME!=='fastrestaurant_v2_test')throw new ReceiptError(403,'El alta de insumos está habilitada únicamente en test.');
 const minimum=validateSupplyMinimum(input.minimum);
 if(minimum===null)throw new ReceiptError(400,'Introduce el stock mínimo del insumo.');
 const softDrink=isBottledDrinkCategory(input.category);
 const stockMode=softDrink?'porcionado':input.stockMode??'bruto';
 if(input.category===portionedFoodsCategory&&stockMode!=='porcionado')throw new ReceiptError(400,'Alimentos Porcionados requiere la modalidad Porcionado.');
 if(softDrink&&(input.unit!=='ML'||!validDrinkVolume(input.category,input.softDrinkVolume)))throw new ReceiptError(400,'Selecciona un volumen válido por envase.');
 const beveragePack=input.category==='Bebidas'&&['CAJA','CARTON'].includes(input.unit);
 const portioned=stockMode==='porcionado'&&!beveragePack&&!softDrink;
 const content=softDrink?input.softDrinkVolume:beveragePack?input.packSize:portioned?input.portionSize:'1';
 if(beveragePack&&(typeof content!=='string'||!/^\d{1,6}$/.test(content)||!/[1-9]/.test(content)))throw new ReceiptError(400,'Indica cuántas unidades contiene cada caja o cartón.');
 if((beveragePack||softDrink)&&minimum!==null&&!/^\d+(?:\.0+)?$/.test(minimum))throw new ReceiptError(400,'El mínimo debe ser un número entero de unidades individuales.');
 if(portioned&&(typeof content!=='string'||!/^\d{1,9}(?:\.\d{1,6})?$/.test(content)||!/[1-9]/.test(content)))throw new ReceiptError(400,'Indica el peso o volumen de cada porción.');
 if(portioned&&minimum!==null&&!/^\d+(?:\.0+)?$/.test(minimum))throw new ReceiptError(400,'El mínimo debe ser un número entero de porciones.');
 if(!['bruto','porcionado','mixto'].includes(stockMode))throw new ReceiptError(400,'Selecciona una modalidad válida.');
 const unitDefinition=supplyUnitDefinitions[input.unit];
 if(!(unitDefinition?.modes.includes(stockMode)||beveragePack||softDrink)||unitDefinition.dimension!==input.dimension)throw new ReceiptError(400,'La unidad no corresponde a la modalidad seleccionada.');
 const {empresa_id:company,usuario_id:actor}=session;
 const client=connection??await pool.connect();
 const rows=async(sql,params)=>(await client.query(sql,params)).rows;
 try{
  if(!connection)await client.query('BEGIN');
  const [identity]=await rows('SELECT current_database() AS db,current_user AS usuario');
  if(identity.db!=='fastrestaurant_v2_test'||identity.usuario!=='fastrestaurant_v2_app')throw new ReceiptError(403,'Destino no autorizado.');
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['inventario-recepcion:'+company]);
  const access=await hasSupplyPermission(rows,session,'inventario.recibir');
  if(!access)throw new ReceiptError(403,'No tienes permiso para registrar insumos.');
  const [existing]=await rows('SELECT id,codigo,creado_en FROM insumos WHERE empresa_id=$1 AND id=$2',[company,input.operation]);
  if(existing){if(!connection)await client.query('COMMIT');return existing}
  await assertAvailableSupplyName(client,company,input.name,null,stockMode);
  await client.query("SELECT set_config('app.usuario_id',$1,true),set_config('app.motivo',$2,true),set_config('app.clave_operacion',$3,true),set_config('app.sesion_id',$4,true)",[actor,'Alta de ficha desde catálogo',input.operation,session.id||'']);
  const categories=input.categoryId?await rows('SELECT id,activa FROM categorias_insumos WHERE empresa_id=$1 AND id=$2',[company,input.categoryId]):await rows('SELECT id,activa FROM categorias_insumos WHERE empresa_id=$1 AND lower(nombre)=lower($2)',[company,input.category]);
  if(categories.length>1||categories[0]?.activa===false)throw new ReceiptError(409,'Categoría ambigua o inactiva.');
  const [category]=categories.length?categories:await rows('INSERT INTO categorias_insumos(empresa_id,nombre) VALUES($1,$2) RETURNING id',[company,input.category]);
  const [unit]=await rows(`INSERT INTO unidades_medida(empresa_id,codigo,nombre,dimension) VALUES($1,$2,$2,$3)
   ON CONFLICT (empresa_id,codigo) DO NOTHING RETURNING id,activa,dimension`,[company,input.unit,input.dimension]);
  const currentUnit=unit??(await rows('SELECT id,activa,dimension FROM unidades_medida WHERE empresa_id=$1 AND codigo=$2',[company,input.unit]))[0];
  if(!currentUnit?.activa||currentUnit.dimension!==input.dimension)throw new ReceiptError(409,'Unidad incompatible o inactiva.');
  let baseUnit=currentUnit;
  if(portioned||beveragePack||softDrink){
   if(input.dimension==='conteo'&&!/^\d+(?:\.0+)?$/.test(content))throw new ReceiptError(400,'El contenido en unidades debe ser entero.');
   const baseCode=beveragePack||softDrink?'UNIDAD':'PORCION';
   const [inserted]=await rows("INSERT INTO unidades_medida(empresa_id,codigo,nombre,dimension) VALUES($1,$2,$3,'conteo') ON CONFLICT (empresa_id,codigo) DO NOTHING RETURNING id,activa,dimension",[company,baseCode,beveragePack||softDrink?'Unidad':'Porción']);
   baseUnit=inserted??(await rows("SELECT id,activa,dimension FROM unidades_medida WHERE empresa_id=$1 AND codigo=$2",[company,baseCode]))[0];
   if(!baseUnit?.activa||baseUnit.dimension!=='conteo')throw new ReceiptError(409,'La unidad de porción no está disponible.');
  }
  const [{sequence}]=await rows(`SELECT coalesce(max(substring(codigo from '[0-9]+$')::numeric),0)+1 AS sequence
   FROM insumos WHERE empresa_id=$1 AND codigo ~ $2`,[company,'^'+input.prefix+'[0-9]+$']);
  const code=input.prefix+String(sequence).padStart(3,'0');
  const [product]=await rows(`INSERT INTO insumos(id,empresa_id,categoria_id,unidad_base_id,codigo,nombre,tipo,descripcion,perecedero,presentacion_tipo,contenido_presentacion,unidad_contenido_id,modalidad_stock,tipos_conservacion)
   VALUES($1,$2,$3,$4,$5,$6,'materia_prima',$7,$8,$9,$10,$11,$12,$13) RETURNING id,codigo,creado_en`,
   [input.operation,company,category.id,baseUnit.id,code,input.name,input.description,input.perishable,softDrink?'unidad':beveragePack?'caja':portioned?'porcion':input.dimension==='conteo'?'unidad':'granel',content,beveragePack?baseUnit.id:currentUnit.id,stockMode,input.conservationTypes??null]);
  if(input.provider){
   const suppliers=await rows('SELECT id,activo FROM proveedores WHERE empresa_id=$1 AND lower(nombre)=lower($2)',[company,input.provider]);
   if(suppliers.length>1||suppliers[0]?.activo===false)throw new ReceiptError(409,'Proveedor ambiguo o inactivo.');
   const [supplier]=suppliers.length?suppliers:await rows('INSERT INTO proveedores(empresa_id,nombre) VALUES($1,$2) RETURNING id',[company,input.provider]);
   await client.query('INSERT INTO insumos_proveedores(empresa_id,insumo_id,proveedor_id) VALUES($1,$2,$3)',[company,product.id,supplier.id]);
  }
  await client.query('update insumos set indicaciones_conservacion=$3 where empresa_id=$1 and id=$2',[company,product.id,input.conservationText||'']);
  await saveSupplyMinimum(client,session,product.id,minimum);
  if(!connection)await client.query('COMMIT');
  return product;
 }catch(error){
  if(!connection)await client.query('ROLLBACK');
  throw error;
 }finally{
  if(!connection)client.release();
 }
}

/* Edita los datos que corresponden a insumo. */
export async function editSupply(session,{id,name,description,version,minimum:minimumInput,stockVersion,stockMode,provider,category,perishable,softDrinkVolume,conservationTypes,conservationText},connection){
 if(stockMode!==undefined&&!['bruto','porcionado','mixto'].includes(stockMode))throw new ReceiptError(400,'Selecciona una modalidad válida.');
 const minimum=validateSupplyMinimum(minimumInput);
 if(minimum!==null&&(typeof stockVersion!=='string'||!/^[a-f0-9]{32}$/.test(stockVersion)))throw new ReceiptError(400,'Vuelve a consultar los mínimos del insumo.');
 if(process.env.DB_NAME!=='fastrestaurant_v2_test')throw new ReceiptError(403,'La edición de insumos está habilitada únicamente en test.');
 const {empresa_id:company,usuario_id:actor}=session;
 const client=connection??await pool.connect();
 const rows=async(sql,params)=>(await client.query(sql,params)).rows;
 try{
  if(!connection)await client.query('BEGIN');
  const [identity]=await rows('SELECT current_database() AS db,current_user AS usuario');
  if(identity.db!=='fastrestaurant_v2_test'||identity.usuario!=='fastrestaurant_v2_app')throw new ReceiptError(403,'Destino no autorizado.');
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['inventario-recepcion:'+company]);
  if(!await hasSupplyPermission(rows,session,'inventario.insumos.editar'))throw new ReceiptError(403,'No tienes permiso para editar insumos.');
  const [current]=await rows(`SELECT nombre,descripcion,categoria_id,perecedero,modalidad_stock,tipos_conservacion,presentacion_tipo,contenido_presentacion::text,unidad_contenido_id,(SELECT p.nombre FROM insumos_proveedores ip JOIN proveedores p ON (p.empresa_id,p.id)=(ip.empresa_id,ip.proveedor_id) AND p.activo WHERE ip.empresa_id=insumos.empresa_id AND ip.insumo_id=insumos.id ORDER BY p.nombre LIMIT 1) AS proveedor,(SELECT nombre FROM categorias_insumos WHERE id=insumos.categoria_id AND empresa_id=insumos.empresa_id) AS categoria,(SELECT codigo FROM unidades_medida WHERE id=insumos.unidad_base_id AND empresa_id=insumos.empresa_id) AS unidad_base,actualizado_en::text AS version
   FROM insumos WHERE empresa_id=$1 AND id=$2 AND activo FOR UPDATE`,[company,id]);
  if(!current)throw new ReceiptError(404,'El insumo ya no está disponible.');
  if(current.version!==version)throw new ReceiptError(409,'La ficha cambió. Cierra el formulario y vuelve a abrirla.');
  await assertAvailableSupplyName(client,company,name,id,stockMode??current.modalidad_stock);
  const effectiveCategory=category??current.categoria;
  if(effectiveCategory.toLowerCase()===portionedFoodsCategory.toLowerCase()&&
     ((stockMode??current.modalidad_stock)!=='porcionado'||current.unidad_base!=='PORCION')){
   throw new ReceiptError(400,'Alimentos Porcionados requiere una ficha que controle existencias por porción.');
  }
  const bottledDrink=isBottledDrinkCategory(effectiveCategory);
  if(bottledDrink)stockMode='porcionado';
  const packagedBeverage=current.unidad_base==='UNIDAD'&&current.presentacion_tipo==='caja';
  const legacyPortioned=(stockMode??current.modalidad_stock)==='porcionado'&&
   current.unidad_base!=='PORCION'&&!packagedBeverage&&!bottledDrink;
  if(minimum===null&&!legacyPortioned)throw new ReceiptError(400,'Introduce el stock mínimo del insumo.');
  if(minimum!==null&&['PORCION','UNIDAD'].includes(current.unidad_base)&&!/^\d+(?:\.0+)?$/.test(minimum))throw new ReceiptError(400,'El mínimo debe ser un número entero de porciones.');
  if(minimum!==null&&(stockMode??current.modalidad_stock)==='porcionado'&&!['PORCION','UNIDAD'].includes(current.unidad_base))throw new ReceiptError(409,'La ficha anterior controla peso. Registra una ficha de porciones sin reinterpretar sus saldos.');
  let volumeChanged=false;
  if(bottledDrink){
   if(current.unidad_base!=='UNIDAD'||current.presentacion_tipo!=='unidad')throw new ReceiptError(409,'Esta ficha controla otra unidad. Usa una ficha por envase; el historial requiere una corrección autorizada.');
   if(softDrinkVolume!==undefined){
    if(!validDrinkVolume(effectiveCategory,softDrinkVolume))throw new ReceiptError(400,'Selecciona un volumen válido por envase.');
    volumeChanged=Number(softDrinkVolume)!==Number(current.contenido_presentacion);
    if(volumeChanged){
     const [history]=await rows('SELECT 1 FROM lotes_insumos WHERE empresa_id=$1 AND insumo_id=$2 LIMIT 1',[company,id]);
     if(history)throw new ReceiptError(409,'El envase ya tiene historial de inventario. Crea una ficha para el nuevo volumen.');
     const [contentUnit]=await rows("SELECT codigo FROM unidades_medida WHERE empresa_id=$1 AND id=$2",[company,current.unidad_contenido_id]);
     if(contentUnit?.codigo!=='ML')throw new ReceiptError(409,'La unidad de contenido anterior requiere revisión.');
    }
   }
  }
  let result={changed:false};
  await client.query("SELECT set_config('app.usuario_id',$1,true),set_config('app.motivo',$2,true),set_config('app.sesion_id',$3,true)",[actor,'Edición de ficha y mínimos desde catálogo',session.id||'']);
  let categoryId=current.categoria_id;
  if(category!==undefined){
   const [selectedCategory]=await rows('SELECT id,activa FROM categorias_insumos WHERE empresa_id=$1 AND nombre=$2',[company,category]);
   if(selectedCategory&&!selectedCategory.activa)throw new ReceiptError(400,'La categoría está inactiva.');
   categoryId=selectedCategory?.id??(await rows('INSERT INTO categorias_insumos(empresa_id,nombre) VALUES($1,$2) RETURNING id',[company,category]))[0].id;
  }
  let providerChanged=false;
  // El catálogo muestra una referencia, aunque el insumo tenga varios proveedores.
  // Guardar otro campo no debe reemplazar ni borrar esas relaciones históricas.
  if(provider!==undefined&&provider.trim()!==(current.proveedor??'')){
   const selected=provider.trim()?await rows('SELECT id FROM proveedores WHERE empresa_id=$1 AND activo AND lower(nombre)=lower($2)',[company,provider.trim()]):[];
   if(provider.trim()&&selected.length!==1)throw new ReceiptError(400,'Selecciona un proveedor activo del listado.');
   const existing=await rows('SELECT proveedor_id FROM insumos_proveedores WHERE empresa_id=$1 AND insumo_id=$2 ORDER BY proveedor_id',[company,id]);
   providerChanged=existing.length!==selected.length||existing[0]?.proveedor_id!==selected[0]?.id;
   if(providerChanged){
    await client.query('DELETE FROM insumos_proveedores WHERE empresa_id=$1 AND insumo_id=$2',[company,id]);
    if(selected.length)await client.query('INSERT INTO insumos_proveedores(empresa_id,insumo_id,proveedor_id) VALUES($1,$2,$3)',[company,id,selected[0].id]);
   }
  }
  if(conservationText!==undefined)await client.query('update insumos set indicaciones_conservacion=$3 where empresa_id=$1 and id=$2',[company,id,conservationText]);
  const minimumChanged=await saveSupplyMinimum(client,session,id,minimum,stockVersion);
  const conservationChanged=conservationTypes!==undefined && JSON.stringify(conservationTypes)!==JSON.stringify(current.tipos_conservacion);
  if(conservationChanged||volumeChanged||categoryId!==current.categoria_id||(perishable!==undefined&&perishable!==current.perecedero)||providerChanged||current.nombre!==name||current.descripcion!==description||minimumChanged||(stockMode!==undefined&&stockMode!==current.modalidad_stock)){
   const [updated]=await rows(`UPDATE insumos SET nombre=$3,descripcion=$4,modalidad_stock=coalesce($5,modalidad_stock),categoria_id=$6,perecedero=coalesce($7,perecedero),contenido_presentacion=coalesce($8,contenido_presentacion),tipos_conservacion=coalesce($9,tipos_conservacion)
    WHERE empresa_id=$1 AND id=$2 RETURNING actualizado_en`,[company,id,name,description,stockMode??null,categoryId,perishable??null,volumeChanged?softDrinkVolume:null,conservationTypes??null]);
   result={changed:true,...updated};
  }
  if(!connection)await client.query('COMMIT');
  return result;
 }catch(error){
  if(!connection)await client.query('ROLLBACK');
  throw error;
 }finally{
  if(!connection)client.release();
 }
}
