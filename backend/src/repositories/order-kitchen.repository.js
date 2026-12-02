import { customerNameError, isCustomerName } from '../../../shared/customer-name.mjs';
import { hondurasPhoneError, isHondurasPhone } from '../../../shared/honduras-phone.mjs';
/* Este archivo reúne el envío de pedidos a cocina y su impacto en el inventario. */
import {tableHeldByOtherDraft,tableReservationBlocked} from './table-reservation-window.js';
import {assertAccountAcceptsConsumption,assertCashierScope,getActiveAccount} from './active-accounts.repository.js';
import {nextKitchenFolio} from './kitchen-folio.repository.js';
import {createHash,randomUUID} from 'node:crypto';
import {pool} from '../config/database.js';
import {ReceiptError} from '../services/inventory-receipt.validation.js';
import {draftUuid} from '../services/order-draft.validation.js';
import {lockOrderDraft,completeOrderDraft} from './order-draft.repository.js';
import {lockOrderInventory,replaceOrderHold,closeOrderHold,renewOrderHolds} from './order-inventory-hold.repository.js';
import {inventoryRecipeCatalog} from './inventory.repository.js';

const permission='pedidos.enviar_cocina';
const fail=(message,status=409)=>{throw new ReceiptError(status,message)};
/* Prepara los datos de filas que usa esta operación. */
const rows=async(c,sql,args)=>(await c.query(sql,args)).rows;

/* Comprueba que el envío operativo esté habilitado para la base activa y para los permisos del usuario. */
export const canSendOrder=s=>process.env.DB_NAME==='fastrestaurant_v2_test'&&s.branch.permisos.includes(permission);

/* Abre una transacción para agrupar los cambios y revertirlos juntos si falla uno de los pasos. */
async function transaction(s,action,work,connection){
 if(!canSendOrder(s))fail('Tu cuenta no tiene permiso para enviar pedidos a cocina en test.',403);
 const c=connection??await pool.connect();
 try{
  if(!connection)await c.query('BEGIN');
  const [identity]=await rows(c,'SELECT current_database() db,current_user actor');
  if(identity.db!=='fastrestaurant_v2_test'||identity.actor!=='fastrestaurant_v2_app')fail('Destino no autorizado.',403);
  await c.query("SELECT set_config('app.usuario_id',$1,true),set_config('app.sesion_id',$2,true),set_config('app.motivo',$3,true)",[s.usuario_id,s.id||'',action]);
  await lockOrderInventory(c,s);
  const result=await work(c,[s.empresa_id,s.sucursal_id]);
  if(!connection)await c.query('COMMIT');
  return result;
 }catch(error){if(!connection)await c.query('ROLLBACK');throw error}finally{if(!connection)c.release()}
}

