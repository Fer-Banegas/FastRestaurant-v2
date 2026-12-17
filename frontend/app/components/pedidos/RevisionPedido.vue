<script setup>
/* Este archivo reúne el funcionamiento de revision pedido. */
import { formatPreviewMoney as money } from '~/data/menuPreview'
/* Recibe los datos que el componente padre le pasa a esta pieza. */
const props=defineProps({canDeclarePaid:Boolean,groups:{type:Array,required:true},channel:{type:String,required:true},details:{type:Object,required:true},total:{type:Number,required:true},count:{type:Number,required:true},attendedBy:{type:String,required:true},timezone:{type:String,required:true},tables:{type:Array,required:true},accountLinked:Boolean})
const emit=defineEmits(['edit','menu'])
const showDetails=ref(false)
const data=computed(()=>props.details[props.channel])
/* Mantiene al día los datos de mesa cuando cambia la información de la que dependen. */
const table=computed(()=>{
 const selectedTable=props.tables.find(t=>t.id===data.value.tableId)
 return selectedTable ? [selectedTable.name,selectedTable.locationName].filter(Boolean).join(' · ')
  : (props.accountLinked && data.value.tableId ? `Mesa ${data.value.tableId}` : 'Sin mesa')
})
const rows = computed(() => props.groups.map(group => {
  const price = group.units[0].line.unitPrice
  const unitPrice = group.units.every(unit => unit.line.unitPrice === price) ? price : null
  return { ...group, unitPrice }
}))
/* Prepara los datos de precio que usa esta operación. */
const basePrice = (line, product) => line.basePrice ?? product.price
const schedule=computed(()=>data.value.timing==='scheduled'?`${data.value.scheduledAt.replace('T',' · ')} (${props.timezone})`:'Lo antes posible')
const hasDishDetails = group => showDetails.value || group.unitPrice === null ||
  group.units.some(unit => unit.changeRows.length || unit.line.notes)
