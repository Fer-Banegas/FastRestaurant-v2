<script setup>
/* Este archivo reúne el funcionamiento de configuracion menú vista previa. */
import { previewCategories, formatPreviewMenuCode, formatPreviewMoney as money } from '~/data/menuPreview'
import { calculateRecipeCost, recipeIngredientUnitCost, summarizePreviewRecipe } from '~/data/menuRecipePreview'

/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const editor = ref(null)
const heading = ref(null)
const createButton = ref(null)
const {data, pending, error}=useInventoryRead('/api/inventario/insumos/recetas')
const {hasPermission}=usePermissions()
/* Mantiene al día los datos de error cuando cambia la información de la que dependen. */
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
  { key: 'name', label: 'Nombre del platillo', value: row => row.item.name },
  { key: 'cost', label: 'Costo operativo', value: row => row.cost },
  { key: 'price', label: 'Precio de venta', value: row => row.item.price },
  { key: 'margin', label: 'Margen bruto', value: row => row.margin },
  { key: 'capacity', label: 'Unidades preparables', value: row => row.capacity },
  { key: 'status', label: 'Estado', value: row => row.item.active === false ? 'Inactivo' : 'Activo' },
  { key: 'actions', label: 'Acciones' },
]
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const sortBySection = reactive({})
const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' })
const marginFormat = new Intl.NumberFormat('es-HN', { style: 'percent', maximumFractionDigits: 2 })
/* El margen bruto mide la parte del precio que queda después del costo de la receta. */
const rows = computed(() => menu.value.map((item, index) => {
  const { cost, capacity } = summarizePreviewRecipe(item.ingredients, suppliesById.value)
  return {
    item,
    code: item.code ?? formatPreviewMenuCode(index),
    cost,
    capacity,
    margin: Number.isFinite(cost) && item.price > 0 ? (item.price - cost) / item.price : null,
  }
}))

function cambiarOrden(section, key) {
  const sort = sortBySection[section]
  sortBySection[section] = { key, direction: sort?.key === key && sort.direction === 1 ? -1 : 1 }
}

/* Compara los datos que corresponden a filas. */
function compararFilas(a, b, sort) {
  const statusOrder = Number(a.item.active === false) - Number(b.item.active === false)
  if (statusOrder || !sort) return statusOrder
  const getValue = columns.find(column => column.key === sort.key).value
  const first = getValue(a)
  const second = getValue(b)
  if (first === null || second === null) return Number(first === null) - Number(second === null)
  return sort.direction * (typeof first === 'number' ? first - second : collator.compare(first, second))
}

const sections = previewCategories
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const selectedIndex = ref(0)
const panel = ref(null)
const feedback = ref('')
const {menu,persistProduct,loadMenu,catalogError:menuError}=useMenuCatalog()
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(loadMenu)
const section = computed(() => {
  const category = sections[selectedIndex.value]
  const sort = sortBySection[category.id]
  return {
    ...category,
    sort,
    rows: rows.value
      .filter(row => row.item.category === category.id)
      .sort((a, b) => compararFilas(a, b, sort)),
  }
})

useTabPanelMotion(selectedIndex, panel)

/* Abre la receta completa y reutiliza el editor al solicitar cambios. */
const recipeDialog = ref(null)
const recipeId = ref('')
const selectedRecipe = computed(() => rows.value.find(row => row.item.id === recipeId.value))
const recipeIngredients = computed(() => (selectedRecipe.value?.item.ingredients ?? []).map(ingredient => {
  const supply = suppliesById.value.get(ingredient.supplyId)
  return {
    ...ingredient,
    name: supply?.nombre ?? ingredient.name ?? 'Insumo',
    unitCost: recipeIngredientUnitCost(supply),
    subtotal: calculateRecipeCost([ingredient], suppliesById.value).cost,
  }
}))
const recipeDetailCost = computed(() => calculateRecipeCost(selectedRecipe.value?.item.ingredients, suppliesById.value).cost)
const formatCost = cost => cost === null ? '—' : money(cost)

