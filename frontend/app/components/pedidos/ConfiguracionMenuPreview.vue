<script setup>
import { previewCategories, formatPreviewMenuCode, formatPreviewMoney as money } from '~/data/menuPreview'
import { summarizePreviewRecipe } from '~/data/menuRecipePreview'

const menu = defineModel({ type: Array, required: true })
const recipePreviewLimit = 4
defineEmits(['back'])
const editor = ref(null)
const heading = ref(null)
const createButton = ref(null)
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
const {persistProduct,loadMenu,catalogError:menuError}=useMenuCatalog()
onMounted(loadMenu)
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

function positionRecipe(event) {
  const button = event.currentTarget
  const popover = button.nextElementSibling
  const { left, top, width } = button.getBoundingClientRect()
  const viewportWidth = document.documentElement.clientWidth
  const summary = button.closest('.recipe-summary').querySelector('.recipe-inline')
  const inline = getComputedStyle(summary).display !== 'none'
  popover.classList.toggle('covers-recipe-summary', inline)
  if (inline) {
    const bounds = summary.getBoundingClientRect()
    const panelTop = Math.max(8, Math.min(bounds.top, window.innerHeight - 120))
    const availableWidth = Math.max(0, left - 12)
    popover.style.width = 'max-content'
    popover.style.maxWidth = `${availableWidth}px`
    popover.style.minWidth = `${Math.min(Math.max(252, bounds.width), availableWidth)}px`
    popover.style.left = 'auto'
    popover.style.right = `${window.innerWidth - left + 4}px`
    popover.style.top = `${panelTop}px`
    popover.style.bottom = 'auto'
    popover.style.setProperty('--recipe-max-height', `${window.innerHeight - panelTop - 10}px`)
    return
  }
  const anchor = left + width / 2
  const panelLeft = Math.max(8, anchor - 14)
  const popoverWidth = Math.min(252, viewportWidth - panelLeft - 8)
  popover.style.width = `${popoverWidth}px`
  popover.style.minWidth = ''
  popover.style.maxWidth = ''
  popover.style.left = `${panelLeft}px`
  popover.style.right = 'auto'
  popover.style.top = 'auto'
  popover.style.bottom = `${window.innerHeight - top + 8}px`
  popover.style.setProperty('--recipe-arrow-left', `${anchor - panelLeft}px`)
  popover.style.setProperty('--recipe-max-height', `${Math.max(0, top - 18)}px`)
}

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

function openEditor(event, id = '') {
  // El diálogo devuelve el foco a este botón incluso si el navegador no lo enfocó al pulsarlo.
  event.currentTarget.focus({ preventScroll: true })
  editor.value.open(id, section.value.id)
}

async function toggleAvailability(event, item) {
  const icon = event.currentTarget.querySelector('svg')
  const active = item.active === false
  try {
    await persistProduct({ ...item, active })
    feedback.value = `${item.name}. Estado guardado: ${active ? 'activo' : 'inactivo'}.`
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      icon?.animate([{ scale: 1 }, { scale: 1.2 }, { scale: 1 }], {
        duration: 220, easing: 'ease-out',
      })
    }
  } catch (error) {
    feedback.value = error.data?.message || 'No se pudo guardar el estado. Reintenta.'
  }
}

async function openNewProduct(category) {
  const index = sections.findIndex(section => section.id === category)
  if (index === -1) return
  selectedIndex.value = index
  await nextTick()
  createButton.value?.focus({ preventScroll: true })
  editor.value?.open('', category)
}

defineExpose({ focusHeading: () => heading.value?.focus(), openNewProduct })
</script>

