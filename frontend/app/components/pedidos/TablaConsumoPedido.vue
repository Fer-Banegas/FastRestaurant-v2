<script setup>
const props = defineProps({ items: { type: Array, required: true } })
const currency = new Intl.NumberFormat('es-HN', { style: 'currency', currency: 'HNL' })
const quantity = new Intl.NumberFormat('es-HN', { maximumFractionDigits: 6 })
const money = value => value == null ? '—' : currency.format(value)
const { page: consumptionPage, pages: consumptionPages, visible: consumptionRows } = usePagedList(() => props.items)
</script>

<template>
  <div class="consumption-table-region" tabindex="0" role="region" aria-label="Detalle del consumo">
    <table>
      <thead>
        <tr><th scope="col">Producto</th><th scope="col">Cant.</th><th scope="col">Precio unitario</th><th scope="col">Total</th></tr>
      </thead>
      <tbody v-preserve-table-scroll="consumptionPage">
        <tr v-for="(item, index) in consumptionRows" :key="item.detalle_id ?? index">
          <th scope="row">
            {{ item.producto }}
            <small v-if="item.tasa_isv" class="line-details">
              <span>Subtotal sin ISV {{ money(item.subtotal_sin_isv) }}</span>
              <span>ISV {{ item.tasa_isv }} % {{ money(item.importe_isv) }}</span>
            </small>
            <small v-else-if="item.importe != null" class="line-details">ISV sin desglose registrado</small>
            <slot name="details" :item="item" />
          </th>
          <td>{{ quantity.format(item.cantidad) }}</td>
          <td>{{ money(item.precio_unitario) }}</td>
          <td><strong>{{ money(item.importe) }}</strong></td>
        </tr>
      </tbody>
    </table>
  </div>
  <PaginacionSistema v-if="consumptionPages > 1" v-model="consumptionPage" :pages="consumptionPages" label="Paginación del consumo" />
</template>

<style scoped>
.consumption-table-region { max-width: 100%; overflow: auto; border: 1px solid var(--border, #dfe5ef); border-radius: 8px; }
table { width: 100%; min-width: 19rem; border-collapse: collapse; font-size: .875rem; }
th, td { padding: 8px; text-align: start; }
thead { background: var(--cash-accent, #ca1632); color: white; }
tbody th { font-weight: 600; overflow-wrap: anywhere; }
tbody tr + tr { border-top: 1px solid var(--border, #dfe5ef); }
tr > :not(:first-child) { text-align: end; white-space: nowrap; }
.line-details { display: flex; flex-wrap: wrap; gap: 3px 12px; margin-top: 4px; color: var(--muted); font-weight: 400; }
</style>