/* Reúne las líneas del pedido con sus precios, opciones y necesidades de insumos. */
async function orderLines(c,scope,input,availabilityProduct){
 if(!Array.isArray(input)||input.length>101||input.some((l,index)=>!l||!draftUuid(l.productId)||!Number.isSafeInteger(l.quantity)||
  l.quantity<(index===input.length-1&&l.productId===availabilityProduct?0:1)||l.quantity>99))fail('Revisa los platillos y las cantidades.',400);
 if(input.some(l=>l.optionIds?.length))fail('El menú cambió. Revisa las opciones de los platillos.');
 const products=await rows(c,`SELECT pm.id,ps.id branch_id,pm.nombre,ps.precio::text,ps.modalidad,ps.receta_id,r.unidad_rendimiento_id,
  jsonb_path_query_first(ps.configuracion_impuestos,'$[*] ? (@.codigo == "ISV" && (@.tasa == 15 || @.tasa == 18))') -> 'tasa' AS isv_rate,
  coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'name',i.nombre,'portions',ri.cantidad,
    'directPortion',ri.unidad_id=i.unidad_base_id AND ri.factor_a_base=1 AND ri.merma_teorica_porcentaje=0))
   FROM recetas_ingredientes ri JOIN insumos i ON (i.empresa_id,i.id)=(ri.empresa_id,ri.insumo_id)
   WHERE ri.empresa_id=ps.empresa_id AND ri.receta_id=ps.receta_id), '[]') ingredients
  FROM productos_sucursales ps
  JOIN productos_menu pm ON (pm.empresa_id,pm.id)=(ps.empresa_id,ps.producto_id)
  LEFT JOIN recetas r ON (r.empresa_id,r.id)=(ps.empresa_id,ps.receta_id) AND r.activa AND r.rendimiento=1
  WHERE ps.empresa_id=$1 AND ps.sucursal_id=$2 AND ps.activo AND ps.disponible_manual AND pm.activo
    AND pm.id=ANY($3::uuid[]) AND (ps.modalidad='sin_control' OR (ps.modalidad='directa' AND r.id IS NOT NULL))
  FOR SHARE OF ps,pm`,[...scope,input.map(l=>l.productId)]);
 const byId=new Map(products.map(p=>[p.id,p]));
 const extras=new Map();
 if(input.some(l=>l.composition!=null)){
  const entries=await rows(c,`SELECT i.id,i.nombre,count(DISTINCT ps.precio) AS precios,min(ps.precio)*100 AS centavos
   FROM productos_sucursales ps
   JOIN productos_menu pm ON (pm.empresa_id,pm.id)=(ps.empresa_id,ps.producto_id)
   JOIN categorias_menu cat ON (cat.empresa_id,cat.id)=(pm.empresa_id,pm.categoria_id)
   JOIN recetas r ON (r.empresa_id,r.id)=(ps.empresa_id,ps.receta_id) AND r.activa AND r.rendimiento=1
   JOIN recetas_ingredientes ri ON (ri.empresa_id,ri.receta_id)=(r.empresa_id,r.id)
   JOIN insumos i ON (i.empresa_id,i.id)=(ri.empresa_id,ri.insumo_id) AND ri.unidad_id=i.unidad_base_id
   WHERE ps.empresa_id=$1 AND ps.sucursal_id=$2 AND ps.activo AND ps.disponible_manual AND pm.activo
     AND cat.activa AND cat.nombre='Extras' AND ri.cantidad=1 AND ri.factor_a_base=1 AND ri.merma_teorica_porcentaje=0
     AND (SELECT count(*) FROM recetas_ingredientes x WHERE (x.empresa_id,x.receta_id)=(r.empresa_id,r.id))=1
   GROUP BY i.id`,scope);
  for(const extra of entries)extras.set(extra.id,{name:extra.nombre,cents:Number(extra.precios)===1?Number(extra.centavos):null});
 }
 return input.map(line=>{
  const product=byId.get(line.productId);
  if(!product||product.ingredients.some(i=>!i.directPortion||!Number.isSafeInteger(i.portions)||i.portions<1))fail('Un platillo ya no tiene una receta operativa disponible.');
  const price=Math.round(Number(product.precio)*100);
  if(line.composition==null)return {...line,product,ingredients:product.ingredients,price,changes:[]};
  if(Array.isArray(line.composition)&&!line.composition.length&&product.ingredients.length)fail('Conserva al menos un ingrediente del platillo.',400);
  if(product.modalidad!=='directa'||!Array.isArray(line.composition)||line.composition.length>60||
    line.composition.some(i=>!i||!draftUuid(i.supplyId)||!Number.isSafeInteger(i.portions)||i.portions<1||i.portions>100000)||
    new Set(line.composition.map(i=>i.supplyId)).size!==line.composition.length)fail('Revisa los ingredientes personalizados.',400);
  const base=new Map(product.ingredients.map(i=>[i.id,i]));
  const ingredients=line.composition.map(({supplyId:id,portions})=>{
   const original=base.get(id),extra=extras.get(id);
   if(portions>(original?.portions??0)&&!extra)fail('Un ingrediente agregado ya no está habilitado como extra.');
   return {id,name:original?.name??extra.name,portions};
  });
  const selected=new Map(ingredients.map(i=>[i.id,i]));
  let delta=0,missingPrice=false;
  const changes=[];
  for(const id of new Set([...base.keys(),...selected.keys()])){
   const amount=(selected.get(id)?.portions??0)-(base.get(id)?.portions??0);
   if(!amount)continue;
   changes.push(`${amount>0?'+':'−'}${Math.abs(amount)} porciones de ${(selected.get(id)??base.get(id)).name}`);
   // Las omisiones se registran para cocina sin descontarlas del precio base.
   if(amount<0)continue;
   const cents=extras.get(id)?.cents;
   if(cents==null)missingPrice=true;
   else delta+=amount*cents;
  }
  const finalPrice=missingPrice?price:price+delta;
  if(!Number.isSafeInteger(finalPrice)||finalPrice<0)fail('Revisa los precios de los extras del platillo.');
  return {...line,product,ingredients,price:finalPrice,changes};
 });
}

