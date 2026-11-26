<script setup>
import { previewCategories, formatPreviewMenuCode, formatPreviewMoney as money } from '~/data/menuPreview'
import FotoAdjuntaPlatillo from './FotoAdjuntaPlatillo.vue'
import { calculateRecipeCost } from '~/data/menuRecipePreview'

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
const formText=computed(()=>({
 entradas:{title:'Datos de la entrada',name:'Nombre de la entrada',create:'Nueva entrada'},
 alimentos:{title:'Datos del platillo',name:'Nombre del platillo',create:'Nuevo platillo'},
 bebidas:{title:'Datos de la bebida',name:'Nombre de la bebida',create:'Nueva bebida'},
 postres:{title:'Datos del postre',name:'Nombre del postre',create:'Nuevo postre'},
 extras:{title:'Datos del extra',name:'Nombre del extra',create:'Nuevo extra'},
}[draft.value?.category]||{title:'Datos del platillo',name:'Nombre del platillo',create:'Nuevo platillo'}))
const error = ref('')
const saving=ref(false)
const photoBusy=ref(false)
const {persistProduct}=useMenuCatalog()
let newProductId=''
const suppliesById=computed(()=>new Map(props.supplies.map(supply=>[supply.id,supply])))
const recipeCalculation=computed(()=>calculateRecipeCost(draft.value?.ingredients,suppliesById.value))
const marginFormat = new Intl.NumberFormat('es-HN', {
  style: 'percent',
  maximumFractionDigits: 2,
})
const grossProfit = computed(() => {
  const price = Math.round(Number(draft.value?.price) * 100)
  const { cost, complete } = recipeCalculation.value
  if (draft.value?.price === '' || !Number.isSafeInteger(price) || price < 0 || !complete || !draft.value?.ingredients.length) return null
  const amount = price - cost
  return {
    amount: money(amount),
    margin: price > 0 ? marginFormat.format(amount / price) : '—',
  }
})
const ingredientCost=row=>calculateRecipeCost([row],suppliesById.value).cost
const canAddIngredient = computed(() =>
  !draft.value?.ingredients.some(row => !row.supplyId) &&
  props.supplies.some(item => !draft.value?.ingredients.some(row => row.supplyId === item.id)))
function removeIngredient(key){const index=draft.value.ingredients.findIndex(row=>row.key===key);if(index>=0)draft.value.ingredients.splice(index,1)}
let nextIngredientKey = 0

async function addIngredient() {
  if(!canAddIngredient.value)return
  const row={ key: nextIngredientKey++, supplyId: '', portions: 1, search: '' }
  draft.value.ingredients.push(row)
  await nextTick()
  if(!dialog.value?.open||!draft.value?.ingredients.includes(row))return
  const picker=dialog.value.querySelector(`[data-ingredient-key="${row.key}"]`)
  if(!picker)return
  picker.open=true
  picker.querySelector('input')?.focus({preventScroll:true})
  picker.scrollIntoView({block:'nearest',inline:'nearest'})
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
    photo:product?.photo?{...product.photo}:null,
    price: product ? (product.price / 100).toFixed(2) : '',
    ingredients: (product?.ingredients ?? []).map(item => ({ ...item, key: nextIngredientKey++, search: '' })),
    recipe: product?.recipe ?? '',
    active: product?.active !== false,
  }
  error.value = ''
}

function open(id = '', category = 'alimentos') {
  newProductId=crypto.randomUUID()
  edit(id, category)
  dialog.value.showModal()
}

