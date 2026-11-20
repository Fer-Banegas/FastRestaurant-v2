<script setup>
import { previewCategories, formatPreviewMenuCode, formatPreviewMoney as money } from '~/data/menuPreview'
import { summarizePreviewRecipe } from '~/data/menuRecipePreview'

const menu = defineModel({ type: Array, required: true })
defineEmits(['back'])
const editor = ref(null)
const heading = ref(null)
const {data, pending, error, refresh}=useInventoryRead('/api/inventario/insumos/recetas')
const {hasPermission}=usePermissions()
const catalogError=computed(()=>hasPermission('inventario.ver')?error.value:'Tu cuenta requiere permiso de lectura de inventario para consultar insumos.')
const supplies=computed(()=>(data.value?.supplies??[]).map(supply=>({
  ...supply,
  stock:Number(supply.stock),
  cost:supply.cost===null ? null : Number(supply.cost),
})))
const suppliesById=computed(()=>new Map(supplies.value.map(supply=>[supply.id,supply])))
const columns = [
  { key: 'number', label: '#' },
  { key: 'code', label: 'Código', value: row => row.code },
  { key: 'name', label: 'Nombre', value: row => row.item.name },
  { key: 'recipe', label: 'Receta por unidad', value: row => row.item.ingredients?.length ?? 0 },
  { key: 'cost', label: 'Costo operativo', value: row => row.cost },
  { key: 'price', label: 'Precio de venta', value: row => row.item.price },
  { key: 'capacity', label: 'Unidades preparables', value: row => row.capacity },
  { key: 'status', label: 'Estado', value: row => row.item.active === false ? 'Inactivo' : 'Activo' },
  { key: 'actions', label: 'Acciones' },
]
const sortBySection = reactive({})
const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' })
const rows = computed(() => menu.value.map((item, index) => ({
  item,
  code: item.code ?? formatPreviewMenuCode(index),
  ...summarizePreviewRecipe(item.ingredients, suppliesById.value),
})))

function toggleSort(section, key) {
  const sort = sortBySection[section]
  sortBySection[section] = { key, direction: sort?.key === key && sort.direction === 1 ? -1 : 1 }
}

function compareRows(a, b, sort) {
  const statusOrder = Number(a.item.active === false) - Number(b.item.active === false)
  if (statusOrder || !sort) return statusOrder
  const getValue = columns.find(column => column.key === sort.key).value
  const first = getValue(a)
  const second = getValue(b)
  if (first === null || second === null) return Number(first === null) - Number(second === null)
  return sort.direction * (typeof first === 'number' ? first - second : collator.compare(first, second))
}

const sections = previewCategories
const selectedIndex = ref(0)
const panel = ref(null)
const feedback = ref('')
const section = computed(() => {
  const category = sections[selectedIndex.value]
  const sort = sortBySection[category.id]
  return {
    ...category,
    sort,
    rows: rows.value
      .filter(row => row.item.category === category.id)
      .sort((a, b) => compareRows(a, b, sort)),
  }
})

useTabPanelMotion(selectedIndex, panel)

function navigateTabs(event) {
  const last = sections.length - 1
  const nextIndex = {
    ArrowLeft: selectedIndex.value === 0 ? last : selectedIndex.value - 1,
    ArrowRight: selectedIndex.value === last ? 0 : selectedIndex.value + 1,
    Home: 0,
    End: last,
  }[event.key]
  if (nextIndex === undefined) return
  event.preventDefault()
  const tabs = event.currentTarget.querySelectorAll('[role="tab"]')
  selectedIndex.value = nextIndex
  tabs[nextIndex]?.focus()
}

function toggleAvailability(item) {
  const active = item.active === false
  menu.value = menu.value.map(product => product.id === item.id ? { ...product, active } : product)
  feedback.value = `${item.name}. Estado: ${active ? 'activo' : 'inactivo'}.`
}

defineExpose({ focusHeading: () => heading.value?.focus() })
</script>

