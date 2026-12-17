<script setup>
import { prebillBreakdown } from '../../../../shared/prebill.mjs'

const props = defineProps({
  order: { type: Object, required: true },
  date: { type: Intl.DateTimeFormat, required: true },
  time: { type: Intl.DateTimeFormat, required: true },
  compact: Boolean,
  prebillReview: Boolean,
  previewCommands: Boolean,
})
defineEmits(['view-command'])
const currency = new Intl.NumberFormat('es-HN', { style: 'currency', currency: 'HNL' })
const money = value => value == null ? '—' : currency.format(value)
const quantity = new Intl.NumberFormat('es-HN', { maximumFractionDigits:6 })
const breakdown = computed(() => prebillBreakdown(props.order.items))
const productCount = computed(() => props.order.items.reduce((sum, item) => sum + Number(item.cantidad), 0))
const centavosPorLempira = 100
const total = computed(() => {
  if (props.order.total != null) {
    return props.order.total
  }

  const consumos = props.order.items
  if (!consumos.length || consumos.some(consumo => consumo.importe == null)) {
    return null
  }

  // Si falta el total de la cuenta, suma los importes de las líneas redondeados por separado.
  const totalEnCentavos = consumos.reduce((acumulado, consumo) => {
    const importeEnCentavos = Math.round(Number(consumo.importe) * centavosPorLempira)
    return acumulado + importeEnCentavos
  }, 0)
  return totalEnCentavos / centavosPorLempira
})
const channel = computed(() => ({ delivery: 'Delivery', pickup: 'Pickup' })[props.order.tipo] ?? 'Consumo en local')
const commands = computed(() => props.order.comandas ?? [])
const ingredientText = items => items.map(item => item.porciones == null
  ? item.nombre : `${item.nombre} × ${item.porciones}`).join(', ')
</script>

<template>
  <section class="order-consumption" aria-label="Consumos de la cuenta">
    <template v-if="compact">
      <h3 v-if="!prebillReview" class="order-details-title">Detalles del pedido</h3>
      <dl class="order-facts order-facts-compact" :class="{ 'order-facts-review': prebillReview }">
        <div><dt>Cliente</dt><dd>{{ order.cliente_nombre?.trim() || 'Consumidor final' }}</dd></div>
        <div v-if="!order.tipo"><dt>Ubicación de la mesa</dt><dd>{{ order.ubicacion_mesa || '—' }}</dd></div>
        <div v-if="!order.tipo"><dt>Número de mesa</dt><dd>{{ order.numero_mesa ?? order.mesa ?? '—' }}</dd></div>
        <div><dt>Inicio de atención</dt><dd v-if="order.confirmado_en">{{ date.format(new Date(order.confirmado_en)) }} · {{ time.format(new Date(order.confirmado_en)) }}</dd><dd v-else>—</dd></div>
        <div><dt>Mesero</dt><dd>{{ order.mesero || '—' }}</dd></div>
      </dl>
    </template>
    <dl v-else class="order-facts">
      <div v-if="!order.tipo"><dt>Mesa</dt><dd>{{ order.numero_mesa ?? order.mesa ?? '—' }}</dd></div>
      <div v-if="order.ubicacion_mesa"><dt>Ubicación</dt><dd>{{ order.ubicacion_mesa }}</dd></div>
      <div><dt>Tipo</dt><dd>{{ channel }}</dd></div>
      <div><dt>Cliente</dt><dd>{{ order.cliente_nombre?.trim() || 'Consumidor final' }}</dd></div>
      <div><dt>Mesero</dt><dd>{{ order.mesero || '—' }}</dd></div>
      <div><dt>Fecha y hora</dt><dd v-if="order.confirmado_en">{{ date.format(new Date(order.confirmado_en)) }}<br>{{ time.format(new Date(order.confirmado_en)) }}</dd><dd v-else>—</dd></div>
    </dl>
    <div :class="{ 'order-prebill-voucher': prebillReview }">
    <h3>{{ prebillReview ? 'Resumen del pedido' : 'Detalle del consumo' }}</h3>
    <TablaConsumoPedido v-if="breakdown.lines.length" :items="breakdown.lines" :compact="compact" :itemized="prebillReview">
      <template #details="{ item }">
        <small v-if="item.ingredientes?.length" class="item-note">Incluye {{ ingredientText(item.ingredientes) }}</small>
        <small v-else-if="Array.isArray(item.ingredientes)" class="item-note">Sin ingredientes registrados en la preparación</small>
        <small v-if="item.observaciones" class="item-note">{{ item.observaciones }}</small>
      </template>
    </TablaConsumoPedido>
    <p v-else>Todavía no hay consumos en esta cuenta.</p>
    <details v-if="commands.length && !prebillReview" class="order-commands">
      <summary>Ver comandas ({{ commands.length }})</summary>
      <ul>
        <li v-for="(command, index) in commands" :key="command.id">
          <div v-if="compact" class="order-command-row">
            <div>
              <strong>Comanda {{ index + 1 }}</strong>
              <time v-if="command.enviado_en" :datetime="command.enviado_en">{{ date.format(new Date(command.enviado_en)) }} · {{ time.format(new Date(command.enviado_en)) }}</time>
            </div>
            <button type="button" class="secondary-button" @click="$emit('view-command', command)"><IconoAplicacion name="eye" />Ver comanda</button>
          </div>
          <details v-else>
            <summary>
              Comanda {{ command.folio || command.codigo || command.codigo_pedido || index + 1 }}
              <time v-if="command.enviado_en" :datetime="command.enviado_en">{{ time.format(new Date(command.enviado_en)) }}</time>
              <strong v-if="command.total != null">{{ money(command.total) }}</strong>
            </summary>
            <pre v-if="command.lineas?.length">{{ command.lineas.join('\n') }}</pre>
            <ul v-else>
              <li v-for="item in order.items.filter(item => item.pedido === command.pedido)" :key="item.detalle_id">{{ item.cantidad }} × {{ item.producto }}</li>
            </ul>
            <button v-if="previewCommands && command.id" type="button" class="secondary-button" @click="$emit('view-command', command)"><IconoAplicacion name="eye" />Ver comanda</button>
          </details>
        </li>
      </ul>
    </details>
    <dl v-if="breakdown.summary || prebillReview" class="order-tax">
      <template v-if="breakdown.summary">
        <div><dt>Subtotal sin ISV</dt><dd>{{ money(breakdown.summary.subtotal) }}</dd></div>
        <div><dt>ISV 15 %</dt><dd>{{ money(breakdown.summary.isv15) }}</dd></div>
        <div><dt>ISV 18 %</dt><dd>{{ money(breakdown.summary.isv18) }}</dd></div>
      </template>
      <div v-if="prebillReview" class="prebill-product-count"><dt>Total de productos</dt><dd>{{ quantity.format(productCount) }}</dd></div>
    </dl>
    <div v-if="total != null" class="order-total"><strong>Total de la cuenta</strong><strong>{{ money(total) }}</strong></div>
    </div>
  </section>