<template>
  <main class="new-order-main menu-configuration">
    <p v-if="menuError" role="alert">{{ menuError }} <button type="button" @click="loadMenu">Reintentar</button></p>
    <header class="configuration-heading">
      <div>
        <h1 ref="heading" tabindex="-1">Configuración del menú</h1>
        <p>Las recetas consultan el inventario de la sucursal. El menú y sus recetas se guardan en la base de datos.</p>
      </div>
      <button type="button" class="secondary-button configuration-back" @click="$emit('back')">
        <IconoAplicacion name="arrow" class="configuration-back-icon" /><span>Regresar</span>
      </button>
    </header>

    <div class="configuration-navigation">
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
      <button ref="createButton" type="button" class="primary-button configuration-create" @click="openEditor($event)">{{ section.createLabel }}</button>
    </div>
    <p class="sr-only" role="status">{{ feedback }}</p>
    <p v-if="pending && !data" role="status">Consultando insumos porcionados…</p>
    <p v-else-if="catalogError" role="alert">{{ catalogError }} <button v-if="error" type="button" class="secondary-button" @click="refresh()">Reintentar</button></p>
    <section id="menu-category-panel" ref="panel" role="tabpanel" tabindex="0"
      class="inventory-list-panel inventory-detail-list" :aria-labelledby="'menu-tab-' + section.id">
      <h2 :id="'menu-config-' + section.id" class="inventory-list-title">{{ section.name }}</h2>
      <div v-if="section.rows.length" :key="section.id" class="configuration-table" tabindex="0" role="region" :aria-label="section.name">
        <table class="inventory-list-table inventory-list-red-header" role="table">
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
          <thead role="rowgroup">
            <tr role="row">
              <th v-for="column in columns" :key="column.key" scope="col"
                :class="['column-' + column.key, { 'menu-centered': ['price', 'capacity', 'status', 'actions'].includes(column.key) }]"
                :aria-sort="section.sort?.key === column.key ? (section.sort.direction === 1 ? 'ascending' : 'descending') : undefined">
                <button v-if="column.value" type="button" class="inventory-sort-button"
                  :aria-label="`Ordenar por ${column.label}`" @click="toggleSort(section.id, column.key)">
                  <span class="full-column-label">{{ column.label }}</span><span v-if="column.key === 'recipe' || column.key === 'price'" class="compact-column-label">{{ column.key === 'recipe' ? 'Receta' : 'Precio' }}</span>
                  <span aria-hidden="true">{{ section.sort?.key === column.key ? (section.sort.direction === 1 ? '↑' : '↓') : '↕' }}</span>
                </button>
                <span v-else>{{ column.label }}</span>
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            <tr role="row" v-for="({ item, code, cost, capacity }, index) in section.rows" :key="item.id">
              <td class="column-number">{{ index + 1 }}</td>
              <td class="column-code">{{ code }}</td>
              <th scope="row">{{ item.name }}</th>
              <td class="recipe-cell">
                <div class="recipe-summary" :class="{ 'has-recipe-details': item.ingredients?.length > recipePreviewLimit || item.recipe }">
                  <div class="recipe-inline">
                    <ul v-if="item.ingredients?.length" class="recipe-list" :class="{ 'recipe-list-dense': item.ingredients.length === recipePreviewLimit }">
                      <li v-for="ingredient in item.ingredients.slice(0, item.ingredients.length > recipePreviewLimit ? recipePreviewLimit - 1 : recipePreviewLimit)"
                        :key="ingredient.supplyId" :title="suppliesById.get(ingredient.supplyId)?.nombre ?? ingredient.name ?? 'Insumo'">
                        {{ ingredient.portions }} × {{ suppliesById.get(ingredient.supplyId)?.nombre ?? ingredient.name ?? 'Insumo' }}
                      </li>
                    </ul>
                    <span v-else>Sin receta</span>
                  </div>
                  <div class="recipe-preview">
                    <button type="button" class="icon-button" :aria-label="'Ver receta de ' + item.name"
                      :popovertarget="'recipe-preview-' + item.id" @click="positionRecipe">
                      <IconoAplicacion name="eye" />
                    </button>
                    <div :id="'recipe-preview-' + item.id" class="recipe-popover" popover role="region" :aria-label="'Receta de ' + item.name">
                      <div class="recipe-popover-content">
                        <strong class="recipe-popover-title">Receta</strong>
                        <ul v-if="item.ingredients?.length" class="recipe-list">
                          <li v-for="ingredient in item.ingredients" :key="ingredient.supplyId">
                            {{ ingredient.portions }} × {{ suppliesById.get(ingredient.supplyId)?.nombre ?? ingredient.name ?? 'Insumo' }}
                          </li>
                        </ul>
                        <span v-else>Sin insumos en la receta</span>
                        <small v-if="item.recipe" class="recipe-note">{{ item.recipe }}</small>
                      </div>
                    </div>
                  </div>
                </div>
              </td>
              <td class="column-cost">{{ cost === null ? '—' : money(cost) }}</td>
              <td class="menu-centered"><strong>{{ money(item.price) }}</strong></td>
              <td class="menu-centered column-capacity"><strong>{{ capacity ?? '—' }}</strong></td>
              <td class="menu-centered">{{ item.active === false ? 'Inactivo' : 'Activo' }}</td>
              <td>
                <div class="menu-row-actions">
                  <button type="button" class="icon-button" :aria-label="'Editar ' + item.name" title="Editar"
                    @click="openEditor($event, item.id)">
                    <IconoAplicacion name="edit" />
                  </button>
                  <button type="button" class="icon-button menu-power" :class="{ 'is-active': item.active !== false }"
                    :aria-label="(item.active === false ? 'Activar ' : 'Inactivar ') + item.name"
                    :title="item.active === false ? 'Activar' : 'Inactivar'" @click="toggleAvailability($event, item)">
                    <IconoAplicacion name="power" />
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
.configuration-heading { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.configuration-heading { justify-content: space-between; }
.configuration-navigation { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 12px; }
.menu-configuration :is(.configuration-create, .configuration-back) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: clamp(112px, 26cqi, 132px);
  min-block-size: 44px;
  padding: 8px 6px;
  gap: 6px;
  font-size: 13px;
  line-height: 1.25;
  white-space: nowrap;
}
.configuration-heading .configuration-back {
  background: #2864b8;
  border-color: #2864b8;
  color: #fff;
}
.configuration-heading .configuration-back:hover { background: #21549d; }
.configuration-back-icon { width: 18px; height: 18px; flex: none; transform: scaleX(-1); }
.configuration-heading h1 { margin: 0; font-size: clamp(24px, 3vw, 32px); }
.configuration-heading p { margin: 8px 0 0; line-height: 1.5; }
.inventory-list-panel { min-width: 0; background: var(--inventory-detail-surface, #fff); border-color: var(--inventory-detail-outline, #d9e3f1); color: var(--text-primary, inherit); }
.menu-configuration .inventory-list-title { margin: 0 0 2px; font-size: clamp(22px, 4.8cqi, 28px); line-height: 1.2; }
.configuration-table { overflow-x: auto; }
.configuration-table:focus-visible { outline: 1px dashed currentColor; outline-offset: 2px; }
.inventory-list-table { min-width: 810px; }
.inventory-list-table :is(th, td) { padding: 9px clamp(6px, .7cqi, 12px); }
.inventory-list-table tbody :is(th, td) { font-size: clamp(12px, 1.2cqi, 16px); }
.inventory-list-table .menu-centered { text-align: center; }
.configuration-table .inventory-sort-button { min-width: 0; white-space: normal; }
.configuration-table .inventory-sort-button .full-column-label {
  min-width: 0;
  flex-shrink: 1;
  color: inherit;
  overflow-wrap: anywhere;
}
.configuration-table .column-capacity .full-column-label { overflow-wrap: normal; }
.configuration-table .menu-centered .inventory-sort-button {
  position: relative;
  justify-content: center;
  padding-inline: 12px;
  text-align: center;
}
.configuration-table .menu-centered .inventory-sort-button > [aria-hidden] {
  position: absolute;
  inset-inline-end: 0;
}
.inventory-list-table td.column-cost { font-size: clamp(11px, .95cqi, 14px); }
.inventory-list-table td.column-code { white-space: nowrap; }
.row-number { width: 4%; }
.menu-code { width: 10%; }
.recipe-column { width: 19%; }
.menu-amount { width: 10%; }
.menu-capacity { width: max(116px, 12%); }
.menu-status { width: 8%; }
.menu-actions { width: 106px; }
.recipe-list { display: grid; gap: 3px; padding: 0; margin: 0; list-style: none; }
.recipe-summary { display: flex; align-items: center; gap: 4px; }
.recipe-inline { display: grid; align-content: center; flex: 1; min-width: 0; height: 64px; }
.recipe-inline .recipe-list { line-height: 18px; }
.recipe-inline .recipe-list-dense { font-size: 12px; line-height: 14px; gap: 2px; }
.recipe-inline li { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.has-recipe-details .recipe-preview { display: block; }
.recipe-preview .icon-button { display: grid; place-items: center; }
.recipe-note { display: block; margin-top: 4px; white-space: pre-wrap; }
.menu-row-actions { display: flex; align-items: center; justify-content: center; gap: 4px; }
.menu-row-actions .icon-button { display: grid; place-items: center; width: 44px; height: 44px; padding: 0; }
:is(.recipe-preview, .menu-row-actions) .icon-button svg { width: 18px; height: 18px; }
.menu-row-actions .menu-power {
  --power-icon: #65728a;
  --power-active: #08734d;
  --power-glow: #18aa7233;
}
:global(html[data-theme="dark"] .menu-configuration .menu-power) {
  --power-icon: #a3aec0;
  --power-active: #62dca6;
}
.menu-row-actions .menu-power svg {
  color: var(--power-icon);
  transition: color 200ms ease, filter 200ms ease;
}
.menu-row-actions .menu-power.is-active svg {
  color: var(--power-active);
  filter: drop-shadow(0 0 4px var(--power-glow));
}
@media (prefers-reduced-motion: reduce) {
  .menu-row-actions .menu-power svg { transition: none; }
}
</style>

<style scoped>

@media(max-width:780px),(pointer:coarse){
 .menu-configuration .configuration-heading{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;align-items:center}
 .configuration-heading>div:first-child{display:contents}
 .configuration-heading h1{grid-area:1/1;font-size:clamp(22px,4vw,30px);line-height:1.2;min-width:0}
 .configuration-heading p{grid-area:2/1/3/-1;margin:0;font-size:14px;line-height:1.45}
 .configuration-heading .configuration-back{grid-area:1/2}


}
@media(min-width:600px) and (min-height:500px) and (pointer:coarse){
 .menu-configuration{gap:14px;align-content:start;min-width:0;min-height:0}
 .menu-configuration .configuration-heading h1{font-size:30px}
 .menu-configuration .configuration-heading p{font-size:16px}
 .menu-configuration :is(.configuration-create, .configuration-back){font-size:16px}
 .menu-configuration .configuration-tabs-scroll{overflow:visible;min-width:0}
 .menu-configuration .configuration-tabs{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));width:100%;min-width:0}
 .menu-configuration .configuration-tabs button{min-width:0;width:100%;padding:10px 6px;font-size:16px;line-height:1.3;white-space:normal;min-height:44px}
 .menu-configuration .configuration-tabs::after{width:20%}
 .menu-configuration .inventory-list-panel{padding:14px;min-width:0}
 .menu-configuration .inventory-list-panel>p{font-size:16px;margin:8px 0;line-height:1.4}
}
</style>


<style scoped>
.recipe-preview, .compact-column-label { display: none; }
.recipe-popover {
  --recipe-popover-surface: #fff;
  --recipe-popover-border: #cbd5e1;
  position: fixed;
  inset: auto;
  margin: 0;
  padding: 0;
  overflow: visible;
  border: 1px solid var(--recipe-popover-border);
  border-radius: 10px;
  background: var(--recipe-popover-surface);
  color: var(--recipe-popover-text, #172238);
  box-shadow: 0 6px 18px #0004;
  font-size: 14px;
  line-height: 1.4;
  text-align: left;
  overflow-wrap: anywhere;
}
:global(html[data-theme="dark"] .menu-configuration .recipe-popover) {
  --recipe-popover-surface: #22222d;
  --recipe-popover-border: #56637a;
  --recipe-popover-text: #e7edf8;
}
.recipe-popover::after {
  content: '';
  position: absolute;
  left: var(--recipe-arrow-left);
  bottom: -1px;
  width: 10px;
  height: 10px;
  transform: translate(-50%, 50%) rotate(45deg);
  background: var(--recipe-popover-surface);
  border-right: 1px solid var(--recipe-popover-border);
  border-bottom: 1px solid var(--recipe-popover-border);
}
.recipe-popover.covers-recipe-summary::after { display: none; }
.covers-recipe-summary .recipe-note { max-inline-size: 36ch; }
.recipe-summary:has(.covers-recipe-summary:popover-open) .recipe-inline { visibility: hidden; }
.recipe-popover-content { max-height: var(--recipe-max-height); overflow: auto; padding: 10px 12px; }
.recipe-popover-title { display: block; margin-bottom: 6px; }
@media (max-width: 900px), (pointer: coarse) {
  .menu-configuration .inventory-list-panel { padding-inline: clamp(4px, 1.5vw, 14px); }
  .configuration-table { overflow: visible; }
  .configuration-table .inventory-list-table { width: 100%; min-width: 0; table-layout: fixed; }
  .inventory-list-table :is(colgroup, .column-number, .column-code, .column-cost, .column-capacity) { display: none; }
  .configuration-table .inventory-list-table,
  .configuration-table .inventory-list-table :is(thead, tbody) { display: block; }
  .configuration-table .inventory-list-table tr {
    display: grid;
    grid-template-columns: minmax(0, 1fr) clamp(48px, 13%, 115px) clamp(52px, 19%, 170px) clamp(45px, 15%, 125px) clamp(92px, 23%, 108px);
    align-items: stretch;
  }
  .configuration-table .inventory-list-table :is(th, td) {
    padding: 6px 2px;
    font-size: clamp(12px, 1.7vw, 16px);
    overflow-wrap: anywhere;
    min-width: 0;
    align-content: center;
  }
  .inventory-list-table .inventory-sort-button { gap: 2px; font-size: inherit; }
  .configuration-table .inventory-list-table thead th { padding-block-start: 2px; }
  .configuration-table .column-recipe .inventory-sort-button { justify-content: center; text-align: center; }
  .configuration-table .menu-centered .inventory-sort-button { padding-inline: 0; }
  .inventory-sort-button > span[aria-hidden] { display: none; }
  .column-recipe .full-column-label, .column-price .full-column-label, .recipe-inline { display: none; }
  .compact-column-label, .recipe-preview { display: block; }
  .recipe-summary { justify-content: center; }
  .recipe-preview .icon-button { width: 44px; height: 44px; margin-inline: auto; padding: 0; }
  .menu-row-actions { gap: 0; }
  .menu-row-actions .icon-button { flex: 0 0 44px; }
}
@media (max-width: 600px) {
  :is(.recipe-preview, .menu-row-actions) .icon-button { position: relative; isolation: isolate; border: 0; background: transparent; }
  :is(.recipe-preview, .menu-row-actions) .icon-button::before {
    content: '';
    position: absolute;
    inset: 4px;
    z-index: -1;
    border: 1px solid var(--border);
    border-radius: 9px;
    background: var(--menu-action-surface, #fff);
  }
  :global(html[data-theme="dark"] .menu-configuration) { --menu-action-surface: #192333; }
}
</style>
