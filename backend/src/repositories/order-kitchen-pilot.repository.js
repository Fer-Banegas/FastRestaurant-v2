/* Este archivo reúne el envío de comandas del piloto de cocina. */
import {tableHeldByOtherDraft,tableReservationBlocked} from './table-reservation-window.js';
import {nextKitchenFolio} from './kitchen-folio.repository.js';
import {lockOrderDraft,completeOrderDraft} from './order-draft.repository.js';
import {createHash} from 'node:crypto';
import {pool} from '../config/database.js';
import {ReceiptError} from '../services/inventory-receipt.validation.js';

/* Define las opciones de producto que se usan en esta sección. */
export const pilotProduct={id:'pollo-guisado-piloto',name:'Pollo guisado',price:12000};
/* Define las opciones de ingrediente que se usan en esta sección. */
const ingredientCodes=['VALI-001','VALI-002','VALI-003'];
const productCode='PILOTO-POLLO-GUISADO';

/* Comprueba si se permite los datos que corresponden a cocina. */
export function canDispatchKitchenPilot(session){
 return process.env.DB_NAME==='fastrestaurant_v2_test' && session.nombre_usuario==='admin.prueba' &&
  ['pedidos.ver_sucursal','inventario.ver','inventario.insumos.editar'].every(code=>session.branch.permisos.includes(code));
}

/* Prepara los datos de menú que usa esta operación. */
async function setupMenu(rows,company,branch,actor,ingredients){
 const [configured]=await rows(`SELECT ps.id,ps.receta_id,ps.precio::text FROM productos_sucursales ps
  JOIN productos_menu pm ON (pm.empresa_id,pm.id)=(ps.empresa_id,ps.producto_id)
  JOIN recetas r ON (r.empresa_id,r.id)=(ps.empresa_id,ps.receta_id)
  WHERE ps.empresa_id=$1 AND ps.sucursal_id=$2 AND pm.codigo=$3 AND ps.activo AND ps.disponible_manual
   AND pm.activo AND r.activa AND ps.modalidad='directa' AND r.rendimiento=1 AND r.producto_id=pm.id`,[company,branch,productCode]);
 if(configured){
  const stored=await rows('SELECT insumo_id,unidad_id,cantidad::text,factor_a_base::text,merma_teorica_porcentaje::text FROM recetas_ingredientes WHERE empresa_id=$1 AND receta_id=$2',[company,configured.receta_id]);
  if(Number(configured.precio)!==pilotProduct.price/100||stored.length!==ingredients.length||!ingredients.every(item=>
   stored.some(row=>row.insumo_id===item.id&&row.unidad_id===item.unidad_base_id&&Number(row.cantidad)===1&&Number(row.factor_a_base)===1&&Number(row.merma_teorica_porcentaje)===0))){
   throw new ReceiptError(409,'La configuración del platillo piloto cambió. Revisa la receta operativa.');
  }
  return configured;
 }
 const [category]=await rows(`INSERT INTO categorias_menu(empresa_id,nombre) VALUES($1,'Platos fuertes')
  ON CONFLICT (empresa_id,nombre) DO NOTHING RETURNING id`,[company]);
 const [existingCategory]=category?[]:await rows("SELECT id FROM categorias_menu WHERE empresa_id=$1 AND nombre='Platos fuertes' AND activa",[company]);
 if(!category&&!existingCategory)throw new ReceiptError(409,'La categoría Platos fuertes está inactiva.');
 const [product]=await rows('INSERT INTO productos_menu(empresa_id,categoria_id,codigo,nombre) VALUES($1,$2,$3,$4) RETURNING id',
  [company,(category??existingCategory).id,productCode,pilotProduct.name]);
 const [recipe]=await rows(`INSERT INTO recetas(empresa_id,producto_id,nombre,version,rendimiento,unidad_rendimiento_id,creado_por)
  VALUES($1,$2,$3,1,1,$4,$5) RETURNING id`,[company,product.id,pilotProduct.name,ingredients[0].unidad_base_id,actor]);
 for(const ingredient of ingredients){
  await rows(`INSERT INTO recetas_ingredientes(empresa_id,receta_id,insumo_id,unidad_id,cantidad,factor_a_base)
   VALUES($1,$2,$3,$4,1,1)`,[company,recipe.id,ingredient.id,ingredient.unidad_base_id]);
 }
 const [result]=await rows(`INSERT INTO productos_sucursales(empresa_id,sucursal_id,producto_id,precio,modalidad,receta_id)
  VALUES($1,$2,$3,$4,'directa',$5) RETURNING id,receta_id`,[company,branch,product.id,pilotProduct.price/100,recipe.id]);
 return result;
}

