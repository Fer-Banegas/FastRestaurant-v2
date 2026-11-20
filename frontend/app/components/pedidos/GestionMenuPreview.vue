<script setup>
import { previewCategories, formatPreviewMenuCode, formatPreviewMoney as money } from '~/data/menuPreview'
import { summarizePreviewRecipe } from '~/data/menuRecipePreview'

const menu = defineModel({ type: Array, required: true })
const props=defineProps({
  supplies:{type:Array,required:true},
  pending:Boolean,
  catalogError:{type:String,default:''},
})
const dialog = ref(null)
const selectedId = ref('')
const draft = ref(null)
const categoryDetails = computed(() => previewCategories.find(item => item.id === draft.value?.category))
const error = ref('')
const suppliesById=computed(()=>new Map(props.supplies.map(supply=>[supply.id,supply])))
const recipeTotal = computed(() => summarizePreviewRecipe(draft.value?.ingredients,suppliesById.value).cost)
const canAddIngredient = computed(() =>
  !draft.value?.ingredients.some(row => !row.supplyId) &&
  props.supplies.some(item => !draft.value?.ingredients.some(row => row.supplyId === item.id)))
let nextIngredientKey = 0

function addIngredient() {
  draft.value.ingredients.push({ key: nextIngredientKey++, supplyId: '', portions: 1, search: '' })
}

function availableSupplies(row) {
  const normalize=value=>value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase()
  const query=normalize(row.search.trim())
  return props.supplies.filter(item =>
    (item.id === row.supplyId || !draft.value.ingredients.some(other => other.supplyId === item.id)) &&
    normalize(`${item.nombre} ${item.codigo}`).includes(query))
}

function toggleSupplyPicker(event,row){
  const picker=event.currentTarget
  if(!picker.open){row.search='';return}
  for(const other of dialog.value.querySelectorAll('.recipe-picker[open]')){
    if(other!==picker)other.open=false
  }
  picker.querySelector('input')?.focus({preventScroll:true})
}

function closeSupplyPicker(event){
  const picker=event.currentTarget.closest('details')
  picker.open=false
  picker.querySelector('summary')?.focus({preventScroll:true})
}

function dismissSupplyPicker(event){
  const picker=event.currentTarget
  if(!picker.open)return
  event.stopPropagation()
  event.preventDefault()
  closeSupplyPicker(event)
}

function chooseSupply(event,row,supply){
  row.supplyId=supply.id
  row.name=supply.nombre
  closeSupplyPicker(event)
}

function edit(id, category) {
  selectedId.value = id
  const index = menu.value.findIndex(item => item.id === id)
  const product = menu.value[index]
  draft.value = {
    code: product?.code ?? formatPreviewMenuCode(index < 0 ? menu.value.length : index),
    name: product?.name ?? '',
    category: product?.category ?? category,
    description: product?.description ?? '',
    price: product ? (product.price / 100).toFixed(2) : '',
    ingredients: (product?.ingredients ?? []).map(item => ({ ...item, key: nextIngredientKey++, search: '' })),
    recipe: product?.recipe ?? '',
    active: product?.active !== false,
  }
  error.value = ''
}

function open(id = '', category = 'alimentos') {
  edit(id, category)
  dialog.value.showModal()
}

function save() {
  const { code, name, category, description, price, recipe, ingredients, active } = draft.value
  const cents = Math.round(Number(price) * 100)
  if (!name.trim() || price === '' || !Number.isSafeInteger(cents) || cents < 0) {
    error.value = 'Ingresa un nombre y un precio válido.'
    return
  }

  if (ingredients.some(row => !row.supplyId || !Number.isSafeInteger(row.portions) || row.portions < 1)) {
    error.value = 'Selecciona un insumo y escribe un número entero de porciones mayor que cero en cada fila.'
    return
  }
  if (new Set(ingredients.map(row => row.supplyId)).size !== ingredients.length) {
    error.value = 'Usa una sola fila por insumo.'
    return
  }

  const existing = menu.value.find(item => item.id === selectedId.value)
  const id = existing?.id ?? `platillo-${Date.now()}`
  const product = {
    ...existing,
    id,
    code,
    name: name.trim(),
    category,
    description: description.trim(),
    price: cents,
    recipe: recipe.trim(),
    ingredients: ingredients.map(({ supplyId, portions, name, inventory }) => ({
      supplyId,
      portions,
      name: suppliesById.value.get(supplyId)?.nombre ?? name,
      inventory: suppliesById.value.has(supplyId) || Boolean(inventory),
    })),
    active,
    icon: categoryDetails.value?.icon,
    options: existing?.options ?? [],
  }
  menu.value = existing
    ? menu.value.map(item => item.id === id ? product : item)
    : [...menu.value, product]
  dialog.value.close()
}