async function save() {
  if(saving.value||photoBusy.value)return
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
  if (ingredients.some(row => !suppliesById.value.has(row.supplyId) && !menu.value.find(item=>item.id===selectedId.value)?.ingredients.some(item=>item.supplyId===row.supplyId))) {
    error.value = 'Selecciona insumos con porciones disponibles en una ubicación porcionada o mixta.'
    return
  }
  if (new Set(ingredients.map(row => row.supplyId)).size !== ingredients.length) {
    error.value = 'Usa una sola fila por insumo.'
    return
  }

  const existing = menu.value.find(item => item.id === selectedId.value)
  const id = existing?.id ?? newProductId
  const product = {
    ...existing,
    id,
    version:existing?.version??null,
    code,
    name: name.trim(),
    category,
    description: description.trim(),
    photo:draft.value.photo,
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
  saving.value=true;error.value=''
  try{await persistProduct(product);dialog.value.close()}
  catch(e){error.value=e.data?.message||e.message||'No se pudo guardar. Conserva el formulario y reintenta.'}
  finally{saving.value=false}
}

defineExpose({ open })
</script>

<template>
  <dialog ref="dialog" class="cart-confirm-dialog menu-admin" aria-labelledby="menu-admin-title">
    <header>
      <div class="menu-admin-heading">
        <h2 id="menu-admin-title">{{ formText.title }}</h2>
        <button type="button" class="dialog-close" aria-label="Cerrar formulario" @click="!saving && dialog.close()" :disabled="saving">
          <IconoAplicacion name="close" />
        </button>
      </div>
      <h3>{{ selectedId ? `Editar ${draft?.name || categoryDetails?.singular || 'platillo'}` : formText.create }}</h3>
    </header>

    <form v-if="draft" @submit.prevent="save">
      <div class="menu-admin-fields">
        <label>{{ formText.name }} <input v-model="draft.name" required maxlength="100"></label>
        <label>
          Categoría
          <select v-model="draft.category" required :disabled="saving">
            <option v-for="category in previewCategories" :key="category.id" :value="category.id">{{ category.name }}</option>
          </select>
        </label>
        <label>Precio (L) <input v-model="draft.price" required type="number" min="0" step="0.01" inputmode="decimal"></label>
        <label class="menu-admin-active"><input v-model="draft.active" type="checkbox"> Disponible en el menú</label>
      </div>

      <label class="menu-admin-description">Descripción <textarea v-model="draft.description" rows="2" maxlength="300"></textarea></label>
      <fieldset class="recipe-ingredients">
        <legend>Receta por {{ categoryDetails?.singular ?? 'platillo' }}</legend>
        <p>Selecciona los insumos porcionados del inventario e indica cuántas porciones lleva cada unidad.</p>
        <p v-if="pending && !supplies.length" role="status">Consultando inventario…</p>
        <p v-else-if="catalogError" role="alert">{{ catalogError }}</p>
        <p v-else-if="!supplies.length">No hay insumos porcionados disponibles en el catálogo.</p>
        <div v-for="(row, index) in draft.ingredients" :key="row.key" class="recipe-ingredient">
          <div class="recipe-picker-field">
            <span>Insumo</span>
            <details class="recipe-picker" :data-ingredient-key="row.key" @toggle="toggleSupplyPicker($event,row)" @keydown.esc="dismissSupplyPicker">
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
          </div>
          <label class="recipe-portions-field">
            <span>Porciones</span>
            <input v-model.number="row.portions" type="number" min="1" step="1" inputmode="numeric" required :aria-label="`Porciones del insumo ${index + 1}`">
          </label>
          <button type="button" class="secondary-button recipe-remove" :aria-label="`Quitar insumo ${index + 1}`" @click="removeIngredient(row.key)">
            <IconoAplicacion name="trash" />
          </button>
          <div v-if="row.supplyId" class="recipe-ingredient-notes">
            <small v-if="row.supplyId && !suppliesById.has(row.supplyId)">Sin porciones disponibles en ubicaciones porcionadas o mixtas.</small>
            <small v-if="row.supplyId" class="recipe-line-cost">
              <template v-if="ingredientCost(row)!==null">{{ money(suppliesById.get(row.supplyId).cost) }} por porción · Subtotal: <strong>{{ money(ingredientCost(row)) }}</strong></template>
              <template v-else-if="!Number.isSafeInteger(row.portions)||row.portions<1">Indica las porciones para calcular.</template>
              <template v-else>Sin costo disponible en inventario.</template>
            </small>
          </div>
        </div>

        <button type="button" class="secondary-button recipe-add" :disabled="!canAddIngredient" @click="addIngredient">
          <IconoAplicacion name="plus" /> Agregar insumo
        </button>
        <div class="recipe-total">
          <strong>Costo total de la receta</strong>
          <output aria-live="polite">{{ !draft.ingredients.length?money(0):recipeCalculation.complete?money(recipeCalculation.cost):recipeCalculation.pricedRows?money(recipeCalculation.knownCost)+' (parcial)':'—' }}</output>
        </div>
        <div class="recipe-total recipe-margin">
          <strong>Margen bruto</strong>
          <output aria-label="Margen bruto" aria-live="polite">{{ grossProfit?.margin ?? '—' }}</output>
        </div>
        <div class="recipe-total recipe-margin">
          <strong>Ganancia bruta</strong>
          <output aria-label="Ganancia bruta" aria-live="polite">{{ grossProfit?.amount ?? '—' }}</output>
        </div>
        <p v-if="recipeCalculation.missingCosts.length" class="recipe-cost-note" role="status">Falta costo de inventario para: {{ recipeCalculation.missingCosts.map(item=>item.name).join(', ') }}. El total se completará cuando estos insumos tengan costo registrado.</p>
        <p v-else-if="recipeCalculation.incompleteRows" class="recipe-cost-note" role="status">Selecciona el insumo e indica sus porciones para completar el cálculo.</p>
      </fieldset>
      <FotoAdjuntaPlatillo :key="newProductId" v-model="draft.photo" :disabled="saving" @busy="photoBusy=$event" />
      <label class="menu-admin-notes">Notas de preparación <textarea v-model="draft.recipe" rows="3" maxlength="3000"></textarea></label>
      <p v-if="error" role="alert">{{ error }}</p>

      <footer>
        <button type="button" class="secondary-button" @click="!saving && dialog.close()" :disabled="saving">Cancelar</button>
        <button class="primary-button" type="submit" :disabled="saving||photoBusy">{{ saving ? 'Guardando…' : 'Guardar cambios' }}</button>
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
  font: inherit;
  line-height: 1.4;
  width: 100%;
  min-height: 44px;
  padding: 8px 10px;
}