/* Suma cuánto insumo necesitan las líneas del pedido, incluido el consumo de sus preparaciones. */
function demandFor(lines){
 const demand=new Map();
 for(const line of lines)for(const i of line.quantity?line.ingredients:[]){
  demand.set(i.id,{...i,quantity:(demand.get(i.id)?.quantity??0)+i.portions*line.quantity});
 }
 return [...demand.values()];
}

/* Comprueba que el borrador seleccionado todavía corresponde al usuario y al pedido que se quiere enviar. */
async function checkSelection(c,s,scope,selection,{recoverSelection,draft,verifiedDraft=false}={}){
 const [other]=await rows(c,`SELECT seleccion_id FROM apartados_insumos_pedido WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3
   AND seleccion_id<>$4 AND cerrado_en IS NULL LIMIT 1`,[...scope,s.usuario_id,selection]);
 if(!other)return;
 // El borrador vigente permite reasignar el apartado al volver a abrir el mismo carrito.
 if(draft)await lockOrderDraft(c,s,draft.revision,draft.operation);
 if(draft||verifiedDraft||other.seleccion_id===recoverSelection){
  await closeOrderHold(c,s,other.seleccion_id,'reemplazado');
  return;
 }
 throw Object.assign(new ReceiptError(409,'Tu usuario tiene una reserva temporal de ingredientes de una selección anterior. Puedes recuperarla para continuar aquí.'),{
  reason:'ORDER_HOLD_CONFLICT',recoverSelection:other.seleccion_id,
 });
}

/* Aparta los insumos del borrador para que puedan usarse al confirmar el pedido. */
export async function holdOrder(s,command,connection){
 if(!draftUuid(command?.selection) || (command.recoverSelection!==undefined && !draftUuid(command.recoverSelection)))fail('Selección inválida.',400);
 return transaction(s,'Apartar insumos de pedido',async(c,scope)=>{
  if(command.renew===true)return {confirmed:(await renewOrderHolds(c,s,[command.selection])).length>0};
  const lines=await orderLines(c,scope,command.lines,command.productId);
  const demand=demandFor(lines);
  if(demand.length)await checkSelection(c,s,scope,command.selection,{recoverSelection:command.recoverSelection,draft:command.draft});
  await replaceOrderHold(c,s,command.selection,demand);
  const ingredients=lines.findLast(line=>line.productId===command.productId)?.ingredients;
  if(!ingredients?.length)return {confirmed:true,availability:null};
  const stocks=new Map((await inventoryRecipeCatalog(s,c)).supplies.map(i=>[i.id,Number(i.whole_portions)]));
  const limits=ingredients.map(i=>({...i,capacity:Math.floor((stocks.get(i.id)??0)/i.portions)}));
  const capacity=Math.min(...limits.map(i=>i.capacity));
  return {confirmed:true,availability:{capacity,limitingIngredients:limits.filter(i=>i.capacity===capacity).map(i=>i.name)}};
 },connection);
}

