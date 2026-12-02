<script setup>
import { prebillBreakdown } from '../../../../shared/prebill.mjs'

const props = defineProps({
  order: { type: Object, required: true },
  date: { type: Intl.DateTimeFormat, required: true },
  time: { type: Intl.DateTimeFormat, required: true },
})
const currency = new Intl.NumberFormat('es-HN', { style: 'currency', currency: 'HNL' })
const money = value => value == null ? '—' : currency.format(value)
const breakdown = computed(() => prebillBreakdown(props.order.items))
const total = computed(() => {
  if (props.order.total != null) return props.order.total
  const items = props.order.items
  if (!items.length || items.some(item => item.importe == null)) return null
  return items.reduce((sum, item) => sum + Math.round(Number(item.importe) * 100), 0) / 100
})
const channel = computed(() => ({ delivery: 'Delivery', pickup: 'Pickup' })[props.order.tipo] ?? 'Consumo en local')
const commands = computed(() => props.order.comandas ?? [])
const ingredientText = items => items.map(item => item.porciones == null
  ? item.nombre : `${item.nombre} × ${item.porciones}`).join(', ')
</script>

<template>
  <section class="order-consumption" aria-label="Consumos de la cuenta">
    <dl class="order-facts">
      <div v-if="!order.tipo"><dt>Mesa</dt><dd>{{ order.numero_mesa ?? order.mesa ?? '—' }}</dd></div>
      <div v-if="order.ubicacion_mesa"><dt>Ubicación</dt><dd>{{ order.ubicacion_mesa }}</dd></div>
      <div><dt>Tipo</dt><dd>{{ channel }}</dd></div>
      <div><dt>Cliente</dt><dd>{{ order.cliente_nombre?.trim() || 'Consumidor final' }}</dd></div>
      <div><dt>Mesero</dt><dd>{{ order.mesero || '—' }}</dd></div>
      <div><dt>Fecha y hora</dt><dd v-if="order.confirmado_en">{{ date.format(new Date(order.confirmado_en)) }}<br>{{ time.format(new Date(order.confirmado_en)) }}</dd><dd v-else>—</dd></div>
    </dl>
    <h3>Detalle del consumo</h3>
    <TablaConsumoPedido v-if="breakdown.lines.length" :items="breakdown.lines">
      <template #details="{ item }">
        <small v-if="item.ingredientes?.length" class="item-note">Incluye {{ ingredientText(item.ingredientes) }}</small>
        <small v-else-if="Array.isArray(item.ingredientes)" class="item-note">Sin ingredientes registrados en la preparación</small>
        <small v-if="item.observaciones" class="item-note">{{ item.observaciones }}</small>
      </template>
    </TablaConsumoPedido>
    <p v-else>Todavía no hay consumos en esta cuenta.</p>
    <details v-if="commands.length" class="order-commands">
      <summary>Ver comandas ({{ commands.length }})</summary>
      <ul>
        <li v-for="(command, index) in commands" :key="command.id">
          <details>
            <summary>
              Comanda {{ command.folio || command.codigo || command.codigo_pedido || index + 1 }}
              <time v-if="command.enviado_en" :datetime="command.enviado_en">{{ time.format(new Date(command.enviado_en)) }}</time>
              <strong v-if="command.total != null">{{ money(command.total) }}</strong>
            </summary>
            <pre v-if="command.lineas?.length">{{ command.lineas.join('\n') }}</pre>
            <ul v-else>
              <li v-for="item in order.items.filter(item => item.pedido === command.pedido)" :key="item.detalle_id">{{ item.cantidad }} × {{ item.producto }}</li>
            </ul>
          </details>
        </li>
      </ul>
    </details>
    <dl v-if="breakdown.summary" class="order-tax">
      <div><dt>Subtotal sin ISV</dt><dd>{{ money(breakdown.summary.subtotal) }}</dd></div>
      <div><dt>ISV 15 %</dt><dd>{{ money(breakdown.summary.isv15) }}</dd></div>
      <div><dt>ISV 18 %</dt><dd>{{ money(breakdown.summary.isv18) }}</dd></div>
    </dl>
    <div v-if="total != null" class="order-total"><strong>Total de la cuenta</strong><strong>{{ money(total) }}</strong></div>
  </section>
</template>

<style scoped>
.order-consumption { min-width: 0; }
.order-consumption h3 { margin: 14px 0 10px; font-size: 1rem; }
.order-facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(8rem, 100%), 1fr)); gap: 8px; margin: 0; padding: 8px; border: 1px solid var(--border, #dfe5ef); border-radius: 8px; background: var(--surface-soft, #101c3810); }
.order-facts div { padding: 2px 8px; min-width: 0; overflow-wrap: anywhere; }
.order-facts dt, .item-note, time { color: var(--muted); font-weight: 400; }
.order-facts dd, .order-tax dd { margin: 0; font-weight: 650; }
.item-note { display: block; margin-top: 4px; }
.order-commands { margin-top: 10px; }
.order-commands summary { padding: 10px; border-radius: 8px; background: #7285a321; font-weight: 650; cursor: pointer; overflow-wrap: anywhere; }
.order-commands ul { list-style: none; padding: 0; margin: 6px 0; }
.order-commands li + li { margin-top: 4px; }
.order-commands details ul, .order-commands pre { padding: 8px 12px; }
.order-commands time { margin-inline: 8px; }
.order-commands pre { overflow: auto; }
.order-tax { margin: 16px 0 0; padding-top: 8px; border-top: 1px dashed var(--border, #dfe5ef); }
.order-tax div, .order-total { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px; padding: 4px 10px; }
.order-total { margin-top: 12px; border-radius: 8px; background: #e3102818; padding-block: 10px; font-size: 1.1rem; }
</style>
