<script setup>
import { formatPreviewMoney as money } from '~/data/menuPreview'
const emit=defineEmits(['save','remove'])
const dialog=ref(null)
const product=ref(null)
const quantity=ref(1)
const optionIds=ref([])
const notes=ref('')
const editingId=ref(null)
const editingUnit=ref(null)
const unitNumber=ref(null)
const validation=ref('')
const unitPrice=computed(()=>product.value?product.value.price+product.value.options.filter(o=>optionIds.value.includes(o.id)).reduce((sum,o)=>sum+o.price,0):0)
function open(item,line=null,unitIndex=null,number=null){
  product.value=item;quantity.value=unitIndex===null ? (line?.quantity ?? 1) : 1;optionIds.value=[...(line?.optionIds ?? [])];notes.value=line?.notes ?? '';editingId.value=line?.id ?? null;validation.value=''
  editingUnit.value=unitIndex
  unitNumber.value=number
  dialog.value.showModal()
}
function save(){
  if(!Number.isInteger(quantity.value)||quantity.value<1||quantity.value>99){validation.value='Ingresa una cantidad entre 1 y 99 para esta vista previa.';return}
  emit('save',{productId:product.value.id,quantity:quantity.value,optionIds:optionIds.value,notes:notes.value,id:editingId.value,unitIndex:editingUnit.value})
  dialog.value.close()
}
function removeUnit(){
  emit('remove',{id:editingId.value,unitIndex:editingUnit.value})
  dialog.value.close()
}
// Omisiones incompatibles con extras no pueden marcarse simultáneamente en esta maqueta.
function reconcile(changed){
  const pairs=[['sin-queso','extra-queso'],['sin-hielo','poco-hielo']]
  for(const pair of pairs)if(pair.includes(changed)&&optionIds.value.includes(changed))optionIds.value=optionIds.value.filter(id=>id===changed||!pair.includes(id))
}
defineExpose({open})
</script>
<template>
  <dialog ref="dialog" class="product-options-dialog" aria-labelledby="product-options-title" @click="event=>{if(event.target===dialog)dialog.close()}">
    <form v-if="product" novalidate @submit.prevent="save">
      <button class="dialog-close" type="button" aria-label="Cerrar edición de producto" @click="dialog.close()"><IconoAplicacion name="close" /></button>
      <header class="product-dialog-header"><FotoProductoMenu :product="product" /><div><h2 id="product-options-title">{{ product.name }}<template v-if="unitNumber !== null"> · Unidad {{ unitNumber }}</template></h2><strong>{{ money(product.price) }}</strong><p>{{ product.description }}</p></div></header>
      <div class="modal-quantity"><label for="product-quantity">Cantidad</label><div class="quantity-control"><button type="button" :disabled="quantity<=1" aria-label="Disminuir cantidad del producto" @click="quantity=Math.max(1,Number(quantity)-1)"><IconoAplicacion name="minus" /></button><input id="product-quantity" v-model.number="quantity" type="number" min="1" max="99" step="1" inputmode="numeric" :aria-invalid="Boolean(validation)"><button type="button" :disabled="quantity>=99" aria-label="Aumentar cantidad del producto" @click="quantity=Math.min(99,Number(quantity)+1)"><IconoAplicacion name="plus" /></button></div></div>
      <p v-if="validation" class="field-error" role="alert">{{ validation }}</p>
      <fieldset v-if="product.options.length" class="product-options"><legend>Opciones frecuentes</legend><div><label v-for="option in product.options" :key="option.id"><input v-model="optionIds" type="checkbox" :value="option.id" @change="reconcile(option.id)"><span>{{ option.label }}<span v-if="option.price"> (+ {{ money(option.price) }})</span></span></label></div></fieldset>
      <label class="notes-label" for="product-notes">Observaciones adicionales</label><textarea id="product-notes" v-model="notes" maxlength="200" rows="3" placeholder="Ej. Sin cebolla, bien cocido, salsa aparte, etc." /><div class="notes-count">{{ notes.length }}/200</div>
      <div class="product-dialog-total"><span>Total de esta selección</span><strong>{{ Number.isInteger(quantity)&&quantity>0&&quantity<=99?money(unitPrice*quantity):'—' }}</strong></div>
      <footer class="product-dialog-footer"><button v-if="editingUnit !== null" type="button" class="secondary-button" @click="removeUnit">Retirar unidad</button><button type="button" class="secondary-button" @click="dialog.close()">Cancelar</button><button type="submit" class="primary-button">{{ editingId===null?'Agregar al pedido':'Guardar cambios' }}</button></footer>
    </form>
  </dialog>
</template>
