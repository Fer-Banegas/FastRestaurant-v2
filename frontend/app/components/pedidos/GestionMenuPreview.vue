<script setup>
import { previewCategories, formatPreviewMoney as money } from '~/data/menuPreview'

const menu = defineModel({ type: Array, required: true })
const dialog = ref(null)
const selectedId = ref('')
const draft = ref(null)
const error = ref('')
const { hasPermission } = usePermissions()
const { data: catalog, pending, error: catalogError, refresh } = useInventoryRead('/api/inventario/insumos')
const canReadSupplies = computed(() => hasPermission('inventario.ver'))
const portionedSupplies = computed(() => (catalog.value?.products ?? [])
  .filter(item => item.unidad_base === 'PORCION')
  .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')))
const suppliesById = computed(() => new Map(portionedSupplies.value.map(item => [item.id, item])))
const canAddIngredient = computed(() => canReadSupplies.value &&
  !draft.value?.ingredients.some(row => !row.supplyId) &&
  portionedSupplies.value.some(item => !draft.value?.ingredients.some(row => row.supplyId === item.id)))
let nextIngredientKey = 0

function addIngredient() {
  draft.value.ingredients.push({ key: nextIngredientKey++, supplyId: '', portions: 1 })
}

function availableSupplies(row) {
  return portionedSupplies.value.filter(item => item.id === row.supplyId ||
    !draft.value.ingredients.some(other => other.supplyId === item.id))
}

function edit(id) {
  selectedId.value = id
  const product = menu.value.find(item => item.id === id)
  draft.value = {
    name: product?.name ?? '',
    category: product?.category ?? 'alimentos',
    description: product?.description ?? '',
    price: product ? (product.price / 100).toFixed(2) : '',
    ingredients: (product?.ingredients ?? []).map(item => ({ ...item, key: nextIngredientKey++ })),
    recipe: product?.recipe ?? '',
    active: product?.active !== false,
  }
  error.value = ''
}

function open() {
  edit(menu.value[0]?.id ?? '')
  dialog.value.showModal()
  if (canReadSupplies.value) refresh()
}

function save() {
  const { name, category, description, price, recipe, ingredients, active } = draft.value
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
    name: name.trim(),
    category,
    description: description.trim(),
    price: cents,
    recipe: recipe.trim(),
    ingredients: ingredients.map(({ supplyId, portions, name }) => ({
      supplyId,
      portions,
      name: suppliesById.value.get(supplyId)?.nombre ?? name,
    })),
    active,
    icon: previewCategories.find(item => item.id === category)?.icon,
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
      <h2 id="menu-admin-title">Configuración del menú</h2>
      <p>Vista previa. Los cambios se conservan durante esta sesión de la aplicación.</p>
    </header>

    <form v-if="draft" @submit.prevent="save">
      <label>
        Platillo
        <select :value="selectedId" @change="edit($event.target.value)">
          <option value="">Nuevo platillo</option>
          <option v-for="item in menu" :key="item.id" :value="item.id">
            {{ item.name }} · {{ money(item.price) }}{{ item.active === false ? ' · Inactivo' : '' }}
          </option>
        </select>
      </label>

      <div class="menu-admin-fields">
        <label>Nombre <input v-model="draft.name" required maxlength="100"></label>
        <label>
          Categoría
          <select v-model="draft.category">
            <option v-for="item in previewCategories" :key="item.id" :value="item.id">{{ item.name }}</option>
          </select>
        </label>
        <label>Precio (L) <input v-model="draft.price" required type="number" min="0" step="0.01" inputmode="decimal"></label>
        <label class="menu-admin-active"><input v-model="draft.active" type="checkbox"> Disponible en el menú</label>
      </div>

      <label>Descripción <textarea v-model="draft.description" rows="2" maxlength="300"></textarea></label>
      <fieldset class="recipe-ingredients">
        <legend>Receta por platillo</legend>
        <p>Indica cuántas porciones de cada insumo se necesitan para preparar un platillo.</p>
        <p v-if="!canReadSupplies" role="status">Necesitas acceso al inventario para elegir insumos.</p>
        <p v-else-if="pending && !catalog" role="status">Cargando insumos…</p>
        <div v-else-if="catalogError" class="recipe-catalog-error">
          <span role="status">{{ catalogError }}</span>
          <button type="button" class="secondary-button" @click="refresh()">Reintentar</button>
        </div>
        <p v-else-if="catalog && !portionedSupplies.length">El catálogo aún no tiene insumos registrados en porciones.</p>

        <div v-for="(row, index) in draft.ingredients" :key="row.key" class="recipe-ingredient">
          <label>
            Insumo
            <select v-model="row.supplyId" @change="row.name = suppliesById.get(row.supplyId)?.nombre" required :aria-label="`Insumo ${index + 1}`">
              <option value="" disabled>Seleccionar insumo…</option>
              <option v-if="row.supplyId && !suppliesById.has(row.supplyId)" :value="row.supplyId">
                {{ row.name || 'Insumo' }} · Fuera del catálogo disponible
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
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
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
.recipe-catalog-error { display: grid; gap: 6px; justify-items: start; }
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