<template>
  <main class="new-order-main menu-configuration">
    <header class="configuration-heading">
      <div>
        <h1 ref="heading" tabindex="-1">Configuración del menú</h1>
        <p>Las recetas consultan el inventario de la sucursal. Los cambios del menú se conservan durante esta sesión.</p>
      </div>
      <div class="configuration-actions">
        <button type="button" class="secondary-button" @click="$emit('back')">Volver al pedido</button>
        <button type="button" class="primary-button" @click="editor.open('', section.id)">{{ section.createLabel }}</button>
      </div>
    </header>

    <div class="configuration-tabs-scroll">
      <div class="configuration-tabs" role="tablist" aria-label="Categorías del menú"
        :style="{ '--selected-tab': selectedIndex }" @keydown="navigateTabs">
        <button v-for="(category, index) in sections" :id="'menu-tab-' + category.id" :key="category.id"
          type="button" role="tab" aria-controls="menu-category-panel" :aria-selected="selectedIndex === index"
          :tabindex="selectedIndex === index ? 0 : -1" @click="selectedIndex = index">
          {{ category.name }}
        </button>
      </div>
    </div>
    <p class="sr-only" role="status">{{ feedback }}</p>
    <p v-if="pending && !data" role="status">Consultando insumos porcionados…</p>
    <p v-else-if="catalogError" role="alert">{{ catalogError }} <button v-if="error" type="button" class="secondary-button" @click="refresh()">Reintentar</button></p>
    <section id="menu-category-panel" ref="panel" role="tabpanel" tabindex="0"
      class="inventory-list-panel inventory-detail-list" :aria-labelledby="'menu-tab-' + section.id">
      <h2 :id="'menu-config-' + section.id" class="inventory-list-title">{{ section.name }}</h2>
      <div v-if="section.rows.length" :key="section.id" class="configuration-table" tabindex="0" role="region" :aria-label="section.name">
        <table class="inventory-list-table">
          <colgroup>
            <col class="row-number">
            <col class="menu-code">
            <col>
            <col class="recipe-column">
            <col class="menu-amount">
            <col class="menu-amount">
            <col class="menu-capacity">
            <col class="menu-status">
            <col class="menu-actions">
          </colgroup>
          <thead>
            <tr>
              <th v-for="column in columns" :key="column.key" scope="col"
                :aria-sort="section.sort?.key === column.key ? (section.sort.direction === 1 ? 'ascending' : 'descending') : undefined">
                <button v-if="column.value" type="button" class="inventory-sort-button"
                  :aria-label="`Ordenar por ${column.label}`" @click="toggleSort(section.id, column.key)">
                  {{ column.label }}
                  <span aria-hidden="true">{{ section.sort?.key === column.key ? (section.sort.direction === 1 ? '↑' : '↓') : '↕' }}</span>
                </button>
                <span v-else>{{ column.label }}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="({ item, code, cost, capacity }, index) in section.rows" :key="item.id">
              <td>{{ index + 1 }}</td>
              <td>{{ code }}</td>
              <th scope="row">{{ item.name }}</th>
              <td>
                <ul v-if="item.ingredients?.length" class="recipe-list">
                  <li v-for="ingredient in item.ingredients" :key="ingredient.supplyId">
                    {{ ingredient.portions }} × {{ suppliesById.get(ingredient.supplyId)?.nombre ?? ingredient.name ?? 'Insumo' }}
                  </li>
                </ul>
                <span v-else>Sin receta</span>
                <small v-if="item.recipe" class="recipe-note">{{ item.recipe }}</small>
              </td>
              <td>{{ cost === null ? '—' : money(cost) }}</td>
              <td class="menu-centered"><strong>{{ money(item.price) }}</strong></td>
              <td class="menu-centered"><strong>{{ capacity ?? '—' }}</strong></td>
              <td class="menu-centered">{{ item.active === false ? 'Inactivo' : 'Activo' }}</td>
              <td>
                <div class="menu-row-actions">
                  <button type="button" class="icon-button" :aria-label="'Editar ' + item.name" title="Editar"
                    @click="editor.open(item.id)">
                    <IconoAplicacion name="edit" />
                  </button>
                  <button type="button" class="icon-button" :aria-label="(item.active === false ? 'Activar ' : 'Inactivar ') + item.name"
                    :title="item.active === false ? 'Activar' : 'Inactivar'" @click="toggleAvailability(item)">
                    <IconoAplicacion :name="item.active === false ? 'check' : 'ban'" />
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else>Esta sección aún no tiene productos.</p>
    </section>
    <GestionMenuPreview ref="editor" v-model="menu" :supplies="supplies" :pending="pending" :catalog-error="catalogError" />
  </main>
</template>

<style scoped>
.menu-configuration { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; width: 100%; container-type: inline-size; }
.configuration-heading, .configuration-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.configuration-heading { justify-content: space-between; }
.configuration-heading h1 { margin: 0; font-size: clamp(24px, 3vw, 32px); }
.configuration-heading p { margin: 8px 0 0; line-height: 1.5; }
.inventory-list-panel { min-width: 0; background: var(--inventory-detail-surface, #fff); border-color: var(--inventory-detail-outline, #d9e3f1); color: var(--text-primary, inherit); }
.configuration-table { overflow-x: auto; }
.inventory-list-table { min-width: 810px; }
.inventory-list-table :is(th, td) { padding: 9px clamp(6px, .7cqi, 12px); }
.inventory-list-table tbody :is(th, td) { font-size: clamp(12px, 1.2cqi, 16px); }
.inventory-list-table .menu-centered { text-align: center; }
.inventory-list-table td:nth-child(5) { font-size: clamp(11px, .95cqi, 14px); }
.inventory-list-table td:nth-child(2) { white-space: nowrap; }
.row-number { width: 4%; }
.menu-code { width: 10%; }
.recipe-column { width: 19%; }
.menu-amount, .menu-capacity { width: 10%; }
.menu-status { width: 8%; }
.menu-actions { width: 106px; }
.recipe-list { display: grid; gap: 3px; padding: 0; margin: 0; list-style: none; }
.recipe-note { display: block; margin-top: 4px; white-space: pre-wrap; }
.menu-row-actions { display: flex; align-items: center; gap: 4px; }
.menu-row-actions .icon-button { display: grid; place-items: center; width: 44px; height: 44px; padding: 0; }
.menu-row-actions svg { width: 18px; height: 18px; }
</style>