/* Prepara los datos de mesa, sesión que usa esta operación. */
async function tableSession(rows,company,branch,actor,people){
 let [table]=await rows("SELECT id,capacidad,activa FROM mesas WHERE empresa_id=$1 AND sucursal_id=$2 AND numero='1' FOR UPDATE",[company,branch]);
 if(!table){
  const [area]=await rows("INSERT INTO areas_mesas(empresa_id,sucursal_id,nombre) VALUES($1,$2,'Salón de pruebas') RETURNING id",[company,branch]);
  [table]=await rows("INSERT INTO mesas(empresa_id,sucursal_id,area_id,numero,capacidad) VALUES($1,$2,$3,'1',$4) RETURNING id,capacidad,activa",[company,branch,area.id,people]);
 }
 if(!table.activa||table.capacidad<people)throw new ReceiptError(409,'Mesa 1 no está habilitada para esta cantidad de personas.');
 const [reservation]=await rows(`SELECT (${tableReservationBlocked} OR ${tableHeldByOtherDraft}) AS blocked FROM mesas m
  WHERE m.empresa_id=$1 AND m.sucursal_id=$2 AND m.id=$4`,[company,branch,actor,table.id]);
 if(reservation.blocked)throw new ReceiptError(409,'La Mesa 1 está reservada o apartada.');
 const [linked]=await rows(`SELECT s.id,s.abierta_por,s.personas,s.cerrada_en, EXISTS(
  SELECT 1 FROM pedidos p WHERE (p.empresa_id,p.sucursal_id,p.sesion_mesa_id)=(s.empresa_id,s.sucursal_id,s.id)
   AND p.codigo LIKE 'COC-PILOTO-%') AS pilot
  FROM sesiones_mesa_mesas sm JOIN sesiones_mesa s ON (s.empresa_id,s.sucursal_id,s.id)=(sm.empresa_id,sm.sucursal_id,sm.sesion_mesa_id)
  WHERE sm.empresa_id=$1 AND sm.sucursal_id=$2 AND sm.mesa_id=$3 AND sm.hasta IS NULL FOR UPDATE OF s,sm`,[company,branch,table.id]);
 if(linked){
  if(!linked.pilot||linked.cerrada_en||linked.abierta_por!==actor||linked.personas!==people)throw new ReceiptError(409,'Mesa 1 ya tiene otra sesión.');
  return linked.id;
 }
 const [created]=await rows('INSERT INTO sesiones_mesa(empresa_id,sucursal_id,abierta_por,personas) VALUES($1,$2,$3,$4) RETURNING id',[company,branch,actor,people]);
 await rows('INSERT INTO sesiones_mesa_mesas(empresa_id,sucursal_id,sesion_mesa_id,mesa_id,usuario_id) VALUES($1,$2,$3,$4,$5)',[company,branch,created.id,table.id,actor]);
 return created.id;
}

