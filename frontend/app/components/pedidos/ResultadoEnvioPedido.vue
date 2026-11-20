<script setup>
import { formatPreviewMoney as money } from '~/data/menuPreview'


const props = defineProps({ order: { type: Object, required: true } })
const views = computed(()=>props.order.real?['Resumen','Cocina']:['Resumen','Cocina','Recepción'])
const view = ref('Resumen')
</script>

<template>
  <div class="order-dispatch-preview">
    <h2 id="send-kitchen-title" tabindex="-1">{{ order.real ? 'Pedido enviado a cocina' : 'Envío de prueba confirmado' }}</h2>
    <p class="dispatch-number">Orden <strong>{{ order.number }}</strong></p>

    <div class="dispatch-views" role="group" aria-label="Vistas del pedido">
      <button
        v-for="item in views"
        :key="item"
        type="button"
        class="secondary-button"
        :aria-pressed="view === item"
        @click="view = item"
      >{{ item }}</button>
    </div>

    <section class="dispatch-ticket">
      <h3>{{ view === 'Resumen' ? 'Resumen del pedido' : 'Comanda de ' + view.toLowerCase() + (order.real ? '' : ' · Vista previa') }}</h3>
      <dl>
        <div><dt>Modalidad</dt><dd>{{ order.channel }}</dd></div>
        <div><dt>{{ order.destinationLabel }}</dt><dd>{{ order.destination }}</dd></div>
        <div v-if="view !== 'Cocina'"><dt>Cliente</dt><dd>{{ order.customer }}</dd></div>
        <div v-if="order.people"><dt>Personas</dt><dd>{{ order.people }}</dd></div>
        <div v-if="order.schedule"><dt>Horario</dt><dd>{{ order.schedule }}</dd></div>
        <div><dt>Atendido por</dt><dd>{{ order.attendedBy }}</dd></div>
      </dl>
      <ul class="dispatch-items">
        <li v-for="group in order.groups" :key="group.id">
          <div class="dispatch-product">
            <strong>{{ group.name }} × {{ group.units.length }}</strong>
            <strong v-if="view !== 'Cocina'">{{ money(group.subtotal) }}</strong>
          </div>
          <template v-for="(unit, index) in group.units" :key="index">
            <div v-if="unit.options || unit.notes" class="dispatch-unit">
              <strong>Unidad {{ index + 1 }}</strong>
              <div v-if="unit.options">{{ unit.options }}</div>
              <div v-if="unit.notes">{{ unit.notes }}</div>
            </div>
          </template>
        </li>
      </ul>
      <div v-if="order.customerNotes" class="dispatch-note"><strong>Observaciones del cliente</strong><div>{{ order.customerNotes }}</div></div>
      <div v-if="order.instructions" class="dispatch-note"><strong>Indicaciones adicionales</strong><div>{{ order.instructions }}</div></div>
      <div v-if="view !== 'Cocina'" class="dispatch-total"><span>{{ order.count }} unidades</span><strong>Total {{ money(order.total) }}</strong></div>
    </section>
  </div>
</template>

<style scoped>
.order-dispatch-preview { margin-block-end: 18px; overflow-wrap: anywhere; }
.order-dispatch-preview h2 { font-size: clamp(22px, 3vw, 28px); }
.order-dispatch-preview .dispatch-number { font-size: 18px; margin-bottom: 14px; }
.dispatch-views { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
.dispatch-views button { min-height: 44px; font-size: 15px; }
.dispatch-views button[aria-pressed="true"] { background: #d91420; color: white; }
.dispatch-ticket { border: 1px solid; border-color: color-mix(in srgb, currentColor 24%, transparent); border-radius: 10px; padding: clamp(12px, 3vw, 20px); }
.dispatch-ticket h3 { font-size: 18px; margin: 0 0 12px; }
.dispatch-ticket dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr)); gap: 10px; margin: 0; }
.dispatch-ticket dt { font-size: 14px; }
.dispatch-ticket dd { margin: 0; font-weight: 600; }
.dispatch-items { list-style: none; padding: 0; margin: 14px 0 0; }
.dispatch-items > li, .dispatch-total { border-top: 1px solid color-mix(in srgb, currentColor 24%, transparent); padding-block: 10px; }
.dispatch-product, .dispatch-total { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px 14px; }
.dispatch-unit, .dispatch-note { margin-top: 6px; font-size: 15px; white-space: pre-wrap; }
.dispatch-note { margin-bottom: 10px; }
.dispatch-total { padding-bottom: 0; }
</style>