/* Comprueba que los lotes apartados cubran la demanda actual del pedido. */
async function ensureHeldLots(c,s,scope,selection,demand){
 await checkSelection(c,s,scope,selection,{verifiedDraft:true});
 const held=await rows(c,`SELECT x.insumo_id,h.cantidad::text,
   (u.activa AND u.es_hoja AND u.tipo<>'transito' AND u.modalidad_stock IN ('porcionado','mixto')
     AND i.activo AND cat.activa AND coalesce(i.modalidad_stock,'porcionado') IN ('porcionado','mixto')
     AND m.activa AND m.codigo='PORCION' AND NOT l.bloqueado
     AND NOT lote_inventario_vencido(l.fecha_vencimiento,sc.zona_horaria,statement_timestamp())) eligible
   FROM apartados_insumos_pedido h
   JOIN existencias x ON (x.empresa_id,x.sucursal_id,x.id)=(h.empresa_id,h.sucursal_id,h.existencia_id)
   JOIN ubicaciones_inventario u ON (u.empresa_id,u.sucursal_id,u.id)=(x.empresa_id,x.sucursal_id,x.ubicacion_id)
   JOIN sucursales sc ON (sc.empresa_id,sc.id)=(x.empresa_id,x.sucursal_id)
   JOIN lotes_insumos l ON (l.empresa_id,l.insumo_id,l.id)=(x.empresa_id,x.insumo_id,x.lote_id)
   JOIN insumos i ON (i.empresa_id,i.id)=(x.empresa_id,x.insumo_id)
   JOIN categorias_insumos cat ON (cat.empresa_id,cat.id)=(i.empresa_id,i.categoria_id)
   JOIN unidades_medida m ON (m.empresa_id,m.id)=(i.empresa_id,i.unidad_base_id)
   WHERE (h.empresa_id,h.sucursal_id,h.usuario_id,h.seleccion_id)=($1,$2,$3,$4) AND h.cerrado_en IS NULL
   ORDER BY x.id FOR UPDATE OF x,l`,[...scope,s.usuario_id,selection]);
 const totals=new Map();
 for(const lot of held)totals.set(lot.insumo_id,(totals.get(lot.insumo_id)??0)+Number(lot.cantidad));
 if(held.some(lot=>!lot.eligible)||totals.size!==demand.length||demand.some(i=>totals.get(i.id)!==i.quantity)){
  await replaceOrderHold(c,s,selection,demand);
 }
}