const { page: reviewPage, pages: reviewPages, visible: reviewRows } = usePagedList(rows)
</script>
<template>
  <div class="order-review-grid">
    <div class="review-customer-column">
      <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
      <template v-if="channel==='local'">
        <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
        <section class="flow-card review-card"><header class="flow-card-heading"><IconoAplicacion name="user" /><h2>Datos del pedido</h2><button v-if="!accountLinked" class="review-edit" @click="emit('edit','local-customer')"><IconoAplicacion name="edit" />Editar datos</button></header><div class="review-facts"><div class="wide"><small>Cliente</small><strong>{{ data.customer.trim() || 'Consumidor final' }}</strong></div><div><IconoAplicacion name="table" /><small>Mesa</small><strong>{{ table }}</strong></div><div><IconoAplicacion name="users" /><small>Cantidad de personas</small><strong>{{ data.people }} {{ data.people===1?'persona':'personas' }}</strong></div><div class="wide"><IconoAplicacion name="user" /><small>Atendido por</small><strong>{{ attendedBy }}</strong></div></div></section>
      </template>
      <template v-else-if="channel==='delivery'">
        <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
        <section class="flow-card review-card"><header class="flow-card-heading"><IconoAplicacion name="truck" /><h2>Datos del delivery</h2><button class="review-edit" @click="emit('edit','delivery-company')"><IconoAplicacion name="edit" />Editar datos</button></header><div class="review-facts three"><div><small>Empresa del delivery</small><strong>{{ data.company.trim() || 'Por asignar' }}</strong></div><div><small>Nombre del driver</small><strong>{{ data.driver.trim() || 'Por asignar' }}</strong></div><div><small>Número de teléfono</small><strong>{{ data.driverPhone.trim() || 'No indicado' }}</strong></div></div></section>
        <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
        <section class="flow-card review-card"><header class="flow-card-heading"><IconoAplicacion name="user" /><h2>Persona que recibe</h2><button class="review-edit" @click="emit('edit','delivery-receiver')"><IconoAplicacion name="edit" />Editar datos</button></header><div class="review-facts"><div><small>Nombre de quien recibe</small><strong>{{ data.receiver }}</strong></div><div><small>Número de teléfono</small><strong>{{ data.phone }}</strong></div><div><small>Ciudad</small><strong>{{ data.city }}</strong></div><div><IconoAplicacion name="pin" /><small>Dirección de entrega</small><strong>{{ data.address }}</strong></div><div class="wide"><small>Referencia del lugar</small><strong>{{ data.reference.trim() || 'Sin referencia.' }}</strong></div></div></section>
        <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
        <section class="flow-card review-card"><header class="flow-card-heading"><IconoAplicacion name="clock" /><h2>Detalles de la entrega</h2><button class="review-edit" @click="emit('edit','delivery-instructions')"><IconoAplicacion name="edit" />Editar datos</button></header><div class="review-facts"><div><small>¿Cuándo deseas recibir el pedido?</small><strong>{{ schedule }}</strong></div><div><small>Indicaciones para el delivery</small><strong>{{ data.instructions.trim() || 'Sin indicaciones adicionales.' }}</strong></div></div></section>
      </template>
      <template v-else>
        <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
        <section class="flow-card review-card"><header class="flow-card-heading"><IconoAplicacion name="user" /><h2>Persona que realiza el pedido</h2><button class="review-edit" @click="emit('edit','pickup-customer')"><IconoAplicacion name="edit" />Editar datos</button></header><div class="review-facts"><div><small>Nombre</small><strong>{{ data.customer }}</strong></div><div><small>Número de teléfono</small><strong>{{ data.phone }}</strong></div></div></section>
        <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
        <section class="flow-card review-card"><header class="flow-card-heading"><IconoAplicacion name="bag" /><h2>Persona que recogerá el pedido</h2><button class="review-edit" @click="emit('edit','pickup-customer')"><IconoAplicacion name="edit" />Editar datos</button></header><div v-if="data.samePerson" class="review-notes"><strong>La misma persona que realiza el pedido</strong><p>El pedido será retirado por {{ data.customer }}.</p></div><div v-else class="review-facts"><div><small>Nombre de quien recoge</small><strong>{{ data.collector }}</strong></div><div><small>Número de teléfono</small><strong>{{ data.collectorPhone }}</strong></div></div></section>
        <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
        <section class="flow-card review-card"><header class="flow-card-heading"><IconoAplicacion name="clock" /><h2>Detalles del pickup</h2><button class="review-edit" @click="emit('edit','pickup-instructions')"><IconoAplicacion name="edit" />Editar datos</button></header><div class="review-facts"><div><small>¿Cuándo deseas recoger el pedido?</small><strong>{{ schedule }}</strong></div><div><small>Indicaciones adicionales</small><strong>{{ data.instructions.trim() || 'Sin indicaciones adicionales.' }}</strong></div></div></section>
      </template>
    </div>
    <div class="review-order-column">
      <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
      <section class="flow-card review-card review-order-detail">
        <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
        <header class="flow-card-heading">
          <IconoAplicacion name="cutlery" />
          <div>
            <h2>Detalle del pedido</h2>
            <p>{{ rows.length }} {{ rows.length === 1 ? 'producto' : 'productos' }} · {{ count }} {{ count === 1 ? 'unidad' : 'unidades' }}</p>
          </div>
          <div class="review-detail-actions">
            <button class="view-detail-button" :aria-expanded="showDetails" @click="showDetails = !showDetails">
              <IconoAplicacion name="eye" />
              <span class="view-detail-label">
                <span :class="{ 'is-hidden': showDetails }">Ver detalles</span>
                <span :class="{ 'is-hidden': !showDetails }">Ocultar detalles</span>
              </span>
            </button>
            <!-- Botón «Editar pedido». Permite usar esta acción con el ratón o el teclado. -->
            <button v-if="!accountLinked" class="review-edit" @click="emit('menu')"><IconoAplicacion name="edit" />Editar pedido</button>
          </div>
        </header>
        <div class="review-table-wrap">
          <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
          <table class="review-order-table">
            <thead><tr><th>Platillo</th><th>Cantidad</th><th>Precio unitario</th><th>Importe</th></tr></thead>
            <tbody v-preserve-table-scroll="reviewPage">
              <template v-for="(group, dishIndex) in reviewRows" :key="group.product.id">
                <tr class="review-dish-row" :class="{ 'has-detail': hasDishDetails(group) }">
                  <td data-label="Platillo"><strong>{{ group.product.name }}</strong></td>
                  <td data-label="Cantidad">{{ group.units.length }}</td>
                  <td data-label="Precio unitario">{{ group.unitPrice === null ? 'Varios precios' : money(group.unitPrice) }}</td>
                  <td data-label="Importe"><strong>{{ money(group.subtotal) }}</strong></td>
                </tr>
                <tr v-show="hasDishDetails(group)" class="review-dish-details"
                  :style="{ '--composition-delay': `${dishIndex * Math.min(55, 450 / rows.length)}ms` }">
                  <td>
                    <Transition name="review-composition">
                      <div v-show="showDetails && group.product.description" class="review-composition">
                        <div><p class="review-line-description">{{ group.product.description }}</p></div>
                      </div>
                    </Transition>
                    <p v-if="group.units.some(unit => unit.changeRows.length)" class="review-changes-title">Cambios</p>
                    <template v-for="(unit, index) in group.units" :key="unit.line.id + '-' + unit.index">
                      <Transition name="review-composition">
                        <div v-show="showDetails || group.unitPrice === null || unit.changeRows.length || unit.line.notes" class="review-composition">
                          <div>
                            <div class="review-unit-detail">
                              <small>
                                <strong>Unidad {{ index + 1 }}</strong>
                                <template v-if="group.unitPrice === null"> · {{ money(unit.line.unitPrice) }}</template>
                              </small>
                              <ul v-if="unit.changeRows.length" class="review-unit-changes" aria-label="Cambios">
                                <li v-for="(change, changeIndex) in unit.changeRows" :key="changeIndex">
                                  <small v-if="change.label">{{ change.label }}</small>
                                  <div v-else class="review-substitution">
                                    <small>{{ change.from }}</small>
                                    <span class="review-substitution-arrow" aria-hidden="true">⟶</span>
                                    <span class="sr-only">se reemplaza por</span>
                                    <strong>{{ change.to }}<template v-if="change.quantity > 1"> ({{ change.quantity }} porciones)</template></strong>
                                  </div>
                                </li>
                              </ul>
                              <small v-if="unit.line.notes">{{ unit.line.notes }}</small>
                              <Transition name="review-composition">
                                <div v-show="showDetails && unit.line.unitPrice !== basePrice(unit.line, group.product)" class="review-composition">
                                  <div>
                                    <small>Base {{ money(basePrice(unit.line, group.product)) }} + extras {{ money(unit.line.unitPrice - basePrice(unit.line, group.product)) }}</small>
                                  </div>
                                </div>
                              </Transition>
                            </div>
                          </div>
                        </div>
                      </Transition>
                    </template>
                  </td>
                  <td colspan="3" class="review-dish-detail-spacer" aria-hidden="true"></td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>
        <PaginacionSistema v-if="reviewPages > 1" v-model="reviewPage" :pages="reviewPages" label="Paginación de platillos del pedido" />
        <div class="review-totals">
          <div><span>Total de unidades</span><strong>{{ count }}</strong></div>
          <div><span>Subtotal</span><strong>{{ money(total) }}</strong></div>
          <div class="review-grand-total"><span>Total del pedido</span><strong>{{ money(total) }}</strong></div>
        </div>
        <p class="flow-footnote">Vista previa sin impuestos, descuentos ni cobros aplicados.</p>
      </section>
      <!-- Usa el componente VistaPreviaPagoPedido para el funcionamiento de revision pedido. -->
      <VistaPreviaPagoPedido v-model="data.paymentStatus" :can-declare-paid="canDeclarePaid" v-if="channel !== 'local' && !accountLinked" />
    </div>
  </div>