async function showRecipe(event, id) {
  const trigger = event.currentTarget
  if (trigger instanceof HTMLButtonElement) trigger.focus({ preventScroll: true })
  else trigger.querySelector('.recipe-name')?.focus({ preventScroll: true })
  await openRecipeDetail(id)
}

/* Al guardar, el catálogo ya contiene la versión confirmada por el servidor. */
async function openRecipeDetail(id) {
  recipeId.value = id
  await nextTick()
  if (selectedRecipe.value && recipeDialog.value && !recipeDialog.value.open) recipeDialog.value.showModal()
}

function editSelectedRecipe() {
  const item = selectedRecipe.value?.item
  if (!item) return
  recipeDialog.value.close()
  editor.value.open(item.id, item.category)
}

/* Prepara los datos de pestañas que usa esta operación. */
function navegarPestanas(event) {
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

/* Abre los datos que corresponden a producto. */
async function openNewProduct(category) {
  const index = sections.findIndex(section => section.id === category)
  if (index === -1) return
  selectedIndex.value = index
  await nextTick()
  createButton.value?.focus({ preventScroll: true })
  editor.value?.open('', category)
}

defineExpose({ focusHeading: () => heading.value?.focus(), openNewProduct })
const recipePageSize = 10
const {page:recipePage,pages:recipePages,visible:visibleRecipes}=usePagedList(() => section.value.rows,recipePageSize,[selectedIndex,() => section.value.sort])
const ingredientPageSize = 10
const { page: ingredientPage, pages: ingredientPages, visible: ingredientRows } = usePagedList(recipeIngredients, ingredientPageSize, [selectedRecipe])
</script>

<template>
  <main class="new-order-main menu-configuration">
    <p v-if="menuError" role="alert">{{ menuError }} <button type="button" @click="loadMenu">Reintentar</button></p>
    <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
    <header class="configuration-heading">
      <div>
        <h1 ref="heading" tabindex="-1">Ver / Editar recetas</h1>
        <p>Las recetas consultan el inventario de la sucursal. El menú y sus recetas se guardan en la base de datos.</p>
      </div>
      <button ref="createButton" type="button" class="primary-button configuration-create" @click="openEditor($event)">{{ section.createLabel }}</button>
    </header>

    <div class="configuration-navigation">
      <div class="configuration-tabs-scroll">
        <div class="configuration-tabs" role="tablist" aria-label="Categorías del menú"
          :style="{ '--selected-tab': selectedIndex }" @keydown="navegarPestanas">
          <!-- Botón de esta sección. Prepara los datos de selección que usa esta operación. -->
          <button v-for="(category, index) in sections" :id="'menu-tab-' + category.id" :key="category.id"
            type="button" role="tab" aria-controls="menu-category-panel" :aria-selected="selectedIndex === index"
            :tabindex="selectedIndex === index ? 0 : -1" @click="selectedIndex = index">
            {{ category.name }}
          </button>
        </div>
      </div>
    </div>
    <p class="sr-only" role="status">{{ feedback }}</p>
    <p v-if="pending && !data" role="status">Consultando insumos porcionados…</p>
    <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
    <section id="menu-category-panel" ref="panel" role="tabpanel" tabindex="0"
      class="inventory-list-panel inventory-detail-list" :aria-labelledby="'menu-tab-' + section.id">
      <h2 :id="'menu-config-' + section.id" class="inventory-list-title">{{ section.name }}</h2>
      <div v-if="section.rows.length" :key="section.id" class="configuration-table account-table-scroll" tabindex="0" role="region" :aria-label="section.name">
        <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
        <table class="account-table" role="table">
          <colgroup>
            <col class="row-number">
            <col class="menu-code">
            <col>
            <col class="menu-amount">
            <col class="menu-amount">
            <col class="menu-amount">
            <col class="menu-capacity">
            <col class="menu-status">
            <col class="menu-actions">
          </colgroup>
          <thead role="rowgroup">
            <tr role="row">
              <th v-for="column in columns" :key="column.key" scope="col"
                :class="['column-' + column.key, { 'menu-centered': ['number', 'cost', 'price', 'margin', 'capacity', 'status', 'actions'].includes(column.key) }]"
                :aria-sort="section.sort?.key === column.key ? (section.sort.direction === 1 ? 'ascending' : 'descending') : undefined">
                <button v-if="column.value" type="button" class="inventory-sort-button"
                  :aria-label="`Ordenar por ${column.label}`" @click="cambiarOrden(section.id, column.key)">
                  <span>{{ column.label }}</span>
                  <span aria-hidden="true">{{ section.sort?.key === column.key ? (section.sort.direction === 1 ? '↑' : '↓') : '↕' }}</span>
                </button>
                <span v-else>{{ column.label }}</span>
              </th>
            </tr>
          </thead>
          <tbody v-preserve-table-scroll="recipePage" role="rowgroup">
            <!-- Repite esta fila una vez por cada registro disponible. -->
            <tr role="row" v-for="({ item, code, cost, margin, capacity }, index) in visibleRecipes" :key="item.id" class="recipe-row" @click="showRecipe($event, item.id)">
              <td class="column-number menu-centered">{{ (recipePage - 1) * recipePageSize + index + 1 }}</td>
              <td class="column-code">{{ code }}</td>
              <th scope="row"><button type="button" class="recipe-name" @click.stop="showRecipe($event, item.id)">{{ item.name }}</button></th>
              <td class="column-cost menu-centered">{{ cost === null ? '—' : money(cost) }}</td>
              <td class="menu-centered"><strong>{{ money(item.price) }}</strong></td>
              <td class="menu-centered">{{ margin === null ? '—' : marginFormat.format(margin) }}</td>
              <td class="menu-centered column-capacity"><strong>{{ capacity ?? '—' }}</strong></td>
              <td class="menu-centered">{{ item.active === false ? 'Inactivo' : 'Activo' }}</td>
              <td>
                <div class="menu-row-actions">
                  <button type="button" class="icon-button" :aria-label="'Ver receta de ' + item.name" title="Ver receta" @click.stop="showRecipe($event, item.id)">
                    <IconoAplicacion name="eye" />
                  </button>
                  <!-- Botón «Editar». Permite usar esta acción con el ratón o el teclado. -->
                  <button type="button" class="icon-button" :aria-label="'Editar ' + item.name" title="Editar"
                    @click.stop="openEditor($event, item.id)">
                    <IconoAplicacion name="edit" />
                  </button>
                  <button type="button" class="icon-button menu-power" :class="{ 'is-active': item.active !== false }"
                    :aria-label="(item.active === false ? 'Activar ' : 'Inactivar ') + item.name"
                    :title="item.active === false ? 'Activar' : 'Inactivar'" @click.stop="toggleAvailability($event, item)">
                    <IconoAplicacion name="power" />
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else>Esta sección aún no tiene productos.</p>
      <PaginacionSistema v-if="recipePages > 1" v-model="recipePage" :pages="recipePages" label="Paginación de recetas" />
    </section>
    <dialog ref="recipeDialog" class="cart-confirm-dialog recipe-detail" aria-labelledby="recipe-detail-title" aria-describedby="recipe-detail-description">
      <template v-if="selectedRecipe">
        <header class="recipe-detail-heading">
          <span class="recipe-detail-emblem" aria-hidden="true"><IconoAplicacion name="chef" /></span>
          <div class="recipe-detail-title">
            <h2 id="recipe-detail-title">{{ selectedRecipe.item.name }}</h2>
            <p id="recipe-detail-description">Ingredientes y costos de la receta.</p>
          </div>
          <button type="button" class="icon-button" aria-label="Cerrar receta" autofocus @click="recipeDialog.close()">
            <IconoAplicacion name="close" />
          </button>
        </header>
        <div v-if="recipeIngredients.length" class="recipe-detail-table account-table-scroll" role="region" aria-label="Costos por ingrediente" tabindex="0">
          <table class="account-table">
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col" class="recipe-ingredient-name">Ingrediente</th>
                <th scope="col">Cantidad por porción</th>
                <th scope="col">Costo unitario</th>
                <th scope="col">Subtotal</th>
              </tr>
            </thead>
            <tbody v-preserve-table-scroll="ingredientPage">
              <tr v-for="(ingredient, index) in ingredientRows" :key="ingredient.supplyId">
                <td>{{ (ingredientPage - 1) * ingredientPageSize + index + 1 }}</td>
                <th scope="row" class="recipe-ingredient-name">{{ ingredient.name }}</th>
                <td>{{ ingredient.portions }}</td>
                <td>{{ formatCost(ingredient.unitCost) }}</td>
                <td><strong>{{ formatCost(ingredient.subtotal) }}</strong></td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else>Este platillo aún no tiene ingredientes registrados.</p>
        <PaginacionSistema v-if="ingredientPages > 1" v-model="ingredientPage" :pages="ingredientPages" label="Paginación de ingredientes" />
        <p v-if="selectedRecipe.item.recipe" class="recipe-detail-note">
          <IconoAplicacion name="info" aria-hidden="true" />
          <span>{{ selectedRecipe.item.recipe }}</span>
        </p>
        <div class="recipe-detail-total">
          <strong>Costo total por porción</strong>
          <strong>{{ recipeDetailCost === null ? 'Sin costo calculado' : money(recipeDetailCost) }}</strong>
        </div>
        <footer>
          <button type="button" class="secondary-button recipe-detail-edit" @click="editSelectedRecipe">
            <IconoAplicacion name="edit" aria-hidden="true" />
            Editar receta
          </button>
        </footer>
      </template>
    </dialog>
    <!-- Usa el componente GestionMenuPreview para el funcionamiento de configuracion menú vista previa. -->
    <GestionMenuPreview ref="editor" v-model="menu" :supplies="supplies" :pending="pending" :catalog-error="catalogError" @saved="openRecipeDetail" />
  </main>
</template>

<style scoped src="../../assets/css/order-account-table.css"></style>

<style scoped>
/* Composición del catálogo y de los detalles de recetas. */
/* Ajusta la posición y la distribución, el tamaño y el espacio de «menú». */
.menu-configuration {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 20px;
  width: 100%;
  container-type: inline-size;
}
.configuration-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}
.configuration-heading > div:first-child {
  flex: 1 1 24rem;
  min-width: 0;
}
.menu-configuration .configuration-create {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: clamp(112px, 26cqi, 132px);
  margin-inline-start: auto;
  margin-inline-end: 76px;
  min-block-size: 44px;
  padding: 8px 6px;
  gap: 6px;
  font-size: 13.65px;
  line-height: 1.25;
  white-space: nowrap;
}
@container (max-width: 600px) {
  .menu-configuration .configuration-create {
    margin-inline-end: 0;
  }
}
.configuration-heading h1 {
  margin: 0;
  font-size: clamp(24px, 3vw, 32px);
}
.configuration-heading p {
  margin: 8px 0 0;
  line-height: 1.5;
}
/* Ajusta los colores y bordes, el tamaño y el espacio de «inventario · lista · panel». */
.inventory-list-panel {
  min-width: 0;
  background: var(--inventory-detail-surface, #fff);
  border-color: var(--inventory-detail-outline, #d9e3f1);
  color: var(--text-primary, inherit);
}
.menu-configuration .inventory-list-title {
  margin: 0 0 21px;
  font-size: clamp(22px, 4.8cqi, 28px);
  line-height: 1.2;
}

.configuration-table:focus-visible {
  outline: 1px dashed currentColor;
  outline-offset: 2px;
}
/* Ajusta el tamaño y el espacio de «inventario · lista · mesa». */
.configuration-table .account-table {
  min-width: 960px;
}
.configuration-table .account-table :is(th, td) {
  padding: 9px clamp(6px, .7cqi, 12px);
}
.configuration-table .account-table thead th {
  font-size: clamp(12.65px, 1.265cqi, 16.1px);
  white-space: nowrap;
}
.configuration-table .account-table tbody :is(th, td) {
  font-size: clamp(12px, 1.2cqi, 16px);
}
.configuration-table .account-table .menu-centered {
  text-align: center;
}
/* Ajusta el tamaño y el espacio de «mesa». */
.configuration-table .inventory-sort-button {
  min-width: 0;
  font: inherit;
  white-space: nowrap;
}
.configuration-table .inventory-sort-button > span {
  color: inherit;
}
.configuration-table .menu-centered .inventory-sort-button {
  justify-content: center;
  text-align: center;
}
.configuration-table .account-table td.menu-centered {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.menu-configuration .account-table-scroll,
.recipe-detail .account-table-scroll {
  --account-surface: var(--inventory-detail-surface, transparent);
}
/* Ajusta el tamaño y el espacio de «inventario · lista · mesa». */
.configuration-table .account-table td.column-code {
  white-space: nowrap;
}
.row-number {
  width: 4%;
}
/* Ajusta el tamaño y el espacio de «menú · código». */
.menu-code {
  width: 10%;
}
.menu-amount {
  width: 10%;
}
/* Ajusta el tamaño y el espacio de «menú». */
.menu-capacity {
  width: max(116px, 12%);
}
.menu-status {
  width: 8%;
}
.menu-actions {
  width: 160px;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «receta · lista». */
/* Ajusta la posición y la distribución, el tamaño y el espacio de «menú · fila». */
.menu-row-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
}
/* Reduce el fondo visible del botón un 20 % y conserva el área táctil. */
.menu-configuration .menu-row-actions .icon-button {
  position: relative;
  isolation: isolate;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
}
.menu-row-actions .icon-button::before {
  content: '';
  position: absolute;
  inset: 4.4px;
  z-index: -1;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--menu-action-surface, #fff);
}
:global(html[data-theme="dark"] .menu-configuration) {
  --menu-action-surface: #192333;
}
.menu-configuration .menu-row-actions .icon-button:focus-visible {
  outline: 0;
  box-shadow: none;
}
.menu-row-actions .icon-button:focus-visible::before {
  outline: 2px solid currentColor;
  outline-offset: 1px;
}
.menu-row-actions .icon-button svg {
  width: 14.4px;
  height: 14.4px;
}
/* Ajusta el aspecto de «menú · fila». */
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
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (prefers-reduced-motion: reduce) {
  /* Ajusta el aspecto de «menú · fila». */
  .menu-row-actions .menu-power svg {
    transition: none;
  }
}
</style>

<style scoped>

/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(max-width:780px),(pointer:coarse){
 /* Ajusta la posición y la distribución, el tamaño y el espacio de «menú». */
 .configuration-heading h1 {
    font-size: clamp(22px, 4vw, 30px);
    line-height: 1.2;
  }
 .configuration-heading p {
    font-size: 14px;
    line-height: 1.45;
  }
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(min-width:600px) and (min-height:500px) and (pointer:coarse){
 /* Ajusta el tamaño y el espacio de «menú». */
 .menu-configuration {
    gap: 14px;
    align-content: start;
    min-width: 0;
    min-height: 0;
  }
 .menu-configuration .configuration-heading h1 {
    font-size: 30px;
  }
 .menu-configuration .configuration-heading p {
    font-size: 16px;
  }
 .menu-configuration .configuration-create {
    font-size: 16.8px;
  }
 .menu-configuration .configuration-tabs-scroll {
    overflow: visible;
    min-width: 0;
  }
 .menu-configuration .configuration-tabs {
    display: grid;
    grid-template-columns: repeat(5,minmax(0,1fr));
    width: 100%;
    min-width: 0;
  }
 .menu-configuration .configuration-tabs button {
    min-width: 0;
    width: 100%;
    padding: 10px 6px;
    font-size: 16px;
    line-height: 1.3;
    white-space: normal;
    min-height: 44px;
  }
 .menu-configuration .configuration-tabs::after {
    width: 20%;
  }
 /* Ajusta el tamaño y el espacio de «menú». */
 .menu-configuration .inventory-list-panel {
    padding: 14px;
    min-width: 0;
  }
 .menu-configuration .inventory-list-panel>p {
    font-size: 16px;
    margin: 8px 0;
    line-height: 1.4;
  }
}
</style>


<style scoped>
/* Ajusta la posición y la distribución de «receta · vista previa». */
.recipe-row {
  cursor: pointer;
}
.recipe-name {
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
  overflow-wrap: anywhere;
}
.recipe-name:hover {
  text-decoration: underline;
}
.recipe-detail {
  --recipe-red: #c70d29;
  --recipe-blue: #174c99;
  box-sizing: border-box;
  width: min(56rem, calc(100% - 2rem));
  max-height: calc(100dvh - 2rem);
  padding: clamp(14px, 3vw, 25px);
  border-radius: 16px;
  overflow: auto;
}
:global(html[data-theme="dark"] .recipe-detail) {
  --recipe-red: #ff9ba8;
  --recipe-blue: #a8caff;
}
.recipe-detail-heading {
  display: flex;
  align-items: flex-start;
  gap: clamp(8px, 2vw, 18px);
  margin-block-end: clamp(18px, 3.5vw, 32px);
}
.recipe-detail-emblem {
  display: grid;
  place-items: center;
  flex: none;
  inline-size: clamp(36px, 7vw, 58px);
  aspect-ratio: 1;
  border-radius: 12px;
  color: var(--recipe-red);
  background: color-mix(in srgb, var(--recipe-red) 9%, transparent);
}
.recipe-detail-emblem svg {
  width: 56%;
  height: 56%;
}
.recipe-detail-title {
  flex: 1;
  min-width: 0;
  padding-inline-start: clamp(8px, 2vw, 18px);
  border-inline-start: 1px solid var(--border);
}
.recipe-detail-title h2 {
  margin: 0;
  font-size: clamp(20px, 4vw, 30px);
  line-height: 1.2;
  overflow-wrap: anywhere;
}
.recipe-detail-title p {
  margin: 4px 0 0;
  font-size: clamp(13px, 2vw, 16px);
}
.recipe-detail .icon-button {
  width: 44px;
  height: 44px;
  flex-shrink: 0;
}
.recipe-detail .account-table {
  min-width: 36rem;
}
.recipe-detail .account-table :is(th, td) {
  padding: clamp(10px, 1.5vw, 15px) clamp(8px, 1.4vw, 16px);
  text-align: center;
  font-size: clamp(13px, 1.6vw, 16px);
  font-variant-numeric: tabular-nums;
}
.recipe-detail .account-table .recipe-ingredient-name {
  width: 34%;
  text-align: start;
  overflow-wrap: anywhere;
}
.recipe-detail td {
  white-space: nowrap;
}
.recipe-detail p.recipe-detail-note {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  margin: 18px 0 0;
  padding: 8px 16px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--recipe-blue) 10%, transparent);
  color: inherit;
  font-size: 14px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.recipe-detail-note svg, .recipe-detail-edit svg {
  width: 22px;
  height: 22px;
  flex: none;
  color: var(--recipe-blue);
}
.recipe-detail-total {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  margin-block: 18px;
  padding: 10px 16px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--recipe-red) 8%, transparent);
  font-size: clamp(16px, 2.5vw, 22px);
}
.recipe-detail-total strong:last-child {
  margin-inline-start: auto;
  padding-inline-start: 16px;
  border-inline-start: 1px solid var(--border);
  color: var(--recipe-red);
  font-variant-numeric: tabular-nums;
}
.recipe-detail footer .recipe-detail-edit {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  font-weight: 700;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (max-width: 900px), (pointer: coarse) {
  /* Ajusta el tamaño y el espacio de «menú». */
  .menu-configuration .inventory-list-panel {
    padding-inline: clamp(4px, 1.5vw, 14px);
  }
}
</style>
