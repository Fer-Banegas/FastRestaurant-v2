<script setup>
import { previewCategories, formatPreviewMenuCode, formatPreviewMoney as money } from '~/data/menuPreview'
import { previewSupplies, previewSuppliesById as suppliesById, summarizePreviewRecipe } from '~/data/menuRecipePreview'

const menu = defineModel({ type: Array, required: true })
const dialog = ref(null)
const selectedId = ref('')
const draft = ref(null)
const categoryDetails = computed(() => previewCategories.find(item => item.id === draft.value?.category))
const error = ref('')
const recipeTotal = computed(() => summarizePreviewRecipe(draft.value?.ingredients).cost)
const canAddIngredient = computed(() =>
  !draft.value?.ingredients.some(row => !row.supplyId) &&
  previewSupplies.some(item => !draft.value?.ingredients.some(row => row.supplyId === item.id)))
let nextIngredientKey = 0

function addIngredient() {
  draft.value.ingredients.push({ key: nextIngredientKey++, supplyId: '', portions: 1 })
}

function availableSupplies(row) {
  return previewSupplies.filter(item => item.id === row.supplyId ||
    !draft.value.ingredients.some(other => other.supplyId === item.id))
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
    ingredients: (product?.ingredients ?? []).map(item => ({ ...item, key: nextIngredientKey++ })),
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
    ingredients: ingredients.map(({ supplyId, portions, name }) => ({
      supplyId,
      portions,
      name: suppliesById.get(supplyId)?.nombre ?? name,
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
        <p>Selecciona los insumos porcionados del catálogo de prueba e indica cuántas porciones lleva cada unidad.</p>
        <div v-for="(row, index) in draft.ingredients" :key="row.key" class="recipe-ingredient">
          <label>
            Insumo
            <select v-model="row.supplyId" @change="row.name = suppliesById.get(row.supplyId)?.nombre" required :aria-label="`Insumo ${index + 1}`">
              <option value="" disabled>Seleccionar insumo…</option>
              <option v-if="row.supplyId && !suppliesById.has(row.supplyId)" :value="row.supplyId">
                {{ row.name || 'Insumo' }} · Fuera del catálogo de prueba
              </option>
              <option v-for="item in availableSupplies(row)" :key="item.id" :value="item.id">
                {{ item.nombre }} · {{ item.codigo }}
              </option>
            </select>
          </label>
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
.recipe-add { justify-self: start; min-height: 44px; }
.recipe-ingredients button svg { width: 16px; height: 16px; }

@media (max-width: 420px) {
  .recipe-ingredient { grid-template-columns: minmax(0, 1fr) 44px; }
  .recipe-ingredient label:first-child { grid-column: 1 / -1; }
}

.menu-admin footer {
  flex-wrap: wrap;
}
</style>
