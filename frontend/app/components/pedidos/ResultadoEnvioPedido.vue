<script setup>
/* Este archivo reúne el funcionamiento de resultado envio pedido. */
import { formatPreviewMoney as money } from '~/data/menuPreview'
import { kitchenTicketDocument } from '~/utils/kitchenTicketPdf.js'


/* Recibe los datos que el componente padre le pasa a esta pieza. */
const props = defineProps({ order: { type: Object, required: true } })
defineEmits(['close'])
const destination = defineModel('destination', { type: String, required: true })
const views = [
  { label: 'Resumen', style: 'summary' },
  { label: 'Cocina', style: 'kitchen' },
  { label: 'Recepción', style: 'reception' },
]
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const view = ref('Cocina')
const pdfUrl = ref('')
const previewUrls = ref([])
const pdfError = ref('')
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(view, value => {
  if (value !== 'Resumen') destination.value = value === 'Recepción' ? 'reception' : 'kitchen'
})
watch([() => props.order, destination], async ([order, target], _, onCleanup) => {
  if (!import.meta.client) return
  let active = true
  const urls = []
  onCleanup(() => {
    active = false
    urls.forEach(url => URL.revokeObjectURL(url))
  })
  pdfUrl.value = ''
  previewUrls.value = []
  pdfError.value = ''
  try {
    const { pdf, previews } = await kitchenTicketDocument(order, target)
    if (active) {
      urls.push(URL.createObjectURL(pdf))
      for (const page of previews) urls.push(URL.createObjectURL(page))
      pdfUrl.value = urls[0]
      previewUrls.value = urls.slice(1)
    }
  } catch {
    if (active) pdfError.value = 'No se pudo generar la vista previa PDF.'
  }
}, { immediate: true })
</script>

<template>
  <div class="order-dispatch-preview">
    <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
    <header class="dispatch-heading">
      <h2 id="send-kitchen-title" tabindex="-1">{{ order.real ? 'Pedido enviado a cocina' : 'Envío de prueba confirmado' }}</h2>
      <!-- Botón «Cerrar comanda». Permite usar esta acción con el ratón o el teclado. -->
      <button type="button" class="icon-button" aria-label="Cerrar comanda" @click="$emit('close')">
        <IconoAplicacion name="close" />
      </button>
    </header>
    <div class="dispatch-scroll">
      <p class="dispatch-number">Orden <strong>{{ order.folio || order.number }}</strong></p>

      <div class="dispatch-views" role="group" aria-label="Vistas del pedido">
        <button
          v-for="item in views"
          :key="item.label"
          type="button"
          class="secondary-button"
          :data-view="item.style"
          :aria-pressed="view === item.label"
          @click="view = item.label"
        >{{ item.label }}</button>
      </div>

      <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
      <section v-if="view !== 'Resumen'" class="dispatch-ticket">
        <div v-if="pdfUrl" class="dispatch-pdf" role="region" tabindex="0" :aria-label="`Vista previa de la comanda de ${view}`">
          <img v-for="(url, index) in previewUrls" :key="url" :src="url"
            :alt="`Comanda de ${view}, página ${index + 1} de ${previewUrls.length}`" />
        </div>
        <p v-else-if="pdfError" role="alert">{{ pdfError }}</p>
        <p v-else role="status">Generando vista previa…</p>
      </section>
      <section v-else class="dispatch-ticket">
        <h3>{{ view === 'Resumen' ? 'Resumen del pedido' : 'Comanda de ' + view.toLowerCase() + (order.real ? '' : ' · Vista previa') }}</h3>
        <dl>
          <div><dt>Modalidad</dt><dd>{{ order.channel }}</dd></div>
          <div><dt>{{ order.destinationLabel }}</dt><dd>{{ order.destination }}</dd></div>
          <div><dt>Cliente</dt><dd>{{ order.customer }}</dd></div>
          <div v-if="order.people"><dt>Personas</dt><dd>{{ order.people }}</dd></div>
          <div v-if="order.schedule"><dt>Horario</dt><dd>{{ order.schedule }}</dd></div>
          <div><dt>Atendido por</dt><dd>{{ order.attendedBy }}</dd></div>
        </dl>
        <ul class="dispatch-items">
          <li v-for="group in order.groups" :key="group.id">
            <div class="dispatch-product">
              <strong>{{ group.name }} × {{ group.units.length }}</strong>
              <strong>{{ money(group.subtotal) }}</strong>
            </div>
            <p v-if="group.units.some(unit => unit.changes?.length)" class="dispatch-changes-title"><strong>Cambios</strong></p>
            <template v-for="(unit, index) in group.units" :key="index">
              <div v-if="unit.changes?.length || unit.notes" class="dispatch-unit">
                <strong v-if="group.units.length > 1">Unidad {{ index + 1 }}</strong>
                <ul v-if="unit.changes?.length" class="dispatch-changes" aria-label="Cambios">
                  <li v-for="(change, changeIndex) in unit.changes" :key="changeIndex">
                    <span v-if="change.label">{{ change.label }}</span>
                    <div v-else class="dispatch-substitution">
                      <span class="dispatch-original">{{ change.from }}</span>
                      <span aria-hidden="true">→</span>
                      <span class="sr-only">se reemplaza por</span>
                      <strong>{{ change.to }}<template v-if="change.quantity > 1"> ({{ change.quantity }} porciones)</template></strong>
                    </div>
                  </li>
                </ul>
                <div v-if="unit.notes">{{ unit.notes }}</div>
              </div>
            </template>
          </li>
        </ul>
        <div v-if="order.customerNotes" class="dispatch-note"><strong>Observaciones del cliente</strong><div>{{ order.customerNotes }}</div></div>
        <div v-if="order.instructions" class="dispatch-note"><strong>Indicaciones adicionales</strong><div>{{ order.instructions }}</div></div>
        <div class="dispatch-total"><span>{{ order.count }} unidades</span><strong>Total {{ money(order.total) }}</strong></div>
      </section>
    </div>
    <slot name="actions" :pdf-url="pdfUrl" />
  </div>
