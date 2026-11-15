<script setup>
import { formatPreviewMoney as money } from '~/data/menuPreview'
import { previewTables } from '~/data/orderFlowPreview'
const props=defineProps({groups:{type:Array,required:true},channel:{type:String,required:true},details:{type:Object,required:true},total:{type:Number,required:true},count:{type:Number,required:true},attendedBy:{type:String,required:true},timezone:{type:String,required:true}})
const emit=defineEmits(['edit','menu'])
const showDetails=ref(false)
const data=computed(()=>props.details[props.channel])
const table=computed(()=>previewTables.find(t=>t.id===data.value.tableId)?.name || 'Sin mesa')
const rows = computed(() => props.groups.map(group => {
  const price = group.units[0].line.unitPrice
  const unitPrice = group.units.every(unit => unit.line.unitPrice === price) ? price : null
  return { ...group, unitPrice }
}))
const basePrice = (line, product) => line.basePrice ?? product.price
const schedule=computed(()=>data.value.timing==='scheduled'?`${data.value.scheduledAt.replace('T',' · ')} (${props.timezone})`:'Lo antes posible')
</script>
<template>
  <div class="order-review-grid">
    <div class="review-customer-column">
      <template v-if="channel==='local'">
        <section class="flow-card review-card"><header class="flow-card-heading"><IconoAplicacion name="user" /><h2>Datos del pedido</h2><button class="review-edit" @click="emit('edit','local-customer')"><IconoAplicacion name="edit" />Editar datos</button></header><div class="review-facts"><div class="wide"><small>Cliente</small><strong>{{ data.customer.trim() || 'Sin nombre de cliente' }}</strong></div><div><IconoAplicacion name="table" /><small>Mesa</small><strong>{{ table }}</strong></div><div><IconoAplicacion name="users" /><small>Cantidad de personas</small><strong>{{ data.people }} {{ data.people===1?'persona':'personas' }}</strong></div><div class="wide"><IconoAplicacion name="user" /><small>Atendido por</small><strong>{{ attendedBy }}</strong></div></div></section>
        <section class="flow-card review-card"><header class="flow-card-heading"><IconoAplicacion name="receipt" /><h2>Observaciones del cliente</h2><button class="review-edit" @click="emit('edit','local-customer-notes')"><IconoAplicacion name="edit" />Editar datos</button></header><p class="review-notes">{{ data.customerNotes.trim() || 'Sin observaciones.' }}</p></section>
        <section class="flow-card review-card"><header class="flow-card-heading"><IconoAplicacion name="receipt" /><h2>Indicaciones adicionales</h2><button class="review-edit" @click="emit('edit','local-instructions')"><IconoAplicacion name="edit" />Editar datos</button></header><p class="review-notes">{{ data.instructions.trim() || 'Sin indicaciones adicionales.' }}</p></section>
      </template>
      <template v-else-if="channel==='delivery'">
        <section class="flow-card review-card"><header class="flow-card-heading"><IconoAplicacion name="truck" /><h2>Datos del delivery</h2><button class="review-edit" @click="emit('edit','delivery-company')"><IconoAplicacion name="edit" />Editar datos</button></header><div class="review-facts three"><div><small>Empresa del delivery</small><strong>{{ data.company.trim() || 'Por asignar' }}</strong></div><div><small>Nombre del driver</small><strong>{{ data.driver.trim() || 'Por asignar' }}</strong></div><div><small>Número de teléfono</small><strong>{{ data.driverPhone.trim() || 'No indicado' }}</strong></div></div></section>
        <section class="flow-card review-card"><header class="flow-card-heading"><IconoAplicacion name="user" /><h2>Persona que recibe</h2><button class="review-edit" @click="emit('edit','delivery-receiver')"><IconoAplicacion name="edit" />Editar datos</button></header><div class="review-facts"><div><small>Nombre de quien recibe</small><strong>{{ data.receiver }}</strong></div><div><small>Número de teléfono</small><strong>{{ data.phone }}</strong></div><div><small>Ciudad</small><strong>{{ data.city }}</strong></div><div><IconoAplicacion name="pin" /><small>Dirección de entrega</small><strong>{{ data.address }}</strong></div><div class="wide"><small>Referencia del lugar</small><strong>{{ data.reference.trim() || 'Sin referencia.' }}</strong></div></div></section>
        <section class="flow-card review-card"><header class="flow-card-heading"><IconoAplicacion name="clock" /><h2>Detalles de la entrega</h2><button class="review-edit" @click="emit('edit','delivery-instructions')"><IconoAplicacion name="edit" />Editar datos</button></header><div class="review-facts"><div><small>¿Cuándo deseas recibir el pedido?</small><strong>{{ schedule }}</strong></div><div><small>Indicaciones para el delivery</small><strong>{{ data.instructions.trim() || 'Sin indicaciones adicionales.' }}</strong></div></div></section>
      </template>
      <template v-else>
        <section class="flow-card review-card"><header class="flow-card-heading"><IconoAplicacion name="user" /><h2>Persona que realiza el pedido</h2><button class="review-edit" @click="emit('edit','pickup-customer')"><IconoAplicacion name="edit" />Editar datos</button></header><div class="review-facts"><div><small>Nombre</small><strong>{{ data.customer }}</strong></div><div><small>Número de teléfono</small><strong>{{ data.phone }}</strong></div></div></section>
        <section class="flow-card review-card"><header class="flow-card-heading"><IconoAplicacion name="bag" /><h2>Persona que recogerá el pedido</h2><button class="review-edit" @click="emit('edit','pickup-customer')"><IconoAplicacion name="edit" />Editar datos</button></header><div v-if="data.samePerson" class="review-notes"><strong>La misma persona que realiza el pedido</strong><p>El pedido será retirado por {{ data.customer }}.</p></div><div v-else class="review-facts"><div><small>Nombre de quien recoge</small><strong>{{ data.collector }}</strong></div><div><small>Número de teléfono</small><strong>{{ data.collectorPhone }}</strong></div></div></section>
        <section class="flow-card review-card"><header class="flow-card-heading"><IconoAplicacion name="clock" /><h2>Detalles del pickup</h2><button class="review-edit" @click="emit('edit','pickup-instructions')"><IconoAplicacion name="edit" />Editar datos</button></header><div class="review-facts"><div><small>¿Cuándo deseas recoger el pedido?</small><strong>{{ schedule }}</strong></div><div><small>Indicaciones adicionales</small><strong>{{ data.instructions.trim() || 'Sin indicaciones adicionales.' }}</strong></div></div></section>
      </template>
    </div>
    <div class="review-order-column">
      <section class="flow-card review-card review-order-detail">
        <header class="flow-card-heading">
          <IconoAplicacion name="cutlery" />
          <div>
            <h2>Detalle del pedido</h2>
            <p>{{ rows.length }} {{ rows.length === 1 ? 'producto' : 'productos' }} · {{ count }} {{ count === 1 ? 'unidad' : 'unidades' }}</p>
          </div>
          <div class="review-detail-actions">
            <button class="view-detail-button" :aria-expanded="showDetails" @click="showDetails = !showDetails">
              <IconoAplicacion name="eye" />{{ showDetails ? 'Ocultar detalles' : 'Ver detalles' }}
            </button>
            <button class="review-edit" @click="emit('menu')"><IconoAplicacion name="edit" />Editar pedido</button>
          </div>
        </header>
        <div class="review-table-wrap">
          <table class="review-order-table">
            <thead><tr><th>Platillo</th><th>Cantidad</th><th>Precio unitario</th><th>Importe</th></tr></thead>
            <tbody>
              <tr v-for="group in rows" :key="group.product.id">
                <td data-label="Platillo">
                  <strong>{{ group.product.name }}</strong>
                  <p v-if="showDetails" class="review-line-description">{{ group.product.description }}</p>
                  <template v-for="(unit, index) in group.units" :key="unit.line.id + '-' + unit.index">
                    <div v-if="showDetails || group.unitPrice === null || unit.options || unit.line.notes" class="review-unit-detail">
                      <small>
                        <strong>Unidad {{ index + 1 }}</strong>
                        <template v-if="group.unitPrice === null"> · {{ money(unit.line.unitPrice) }}</template>
                      </small>
                      <small v-if="unit.options">{{ unit.options }}</small>
                      <small v-if="unit.line.notes">{{ unit.line.notes }}</small>
                      <small v-if="showDetails && unit.line.unitPrice !== basePrice(unit.line, group.product)">
                        Base {{ money(basePrice(unit.line, group.product)) }} + extras {{ money(unit.line.unitPrice - basePrice(unit.line, group.product)) }}
                      </small>
                    </div>
                  </template>
                </td>
                <td data-label="Cantidad">{{ group.units.length }}</td>
                <td data-label="Precio unitario">{{ group.unitPrice === null ? 'Varios precios' : money(group.unitPrice) }}</td>
                <td data-label="Importe"><strong>{{ money(group.subtotal) }}</strong></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="review-totals">
          <div><span>Total de unidades</span><strong>{{ count }}</strong></div>
          <div><span>Subtotal</span><strong>{{ money(total) }}</strong></div>
          <div class="review-grand-total"><span>Total del pedido</span><strong>{{ money(total) }}</strong></div>
        </div>
        <p class="flow-footnote">Vista previa sin impuestos, descuentos ni cobros aplicados.</p>
      </section>
      <VistaPreviaPagoPedido />
    </div>
  </div>
</template>

<style scoped>
.order-review-grid :deep(.flow-card-heading h2) { font-size: clamp(16px, 1.5vw, 20px); }
.order-review-grid :deep(:is(.review-facts strong, .review-notes, .review-notes strong, .review-order-table td, .review-order-table td:first-child > strong, .review-totals > div, .payment-preview-options strong)) {
  font-size: clamp(14px, 1.3vw, 17px);
}
.order-review-grid :deep(:is(.review-facts small, .review-order-table small, .review-order-table th, .review-order-table td::before, .review-line-description, .review-edit, .view-detail-button, .flow-card-heading p, .flow-footnote, .payment-preview-options p)) {
  font-size: clamp(13px, 1.1vw, 15px);
}
.review-unit-detail { margin-block-start: 0.35rem; }
.order-review-grid .review-grand-total { font-size: 18px; }
.order-review-grid .review-grand-total strong { font-size: clamp(21px, 2vw, 26px); }
</style>