</template>

<style scoped>
.review-composition {
  display: grid;
  grid-template-rows: 1fr;
}
.review-composition > div {
  min-height: 0;
  overflow: hidden;
}
@media (prefers-reduced-motion: no-preference) {
  .review-composition-enter-active,
  .review-composition-leave-active {
    transition: grid-template-rows 220ms ease, opacity 220ms ease;
  }

  .review-composition-enter-active {
    transition-delay: var(--composition-delay, 0ms);
  }

  .review-composition-enter-from,
  .review-composition-leave-to {
    grid-template-rows: 0fr;
    opacity: 0;
  }
}

.view-detail-label {
  display: grid;
  text-align: center;
}
.view-detail-label > span {
  grid-area: 1 / 1;
}
.view-detail-label > .is-hidden {
  visibility: hidden;
}

/* Ajusta el tamaño y el espacio de «pedido · cuadrícula». */
.order-review-grid :deep(.flow-card-heading h2) {
  font-size: clamp(16px, 1.5vw, 20px);
}
.order-review-grid :deep(:is(.review-facts strong, .review-notes, .review-notes strong, .review-order-table td, .review-order-table td:first-child > strong, .review-totals > div, .payment-preview-options strong)) {
  font-size: clamp(14px, 1.3vw, 17px);
}
.order-review-grid :deep(:is(.review-facts small, .review-order-table small, .review-order-table th, .review-order-table td::before, .review-line-description, .review-edit, .view-detail-button, .flow-card-heading p, .flow-footnote, .payment-preview-options p)) {
  font-size: clamp(13px, 1.1vw, 15px);
}
/* Ajusta el tamaño y el espacio de «unidad · detalle». */
.review-order-table .review-dish-row td {
  vertical-align: top;
}
.review-order-table .review-dish-row.has-detail td {
  border-bottom: 0;
}
.review-order-table .review-dish-details td {
  padding-block-start: 0;
  text-align: start;
}
.review-dish-details {
  border-top: 0;
  padding-block-start: 0;
}
@media (max-width: 430px) {
  .review-order-table .review-dish-detail-spacer {
    display: none;
  }
}
.review-unit-detail {
  margin-block-start: 0.35rem;
}
.review-changes-title {
  margin: 8px 0 0;
  font-weight: 700;
}
.review-unit-changes {
  display: grid;
  gap: 8px;
  margin: 4px 0;
  padding: 0;
  list-style: none;
  overflow-wrap: anywhere;
}
.review-substitution {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  font-size: clamp(13px, 1.1vw, 15px);
}
.review-substitution-arrow {
  font-size: 20px;
  line-height: 1;
  font-weight: 600;
  -webkit-text-stroke: 0.4px currentColor;
}
.order-review-grid .review-grand-total {
  font-size: 18px;
}
.order-review-grid .review-grand-total strong {
  font-size: clamp(21px, 2vw, 26px);
}
</style>