</template>

<style scoped>
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «PDF». */
.dispatch-pdf { display: grid; justify-items: center; gap: 12px; padding: 12px; margin-bottom: 8px; background: color-mix(in srgb, currentColor 6%, transparent); border-radius: 8px; }
.dispatch-pdf img { display: block; width: min(100%, 320px); height: auto; box-shadow: 0 1px 5px #0003; }
.order-dispatch-preview { display: flex; flex-direction: column; min-height: 0; gap: 12px; overflow-wrap: anywhere; }
/* Ajusta la posición y la distribución, el tamaño y el espacio de los elementos que coinciden con dispatch-heading. */
.dispatch-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
.dispatch-heading h2 { margin: 0; }
.dispatch-heading .icon-button { width: 44px; height: 44px; }
/* Ajusta el tamaño y el espacio de los elementos que coinciden con dispatch-scroll. */
.dispatch-scroll { min-height: 0; overflow-y: auto; }
.order-dispatch-preview h2 { font-size: clamp(22px, 3vw, 28px); }
.order-dispatch-preview .dispatch-number { font-size: 18px; margin-bottom: 14px; }
/* Ajusta la posición y la distribución, el tamaño y el espacio de los elementos que coinciden con dispatch-views. */
.dispatch-views { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
.dispatch-views button {
  min-height: 44px;
  font-size: 15px;
  background: color-mix(in srgb, var(--dispatch-color) 16%, transparent);
  color: inherit;
  border-color: color-mix(in srgb, var(--dispatch-color) 52%, transparent);
}
.dispatch-views button[data-view="summary"] { --dispatch-color: #275eac; }
.dispatch-views button[data-view="kitchen"] { --dispatch-color: #a5212e; }
.dispatch-views button[data-view="reception"] { --dispatch-color: #6c438e; }
.dispatch-views button[aria-pressed="true"] { background: var(--dispatch-color); color: #fff; font-weight: 700; }
.dispatch-views button:hover { filter:brightness(.9); }
/* Ajusta los colores y bordes, el tamaño y el espacio de los elementos que coinciden con dispatch-ticket. */
.dispatch-ticket { border: 1px solid; border-color: color-mix(in srgb, currentColor 24%, transparent); border-radius: 10px; padding: clamp(12px, 3vw, 20px); }
.dispatch-ticket h3 { font-size: 18px; margin: 0 0 12px; }
.dispatch-ticket dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr)); gap: 10px; margin: 0; }
.dispatch-ticket dt { font-size: 14px; }
.dispatch-ticket dd { margin: 0; font-weight: 600; }
/* Ajusta el tamaño y el espacio de «elementos». */
.dispatch-items { list-style: none; padding: 0; margin: 14px 0 0; }
.dispatch-items > li, .dispatch-total { border-top: 1px solid color-mix(in srgb, currentColor 24%, transparent); padding-block: 10px; }
.dispatch-product, .dispatch-total { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px 14px; }
/* Ajusta el tamaño y el espacio de «unidad». */
.dispatch-unit, .dispatch-note { margin-top: 6px; font-size: 15px; white-space: pre-wrap; }
.dispatch-ticket .dispatch-changes-title { margin: 8px 0 0; font-size: 15px; }
.dispatch-changes { list-style: none; margin: 0; padding: 0; white-space: normal; }
.dispatch-changes li { padding-block: 4px; }
.dispatch-changes li + li { border-top: 1px solid color-mix(in srgb, currentColor 16%, transparent); }
.dispatch-substitution {
  display: grid;
  grid-template-columns: minmax(0, 2fr) auto minmax(0, 3fr);
  align-items: baseline;
  gap: 8px;
}
.dispatch-original { color: color-mix(in srgb, currentColor 85%, transparent); }
.dispatch-note { margin-bottom: 10px; }
.dispatch-total { padding-bottom: 0; }
</style>
