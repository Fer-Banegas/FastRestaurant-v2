<script setup>
/* Este archivo reúne el funcionamiento de comanda cocina. */
defineProps({ order: { type: Object, required: true }, destination: { type: String, default: 'kitchen' } })
</script>

<template>
  <article class="kitchen-slip">
    <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
    <header class="kitchen-slip-header">
      <p v-if="!order.real" class="kitchen-slip-test">Envío de prueba</p>
      <p v-if="order.business" class="kitchen-slip-business">{{ order.business }}</p>
      <h3>{{ destination === 'reception' ? 'Orden de recepción' : 'Orden de cocina' }}</h3>
      <p class="kitchen-slip-number"><strong>N.º</strong> {{ order.folio || order.number }}</p>
    </header>

    <dl class="kitchen-slip-details">
      <div><dt>Fecha</dt><dd>{{ order.date }}</dd></div>
      <div><dt>{{ order.destinationLabel }}</dt><dd>{{ order.destination }}</dd></div>
      <div><dt>Cliente</dt><dd>{{ order.customer }}</dd></div>
      <div><dt>Mesero</dt><dd>{{ order.attendedBy }}</dd></div>
      <div><dt>Modalidad</dt><dd>{{ order.channel }}</dd></div>
      <div v-if="order.people"><dt>Personas</dt><dd>{{ order.people }}</dd></div>
      <div v-if="order.schedule"><dt>Horario</dt><dd>{{ order.schedule }}</dd></div>
    </dl>

    <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
    <section class="kitchen-slip-items">
      <h4>Pedido</h4>
      <ul>
        <li v-for="group in order.groups" :key="group.id">
          <div class="kitchen-slip-product">
            <strong>{{ group.units.length }} ×</strong>
            <strong>{{ group.name }}</strong>
          </div>
          <template v-for="(unit, index) in group.units" :key="index">
            <div v-if="unit.options || unit.notes" class="kitchen-slip-unit">
              <strong v-if="group.units.length > 1">Unidad {{ index + 1 }}</strong>
              <div v-if="unit.options">{{ unit.options }}</div>
              <div v-if="unit.notes">{{ unit.notes }}</div>
            </div>
          </template>
        </li>
      </ul>
    </section>

    <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
    <section v-if="order.customerNotes || order.instructions" class="kitchen-slip-notes">
      <h4>Indicaciones para cocina</h4>
      <p v-if="order.customerNotes">{{ order.customerNotes }}</p>
      <p v-if="order.instructions">{{ order.instructions }}</p>
    </section>

    <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
    <footer>
      <span>Fin de la orden</span>
      <span>{{ order.count }} {{ order.count === 1 ? 'unidad' : 'unidades' }}</span>
    </footer>
  </article>
</template>

<style scoped>
/* Ajusta los colores y bordes de «cocina». */
.kitchen-slip { color: inherit; overflow-wrap: anywhere; }
.kitchen-slip :is(h3, h4, p, dl, dd, ul) { margin: 0; }
.kitchen-slip-header { border-block: 2px solid currentColor; padding: .55em 0; text-align: center; }
.kitchen-slip-header h3 { font-size: 1.45em; text-transform: uppercase; }
.kitchen-slip-business, .kitchen-slip-test { font-size: .85em; font-weight: 700; }
.kitchen-slip-test { text-transform: uppercase; }
.kitchen-slip .kitchen-slip-number { margin-top: .3em; font-size: .9em; }
.kitchen-slip .kitchen-slip-details { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); margin: .65em 0; }
/* Ajusta el tamaño y el espacio de «cocina». */
.kitchen-slip-details > div { padding: .3em .45em; border-bottom: 1px solid currentColor; }
.kitchen-slip-details dt { font-size: .8em; }
.kitchen-slip-details dd { font-weight: 700; }
.kitchen-slip-items { border: 1px solid currentColor; }
.kitchen-slip-items h4 { border-bottom: 1px solid currentColor; padding: .35em .55em; }
.kitchen-slip ul { list-style: none; padding: 0; }
.kitchen-slip li { padding: .4em .55em; }
.kitchen-slip li + li { border-top: 1px solid currentColor; }
/* Ajusta la posición y la distribución, el tamaño y el espacio de «cocina · producto». */
.kitchen-slip-product { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: .65em; }
.kitchen-slip-unit { margin: .3em 0 0 1.35em; font-size: .9em; white-space: pre-wrap; }
.kitchen-slip-notes { margin-top: .65em; }
.kitchen-slip-notes p { white-space: pre-wrap; }
.kitchen-slip footer { display: flex; justify-content: space-between; gap: .5em; border-top: 1px solid currentColor; margin-top: .65em; padding-top: .35em; font-weight: 700; }
/* Ajusta los colores y bordes, el tamaño y el espacio de «cocina · pedido · impresión». */
:global(.kitchen-order-print) .kitchen-slip { color: #000; font: 10pt/1.3 Arial, sans-serif; }
</style>
