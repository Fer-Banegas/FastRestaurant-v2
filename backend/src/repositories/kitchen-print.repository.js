import { hasCapability } from '../config/database-profile.js';
/* Este archivo reúne la preparación, el envío y el seguimiento de trabajos de impresión. */
import { createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pool } from '../config/database.js';
import { ReceiptError } from '../services/inventory-receipt.validation.js';
import { draftUuid } from '../services/order-draft.validation.js';
import { prebillLines } from '../../../shared/prebill.mjs';
import { kitchenEscPos, encodeTicketLines } from '../../../shared/kitchen-esc-pos.mjs';
import { compositionChanges, compositionChangeRows } from '../../../shared/order-composition.mjs';

const destinations = ['kitchen', 'reception', 'prebill'];
const digest = value => createHash('sha256').update(value).digest();
const configuredAgents = () => {
  if (process.env.FASTRESTAURANT_DB_PROFILE === 'production' && !hasCapability('printing')) return [];
  let config;
  try {
    config = JSON.parse(process.env.FASTRESTAURANT_PRINT_AGENTS ??
      (process.env.FASTRESTAURANT_DB_PROFILE === 'production' ? '[]'
        : readFileSync(new URL('../../.env.print-agents.json', import.meta.url), 'utf8')));
  }
  catch { return []; }
  if (!Array.isArray(config)) return [];
  return config.filter(agent => agent && draftUuid(agent.company) && draftUuid(agent.branch) &&
    destinations.includes(agent.destination) && /^[a-f0-9]{64}$/.test(agent.sha256));
};
const routeConfigured = (s, target) => configuredAgents().some(agent =>
  agent.company === s.empresa_id && agent.branch === s.sucursal_id && agent.destination === target);
const scope = s => [s.empresa_id, s.sucursal_id, s.usuario_id];

/* El origen del agente determina empresa, sucursal y destino de la cola. */
export function authenticatePrintAgent(header) {
  const match = /^Bearer ([a-f0-9]{64})$/.exec(header ?? '');
  if (!match) return null;
  const hash = digest(match[1]);
  const agent = configuredAgents().find(item => timingSafeEqual(hash, Buffer.from(item.sha256, 'hex')));
  return agent ? [agent.company, agent.branch, agent.destination] : null;
}

/* Prepara los datos que corresponden a impresión. */
export async function buildPrintSnapshot(client, s, draft, result) {
  const { rows: [ identity ] } = await client.query(`
    SELECT e.nombre AS empresa, u.nombre_completo AS mesero, sc.zona_horaria
    FROM sucursales sc JOIN empresas e ON e.id=sc.empresa_id
    JOIN usuarios u ON u.empresa_id=e.id AND u.id=$3
    WHERE sc.empresa_id=$1 AND sc.id=$2`, scope(s));
  const groups = new Map();
  let count = 0;
  for (const line of draft.lines) {
    const product = draft.products.find(item => item.id === line.productId);
    if (!product) continue;
    const optionLabels = product.options.filter(option => line.optionIds.includes(option.id)).map(option => option.label);
    const options = [...optionLabels, ...compositionChanges(product.ingredients, line.composition)].join('\n');
    const changes = [
      ...optionLabels.map(label => ({ label })),
      ...compositionChangeRows(product.ingredients, line.composition),
    ];
    if (!groups.has(product.id)) groups.set(product.id, { name: product.name, units: [] });
    for (let index = 0; index < line.quantity; index++) {
      groups.get(product.id).units.push({ options, changes, notes: line.notes });
      count++;
    }
  }
  const channel = draft.channel;
  const data = draft.details[channel];
  const table = channel === 'local' && data.tableId != null
    ? (await client.query(`SELECT m.numero_area AS number,a.nombre AS location
      FROM mesas m JOIN areas_mesas a ON (a.empresa_id,a.sucursal_id,a.id)=(m.empresa_id,m.sucursal_id,m.area_id)
      WHERE (m.empresa_id,m.sucursal_id,m.numero)=($1,$2,$3)`,
      [s.empresa_id,s.sucursal_id,String(data.tableId)])).rows[0]
    : null;
  return {
    ...result,
    business: identity.empresa,
    date: new Intl.DateTimeFormat('es-HN', {
      dateStyle: 'short', timeStyle: 'short', timeZone: identity.zona_horaria,
    }).format(new Date()),
    attendedBy: identity.mesero,
    channel: { local: 'Consumo en local', delivery: 'Delivery', pickup: 'Pickup' }[channel],
    ...(table ? { tableNumber: table.number, tableLocation: table.location } : {}),
    destinationLabel: { local: 'Mesa', delivery: 'Entrega', pickup: 'Retiro' }[channel],
    destination: channel === 'local' ? (table ? `${table.number} · ${table.location}` : String(data.tableId ?? 'Por indicar')) :
      channel === 'delivery' ? [data.address, data.city].filter(Boolean).join(', ') : 'En restaurante',
    customer: (data.customer || data.receiver || '').trim() || 'Sin nombre de cliente',
    people: channel === 'local' ? data.people : null,
    schedule: channel === 'local' ? '' : data.timing === 'scheduled' ? data.scheduledAt.replace('T', ' · ') : 'Lo antes posible',
    customerNotes: data.customerNotes,
    instructions: data.instructions,
    groups: [...groups.values()], count,
  };
}