/* Prepara los datos de cocina que usa esta operación. */
export async function dispatchKitchenPilot(session,body,connection){
 if(!canDispatchKitchenPilot(session))throw new ReceiptError(403,'El envío real está limitado a admin.prueba en test.');
 const {operation,quantity,people,table,product,customer='',notes=''}=body??{};
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(operation??'')||
    table!==1||product!==pilotProduct.id||!Number.isSafeInteger(quantity)||quantity<1||quantity>99||
    !Number.isSafeInteger(people)||people<1||people>99||typeof customer!=='string'||customer.length>120||typeof notes!=='string'||notes.length>3000){
  throw new ReceiptError(400,'Revisa los datos del envío de Pollo guisado para Mesa 1.');
 }
 const {empresa_id:company,sucursal_id:branch,usuario_id:actor}=session;
 const scope=[company,branch];
 const hash=createHash('sha256').update(JSON.stringify([company,branch,actor,table,product,quantity,people,customer,notes])).digest('hex');
 const client=connection??await pool.connect();
 const rows=async(sql,params)=>(await client.query(sql,params)).rows;
 try{
  if(!connection)await client.query('BEGIN');
  const [identity]=await rows('SELECT current_database() AS db,current_user AS usuario');
  if(identity.db!=='fastrestaurant_v2_test'||identity.usuario!=='fastrestaurant_v2_app')throw new ReceiptError(403,'Destino no autorizado.');
  await rows('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['inventario-recepcion:'+company]);
  const [previous]=await rows(`SELECT p.codigo,p.confirmado_por,e.datos->>'hash' AS hash FROM pedidos p
   LEFT JOIN pedidos_eventos e ON (e.empresa_id,e.sucursal_id,e.pedido_id)=(p.empresa_id,p.sucursal_id,p.id) AND e.clave_evento=p.clave_operacion
   WHERE p.empresa_id=$1 AND p.sucursal_id=$2 AND p.clave_operacion=$3`,[...scope,operation]);
  if(previous){
   if(previous.hash!==hash||previous.confirmado_por!==actor)throw new ReceiptError(409,'La clave de envío ya corresponde a otro pedido.');
   if(!connection)await client.query('COMMIT');
   return {number:previous.codigo,repeated:true};
  }
  const sharedOrder=await lockOrderDraft(client,session,body.draftVersion,operation);
  if(sharedOrder.contenido.accountId)throw new ReceiptError(409,'Los consumos de una cuenta requieren envío operativo a cocina.');
  if(sharedOrder.contenido.lines.some(line=>line.composition!=null))throw new ReceiptError(409,'El piloto operativo solo admite la receta original; no se puede registrar una composición personalizada en este flujo.');
  const origins=await rows(`SELECT id FROM ubicaciones_inventario WHERE empresa_id=$1 AND sucursal_id=$2 AND activa AND es_hoja
   AND modalidad_stock IN ('porcionado','mixto') AND tipo<>'transito' AND lower(nombre)='freezer cocina' FOR UPDATE`,scope);
  if(origins.length!==1)throw new ReceiptError(409,'Freezer cocina no está disponible como origen del piloto.');
  const ingredients=await rows(`SELECT i.id,i.codigo,i.nombre,i.unidad_base_id FROM insumos i
   JOIN unidades_medida u ON (u.empresa_id,u.id)=(i.empresa_id,i.unidad_base_id) AND u.codigo='PORCION' AND u.activa
   WHERE i.empresa_id=$1 AND i.activo AND i.modalidad_stock='porcionado' AND i.codigo=ANY($2)
   ORDER BY i.codigo`,[company,ingredientCodes]);
  if(ingredients.length!==ingredientCodes.length)throw new ReceiptError(409,'Faltan fichas operativas de porciones para la receta.');
  const lots=await rows(`SELECT x.id,x.insumo_id,x.version,l.costo_unitario_base,floor(x.cantidad-x.cantidad_reservada)::text AS available
   FROM existencias x JOIN lotes_insumos l ON (l.empresa_id,l.id)=(x.empresa_id,x.lote_id)
   JOIN sucursales s ON (s.empresa_id,s.id)=(x.empresa_id,x.sucursal_id)
   WHERE x.empresa_id=$1 AND x.sucursal_id=$2 AND x.ubicacion_id=$3 AND x.insumo_id=ANY($4)
    AND x.cantidad-x.cantidad_reservada>=1 AND NOT l.bloqueado
    AND (l.fecha_vencimiento IS NULL OR l.fecha_vencimiento >= (clock_timestamp() AT TIME ZONE s.zona_horaria)::date)
   ORDER BY x.insumo_id,l.fecha_vencimiento NULLS LAST,l.creado_en,x.id FOR UPDATE OF x,l`,[...scope,origins[0].id,ingredients.map(item=>item.id)]);
  const consumption=[];
  for(const item of ingredients){
   let remaining=quantity;
   for(const lot of lots.filter(lot=>lot.insumo_id===item.id)){
    const amount=Math.min(remaining,Number(lot.available));
    consumption.push({...lot,amount});
    remaining-=amount;
    if(!remaining)break;
   }
   if(remaining)throw new ReceiptError(409,`Stock insuficiente de ${item.nombre} en Freezer cocina. El pedido no se registró.`);
  }
  await rows("SELECT set_config('app.usuario_id',$1,true),set_config('app.motivo',$2,true),set_config('app.clave_operacion',$3,true),set_config('app.sesion_id',$4,true)",
   [actor,'Envío a cocina y consumo de receta piloto',operation,session.id||'']);
  const menu=await setupMenu(rows,company,branch,actor,ingredients);
  const mesa=await tableSession(rows,company,branch,actor,people);
  const [station]=await rows(`INSERT INTO estaciones_cocina(empresa_id,sucursal_id,nombre) VALUES($1,$2,'Cocina')
   ON CONFLICT(empresa_id,sucursal_id,nombre) DO NOTHING RETURNING id`,scope);
  const [existingStation]=station?[]:await rows("SELECT id FROM estaciones_cocina WHERE empresa_id=$1 AND sucursal_id=$2 AND nombre='Cocina' AND activa",scope);
  if(!station&&!existingStation)throw new ReceiptError(409,'La estación Cocina está inactiva.');
  const stationId=(station??existingStation).id;
  await rows(`INSERT INTO productos_estaciones(empresa_id,sucursal_id,producto_sucursal_id,estacion_id) VALUES($1,$2,$3,$4)
   ON CONFLICT(empresa_id,producto_sucursal_id,estacion_id) DO NOTHING`,[...scope,menu.id,stationId]);
  const code='COC-PILOTO-'+operation;
  const [order]=await rows(`INSERT INTO pedidos(empresa_id,sucursal_id,codigo,tipo,sesion_mesa_id,creado_por,tomado_por,modificado_por,confirmado_por,confirmado_en,cliente_nombre,estado,observaciones,clave_operacion)
   VALUES($1,$2,$3,'local',$4,$5,$5,$5,$5,clock_timestamp(),nullif($6,''),'confirmado',nullif($7,''),$8) RETURNING id`,
   [...scope,code,mesa,actor,customer,notes,operation]);
  const [line]=await rows(`INSERT INTO pedidos_detalle(empresa_id,sucursal_id,pedido_id,producto_sucursal_id,nombre_producto,cantidad,precio_unitario,modalidad,receta_id,importe_original,secuencia,observaciones)
   VALUES($1,$2,$3,$4,$5,$6,$7,'directa',$8,$6::numeric*$7::numeric,1,nullif($9,'')) RETURNING id`,
   [...scope,order.id,menu.id,pilotProduct.name,quantity,pilotProduct.price/100,menu.receta_id,notes]);
  const [ticket]=await rows(`INSERT INTO comandas(empresa_id,sucursal_id,pedido_id,estacion_id,enviado_por,enviado_en,revision,clave_operacion)
   VALUES($1,$2,$3,$4,$5,clock_timestamp(),1,$6) RETURNING id`,[...scope,order.id,stationId,actor,operation]);
  await rows('INSERT INTO comandas_detalle(empresa_id,sucursal_id,comanda_id,pedido_detalle_id,cantidad) VALUES($1,$2,$3,$4,$5)',[...scope,ticket.id,line.id,quantity]);
  await rows(`INSERT INTO pedidos_eventos(empresa_id,sucursal_id,pedido_id,usuario_id,accion,estado_nuevo,datos,clave_evento)
   VALUES($1,$2,$3,$4,'enviar_cocina','confirmado',$5,$6)`,[...scope,order.id,actor,{hash,comandaId:ticket.id},operation]);
  const [production]=await rows(`INSERT INTO producciones(empresa_id,sucursal_id,codigo,receta_id,modalidad,pedido_detalle_id,cantidad_elaborada,unidad_id,receta_snapshot,producido_por,iniciado_en,clave_operacion)
   VALUES($1,$2,$3,$4,'directa',$5,$6,$7,$8,$9,clock_timestamp(),$10) RETURNING id`,
   [...scope,code,menu.receta_id,line.id,quantity,ingredients[0].unidad_base_id,{ingredients,portionPerDish:1,origin:origins[0].id},actor,operation]);
  for(const lot of consumption){
   const [detail]=await rows(`INSERT INTO producciones_detalle(empresa_id,sucursal_id,produccion_id,existencia_id,cantidad_consumida_base,costo_unitario_base)
    VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,[...scope,production.id,lot.id,lot.amount,lot.costo_unitario_base]);
   lot.detail=detail.id;
  }
  await rows("UPDATE producciones SET estado='confirmada' WHERE empresa_id=$1 AND sucursal_id=$2 AND id=$3",[...scope,production.id]);
  for(const [index,lot] of consumption.entries()){
   const version=(BigInt(lot.version)+1n).toString();
   await rows(`INSERT INTO movimientos_inventario(empresa_id,sucursal_id,existencia_id,tipo,cantidad_delta,version_saldo,usuario_id,motivo,produccion_detalle_id,clave_operacion,indice_operacion,hash_solicitud)
    VALUES($1,$2,$3,'consumo_produccion',-$4::numeric,$5,$6,$7,$8,$9,$10,$11)`,
    [...scope,lot.id,lot.amount,version,actor,code,lot.detail,operation,index+1,hash]);
   await rows('UPDATE existencias SET cantidad=cantidad-$4::numeric,version=$5 WHERE empresa_id=$1 AND sucursal_id=$2 AND id=$3',
    [...scope,lot.id,lot.amount,version]);
  }
  const folio=await nextKitchenFolio(client,session);
  const result={number:code,folio,real:true};
  await completeOrderDraft(client,session,operation,result,sharedOrder.contenido);
  if(!connection)await client.query('COMMIT');
  return result;
 }catch(error){
  if(!connection)await client.query('ROLLBACK');
  if(error.code==='23505')throw new ReceiptError(409,'Existe una configuración operativa en conflicto con el piloto.');
  throw error;
 }finally{
  if(!connection)client.release();
 }
}