defineExpose({ open })
</script>

<template>
  <dialog ref="dialog" class="cart-confirm-dialog menu-admin" aria-labelledby="menu-admin-title">
    <header>
      <div class="menu-admin-heading">
        <h2 id="menu-admin-title">{{ categoryDetails?.singular === 'bebida' ? 'Datos de la bebida' : `Datos del ${categoryDetails?.singular ?? 'platillo'}` }}</h2>
        <button type="button" class="dialog-close" aria-label="Cerrar formulario" @click="dialog.close()">
          <IconoAplicacion name="close" />
        </button>
      </div>
      <h3>{{ selectedId ? `Editar ${categoryDetails?.singular ?? 'platillo'}` : categoryDetails?.createLabel }}</h3>
      <p>Vista previa. Los cambios se conservan durante esta sesión de la aplicación.</p>
    </header>

    <form v-if="draft" @submit.prevent="save">
      <div class="menu-admin-fields">
        <label>Código <input :value="draft.code" readonly></label>
        <label>Nombre <input v-model="draft.name" required maxlength="100"></label>
        <label>
          Categoría
          <input :value="categoryDetails?.name" readonly>
        </label>
        <label>Precio (L) <input v-model="draft.price" required type="number" min="0" step="0.01" inputmode="decimal"></label>
        <label class="menu-admin-active"><input v-model="draft.active" type="checkbox"> Disponible en el menú</label>
      </div>

      <label>Descripción <textarea v-model="draft.description" rows="2" maxlength="300"></textarea></label>
      <fieldset class="recipe-ingredients">
        <legend>Receta por {{ categoryDetails?.singular ?? 'platillo' }}</legend>
        <p>Selecciona los insumos porcionados del inventario e indica cuántas porciones lleva cada unidad.</p>
        <p v-if="pending && !supplies.length" role="status">Consultando inventario…</p>
        <p v-else-if="catalogError" role="alert">{{ catalogError }}</p>
        <p v-else-if="!supplies.length">No hay insumos porcionados disponibles en el catálogo.</p>
        <div v-for="(row, index) in draft.ingredients" :key="row.key" class="recipe-ingredient">
          <div class="recipe-picker-field">
            <span>Insumo</span>
            <details class="recipe-picker" @toggle="toggleSupplyPicker($event,row)" @keydown.esc="dismissSupplyPicker">
              <summary :aria-label="`Seleccionar insumo ${index + 1}: ${suppliesById.get(row.supplyId)?.nombre || row.name || 'sin seleccionar'}`">
                <span>{{ suppliesById.get(row.supplyId)?.nombre || row.name || 'Seleccionar insumo…' }}</span>
                <span aria-hidden="true">⌄</span>
              </summary>
              <div class="recipe-picker-options">
                <input v-model="row.search" type="search" aria-label="Buscar insumo por nombre o código" placeholder="Buscar nombre o código…" @keydown.enter.prevent>
                <div class="recipe-picker-results">
                  <button v-for="item in availableSupplies(row)" :key="item.id" type="button"
                    :class="{ 'is-selected': row.supplyId===item.id }" @click="chooseSupply($event,row,item)">
                    <strong>{{ item.nombre }}</strong><small>{{ item.codigo }} · {{ item.stock }} porciones disponibles</small>
                  </button>
                  <p v-if="!availableSupplies(row).length" role="status">No hay insumos que coincidan.</p>
                </div>
              </div>
            </details>
            <small v-if="row.supplyId && !suppliesById.has(row.supplyId)">Sin vínculo disponible con el inventario.</small>
          </div>
          <label>
            Porciones
            <input v-model.number="row.portions" type="number" min="1" step="1" inputmode="numeric" required :aria-label="`Porciones del insumo ${index + 1}`">
          </label>
          <button type="button" class="secondary-button recipe-remove" :aria-label="`Quitar insumo ${index + 1}`" @click="draft.ingredients.splice(index, 1)">
            <IconoAplicacion name="trash" />
          </button>
        </div>

        <button type="button" class="secondary-button recipe-add" :disabled="!canAddIngredient" @click="addIngredient">
          <IconoAplicacion name="plus" /> Agregar insumo
        </button>
        <div class="recipe-total">
          <strong>Costo total de la receta</strong>
          <output>{{ recipeTotal === null ? (draft.ingredients.length ? 'Por calcular' : money(0)) : money(recipeTotal) }}</output>
        </div>
      </fieldset>
      <label>Notas de preparación <textarea v-model="draft.recipe" rows="3" maxlength="3000"></textarea></label>
      <p v-if="error" role="alert">{{ error }}</p>

      <footer>
        <button type="button" class="secondary-button" @click="dialog.close()">Cancelar</button>
        <button class="primary-button" type="submit">Guardar cambios</button>
      </footer>
    </form>
  </dialog>