/* Prepara los datos de cocina, impresión que usa esta operación. */
export async function enqueueKitchenPrint(client, s, operation, target, key, order) {
  if (!routeConfigured(s, target)) return false;
  return enqueueKitchenBytes(client, s, operation, target, key, kitchenEscPos(order, target));
}

async function enqueueKitchenBytes(client, s, operation, target, key, content) {
  const bytes = Buffer.from(content);
  if (bytes.length > 65536) return false;
  await client.query(`INSERT INTO cola_comandas_lan (empresa_id,sucursal_id,usuario_id,operacion,destino,clave,contenido)
    VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (empresa_id,sucursal_id,usuario_id,operacion,destino,clave) DO NOTHING`,
  [...scope(s), operation, target, key, bytes]);
  return true;
}

export async function queueHistoricalKitchenCopy(s, orderId, commandId, key, lines) {
  if (!routeConfigured(s, 'kitchen')) {
    throw new ReceiptError(409, 'Configura la estación de Cocina para imprimir esta comanda.');
  }
  const { rows: [origin] } = await pool.query(`SELECT b.operacion, b.usuario_id
    FROM comandas c
    JOIN borradores_pedido b ON (b.empresa_id,b.sucursal_id,b.usuario_id,b.operacion)
      =(c.empresa_id,c.sucursal_id,c.enviado_por,c.clave_operacion)
    WHERE (c.empresa_id,c.sucursal_id,c.pedido_id,c.id)=($1,$2,$3,$4) AND b.estado='finalizado'`,
  [s.empresa_id, s.sucursal_id, orderId, commandId]);
  if (!origin && process.env.FASTRESTAURANT_DB_PROFILE === 'production') {
    const bytes = Buffer.from(encodeTicketLines(['COPIA - REIMPRESION', ...lines]));
    if (bytes.length > 65536) throw new ReceiptError(409, 'La comanda excede el tamaño máximo de impresión.');
    const {rows} = await pool.query(`INSERT INTO cola_comandas_lan
      (empresa_id,sucursal_id,usuario_id,comanda_historica_id,destino,clave,contenido)
      SELECT empresa_id,sucursal_id,$5,id,'kitchen',$6,$7 FROM comandas
      WHERE (empresa_id,sucursal_id,pedido_id,id)=($1,$2,$3,$4)
      ON CONFLICT (empresa_id,sucursal_id,comanda_historica_id,clave)
        WHERE comanda_historica_id IS NOT NULL DO NOTHING RETURNING id`,
    [s.empresa_id, s.sucursal_id, orderId, commandId, s.usuario_id, key, bytes]);
    if (!rows.length) {
      const {rowCount} = await pool.query(`SELECT 1 FROM cola_comandas_lan q JOIN comandas c
          ON (c.empresa_id,c.sucursal_id,c.id)=(q.empresa_id,q.sucursal_id,q.comanda_historica_id)
        WHERE (q.empresa_id,q.sucursal_id,c.pedido_id,c.id,q.clave)=($1,$2,$3,$4,$5)
          AND q.destino='kitchen'`,[s.empresa_id,s.sucursal_id,orderId,commandId,key]);
      if (!rowCount) throw new ReceiptError(404, 'Comanda no disponible.');
    }
    return {queued:true};
  }
  if (!origin) throw new ReceiptError(409, 'La comanda no tiene un origen compatible con la cola de Cocina.');

  // La referencia de la cola conserva el borrador y su usuario original.
  const source = { ...s, usuario_id: origin.usuario_id };
  if (!await enqueueKitchenBytes(pool, source, origin.operacion, 'kitchen', key,
    encodeTicketLines(['COPIA - REIMPRESION', ...lines]))) {
    throw new ReceiptError(409, 'La comanda excede el tamaño máximo de impresión.');
  }
  return { queued: true };
}