/* Busca la sesión abierta de una mesa o crea una nueva, respetando su capacidad. */
async function openTable(c,scope,actor,details,accountLinked){
 const [table]=await rows(c,`SELECT m.id,m.capacidad FROM mesas m JOIN areas_mesas a
 ON (a.empresa_id,a.sucursal_id,a.id)=(m.empresa_id,m.sucursal_id,m.area_id)
 WHERE m.empresa_id=$1 AND m.sucursal_id=$2 AND m.numero=$3 AND m.activa AND a.activa FOR UPDATE OF m`,
 [...scope,String(details.tableId)]);
 if(!table)fail('La mesa seleccionada ya no está habilitada. Elige otra mesa.');
 const [reservation]=await rows(c,`SELECT ${tableReservationBlocked} AS blocked,${tableHeldByOtherDraft} AS held FROM mesas m
  WHERE m.empresa_id=$1 AND m.sucursal_id=$2 AND m.id=$4`,[...scope,actor,table.id]);
 if(reservation.blocked)fail('La mesa está reservada. Elige otra mesa para enviar el pedido.');
 if(!accountLinked && reservation.held)fail('La mesa está apartada. Elige otra mesa.');
 if(details.people>table.capacidad){
  fail(`La Mesa ${details.tableId} admite hasta ${table.capacidad} personas. Elige una mesa con mayor capacidad o corrige la cantidad.`);
 }
 const [existing]=await rows(c,`SELECT s.id,s.cerrada_en FROM sesiones_mesa_mesas sm JOIN sesiones_mesa s
 ON (s.empresa_id,s.sucursal_id,s.id)=(sm.empresa_id,sm.sucursal_id,sm.sesion_mesa_id)
 WHERE sm.empresa_id=$1 AND sm.sucursal_id=$2 AND sm.mesa_id=$3 AND sm.hasta IS NULL FOR UPDATE OF s`,[...scope,table.id]);
 if(existing){
  if(!accountLinked)fail('La mesa ya está ocupada. Elige otra mesa.');
  if(existing.cerrada_en)fail('Revisa el estado de esta mesa antes de enviar.');
  return existing.id;
 }
 if(accountLinked)fail('La cuenta ya no tiene una sesión activa en la mesa.');
 const [created]=await rows(c,'INSERT INTO sesiones_mesa(empresa_id,sucursal_id,abierta_por,personas) VALUES($1,$2,$3,$4) RETURNING id',[...scope,actor,details.people]);
 await c.query('INSERT INTO sesiones_mesa_mesas(empresa_id,sucursal_id,sesion_mesa_id,mesa_id,usuario_id) VALUES($1,$2,$3,$4,$5)',[...scope,created.id,table.id,actor]);
 return created.id;
}


/* Prepara los datos de mesa, entrega o retiro que se guardan con el pedido. */
async function orderDestination(c,scope,type,details,actor,accountLinked){
 if(type==='local'){
  if(!Number.isInteger(details.tableId)||!Number.isInteger(details.people)||details.people<1||details.people>20)fail('Selecciona una mesa e indica entre 1 y 20 personas.',400);
  if(!accountLinked&&!isCustomerName(details.customer))fail(customerNameError,400);
  return {table:await openTable(c,scope,actor,details,accountLinked),customer:details.customer,notes:[details.customerNotes,details.instructions].filter(Boolean).join('\n')};
 }
 if(!['asap','scheduled'].includes(details.timing))fail('Selecciona cuándo se entregará el pedido.',400);
 let schedule=null;
 if(details.timing==='scheduled'){
  const local=details.scheduledAt;
  const date=new Date(local+'Z');
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)||!Number.isFinite(date.getTime())||date.toISOString().slice(0,16)!==local)fail('Selecciona una fecha y hora válidas.',400);
  const [slot]=await rows(c,`SELECT ($3::timestamp AT TIME ZONE zona_horaria) AS instant
   FROM sucursales WHERE empresa_id=$1 AND id=$2 AND activa
     AND ($3::timestamp AT TIME ZONE zona_horaria)>clock_timestamp()
     AND (($3::timestamp AT TIME ZONE zona_horaria) AT TIME ZONE zona_horaria)=$3::timestamp`,[...scope,local]);
  if(!slot)fail('Selecciona una fecha y hora futuras en la zona de la sucursal.',400);
  schedule=slot.instant;
 }
 if(type==='delivery'){
  if(!isCustomerName(details.receiver))fail(customerNameError,400);
  if(!details.receiver.trim()||!details.city.trim()||!details.address.trim())fail('Revisa el destinatario y la dirección de entrega.',400);
  if(!isHondurasPhone(details.phone))fail('Teléfono de quien recibe. '+hondurasPhoneError,400);
  if(details.driverPhone&&!isHondurasPhone(details.driverPhone))fail('Teléfono del repartidor. '+hondurasPhoneError,400);
  return {table:null,customer:details.receiver,notes:details.instructions,schedule};
 }
 if(!isCustomerName(details.customer)||(!details.samePerson&&!isCustomerName(details.collector)))fail(customerNameError,400);
 if(!details.customer.trim()||(!details.samePerson&&!details.collector.trim()))fail('Completa el nombre de quien solicita y de quien retira.',400);
 if(!isHondurasPhone(details.phone))fail('Teléfono del solicitante. '+hondurasPhoneError,400);
 if(!details.samePerson&&!isHondurasPhone(details.collectorPhone))fail('Teléfono de quien retira. '+hondurasPhoneError,400);
 return {table:null,customer:details.customer,notes:details.instructions,schedule};
}