.menu-admin .menu-admin-fields label > :is(input, select):not([type='checkbox']) {
  box-sizing: border-box;
  height: 44px;
  min-height: 44px;
}
.menu-admin label > select {
  font: inherit;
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
.recipe-total.recipe-margin { padding-top: 0; border-top: 0; }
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
.recipe-ingredients .recipe-add:not(:disabled) {
  background:#2864b8;
  border-color:#2864b8;
  color:#fff;
  font-weight:600;
  cursor:pointer;
}
.recipe-ingredients .recipe-add:not(:disabled):hover {
  background:#20549e;
  border-color:#20549e;
}
.recipe-ingredients .recipe-add:focus-visible {
  outline:2px solid #7dabef;
  outline-offset:3px;
}

.recipe-ingredients button svg { width: 16px; height: 16px; }

@media (max-width: 420px) {
  .recipe-ingredient { grid-template-columns: minmax(0, 1fr) 44px; }
  .recipe-picker-field { grid-column: 1 / -1; }
}

.menu-admin footer {
  flex-wrap: wrap;
}
</style>

<style scoped>
@media(min-width:600px) and (min-height:500px) and (pointer:coarse){
 .menu-admin{box-sizing:border-box;width:min(640px,calc(100vw - 32px));max-height:calc(100dvh - 24px);padding:18px 20px;border-radius:14px;--menu-field-bg:#fff;--menu-field-border:#bfc9da;--menu-field-ink:#24344b;--menu-field-muted:#6b7890}
 .menu-admin>header{margin:0 0 14px}
 .menu-admin-heading h2{font-size:22px;line-height:1.2;margin:0;padding-inline-end:44px}
 .menu-admin header h3{font-size:17px;line-height:1.3;margin:5px 0}
 .menu-admin header p{font-size:14px;line-height:1.4;margin:0}
 .menu-admin form{grid-template-columns:minmax(0,1fr);gap:14px;align-items:start}
 .menu-admin-fields{grid-column:auto;grid-row:auto;grid-template-columns:minmax(0,1fr);gap:12px}
 .menu-admin .menu-admin-active{grid-column:1/-1;font-size:15px;min-height:28px}
 .menu-admin .menu-admin-description{grid-column:auto;grid-row:auto}
 .menu-admin .menu-admin-notes{grid-column:auto;grid-row:auto}
 .menu-admin .recipe-ingredients{grid-column:auto;grid-row:auto;gap:10px;padding:12px;font-size:15px}
 .menu-admin .recipe-ingredients>p{font-size:14px;line-height:1.4}
 .menu-admin label,.menu-admin .recipe-picker-field>span{font-size:15px;line-height:1.3}
 .menu-admin label> :is(input,select,textarea):not([type=checkbox]),.menu-admin .recipe-picker-options>input{box-sizing:border-box;background:var(--menu-field-bg);border:1px solid var(--menu-field-border);color:var(--menu-field-ink);border-radius:8px;font:inherit;font-size:16px;min-height:44px;padding:8px 10px}
 .menu-admin label>input[readonly]{background:color-mix(in srgb,var(--menu-field-bg) 87%,#87909f);color:var(--menu-field-muted)}
 .menu-admin label>textarea{height:64px;min-height:64px;resize:vertical}
 .menu-admin label> :is(input,textarea):focus-visible{outline:2px solid #2864b8;outline-offset:1px}
 .menu-admin .recipe-add{font-size:16px;min-height:44px;padding:9px 12px;line-height:1.3}
 .menu-admin .recipe-ingredient{grid-template-columns:minmax(0,1fr) 64px 44px;gap:7px}
 .menu-admin .recipe-picker summary{padding:8px;font-size:15px;line-height:1.3;min-height:44px}
 .menu-admin .recipe-total{font-size:15px;padding-top:8px;gap:6px}
 .menu-admin form>p[role=alert],.menu-admin footer{grid-column:1/-1;margin:0}
 .menu-admin footer{gap:10px}
 .menu-admin footer button{font-size:16px;min-height:44px;margin:0}
}
</style>
<style>
 html[data-theme="dark"] .menu-admin{--menu-field-bg:#252b39;--menu-field-border:#4b5870;--menu-field-ink:#edf1f9;--menu-field-muted:#b1bfd4;--recipe-picker-surface:#252b39;--recipe-picker-border:#4b5870;--recipe-picker-muted:#b1bfd4}
 html[data-theme="dark"] .menu-admin .recipe-picker{--recipe-picker-surface:#252b39;--recipe-picker-border:#4b5870;--recipe-picker-muted:#b1bfd4}
 html[data-theme="dark"] .menu-admin :is(input,textarea)::placeholder{color:#aebbd0;opacity:1}
</style>

<style scoped>
.menu-admin{--menu-field-bg:#fff;--menu-field-border:#bfc9da;--menu-field-ink:#24344b;--menu-field-muted:#6b7890}
.menu-admin label> :is(input,select,textarea):not([type=checkbox]),
.menu-admin .recipe-picker-options>input{
 box-sizing:border-box;
 background:var(--menu-field-bg);
 border:1px solid var(--menu-field-border);
 color:var(--menu-field-ink);
 border-radius:8px;
}
.menu-admin label>input[readonly]{background:color-mix(in srgb,var(--menu-field-bg) 87%,#87909f);color:var(--menu-field-muted)}
.menu-admin label> :is(input,textarea):focus-visible{outline:2px solid #2864b8;outline-offset:1px}
</style>

<style scoped>
.recipe-line-cost{display:block;font-size:13px;line-height:1.4;font-weight:400}
.recipe-ingredients .recipe-cost-note{font-size:13px;line-height:1.45;color:var(--menu-field-muted,#6b7890);overflow-wrap:anywhere}
</style>

<style scoped>
.recipe-ingredient-notes{grid-column:1/-1;min-width:0}
.recipe-ingredient-notes small{color:var(--menu-field-muted,#6b7890)}
.recipe-picker summary>span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.recipe-picker summary>span:last-child{flex:none}
@media(max-width:420px){
 .recipe-ingredient{grid-template-columns:minmax(0,1fr) 76px 44px;gap:8px}
 .recipe-ingredient .recipe-picker-field{grid-column:auto}
 .recipe-ingredient>label{white-space:nowrap}
}
</style>

<style scoped>
/* Etiquetas, controles y avisos tienen filas independientes en todos los tamaños. */
.menu-admin .recipe-ingredient{grid-template-rows:auto auto auto;align-items:start}
.menu-admin .recipe-picker-field,.menu-admin .recipe-portions-field{display:contents}
.menu-admin .recipe-picker-field>span{grid-column:1;grid-row:1;align-self:end}
.menu-admin .recipe-portions-field>span{grid-column:2;grid-row:1;align-self:end;white-space:nowrap}
.menu-admin .recipe-picker{grid-column:1;grid-row:2}
.menu-admin .recipe-picker summary,.menu-admin .recipe-portions-field>input,.menu-admin .recipe-remove{box-sizing:border-box;height:44px;min-height:44px;margin:0}
.menu-admin .recipe-picker summary>span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.menu-admin .recipe-portions-field>input{grid-column:2;grid-row:2;width:100%;min-width:0}
.menu-admin .recipe-remove{grid-column:3;grid-row:2;align-self:start}
.menu-admin .recipe-ingredient-notes{grid-column:1/-1;grid-row:3}
@media(max-width:420px){.menu-admin .recipe-ingredient{grid-template-columns:minmax(0,1fr) 76px 44px}}
@media(min-width:600px) and (min-height:500px) and (pointer:coarse){.menu-admin .recipe-ingredient{grid-template-columns:minmax(0,1fr) 76px 44px}}
</style>

<style scoped>
.menu-admin .menu-admin-heading h2{font-size:clamp(26px,3vw,32px);line-height:1.2;margin:0;font-weight:700;overflow-wrap:anywhere}
.menu-admin>header>h3{font-size:clamp(20px,2.4vw,24px);line-height:1.25;margin:10px 0 0;font-weight:600;overflow-wrap:anywhere}
.menu-admin>header{margin-bottom:18px}
</style>