</template>

<style scoped>
.menu-admin {
  width: min(640px, calc(100% - 24px));
  max-height: calc(100dvh - 24px);
  overflow: auto;
  text-align: start;
}

.menu-admin-heading {
  position: relative;
}

.menu-admin-heading h2 {
  padding-inline-end: 48px;
}

.menu-admin-heading .dialog-close {
  top: -8px;
  right: -8px;
  width: 44px;
  height: 44px;
}

.menu-admin form,
.menu-admin label {
  display: grid;
  gap: 6px;
  min-width: 0;
}

.menu-admin form {
  gap: 14px;
}

.menu-admin-fields {
  display: grid;
  gap: 12px;
}

.menu-admin label > :is(input, select, textarea):not([type='checkbox']) {
  width: 100%;
  min-height: 44px;
  padding: 8px 10px;
}

.menu-admin .menu-admin-active {
  display: flex;
  align-items: center;
  gap: 8px;
}

.recipe-ingredients {
  display: grid;
  gap: 10px;
  min-width: 0;
  margin: 0;
  padding: 12px;
  border: 1px solid color-mix(in srgb, currentColor 22%, transparent);
  border-radius: 8px;
}

.recipe-ingredients legend { padding-inline: 6px; font-weight: 600; }
.recipe-ingredients p { margin: 0; }
.recipe-total {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
  padding-top: 10px;
  border-top: 1px solid color-mix(in srgb, currentColor 22%, transparent);
}
.recipe-total output { font-weight: 700; }
.recipe-ingredient {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 90px 44px;
  gap: 8px;
  align-items: end;
}

.recipe-remove { min-width: 44px; min-height: 44px; padding: 0; }
.recipe-picker-field { display: grid; gap: 6px; min-width: 0; }
.recipe-picker-field small { color: var(--recipe-picker-muted, #546680); }
.recipe-picker {
  --recipe-picker-surface: #fff;
  --recipe-picker-border: #d8e1ee;
  --recipe-picker-muted: #546680;
  min-width: 0;
}
:global(html[data-theme=dark]) .recipe-picker {
  --recipe-picker-surface: #252b39;
  --recipe-picker-border: #ffffff38;
  --recipe-picker-muted: #c0cbde;
}
.recipe-picker summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 44px;
  padding: 8px 12px;
  border: 1px solid var(--recipe-picker-border);
  border-radius: 8px;
  background: var(--recipe-picker-surface);
  list-style: none;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.recipe-picker summary::-webkit-details-marker { display: none; }
.recipe-picker[open] summary { border-color: #ed142c; }
.recipe-picker-options {
  display: grid;
  gap: 6px;
  margin-top: 5px;
  padding: 6px;
  border: 1px solid var(--recipe-picker-border);
  border-radius: 9px;
  background: var(--recipe-picker-surface);
  box-shadow: 0 5px 16px #0002;
}
.recipe-picker-options input { width: 100%; min-width: 0; min-height: 44px; }
.recipe-picker-results { max-height: 220px; overflow-y: auto; overscroll-behavior: contain; }
.recipe-picker-results button {
  display: grid;
  gap: 3px;
  width: 100%;
  min-height: 44px;
  padding: 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
  overflow-wrap: anywhere;
  cursor: pointer;
}
.recipe-picker-results button:is(:hover, :focus-visible, .is-selected) { background: #ed142c14; }
.recipe-picker-results small { color: var(--recipe-picker-muted); }
.recipe-add { justify-self: start; min-height: 44px; }
.recipe-ingredients button svg { width: 16px; height: 16px; }

@media (max-width: 420px) {
  .recipe-ingredient { grid-template-columns: minmax(0, 1fr) 44px; }
  .recipe-picker-field { grid-column: 1 / -1; }
}

.menu-admin footer {
  flex-wrap: wrap;
}
</style>
