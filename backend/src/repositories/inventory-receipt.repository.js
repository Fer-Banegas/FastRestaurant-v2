import { hasCapability, matchesCapability } from '../config/database-profile.js';
/* Este archivo reúne la recepción de insumos, su validación y la actualización de existencias. */
import { compatibleConservation, conservationEnforced, conservationError } from '../services/inventory-conservation.js';
import { assertAvailableSupplyName } from './inventory-supply-name.repository.js';
import {createHash} from 'node:crypto';
import {pool} from '../config/database.js';
import {ReceiptError,validateReceiptDateWindow,validateReceiptStorageMode} from '../services/inventory-receipt.validation.js';
/* Guarda la recepción, crea los movimientos de entrada y actualiza existencias antes de confirmar. */
export async function receiveInventory(session,input,connection){
 if(input.rows.some(row=>row.minimo!==undefined&&row.minimo!==''))throw new ReceiptError(400,'El stock mínimo se administra exclusivamente desde Insumos.');
 if(!hasCapability('inventory'))throw new ReceiptError(403,'El registro de inventario está habilitado para este entorno.');
 const c=connection??await pool.connect(),hash=createHash('sha256').update(JSON.stringify({...input,draftVersion:undefined})).digest('hex');
 const empresa=session.empresa_id,sucursal=session.sucursal_id,actor=session.usuario_id;
 const insert=async(table,row)=>{const keys=Object.keys(row);return(await c.query(`INSERT INTO ${table}(${keys.join(',')}) VALUES(${keys.map((_,i)=>'$'+(i+1)).join(',')}) RETURNING *`,Object.values(row))).rows[0]};
 try{
  if(!connection)await c.query('BEGIN');
  const identity=(await c.query('SELECT current_database() AS db,current_user AS usuario')).rows[0];if(!matchesCapability('inventory', identity.db, identity.usuario))throw new ReceiptError(403,'Destino no autorizado');
  // Coordina la recepción con las operaciones de inventario que toman la misma llave transaccional.
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['inventario-recepcion:'+empresa]);
  const permission=await c.query(`SELECT 1 FROM usuarios_sucursales_roles a JOIN usuarios u ON u.id=a.usuario_id AND u.empresa_id=a.empresa_id AND u.activo JOIN roles r ON r.id=a.rol_id AND r.empresa_id=a.empresa_id AND r.activo JOIN roles_permisos rp ON rp.rol_id=r.id AND rp.empresa_id=a.empresa_id JOIN permisos p ON p.id=rp.permiso_id AND p.empresa_id=a.empresa_id WHERE a.empresa_id=$1 AND a.sucursal_id=$2 AND a.usuario_id=$3 AND a.activo AND p.codigo='inventario.recibir'`,[empresa,sucursal,actor]);
  if(!permission.rowCount)throw new ReceiptError(403,'No tienes permiso para registrar recepciones.');
  const existing=(await c.query('SELECT id,codigo,hash_solicitud,sucursal_id,recibido_en,recibido_por FROM recepciones WHERE empresa_id=$1 AND clave_operacion=$2',[empresa,input.operation])).rows[0];
  const responsibleName=async id=>(await c.query('SELECT nombre_completo FROM usuarios WHERE empresa_id=$1 AND id=$2',[empresa,id])).rows[0]?.nombre_completo;
  if(existing){if(existing.sucursal_id!==sucursal||existing.hash_solicitud!==hash)throw new ReceiptError(409,'La clave de operación ya se utilizó con otros datos.');const responsable=await responsibleName(existing.recibido_por);if(!connection)await c.query('COMMIT');return {id:existing.id,codigo:existing.codigo,repetida:true,responsable,recibido_en:existing.recibido_en};}
  let sharedDraft=null;
  if(input.draftVersion){
   const location=input.rows[0].ubicacion;
   if(input.rows.some(r=>r.ubicacion!==location))throw new ReceiptError(400,'El borrador debe corresponder a una sola ubicación.');
   sharedDraft=(await c.query('SELECT * FROM borradores_recepcion WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3 AND ubicacion_id=$4 AND contenido IS NOT NULL AND vence_en>clock_timestamp() FOR UPDATE',[empresa,sucursal,actor,location])).rows[0];
   if(!sharedDraft||sharedDraft.revision!==input.draftVersion||sharedDraft.operacion!==input.operation)throw new ReceiptError(409,'La carga cambió o ya fue confirmada desde otro dispositivo. Vuelve a abrir el borrador.');
  }
  const branch=(await c.query('SELECT zona_horaria FROM sucursales WHERE empresa_id=$1 AND id=$2 AND activa',[empresa,sucursal])).rows[0];if(!branch)throw new ReceiptError(403,'Sucursal no disponible.');
  const today=(await c.query('SELECT (clock_timestamp() AT TIME ZONE $1)::date::text AS fecha',[branch.zona_horaria])).rows[0].fecha;validateReceiptDateWindow(input.header.fecha,today);
  await c.query("SELECT set_config('app.usuario_id',$1,true),set_config('app.motivo',$2,true),set_config('app.clave_operacion',$3,true),set_config('app.sesion_id',$4,true)",[actor,'Ingreso de inventario confirmado por formulario',input.operation,session.id||'']);
  const responsable=await responsibleName(actor);
  const [year,month,day]=input.header.fecha.split('-');
  const prefix=`ENT-${day}${month}${year}-`;
  const previousPrefix=`ENT-${day}-${month}-${year}-`;
  // El bloqueo de recepción se mantiene hasta confirmar la entrada y su número.
  const {rows:[folio]}=await c.query(`
   SELECT greatest(
    count(*),
    coalesce(max(substring(codigo FROM $4)::bigint),0)
   )+1 AS numero
   FROM recepciones
   WHERE empresa_id=$1 AND sucursal_id=$2 AND fecha_recepcion=$3
  `,
  [empresa,sucursal,input.header.fecha,`^(?:${prefix}|${previousPrefix})([0-9]{1,12})-`]);
  const initials=Array.from((responsable?.trim().split(/\s+/u)[0]??'').normalize('NFD')
   .replace(/\p{M}|[^\p{L}]/gu,'').toUpperCase()).slice(0,3).join('')||'USR';
  const codigo=`${prefix}${folio.numero}-${initials}`;
  const receipt=await insert('recepciones',{empresa_id:empresa,sucursal_id:sucursal,codigo,recibido_por:actor,recibido_en:new Date(),fecha_recepcion:input.header.fecha,...(input.header.hora ? {hora_recepcion:input.header.hora} : {}),factura_adjunto:input.header.adjunto?JSON.stringify(input.header.adjunto):null,documento_proveedor:input.header.documento||null,observaciones:input.header.observaciones,clave_operacion:input.operation,hash_solicitud:hash});
  async function unit(code,name,dimension){let u=(await c.query('SELECT id,dimension,activa FROM unidades_medida WHERE empresa_id=$1 AND codigo=$2',[empresa,code])).rows[0];if(u){if(u.dimension!==dimension||!u.activa)throw new ReceiptError(409,'Unidad existente incompatible o inactiva.');return u.id}return(await insert('unidades_medida',{empresa_id:empresa,codigo:code,nombre:name,dimension})).id}
  const pending=[];
  const lotPrefix=`LOTE-${day}${month}${year}-`;
  const declaredLots=new Set(input.rows.map(row=>row.lote));
  let lotNumber=0n;
  if(declaredLots.has('')){
   const {rows:[counter]}=await c.query(`
    SELECT coalesce(max(substring(codigo FROM $2)::bigint),0)::text AS ultimo
    FROM lotes_insumos WHERE empresa_id=$1 AND starts_with(codigo,$3)
   `,[empresa,`^${lotPrefix}([0-9]{1,12})$`,lotPrefix]);
   lotNumber=BigInt(counter.ultimo);
  }
  for(const source of input.rows){
   const r={...source};let selected=null;
   if(r.productId){
    selected=(await c.query(`SELECT i.*,c.nombre AS categoria,u.codigo AS unidad_base,u.dimension AS unidad_dimension,uc.codigo AS unidad_contenido,uc.dimension AS contenido_dimension,i.contenido_presentacion::text AS contenido FROM insumos i JOIN categorias_insumos c ON c.id=i.categoria_id AND c.empresa_id=i.empresa_id JOIN unidades_medida u ON u.id=i.unidad_base_id AND u.empresa_id=i.empresa_id LEFT JOIN unidades_medida uc ON uc.id=i.unidad_contenido_id AND uc.empresa_id=i.empresa_id WHERE i.id=$1 AND i.empresa_id=$2 AND i.activo AND c.activa AND u.activa FOR UPDATE OF i`,[r.productId,empresa])).rows[0];
    if(!selected)throw new ReceiptError(400,'El producto seleccionado no está disponible en tu empresa.');
    const legacy=selected.unidad_base==='PORCION'?'porcion':selected.unidad_base==='UNIDAD'?'unidad':'granel';
    const physical={KG:'kg',G:'g',MG:'mg',CAJA:'caja',CARTON:'carton',OZ:'oz',LB:'lb',L:'L',ML:'ml',UNIDAD:'unidad',PORCION:'unidad'};
    if(!selected.presentacion_tipo&&!physical[selected.unidad_base])throw new ReceiptError(409,'La unidad histórica necesita revisión antes de reabastecer.');
    Object.assign(r,{codigo:selected.codigo,nombre:selected.nombre,categoria:selected.categoria,tipo:selected.tipo,perecedero:selected.perecedero,presentacion:selected.presentacion_tipo||legacy,contenido:selected.contenido||'1',unidad:selected.unidad_contenido?({L:'L',ML:'ml'}[selected.unidad_contenido]||selected.unidad_contenido.toLowerCase()):physical[selected.unidad_base],minimo:''});
    if(['caja','bote','saco','arroba','unidad','porcion'].includes(r.presentacion)&&Number(r.cantidad)%1!==0)throw new ReceiptError(400,'Registra cantidades enteras para la presentación seleccionada.');
   }
   if(!selected&&['refrescos','bebidas alcohólicas'].includes(r.categoria.trim().toLowerCase()))throw new ReceiptError(400,'Registra la presentación por envase desde Insumos y selecciónala para recibir.');
   const loc=await c.query('SELECT id,nombre,modalidad_stock,tipo_conservacion FROM ubicaciones_inventario WHERE empresa_id=$1 AND sucursal_id=$2 AND id=$3 AND activa AND es_hoja',[empresa,sucursal,r.ubicacion]);if(!loc.rowCount)throw new ReceiptError(400,'Ubicación ajena, inactiva o no disponible.');
   if(!selected&&['L','ml'].includes(r.unidad)&&r.categoria.trim().toLocaleLowerCase()!=='bebidas')throw new ReceiptError(400,'Litros y mililitros solo se permiten para Bebidas.');
   const dim=selected?.contenido_dimension||selected?.unidad_dimension||(['L','ml'].includes(r.unidad)?'volumen':r.unidad==='unidad'?'conteo':'masa'),contentUnit=await unit(r.unidad.toUpperCase(),r.unidad,dim);
   const newBeveragePack=!selected&&r.categoria.trim().toLocaleLowerCase()==='bebidas'&&r.presentacion==='caja';
   if(newBeveragePack&&r.unidad!=='unidad')throw new ReceiptError(400,'Para bebidas en cajas indica el contenido en unidades individuales.');
   const packCode={caja:'CAJA',bote:'BOTE',saco:'SACO',arroba:'ARROBA',porcion:'PORCION',unidad:'UNIDAD'}[r.presentacion];
   const baseUnit=selected?selected.unidad_base_id:newBeveragePack?contentUnit:packCode?await unit(packCode,r.presentacion,'conteo'):contentUnit;
   let category=(await c.query('SELECT id,activa FROM categorias_insumos WHERE empresa_id=$1 AND lower(nombre)=lower($2)',[empresa,r.categoria])).rows;
   if(category.length>1||category[0]?.activa===false)throw new ReceiptError(409,'Categoría ambigua o inactiva.');category=category[0]??await insert('categorias_insumos',{empresa_id:empresa,nombre:r.categoria});
   let product=(await c.query('SELECT *,contenido_presentacion::text AS contenido FROM insumos WHERE empresa_id=$1 AND codigo=$2 FOR UPDATE',[empresa,r.codigo])).rows[0];
   if(product&&!selected){if(!product.activo||product.nombre!==r.nombre||product.categoria_id!==category.id||product.unidad_base_id!==baseUnit||product.tipo!==r.tipo||product.perecedero!==r.perecedero||product.presentacion_tipo!==r.presentacion||product.unidad_contenido_id!==contentUnit||Number(product.contenido)!==Number(r.contenido))throw new ReceiptError(409,'El código '+r.codigo+' ya existe con otra ficha o presentación. Usa sus datos exactos o un código nuevo.');}
   else if(!product){
    if(conservationEnforced())throw new ReceiptError(400,'Registra el insumo y sus tipos de conservación desde Insumos.');
    await assertAvailableSupplyName(c,empresa,r.nombre,null,r.presentacion==='porcion'?'porcionado':'bruto');
    product=await insert('insumos',{empresa_id:empresa,codigo:r.codigo,nombre:r.nombre,categoria_id:category.id,unidad_base_id:baseUnit,tipo:r.tipo,perecedero:r.perecedero,modalidad_stock:r.presentacion==='porcion'?'porcionado':'bruto',presentacion_tipo:r.presentacion,contenido_presentacion:r.contenido,unidad_contenido_id:contentUnit});
   }
   if((selected&&!product.tipos_conservacion?.includes(loc.rows[0].tipo_conservacion))||!compatibleConservation(loc.rows[0].tipo_conservacion,product.tipos_conservacion)) {
    throw new ReceiptError(409,conservationError(product,loc.rows[0]));
   }
   validateReceiptStorageMode(loc.rows[0].modalidad_stock,product.modalidad_stock||(r.presentacion==='porcion'?'porcionado':'bruto'));
   let suppliers=(await c.query('SELECT id,activo FROM proveedores WHERE empresa_id=$1 AND lower(nombre)=lower($2)',[empresa,r.proveedor])).rows;if(suppliers.length>1||suppliers[0]?.activo===false)throw new ReceiptError(409,'Proveedor ambiguo o inactivo.');const supplier=suppliers[0]??await insert('proveedores',{empresa_id:empresa,nombre:r.proveedor});
   await c.query('INSERT INTO insumos_proveedores(empresa_id,insumo_id,proveedor_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[empresa,product.id,supplier.id]);
   const baseCode=selected?.unidad_base||(newBeveragePack?'UNIDAD':packCode)||r.unidad.toUpperCase();
   const beveragePack=newBeveragePack||selected?.unidad_base==='UNIDAD'&&selected.presentacion_tipo==='caja'&&selected.unidad_contenido==='UNIDAD';
   const packageQuantity=beveragePack?r.cantidad:null;
   let baseCost=r.costo;
   if(beveragePack){
    const converted=(await c.query('SELECT ($1::numeric*$2::numeric)::text cantidad,round($3::numeric/$2::numeric,6)::text costo,($1::numeric*$2::numeric<=99999999999999) AS valida',[r.cantidad,r.contenido,r.costo])).rows[0];
    if(!converted.valida)throw new ReceiptError(400,'La cantidad de unidades supera el límite permitido.');
    r.cantidad=converted.cantidad;baseCost=converted.costo;
   }
   if(r.costoUnidad==='lb'){
    if(r.presentacion!=='granel'||!['KG','G','OZ','LB'].includes(baseCode))throw new ReceiptError(400,'El precio por libra solo corresponde a productos a granel de masa.');
    const ratio={KG:['100000000','45359237'],G:['100000','45359237'],OZ:['1','16'],LB:['1','1']}[baseCode];
    baseCost=(await c.query('SELECT round($1::numeric*$2::numeric/$3::numeric,6)::text AS costo',[r.costo,...ratio])).rows[0].costo;
   }
   if(!r.lote){
    do { r.lote=`${lotPrefix}${++lotNumber}`; } while(declaredLots.has(r.lote));
   }
   const lotExists=(await c.query('SELECT id FROM lotes_insumos WHERE empresa_id=$1 AND insumo_id=$2 AND codigo=$3',[empresa,product.id,r.lote])).rowCount;
   if(lotExists)throw new ReceiptError(409,'El lote '+r.lote+' ya está registrado para ese producto. No se sobrescribe ni duplica.');
   const lot=await insert('lotes_insumos',{empresa_id:empresa,insumo_id:product.id,codigo:r.lote,proveedor_id:supplier.id,fecha_produccion:r.fabricacion,fecha_vencimiento:r.vencimiento,costo_unitario_base:baseCost,observaciones:[r.observaciones,!source.lote?'Lote del proveedor no declarado; identificación interna de recepción.':''].filter(Boolean).join('\n')});
   const stock=await insert('existencias',{empresa_id:empresa,sucursal_id:sucursal,insumo_id:product.id,ubicacion_id:r.ubicacion,lote_id:lot.id,cantidad:'0',cantidad_reservada:'0',version:1});
   const detail=await insert('recepciones_detalle',{empresa_id:empresa,sucursal_id:sucursal,recepcion_id:receipt.id,proveedor_id:supplier.id,existencia_id:stock.id,unidad_id:baseUnit,cantidad:r.cantidad,factor_a_base:'1',costo_unitario:baseCost,observaciones:r.observaciones,temperatura_recibida:r.temperatura,condicion_empaque:r.condicion,motivo_sin_vencimiento:r.sinVencimiento?r.motivoVencimiento:null,presentacion_snapshot:{tipo:r.presentacion,contenido:r.contenido,unidad:r.unidad,unidad_base:baseCode,historica:Boolean(selected&&!selected.presentacion_tipo),costo_ingresado:r.costo,cantidad_empaques:packageQuantity,unidad_costo:beveragePack?'caja':r.costoUnidad==='lb'?'lb':baseCode}});
   pending.push({stock,detail,r});
  }
  await c.query("UPDATE recepciones SET estado='confirmada' WHERE id=$1",[receipt.id]);
  for(const [index,{stock,detail,r}] of pending.entries()){
   await insert('movimientos_inventario',{empresa_id:empresa,sucursal_id:sucursal,existencia_id:stock.id,tipo:'recepcion',cantidad_delta:r.cantidad,version_saldo:2,usuario_id:actor,motivo:'Ingreso '+receipt.codigo,recepcion_detalle_id:detail.id,clave_operacion:input.operation,indice_operacion:index+1,hash_solicitud:hash});
   await c.query('UPDATE existencias SET cantidad=$1,version=2 WHERE id=$2',[r.cantidad,stock.id]);
  }
  if(sharedDraft)await c.query('UPDATE borradores_recepcion SET contenido=NULL,revision=gen_random_uuid() WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3 AND ubicacion_id=$4',[empresa,sucursal,actor,sharedDraft.ubicacion_id]);
  await c.query('SET CONSTRAINTS ALL IMMEDIATE');if(!connection)await c.query('COMMIT');return {id:receipt.id,codigo:receipt.codigo,repetida:false,productos:pending.length,responsable,recibido_en:receipt.recibido_en};
 }catch(e){if(!connection)await c.query('ROLLBACK');throw e}finally{if(!connection)c.release()}
}