</template>

<style scoped>
.order-consumption {
  min-width: 0;
}
.order-consumption h3 {
  margin: 14px 0 10px;
  font-size: 1rem;
}
.order-facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(8rem, 100%), 1fr));
  gap: 8px;
  margin: 0;
  padding: 8px;
  border: 1px solid var(--border, #dfe5ef);
  border-radius: 8px;
  background: var(--surface-soft, #101c3810);
}
.order-facts div {
  padding: 2px 8px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.order-consumption .order-details-title {
  margin-top: 0;
}
.order-facts-compact {
  grid-template-columns: minmax(0,1fr);
  gap: 0;
  padding: 3px 10px;
  background: var(--account-surface,#fff);
}
.order-facts-compact div {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 7px 0;
}
.order-facts-compact div + div {
  border-top: 1px solid var(--border);
}
.order-facts-review div + div {
  border: 0;
}
.order-facts-review div {
  padding-block: 5px;
}
.order-facts-compact dt {
  flex: 0 0 auto;
  max-inline-size: 50%;
}
.order-facts-compact dd {
  min-inline-size: 0;
}
.order-facts dt, .item-note, time {
  color: var(--muted);
  font-weight: 400;
}
.order-facts dd, .order-tax dd {
  margin: 0;
  font-weight: 650;
}
.item-note {
  display: block;
  margin-top: 4px;
}
.order-commands {
  margin-top: 10px;
}
.order-commands summary {
  padding: 10px;
  border-radius: 8px;
  background: #7285a321;
  font-weight: 650;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.order-commands ul {
  list-style: none;
  padding: 0;
  margin: 6px 0;
}
.order-commands li + li {
  margin-top: 4px;
}
.order-commands details ul, .order-commands pre {
  padding: 8px 12px;
}
.order-commands time {
  margin-inline: 8px;
}
.order-commands pre {
  overflow: auto;
}
.order-command-row {
  display: grid;
  grid-template-columns: minmax(0,1fr) auto;
  align-items: center;
  gap: 8px;
  padding: 8px 4px;
  border-bottom: 1px solid var(--border);
  overflow-wrap: anywhere;
}
.order-command-row time {
  display: block;
  margin: 3px 0 0;
  font-size: .8125rem;
}
.order-command-row button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 44px;
  padding: 6px 8px;
  color: var(--account-accent,#1767cb);
  font-weight: 700;
}
.order-command-row button svg {
  width: 16px;
  height: 16px;
  flex: none;
}
.order-tax {
  margin: 16px 0 0;
  padding-top: 8px;
  border-top: 1px dashed var(--border, #dfe5ef);
}
.order-tax div, .order-total {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 6px;
  padding: 4px 10px;
}
.order-total {
  margin-top: 12px;
  border-radius: 8px;
  background: #e3102818;
  padding-block: 10px;
  font-size: 1.1rem;
}
.order-prebill-voucher {
  margin-top: 10px;
  padding: 9px;
  border: 1px solid var(--border,#dfe5ef);
  border-radius: 9px;
}
.order-prebill-voucher h3 {
  margin: 0 0 10px;
}
.order-prebill-voucher .order-tax {
  margin-top: 8px;
  padding-top: 4px;
}
.order-prebill-voucher .order-tax div {
  padding: 3px 0;
}
.prebill-product-count {
  font-size: .9375rem;
  font-weight: 700;
}
.order-prebill-voucher .order-total {
  margin-top: 7px;
}
</style>
