/* Este archivo reúne el registro del pago completo y la liberación de la mesa. */
import { saveCashierDocuments } from './cashier-document.repository.js';
import { validateTransferAttachment } from '../services/transfer-attachment.validation.js';
import { createHash, randomUUID } from 'node:crypto';
import { pool } from '../config/database.js';
import { ReceiptError } from '../services/inventory-receipt.validation.js';
import { draftUuid } from '../services/order-draft.validation.js';
import { assertCashierScope, getActiveAccount } from './active-accounts.repository.js';

const fail = (status, message) => { throw new ReceiptError(status,message); };
const states = ['confirmado','en_preparacion','listo','servido'];
const cents = value => Math.round(Number(value) * 100);
/* Prepara los datos de decimal que usa esta operación. */
const decimal = value => (value / 100).toFixed(2);

/* Prepara los datos de campo que usa esta operación. */
function field(value, pattern, label, optional = false) {
  if (typeof value === 'string' && (pattern.test(value.trim()) || optional && !value.trim())) return value.trim();
  fail(400, `${label} inválido.`);
}

function validate(id, body) {
  const {key,revision,method,notes = ''} = body ?? {};
  if (!draftUuid(id) || !draftUuid(key)) fail(400,'Identificador de cobro inválido.');
  /* Revisa campos distintos para efectivo, tarjeta y transferencia antes de tocar la base de datos. */
  const details = {};
  if (method === 'cash') details.received = field(body.received,/^\d{1,7}(?:\.\d{1,2})?$/,'Monto recibido');
  else if (method === 'card') {
    details.brand = field(body.brand ?? '',/^(Visa|Mastercard|American Express|Otra)$/,'Marca de la tarjeta',true);
    details.bank = field(body.bank ?? '',/^.{1,60}$/u,'Banco',true);
    details.lastFour = field(body.lastFour ?? '',/^\d{4}$/,'Últimos cuatro dígitos',true);
    details.authorization = field(body.authorization ?? '',/^\d{1,10}$/,'Número de autorización',true);
    if (body.transaction !== undefined) details.transaction = field(body.transaction,/^(Crédito|Débito)$/u,'Tipo de tarjeta');
  } else if (method === 'transfer') {
    if (body.transferStatus !== 'Confirmada') fail(409,'Confirma la transferencia antes de registrar el cobro.');
    details.bank = field(body.bank,/^.{1,60}$/u,'Banco');
    details.reference = field(body.reference,/^.{1,60}$/u,'Número de referencia');
    details.sender = field(body.sender,/^(?=.*\p{L})[\p{L}\p{M} .'’\x2d]{1,120}$/u,'Nombre del titular');
    details.date = field(body.date,/^\d{4}-\d{2}-\d{2}$/,'Fecha');
    details.time = field(body.time,/^(?:[01]\d|2[0-3]):[0-5]\d$/,'Hora');
  } else fail(400,'Selecciona un método de pago.');
  const tip = body.tip === undefined ? 0 : cents(field(body.tip,/^\d{1,7}(?:\.\d{1,2})?$/,'Propina'));
  return {key, ...(tip ? {tip} : {}), revision:field(revision,/^[a-f0-9]{64}$/,'Versión de precuenta'), method,
    notes:field(notes,/^[\s\S]{1,200}$/,'Texto de notas',true),details};
}

/* Confirma el pago completo y guarda sus documentos. Las sesiones antiguas que siguen abiertas se cierran al cobrar. */
export async function registerCashierPayment(s,id,body,connection) {
  assertCashierScope(s);
  if (process.env.DB_NAME !== 'fastrestaurant_v2_test') fail(403,'El registro de cobros solo está habilitado en test.');
  const request = validate(id,body);
  const {key,method,details} = request;
  if (body.attachment !== undefined && !['transfer','card'].includes(method)) fail(400,'El comprobante corresponde a un pago con tarjeta o transferencia.');
  const attachment = validateTransferAttachment(body.attachment);
  /* La firma identifica el contenido exacto de la solicitud, incluido el comprobante si existe. */
  const signature = createHash('sha256').update(JSON.stringify({id,...request}));
  if (attachment) signature.update(JSON.stringify({name:attachment.name,type:attachment.type})).update(attachment.content);
  const hash = signature.digest('hex');
  const scope = [s.empresa_id,s.sucursal_id];
  const actor = s.usuario_id;
  const client = connection ?? await pool.connect();
  const query = (sql,params) => client.query(sql,params);
  try {
    /* Inicia una transacción para que los cambios de esta operación se guarden juntos. */
    if (!connection) await query('BEGIN');
    await query("SELECT pg_advisory_xact_lock(hashtextextended('finanzas:'||$1::uuid::text,0))",[scope[0]]);
    /* Si la operación ya se confirmó con la misma clave y los mismos datos, devuelve ese resultado. */
    const {rows:[previous]} = await query(`SELECT pedido_id,usuario_id,datos FROM pedidos_eventos
      WHERE empresa_id=$1 AND sucursal_id=$2 AND clave_evento=$3 AND accion='cobrar_cuenta_mesa'`,[...scope,key]);
    if (previous) {
      if (previous.pedido_id !== id || previous.usuario_id !== actor || previous.datos.hash !== hash) fail(409,'La clave corresponde a otra solicitud de cobro.');
      if (!connection) await query('COMMIT');
      return {paid:true};
    }

    /* Bloquea la sesión de mesa para que otro cobro o cambio de pedido no se cruce con este. */
    const {rows:[table]} = await query(`SELECT sm.id,p.tomado_por FROM sesiones_mesa sm JOIN pedidos p
      ON (p.empresa_id,p.sucursal_id,p.sesion_mesa_id)=(sm.empresa_id,sm.sucursal_id,sm.id)
      WHERE p.empresa_id=$1 AND p.sucursal_id=$2 AND p.id=$3 FOR UPDATE OF sm`,[...scope,id]);
    if (!table) fail(409,'La cuenta ya no está pendiente de cobro.');
    await getActiveAccount(s,id,client,true);
    const account = await getActiveAccount(s,id,client);
    if (!account.servicio_terminado || account.revision !== request.revision) fail(409,'Actualiza la precuenta antes de cobrar.');
    const total = cents(account.total);
    const tip = request.tip ?? 0;
    const amountDue = total + tip;
    const received = method === 'cash' ? cents(details.received) : amountDue;
    if (!Number.isSafeInteger(total) || total <= 0 || amountDue > 999999999 || received < amountDue) fail(400,'El monto debe cubrir el total y estar dentro del límite de cobro.');

    /* Busca un turno abierto del cajero que permita el método de pago escogido. */
    const {rows:turns} = await query(`SELECT t.id,mp.id AS method_id,
      (clock_timestamp() AT TIME ZONE sc.zona_horaria)::date::text AS today
      FROM turnos_caja t JOIN sucursales sc ON (sc.empresa_id,sc.id)=(t.empresa_id,t.sucursal_id)
      JOIN cajas c ON (c.empresa_id,c.sucursal_id,c.id)=(t.empresa_id,t.sucursal_id,t.caja_id) AND c.activa
      JOIN cajas_usuarios cu ON (cu.empresa_id,cu.sucursal_id,cu.caja_id,cu.usuario_id)=(t.empresa_id,t.sucursal_id,t.caja_id,t.cajero_id) AND cu.activo
      JOIN cajas_metodos_pago cm ON (cm.empresa_id,cm.sucursal_id,cm.caja_id)=(t.empresa_id,t.sucursal_id,t.caja_id) AND cm.activo
      JOIN metodos_pago mp ON (mp.empresa_id,mp.id)=(cm.empresa_id,cm.metodo_pago_id) AND mp.activo
      WHERE t.empresa_id=$1 AND t.sucursal_id=$2 AND t.cajero_id=$3 AND t.estado='abierto'
        AND mp.codigo=$4 AND mp.es_efectivo=$5 FOR UPDATE OF t FOR SHARE OF c,cu,cm,mp`,[...scope,actor,method,method==='cash']);
    if (turns.length !== 1) fail(409,'Se necesita un único turno abierto con este método habilitado para el cajero.');
    const [turn] = turns;
    if (method === 'transfer' && details.date !== turn.today) fail(400,'La fecha de transferencia debe ser la de hoy en la sucursal.');

    /* Comprueba que los pedidos de la mesa pertenecen a la cuenta que se va a cerrar. */
    const {rows:orders} = await query(`SELECT id,estado,pedido_cuenta_id FROM pedidos
      WHERE empresa_id=$1 AND sucursal_id=$2 AND sesion_mesa_id=$3 AND estado <> 'cancelado'
      ORDER BY confirmado_en,id FOR UPDATE`,[...scope,table.id]);
    const grouped = new Map(orders.map(order => [order.id,[]]));
    if (orders.some(order => !states.includes(order.estado) || order.id !== id && order.pedido_cuenta_id !== id)) {
      fail(409,'La mesa tiene otros pedidos que deben resolverse antes de liberarla.');
    }
    for (const item of account.items) {
      if (!grouped.has(item.pedido)) fail(409,'La cuenta incluye un pedido fuera de la mesa.');
      grouped.get(item.pedido).push(item);
    }
    const {rowCount:existing} = await query('SELECT 1 FROM cuentas WHERE empresa_id=$1 AND sucursal_id=$2 AND pedido_id=ANY($3::uuid[]) LIMIT 1',
      [...scope,[...grouped.keys()]]);
    if (existing) fail(409,'La cuenta ya tiene asignaciones de cobro. Revisa su saldo antes de continuar.');

    await query("SELECT set_config('app.usuario_id',$1,true),set_config('app.motivo','Cobro completo de mesa',true)",[actor]);
    /* Prepara un pago por pedido de la cuenta, con el importe que le corresponde. */
    const payments = [];
    let change = received - amountDue;
    let remainingTip = tip;
    for (const [orderId, items] of grouped) {
      const subtotal = items.reduce((sum,item) => sum + cents(item.importe),0);
      if (!subtotal) continue;
      const partTip = remainingTip;
      const partTotal = subtotal + partTip;
      // El esquema imputa cada pago al pedido de origen de sus productos.
      const operation = randomUUID();
      const {rows:[bill]} = await query(`INSERT INTO cuentas(empresa_id,sucursal_id,pedido_id,nombre)
        VALUES($1,$2,$3,'Cuenta de consumo') RETURNING id`,[...scope,orderId]);
      await query(`INSERT INTO cuentas_asignaciones(empresa_id,sucursal_id,pedido_id,cuenta_id,pedido_detalle_id,cantidad,importe_original,secuencia,creado_por)
        SELECT $1,$2,$3,$4,x.detalle_id,x.cantidad,x.importe,row_number() OVER (),$6
        FROM jsonb_to_recordset($5::jsonb) AS x(detalle_id uuid,cantidad numeric,importe numeric)`,
      [...scope,orderId,bill.id,JSON.stringify(items),actor]);
      const cash = method === 'cash' ? decimal(partTotal + change) : null;
      const {rows:[attempt]} = await query(`INSERT INTO intentos_pago(empresa_id,sucursal_id,cuenta_id,turno_id,cajero_id,efectivo_declarado,clave_operacion,hash_solicitud)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,[...scope,bill.id,turn.id,actor,cash,operation,hash]);
      const {rows:[payment]} = await query(`INSERT INTO pagos(empresa_id,sucursal_id,cuenta_id,turno_id,intento_id,registrado_por,pagado_en,importe_total,clave_operacion,hash_solicitud)
        VALUES($1,$2,$3,$4,$5,$6,transaction_timestamp(),$7,$8,$9) RETURNING id`,[...scope,bill.id,turn.id,attempt.id,actor,decimal(partTotal),operation,hash]);
      const {rows:[part]} = await query(`INSERT INTO pagos_partes(empresa_id,sucursal_id,pago_id,metodo_id,principal,recibido,cambio,referencia,tarjeta_ultimos_cuatro,referencia_autorizacion,propina)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [...scope,payment.id,turn.method_id,decimal(subtotal),cash,decimal(change),details.reference ?? null,details.lastFour || null,details.authorization || null,decimal(partTip)]);
      if (partTip) await query(`INSERT INTO propinas(empresa_id,sucursal_id,pago_parte_id,beneficiario_id,importe)
        VALUES($1,$2,$3,$4,$5)`,[...scope,part.id,table.tomado_por,decimal(partTip)]);
      await query(`INSERT INTO pagos_imputaciones(empresa_id,sucursal_id,pago_parte_id,asignacion_id,importe,cantidad)
        SELECT $1,$2,$3,id,importe_original,cantidad FROM cuentas_asignaciones WHERE empresa_id=$1 AND sucursal_id=$2 AND cuenta_id=$4 AND importe_original>0`,
      [...scope,part.id,bill.id]);
      if (method === 'cash') await query(`INSERT INTO movimientos_caja(empresa_id,sucursal_id,turno_id,tipo,importe_delta,pago_parte_id,usuario_id,motivo,ocurrido_en,clave_operacion,indice_operacion)
        VALUES($1,$2,$3,'cobro',$4,$5,$6,'Cobro de mesa',transaction_timestamp(),$7,1)`,[...scope,turn.id,decimal(partTotal),part.id,actor,operation]);
      await query(`UPDATE intentos_pago SET estado='confirmado',resuelto_en=transaction_timestamp(),resolucion='Cobro completo de mesa'
        WHERE empresa_id=$1 AND sucursal_id=$2 AND id=$3`,[...scope,attempt.id]);
      payments.push(payment.id);
      change = 0;
      remainingTip = 0;
    }

    /* Comprueba que la cuenta quedó saldada antes de confirmar el cobro. */
    const {rows:[balance]} = await query(`SELECT coalesce(sum(v.pendiente),0)=0 AS settled
      FROM cuentas c JOIN v_saldos_cuentas v ON (v.empresa_id,v.sucursal_id,v.cuenta_id)=(c.empresa_id,c.sucursal_id,c.id)
      WHERE c.empresa_id=$1 AND c.sucursal_id=$2 AND c.pedido_id=ANY($3::uuid[])`,[...scope,[...grouped.keys()]]);
    if (!balance.settled) fail(409,'Queda saldo pendiente en la mesa.');
    const {rows:[closed]} = await query(`UPDATE sesiones_mesa SET cerrada_en=clock_timestamp(),cerrada_por=$4,version=version+1
      WHERE empresa_id=$1 AND sucursal_id=$2 AND id=$3 AND cerrada_en IS NULL RETURNING cerrada_en::text`,[...scope,table.id,actor]);
    if (closed) await query(`UPDATE sesiones_mesa_mesas SET hasta=$4 WHERE empresa_id=$1 AND sucursal_id=$2 AND sesion_mesa_id=$3 AND hasta IS NULL`,
      [...scope,table.id,closed.cerrada_en]);
    await query(`UPDATE pedidos SET estado='finalizado',modificado_por=$4,version=version+1
      WHERE empresa_id=$1 AND sucursal_id=$2 AND id=ANY($3::uuid[])`,[...scope,[...grouped.keys()],actor]);
    /* Deja constancia de qué cuenta se cobró, quién lo hizo y qué pagos quedaron asociados. */
    const {rows:[event]} = await query(`INSERT INTO pedidos_eventos(empresa_id,sucursal_id,pedido_id,usuario_id,accion,estado_anterior,estado_nuevo,datos,clave_evento)
      VALUES($1,$2,$3,$4,'cobrar_cuenta_mesa',$5,'finalizado',$6,$7) RETURNING id`,
    [...scope,id,actor,account.estado,{hash,payments,method,total:decimal(amountDue),principal:decimal(total),propina:decimal(tip),notes:request.notes,details},key]);
    if (attachment) await query(`INSERT INTO comprobantes_cobro(empresa_id,sucursal_id,evento_cobro_id,nombre,tipo,contenido)
      VALUES($1,$2,$3,$4,$5,$6)`,[...scope,event.id,attachment.name,attachment.type,attachment.content]);
    await saveCashierDocuments(client,scope,event.id,{
      ...account,propina:decimal(tip),total_con_propina:decimal(amountDue),
    });
    /* Confirma la transacción después de completar las comprobaciones y escrituras. */
    if (!connection) await query('COMMIT');
    return {paid:true};
  } catch (error) {
    /* Revierte los cambios pendientes cuando la operación falla. */
    if (!connection) await query('ROLLBACK');
    throw error;
  } finally { if (!connection) client.release(); }
}