/* Una copia manual reutiliza la comanda confirmada y la clave del intento. */
export async function requestKitchenPrint(s, { operation, destination, key } = {}) {
  if (!draftUuid(operation) || !draftUuid(key) || !['kitchen','reception'].includes(destination)) {
    throw new ReceiptError(400, 'Solicitud de impresión inválida.');
  }
  const { rows: [draft] } = await pool.query(`SELECT resultado->'impresion' AS ticket, resultado->>'real' AS real
    FROM borradores_pedido WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3 AND operacion=$4 AND estado='finalizado'`,
  [...scope(s), operation]);
  if (!draft?.ticket || (process.env.FASTRESTAURANT_DB_PROFILE === 'production' && draft.real !== 'true')) throw new ReceiptError(404, 'No hay una comanda guardada para este pedido.');
  if (!await enqueueKitchenPrint(pool, s, operation, destination, key, draft.ticket)) {
    throw new ReceiptError(409, 'No hay una ruta de impresión disponible para ese destino o la comanda excede el tamaño admitido.');
  }
  return { queued: true };
}

/* Prefiere las líneas que ya fueron guardadas en el cierre o en el respaldo. */
export async function queuePrebill(client,s,id,key,account,{ includeEstimates = false } = {}) {
  const lines=account.precuenta_caja ?? account.respaldo?.precuenta ?? prebillLines(account, {taxExample: Boolean(account.test), includeEstimates});
  return queuePrebillStationTicket(client,s,id,key,lines,{test:Boolean(account.test), label:'La precuenta'});
}

/* Precuentas y comprobantes comparten destino. La guía de rasgado evita el corte por ESC/POS. */
export async function queuePrebillStationTicket(client,s,id,key,lines,{test=false,label='El comprobante',once=false,retryJob}={}) {
  const bytes=Buffer.from(encodeTicketLines(lines, false, 10));
  if(bytes.length>65536)throw new ReceiptError(400,`${label} excede el tamaño de impresión admitido.`);
  // El comprobante automático se identifica por cuenta y contenido. Un reenvío señala el trabajo anterior.
  if (once) {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('comprobante:'||$1::uuid::text,0))",[id]);
    const {rows:[existing]} = await client.query(`SELECT id,estado FROM cola_comandas_lan
      WHERE empresa_id=$1 AND sucursal_id=$2 AND pedido_cuenta_id=$3 AND destino='prebill' AND contenido=$4
      ORDER BY creado_en DESC,id DESC LIMIT 1`,[s.empresa_id,s.sucursal_id,id,bytes]);
    if (existing && (retryJob !== existing.id || ['pendiente','enviando'].includes(existing.estado))) return existing;
    if (retryJob && !existing) throw new ReceiptError(409,'No se encontró el envío anterior. Abre de nuevo el comprobante.');
  }
  if(!routeConfigured(s,'prebill')) throw new ReceiptError(409,'Configura la estación de precuentas antes de imprimir.');
  const {rows:[job]} = await client.query(`INSERT INTO cola_comandas_lan(empresa_id,sucursal_id,usuario_id,pedido_cuenta_id,operacion,destino,clave,contenido)
    VALUES($1,$2,$3,$4,$5,'prebill',$6,$7) ON CONFLICT DO NOTHING RETURNING id,estado`,
  [...scope(s),test?null:id,test?id:null,key,bytes]);
  return job;
}

/* Un trabajo sin confirmación puede haber llegado al papel. Se marca incierto y no se reclama de nuevo. */
export async function claimKitchenPrint(agent, db = pool) {
  await db.query(`UPDATE cola_comandas_lan SET estado='incierto',finalizado_en=clock_timestamp()
    WHERE empresa_id=$1 AND sucursal_id=$2 AND destino=$3 AND estado='enviando'
    AND tomado_en < clock_timestamp() - interval '2 minutes'`, agent);
  const { rows: [job] } = await db.query(`
    WITH next_job AS (
      SELECT id FROM cola_comandas_lan WHERE empresa_id=$1 AND sucursal_id=$2 AND destino=$3 AND estado='pendiente'
      ORDER BY creado_en,id LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    UPDATE cola_comandas_lan q SET estado='enviando',tomado_en=clock_timestamp()
    FROM next_job WHERE q.id=next_job.id RETURNING q.id,q.contenido`, agent);
  return job ? { id: job.id, payload: job.contenido.toString('base64') } : null;
}

/* Acepta repetir la confirmación del mismo estado y número de trabajo de Windows. */
export async function finishKitchenPrint(agent, id, body, db = pool) {
  if (!draftUuid(id) || !['enviado', 'incierto'].includes(body?.status) ||
      (body.status === 'enviado' && (!Number.isInteger(body.spoolJob) || body.spoolJob < 1 || body.spoolJob > 2147483647))) return false;
  const spoolJob = body.status === 'enviado' ? body.spoolJob : null;
  const { rowCount } = await db.query(`UPDATE cola_comandas_lan
    SET estado=$5,trabajo_windows=$6,finalizado_en=clock_timestamp()
    WHERE empresa_id=$1 AND sucursal_id=$2 AND destino=$3 AND id=$4
    AND (estado='enviando' OR (estado=$5 AND trabajo_windows IS NOT DISTINCT FROM $6::integer))`,
  [...agent, id, body.status, spoolJob]);
  return rowCount === 1;
}