/* Confirma el pedido junto con sus comandas y movimientos de inventario en una sola transacción. */
export async function sendOrder(s,command,connection){
 const {operation,revision,selection}=command??{};
 if(![operation,revision,selection].every(draftUuid))fail('Identificadores de pedido inválidos.',400);
 return transaction(s,'Enviar pedido a cocina y consumir insumos',async(c,scope)=>{
  const actor=s.usuario_id;
  const [previous]=await rows(c,'SELECT codigo,confirmado_por,pedido_cuenta_id FROM pedidos WHERE empresa_id=$1 AND sucursal_id=$2 AND clave_operacion=$3',[...scope,operation]);
  if(previous){
   if(previous.confirmado_por!==actor)fail('Esta operación pertenece a otro pedido.');
   const [draft]=await rows(c,`SELECT resultado->>'folio' AS folio FROM borradores_pedido
     WHERE empresa_id=$1 AND sucursal_id=$2 AND operacion=$3 AND usuario_id=$4`,[...scope,operation,actor]);
   return {number:previous.codigo,folio:draft?.folio,operation,accountId:previous.pedido_cuenta_id,repeated:true};
  }
  const draft=await lockOrderDraft(c,s,revision,operation);
  const type=draft.contenido.channel;
  if(!['local','delivery','pickup'].includes(type)||draft.contenido.step!==3||!draft.contenido.lines.length)fail('Completa la revisión del pedido antes de enviarlo.');
  const details=draft.contenido.details[type];
  if(type!=='local'){
   if(details.paymentStatus!=='paid')fail('Confirma que el cliente ya pagó antes de generar la orden.',409);
   assertCashierScope(s);
  }
  const lines=await orderLines(c,scope,draft.contenido.lines);
  if(lines.some(line=>line.price!==line.unitPrice))fail('Cambió el precio del menú. Revisa el carrito antes de enviar.');
  const [station]=await rows(c,"SELECT id FROM estaciones_cocina WHERE empresa_id=$1 AND sucursal_id=$2 AND nombre='Cocina' AND activa FOR SHARE",[...scope]);
  if(!station)fail('La estación Cocina no está habilitada.');
  const accountId=draft.contenido.accountId;
  if(accountId&&type!=='local')fail('La cuenta admite consumos en mesa.');
  const {table,customer,notes,schedule}=await orderDestination(c,scope,type,details,actor,Boolean(accountId));
  const account=accountId?await getActiveAccount(s,accountId,c,true):null;
  if(account)await assertAccountAcceptsConsumption(c,s,accountId);
  if(account&&(account.sesion!==table||customer.trim()!==(account.cliente_nombre??'').trim()))fail('El cliente y la mesa deben coincidir con la cuenta activa.');
  await ensureHeldLots(c,s,scope,selection,demandFor(lines));
  const allocations=await closeOrderHold(c,s,selection,'consumido');
  const {rows:lots}=await c.query(`SELECT x.id,x.insumo_id,l.costo_unitario_base FROM existencias x JOIN lotes_insumos l
    ON (l.empresa_id,l.insumo_id,l.id)=(x.empresa_id,x.insumo_id,x.lote_id)
    WHERE x.empresa_id=$1 AND x.sucursal_id=$2 AND x.id=ANY($3::uuid[]) FOR UPDATE OF x`,[...scope,allocations.map(r=>r.existencia_id)]);
  const remaining=new Map(allocations.map(r=>[r.existencia_id,Number(r.cantidad)]));
  const code='COC-'+operation;
  const hash=createHash('sha256').update(JSON.stringify(draft.contenido)).digest('hex');
  /* Registra el pedido con el usuario, la mesa o destino y la cuenta a la que se agrega. */
  const [order]=await rows(c,`INSERT INTO pedidos(empresa_id,sucursal_id,codigo,tipo,sesion_mesa_id,creado_por,tomado_por,modificado_por,confirmado_por,confirmado_en,cliente_nombre,estado,observaciones,clave_operacion,pedido_cuenta_id)
   VALUES($1,$2,$3,$4,$5,$6,$6,$6,$6,clock_timestamp(),nullif($7,''),'confirmado',nullif($8,''),$9,$10) RETURNING id`,
   [...scope,code,type,table,actor,customer,notes,operation,accountId??null]);
  if(type==='delivery'){
   await c.query(`INSERT INTO delivery_info(empresa_id,sucursal_id,pedido_id,empresa_entrega,conductor,telefono_conductor,receptor,telefono_receptor,direccion,referencia,programado_en,observaciones)
    VALUES($1,$2,$3,nullif($4,''),nullif($5,''),nullif($6,''),$7,$8,$9,nullif($10,''),$11,nullif($12,''))`,
    [...scope,order.id,details.company,details.driver,details.driverPhone,customer,details.phone,`${details.address}, ${details.city}`,details.reference,schedule,notes]);
  }
  if(type==='pickup'){
   await c.query(`INSERT INTO pickup_info(empresa_id,sucursal_id,pedido_id,solicitante,telefono_solicitante,persona_retira,telefono_retira,programado_en,observaciones)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,nullif($9,''))`,
    [...scope,order.id,customer,details.phone,details.samePerson?customer:details.collector,details.samePerson?details.phone:details.collectorPhone,schedule,notes]);
  }
  /* Crea la comanda de la estación que preparará el pedido. */
  const [ticket]=await rows(c,`INSERT INTO comandas(empresa_id,sucursal_id,pedido_id,estacion_id,enviado_por,enviado_en,revision,clave_operacion)
   VALUES($1,$2,$3,$4,$5,clock_timestamp(),1,$6) RETURNING id`,[...scope,order.id,station.id,actor,operation]);
  let movement=0;
  for(const [index,line] of lines.entries()){
   const p=line.product;
   const [detail]=await rows(c,`INSERT INTO pedidos_detalle(empresa_id,sucursal_id,pedido_id,producto_sucursal_id,nombre_producto,cantidad,precio_unitario,modalidad,receta_id,importe_original,secuencia,observaciones,impuestos_snapshot,importe_impuesto)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$6::numeric*$7::numeric,$10,nullif($11,''),
      CASE WHEN $12::numeric IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_object('codigo','ISV','tasa',$12::numeric,'incluido',true)) END,
      COALESCE(round($6::numeric*$7::numeric*$12::numeric/(100+$12::numeric),2),0)) RETURNING id`,
    [...scope,order.id,p.branch_id,p.nombre,line.quantity,(line.price/100).toFixed(2),p.modalidad,p.receta_id,index+1,[line.notes,...line.changes].filter(Boolean).join('\n'),p.isv_rate]);
   await c.query('INSERT INTO comandas_detalle(empresa_id,sucursal_id,comanda_id,pedido_detalle_id,cantidad) VALUES($1,$2,$3,$4,$5)',[...scope,ticket.id,detail.id,line.quantity]);
   if(p.modalidad!=='directa')continue;
   const [production]=await rows(c,`INSERT INTO producciones(empresa_id,sucursal_id,codigo,receta_id,modalidad,pedido_detalle_id,cantidad_elaborada,unidad_id,receta_snapshot,producido_por,iniciado_en,clave_operacion)
    VALUES($1,$2,$3,$4,'directa',$5,$6,$7,$8,$9,clock_timestamp(),$10) RETURNING id`,
    [...scope,code+'-'+(index+1),p.receta_id,detail.id,line.quantity,p.unidad_rendimiento_id,{ingredients:line.ingredients},actor,randomUUID()]);
   const usages=[];
   for(const i of line.ingredients){
    let needed=i.portions*line.quantity;
    for(const lot of lots.filter(l=>l.insumo_id===i.id)){
     const used=Math.min(needed,remaining.get(lot.id));
     if(!used)continue;
     const [usage]=await rows(c,`INSERT INTO producciones_detalle(empresa_id,sucursal_id,produccion_id,existencia_id,cantidad_consumida_base,costo_unitario_base)
      VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,[...scope,production.id,lot.id,used,lot.costo_unitario_base]);
     usages.push({lotId:lot.id,used,id:usage.id});
     remaining.set(lot.id,remaining.get(lot.id)-used);
     needed-=used;
     if(!needed)break;
    }
    if(needed)fail('No se pudo conciliar el apartado con la receta.');
   }
   await c.query("UPDATE producciones SET estado='confirmada',finalizado_en=clock_timestamp() WHERE id=$1",[production.id]);
   for(const usage of usages){
    await c.query(`INSERT INTO movimientos_inventario(empresa_id,sucursal_id,existencia_id,tipo,cantidad_delta,version_saldo,usuario_id,motivo,produccion_detalle_id,clave_operacion,indice_operacion,hash_solicitud)
     SELECT $1,$2,id,'consumo_produccion',-$4::numeric,version+1,$5,$6,$7,$8,$9,$10 FROM existencias WHERE id=$3`,
     [...scope,usage.lotId,usage.used,actor,code,usage.id,operation,++movement,hash]);
    await c.query('UPDATE existencias SET cantidad=cantidad-$4,version=version+1 WHERE empresa_id=$1 AND sucursal_id=$2 AND id=$3',[...scope,usage.lotId,usage.used]);
   }
  }
  await c.query(`INSERT INTO pedidos_eventos(empresa_id,sucursal_id,pedido_id,usuario_id,accion,estado_nuevo,datos,clave_evento)
   VALUES($1,$2,$3,$4,'enviar_cocina','confirmado',$5,$6)`,[...scope,order.id,actor,{comandaId:ticket.id,hash,...(type!=='local'?{pago_externo_declarado:true}:{})},operation]);
  /* Prepara el folio y la referencia de cuenta que recibe la pantalla después del envío. */
  const result={number:code,folio:await nextKitchenFolio(c,s),real:true,accountId:accountId??(type==='local'?order.id:null)};
  await completeOrderDraft(c,s,operation,result,draft.contenido);
  return result;
 },connection);
}

/* Suelta los apartados cuando el usuario descarta el borrador. */
export async function discardHeldOrder(s,command,connection){
 const {operation,revision,selection}=command??{};
 if(!draftUuid(selection)||operation!=null&&(!draftUuid(operation)||!draftUuid(revision)))fail('Identificadores de pedido inválidos.',400);
 return transaction(s,'Descartar pedido y liberar insumos',async(c,scope)=>{
  if(operation){
   const [previous]=await rows(c,"SELECT estado FROM borradores_pedido WHERE (empresa_id,sucursal_id,usuario_id,operacion)=($1,$2,$3,$4)",[...scope,s.usuario_id,operation]);
   if(previous?.estado!=='cancelado'){
    await lockOrderDraft(c,s,revision,operation);
    await c.query(`UPDATE borradores_pedido SET contenido=NULL,estado='cancelado',revision=gen_random_uuid()
      WHERE (empresa_id,sucursal_id,usuario_id,operacion)=($1,$2,$3,$4)`,[...scope,s.usuario_id,operation]);
   }
  }
  await closeOrderHold(c,s,selection);
  return {discarded:true};
 },connection);
}
