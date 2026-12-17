<script setup>
/* Este archivo reúne el funcionamiento de dialogo opciones producto. */
import {compositionPricing} from '~/utils/orderCompositionPricing.js'
import {compositionChangeRows,compositionChanges,replacementOrigins} from '~/utils/orderComposition.js'
import { formatPreviewMoney as money } from '~/data/menuPreview'
/* Recibe los datos que el componente padre le pasa a esta pieza. */
const props=defineProps({reserve:Function,addDishes:Function,saveSelection:Function,compactLayout:Boolean,maxUnits:{type:Number,default:100}})
const inlineTotalId=useId()
const emit=defineEmits(['remove','discard'])
const dialog=ref(null)
const dialogBody=ref(null)
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const product=ref(null)
const quantity=ref(0)
const optionIds=ref([])
const notes=ref('')
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const editingId=ref(null)
const minimumQuantity=computed(()=>editingId.value===null?0:1)
const isDrink=computed(()=>product.value?.category==='bebidas')
const batchMode=computed(()=>!isDrink.value&&editingId.value===null)
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const dishes=ref([])
const activeDish=ref(0)
const reviewingBatch=ref(false)
const editingBatchDish=ref(false)
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const batchHeading=ref(null)
const ingredientsHeading=ref(null)
const ingredientsOpen=ref(true)
const notesOpen=ref(true)
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const otherDishes=computed(()=>batchMode.value?dishes.value.filter((dish,index)=>dish&&index!==activeDish.value):[])
const editingUnit=ref(null)
const unitNumber=ref(null)
const validation=ref('')
const recoverableHold = ref(null)
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const composition=ref([]),extras=ref([]),loadingSupplies=ref(false),suppliesError=ref('')
const replacementDialog=ref(null),replacementKey=ref(null),extraSearch=ref('')
const selectedReplacementId=ref(null)
const replacementError=ref('')
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const applyingReplacement=ref(false)
let replacementTrigger=null
const pricing=computed(()=>product.value?compositionPricing(product.value,composition.value,extras.value):{price:0,delta:0,missing:[],valid:true,prices:new Map()})
const extraNameCollator=new Intl.Collator('es',{numeric:true,sensitivity:'base'})
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const visibleExtras=computed(()=>{
  const search=extraSearch.value.trim().toLocaleLowerCase()
  return extras.value
    .filter(extra=>`${extra.name} ${extra.ingredients[0].name}`.toLocaleLowerCase().includes(search))
    .sort((a,b)=>extraNameCollator.compare(a.name,b.name))
})
const portionsNeeded=computed(()=>(composition.value.find(row=>row.key===replacementKey.value)?.portions??1)*Math.max(1,quantity.value))
const canSelectExtra=extra=>extra.availablePortions>=portionsNeeded.value
const selectedReplacement=computed(()=>visibleExtras.value.find(extra=>extra.id===selectedReplacementId.value&&canSelectExtra(extra)))
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const changes=computed(()=>compositionChanges(product.value?.ingredients,composition.value.filter(i=>i.supplyId)))
const changeRows=computed(()=>compositionChangeRows(product.value?.ingredients,composition.value.filter(i=>i.supplyId)))
const selectedComposition=computed(()=>changes.value.length?composition.value.map(({supplyId,name,portions,replaces})=>({supplyId,name,portions,...(replaces?.length?{replaces}:{})})):null)
const compositionKey=computed(()=>JSON.stringify(selectedComposition.value))
const hasRecipe=computed(()=>Boolean(product.value?.ingredients?.length))
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const recipeAvailability=ref(null)
const availabilityPending=ref(false),availabilityError=ref('')
let availabilitySequence=0
const reservationShortages=ref([])
const insufficientSupplyIds=computed(()=>{
  if(props.reserve)return new Set(reservationShortages.value)
  const availability=recipeAvailability.value
  return new Set([
    ...(availability?.insufficientSupplyIds ?? []),
    ...(availability?.ingredientLimits ?? []).filter(item=>item.capacity<quantity.value).map(item=>item.supplyId),
  ])
})
const hasMarkedShortages=computed(()=>!reviewingBatch.value&&composition.value.some(row=>insufficientSupplyIds.value.has(row.supplyId)))
const availableAfterSelection=computed(()=>Math.max(0,(recipeAvailability.value?.capacity ?? 0)-(props.reserve?0:Math.max(0,Number(quantity.value)||0))))
/* Mantiene al día los datos de existencias cuando cambia la información de la que dependen. */
const insufficientStock=computed(()=>!props.reserve&&recipeAvailability.value!==null&&quantity.value>recipeAvailability.value.capacity)
const drinkStockShortage=computed(()=>isDrink.value&&(insufficientStock.value||reservationShortages.value.length>0))
const availabilityLabel=computed(()=>{
  const count=availableAfterSelection.value
  if(count===1)return `Queda 1 ${isDrink.value?'unidad':'platillo'} disponible`
  return `Quedan ${count} ${isDrink.value?'unidades':'platillos'} disponibles`
})
const reserving=ref(false),reservedQuantity=ref(0)
const reservedComposition=ref('')
/* Mantiene al día los datos de selección cuando cambia la información de la que dependen. */
const selectionConfirmed=computed(()=>quantity.value===reservedQuantity.value&&compositionKey.value===reservedComposition.value)
let savedSelection=false, reservationSequence=0
let nextKey=0,trigger=null,readSequence=0
let returnFocusToTrigger = true
let extraRefreshTimer
/* Prepara los datos de nota que usa esta operación. */
function agregarObservacionRapida(texto) {
  if (notes.value.includes(texto)) return

  const observacion = notes.value ? notes.value + '; ' + texto : texto
  if (observacion.length > 200) {
    validation.value = 'La observación debe tener hasta 200 caracteres.'
    return
  }
  notes.value = observacion
}
/* Restablece los datos que corresponden a composición. */
function restablecerComposicion() {
  composition.value = (product.value.ingredients || []).map(i => ({
    ...i,
    key: nextKey++
  }));
  void refreshCompositionAvailability();
}
/* Elimina los datos que corresponden a ingrediente. */
const removalErrorKey = ref(null)
watch(composition, () => { removalErrorKey.value = null }, { deep: true })

function deleteIngredient(key){
  if(composition.value.length<=1){
    removalErrorKey.value=key
    return
  }
  composition.value=composition.value.filter(i=>i.key!==key)
  void refreshCompositionAvailability()
}
function openReplacement(row,event){
  replacementKey.value=row?.key??null
  replacementTrigger=event?.currentTarget
  extraSearch.value=''
  selectedReplacementId.value=null
  replacementError.value=''
  replacementDialog.value.showModal()
  void loadSupplies()
  clearInterval(extraRefreshTimer)
  extraRefreshTimer=setInterval(refreshExtraStock,5000)
}
function selectExtra(extra){
  if(applyingReplacement.value||!canSelectExtra(extra))return
  replacementError.value=''
  if(replacementKey.value===null)void chooseExtra(extra)
  else selectedReplacementId.value=extra.id
}
function confirmReplacement(){
  if(replacementKey.value!==null&&selectedReplacement.value&&!applyingReplacement.value&&!loadingSupplies.value&&!suppliesError.value){
    void chooseExtra(selectedReplacement.value)
  }
}
async function chooseExtra(extra){
 const previousComposition=composition.value.map(row=>({...row}))
 const previousAvailability=recipeAvailability.value
 const previousShortages=insufficientSupplyIds.value
 const previousValidation=validation.value
 const previousAvailabilityError=availabilityError.value
 const previousRecoverableHold=recoverableHold.value
 applyingReplacement.value=true
 replacementError.value=''
 const ingredient=extra.ingredients[0]
 const row=composition.value.find(i=>i.key===replacementKey.value)
 const existing=composition.value.find(i=>i.supplyId===ingredient.supplyId&&i!==row)
 const origins= row?.supplyId === ingredient.supplyId
  ? row.replaces ?? []
  : replacementOrigins(row, product.value.ingredients ?? []).filter(origin => origin.supplyId !== ingredient.supplyId)
 if(existing){
  existing.portions+=row?.portions??1
  if(row){
   existing.replaces=[...(existing.replaces??[]),...origins]
   composition.value=composition.value.filter(i=>i!==row)
  }
 }
 else if(row)Object.assign(row,{supplyId:ingredient.supplyId,name:ingredient.name,replaces:origins})
 else if(composition.value.length<60)composition.value.push({key:nextKey++,supplyId:ingredient.supplyId,name:ingredient.name,portions:1})
 try{
  const confirmed=await refreshCompositionAvailability()
  // Los cambios parciales quedan en el editor hasta poder confirmar la receta completa.
  const remaining=insufficientSupplyIds.value
  const canKeepReplacement=remaining.size>0&&!remaining.has(ingredient.supplyId)&&
    [...remaining].every(id=>previousShortages.has(id))
  if(confirmed||canKeepReplacement){
   replacementDialog.value.close()
   return
  }
  replacementError.value=validation.value||availabilityError.value||'No hay suficientes porciones para este cambio.'
  composition.value=previousComposition
  recipeAvailability.value=previousAvailability
  reservationShortages.value=[...previousShortages]
  validation.value=previousValidation
  availabilityError.value=previousAvailabilityError
  recoverableHold.value=previousRecoverableHold
  void refreshExtraStock()
 }finally{applyingReplacement.value=false}
}
function closeReplacement(){
  clearInterval(extraRefreshTimer)
  if(replacementTrigger?.isConnected)replacementTrigger.focus({preventScroll:true})
}
/* Limpia los recursos de la pantalla antes de salir de ella. */
onBeforeUnmount(()=>clearInterval(extraRefreshTimer))
let refreshingExtraStock=false
/* Vuelve a consultar los datos que corresponden a existencias. */
async function refreshExtraStock(){
  if(refreshingExtraStock||loadingSupplies.value||suppliesError.value||!replacementDialog.value?.open||document.hidden)return
  refreshingExtraStock=true
  const sequence=readSequence
  try{
    const {portionsById}=await $fetch('/api/menu/extras-disponibilidad',{cache:'no-store'})
    if(sequence!==readSequence||!replacementDialog.value?.open)return
    extras.value=extras.value.map(extra=>({...extra,availablePortions:portionsById[extra.id]??0}))
    if(!selectedReplacement.value)selectedReplacementId.value=null
  }catch{
    if(sequence===readSequence&&replacementDialog.value?.open)suppliesError.value='No se pudo actualizar la disponibilidad de los extras. Reintenta.'
  }finally{refreshingExtraStock=false}
}
/* Carga los datos que corresponden a insumos. */
async function loadSupplies(){
 const sequence=++readSequence;loadingSupplies.value=true;suppliesError.value=''
 const initialAvailability=availabilitySequence
 try{
  const result=await $fetch('/api/menu/insumos-personalizacion',{query:{producto:product.value.id}})
  if(sequence===readSequence){
   extras.value=result.extras||[]
   if(!props.reserve&&initialAvailability===availabilitySequence&&selectedComposition.value===null&&!otherDishes.value.length)recipeAvailability.value=result.availability??null
  }
 }
 catch{if(sequence===readSequence)suppliesError.value='No se pudieron consultar los extras disponibles. Reintenta para cambiar un ingrediente.'}
 finally{if(sequence===readSequence)loadingSupplies.value=false}
}
function restoreFocus(){
  replacementDialog.value?.close()
  readSequence++
  reservationSequence++
 availabilitySequence++
  if(props.reserve&&!savedSelection)emit('discard')
  if (!trigger?.isConnected) return
  if (returnFocusToTrigger) trigger.focus({ preventScroll: true })
  else if (document.activeElement === trigger) trigger.blur()
}

/* Vuelve a consultar los datos que corresponden a composición. */
async function refreshCompositionAvailability(){
  if(props.reserve)return reserveQuantity()
  const sequence=++availabilitySequence
  recipeAvailability.value=null
  validation.value=''
  availabilityError.value=''
  availabilityPending.value=true
  try{
    const {availability}=await $fetch('/api/menu/disponibilidad',{
      method:'POST',headers:{'X-FastRestaurant-Request':'1'},
      body:{producto:product.value.id,composition:availabilityComposition(selectedComposition.value),
        otherSelections:otherDishes.value.map(dish=>availabilityComposition(dish.composition))},
    })
    if(sequence!==availabilitySequence)return false
    recipeAvailability.value=availability
    return !insufficientStock.value
  }catch(error){
    if(sequence===availabilitySequence)availabilityError.value=error.data?.message||'No se pudo consultar la disponibilidad. Reintenta.'
    return false
  }finally{
    if(sequence===availabilitySequence)availabilityPending.value=false
  }
}

/* Prepara los datos de composición que usa esta operación. */
function availabilityComposition(selection){
  return selection?.map(({supplyId,portions})=>({supplyId,portions}))??null
}

/* Prepara los datos de cantidad que usa esta operación. */
async function reserveQuantity(recoverSelection){
  if(!props.reserve||reserving.value||!Number.isInteger(quantity.value)||quantity.value<minimumQuantity.value||quantity.value>99)return
  const sequence=++reservationSequence
  recoverableHold.value=null
  reserving.value=true
  validation.value=''
  reservationShortages.value=[]
  const requestedComposition=compositionKey.value
  const requestedQuantity=quantity.value
  try{
    const result=await props.reserve(product.value.id,requestedQuantity,editingId.value,editingUnit.value,selectedComposition.value,otherDishes.value,recoverSelection)
    if(sequence!==reservationSequence)return
    recipeAvailability.value=result.availability
    reservedQuantity.value=requestedQuantity
    reservedComposition.value=requestedComposition
    return true
  }catch(error){
    if(sequence!==reservationSequence)return
    if(!batchMode.value&&compositionKey.value===reservedComposition.value)quantity.value=reservedQuantity.value
    reservationShortages.value=error.data?.insufficientSupplyIds ?? []
    if(error.data?.code==='ORDER_HOLD_CONFLICT')recoverableHold.value=error.data.recoverSelection
    const allShortagesShown=drinkStockShortage.value||(reservationShortages.value.length>0&&!reviewingBatch.value&&
      reservationShortages.value.every(id=>composition.value.some(row=>row.supplyId===id)))
    if(!allShortagesShown)validation.value=error.data?.message||'No se pudo confirmar la cantidad apartada. Reintenta.'
    return false
  }finally{if(sequence===reservationSequence)reserving.value=false}
}
/* Prepara los datos de cantidad que usa esta operación. */
function ajustarCantidad(amount) {
  quantity.value = Math.min(99, Math.max(minimumQuantity.value, Number(quantity.value) + amount));
  void reserveQuantity();
}

/* Mantiene al día los datos de unidad, precio cuando cambia la información de la que dependen. */
const unitPrice=computed(()=>product.value?pricing.value.price+product.value.options.filter(o=>optionIds.value.includes(o.id)).reduce((sum,o)=>sum+o.price,0):0)
const currentSummary=computed(()=>[
  ...changes.value,
  ...(product.value?.options??[]).filter(o=>optionIds.value.includes(o.id)).map(o=>o.label),
  notes.value.trim(),
].filter(Boolean))
const batchTotal=computed(()=>unitPrice.value+otherDishes.value.reduce((total,dish)=>total+dish.price,0))
const selectionTotal=computed(()=>batchMode.value?batchTotal.value:Number.isInteger(quantity.value)&&quantity.value>=0&&quantity.value<=99?unitPrice.value*quantity.value:null)
/* Mantiene al día los datos de total cuando cambia la información de la que dependen. */
const originalTotal=computed(()=>(product.value?.price??0)*(batchMode.value?dishes.value.length:quantity.value))
const totalChanged=computed(()=>selectionTotal.value!==null&&selectionTotal.value!==originalTotal.value)
const unitPriceChanged=computed(()=>unitPrice.value!==product.value?.price)
const signedMoney=amount=>`${amount>0?'+':'−'} ${money(Math.abs(amount))}`
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const cannotSave=computed(()=>!Number.isInteger(quantity.value)||quantity.value<1||quantity.value>99||
  availabilityPending.value||Boolean(availabilityError.value)||(props.reserve&&(reserving.value||!selectionConfirmed.value))||
  (hasRecipe.value&&!composition.value.length)||insufficientStock.value||loadingSupplies.value||(Boolean(suppliesError.value)&&changes.value.length>0)||!pricing.value.valid)

function open(item,line=null,unitIndex=null,number=null,source=null,restoreTriggerFocus=true){
  trigger=source||document.activeElement
  returnFocusToTrigger = restoreTriggerFocus
  product.value=item;quantity.value=unitIndex===null ? (line?.quantity ?? 1) : 1;optionIds.value=[...(line?.optionIds ?? [])];notes.value=line?.notes ?? '';editingId.value=line?.id ?? null;validation.value='';recoverableHold.value=null
  editingUnit.value=unitIndex
  unitNumber.value=number
  dishes.value=batchMode.value?[null]:[]
  reviewingBatch.value=false
  editingBatchDish.value=false
  activeDish.value=0
  if(batchMode.value)quantity.value=1
  // Los borradores anteriores con una selección vacía vuelven a mostrar la receta base al editar.
  const ingredients = line?.composition?.length ? line.composition : item.ingredients ?? []
  composition.value=ingredients.map(i=>({...i,key:nextKey++}))
  if(props.reserve)optionIds.value=[]
  savedSelection=false;reservedQuantity.value=0;reservedComposition.value='';reserving.value=false
  extras.value=[];recipeAvailability.value=null;loadingSupplies.value=false;suppliesError.value=''
  availabilityPending.value=false;availabilityError.value='';reservationShortages.value=[]
  if(!props.reserve||hasRecipe.value)void loadSupplies()
  ingredientsOpen.value=true
  notesOpen.value=true
  dialog.value.showModal()
  if(props.reserve)void reserveQuantity()
  else if(selectedComposition.value!==null)void refreshCompositionAvailability()
  if (dialogBody.value) dialogBody.value.scrollTop = 0
}

/* Prepara los datos de actual, selección que usa esta operación. */
function currentSelection(){
  return {extraPrices:extras.value,composition:selectedComposition.value,productId:product.value.id,quantity:quantity.value,
    optionIds:[...optionIds.value],notes:notes.value,id:editingId.value,unitIndex:editingUnit.value,
    price:unitPrice.value,summary:currentSummary.value}
}

function activarPlatillo(index) {
  ingredientsOpen.value = !reviewingBatch.value;
  notesOpen.value = ingredientsOpen.value;
  activeDish.value = index;
  const dish = dishes.value[index];
  composition.value = (dish?.composition ?? product.value.ingredients ?? []).map(i => ({
    ...i,
    key: nextKey++
  }));
  optionIds.value = [...(dish?.optionIds ?? [])];
  notes.value = dish?.notes ?? '';
  reservedComposition.value = '';
  recipeAvailability.value = null;
  const refreshed = refreshCompositionAvailability();
  if (!reviewingBatch.value) nextTick(() => ingredientsHeading.value?.focus());
  return refreshed;
}

function switchDish(index){
  if(!reviewingBatch.value||reserving.value||availabilityPending.value)return
  reviewingBatch.value=false
  editingBatchDish.value=true
  activarPlatillo(index)
}

function addDish(){
  if(cannotSave.value||dishes.value.length>=props.maxUnits)return
  dishes.value.push(null)
  reviewingBatch.value=false
  editingBatchDish.value=false
  void activarPlatillo(dishes.value.length-1)
}

async function copyDish(index){
  if(cannotSave.value||dishes.value.length>=props.maxUnits)return
  const batch=dishes.value
  const previous=activeDish.value
  batch.push({...batch[index]})
  const copied=batch.length-1
  if(await activarPlatillo(copied)||batch!==dishes.value||!dialog.value?.open)return
  const message=validation.value||availabilityError.value||'No hay suficientes insumos para copiar este platillo.'
  batch.pop()
  await activarPlatillo(previous)
  if(batch===dishes.value&&dialog.value?.open)validation.value=message
}

/* Coloca el foco en los datos que corresponden a lote. */
function focusBatch(){
  nextTick(()=>{
    if(dialogBody.value)dialogBody.value.scrollTop=0
    batchHeading.value?.focus({preventScroll:true})
  })
}

/* Prepara los datos de lote que usa esta operación. */
function backToBatch(){
  if(reserving.value||availabilityPending.value||!dishes.value.some(Boolean))return
  if(!editingBatchDish.value)dishes.value.splice(activeDish.value,1)
  reviewingBatch.value=true
  void activarPlatillo(Math.min(activeDish.value,dishes.value.length-1))
  focusBatch()
}

function removeDish(index){
  if(dishes.value.length===1||reserving.value||availabilityPending.value)return
  if(index!==activeDish.value)dishes.value[activeDish.value]=currentSelection()
  dishes.value.splice(index,1)
  const next=index<activeDish.value?activeDish.value-1:Math.min(activeDish.value,dishes.value.length-1)
  activarPlatillo(next)
}

const savingSelection=ref(false)
async function save(reviewBatch = false){
  if(cannotSave.value || savingSelection.value)return
  if(loadingSupplies.value||(suppliesError.value&&changes.value.length)){validation.value='Espera a consultar los extras o reintenta antes de guardar los cambios.';return}
  if(!Number.isInteger(quantity.value)||quantity.value<1||quantity.value>99){validation.value='Ingresa una cantidad entre 1 y 99 para este producto.';return}
  if(insufficientStock.value){validation.value='La cantidad supera la disponibilidad de los ingredientes seleccionados.';return}
  if(composition.value.some(i=>!i.supplyId||!i.name||!Number.isSafeInteger(i.portions)||i.portions<1||i.portions>100000)||new Set(composition.value.map(i=>i.supplyId)).size!==composition.value.length){validation.value='Selecciona los ingredientes y escribe porciones enteras mayores que cero.';return}
  if(!pricing.value.valid){validation.value='Los precios de Extras generan un importe inválido. Revisa su configuración antes de continuar.';return}
  const selection=currentSelection()
  if(batchMode.value&&!reviewingBatch.value&&(reviewBatch||editingBatchDish.value||dishes.value.length>1)){
    dishes.value[activeDish.value]=selection
    reviewingBatch.value=true
    focusBatch()
    return
  }
  savingSelection.value=true
  validation.value=''
  try{
    const saved=batchMode.value
      ? await props.addDishes?.(dishes.value.map((dish,index)=>index===activeDish.value?selection:dish))
      : await props.saveSelection?.(selection)
    if(!saved){
      validation.value='No se pudo agregar al carrito. Revisa el pedido e intenta otra vez.'
      return
    }
    savedSelection=true
    dialog.value?.close()
  }catch(error){
    validation.value=error.data?.message || 'El servidor no confirmó el guardado. Intenta agregar el platillo de nuevo.'
  }finally{savingSelection.value=false}
}
/* Quita los datos que corresponden a unidad. */
function removeUnit(){
  savedSelection=true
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
  <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
  <dialog ref="dialog" class="product-options-dialog" :class="{ 'drink-options-dialog': isDrink, 'ingredient-editor-dialog': product && !isDrink && !reviewingBatch, 'dish-review-dialog': reviewingBatch, 'android-product-dialog': compactLayout }" aria-labelledby="product-options-title" @close="restoreFocus" @cancel="savingSelection && $event.preventDefault()" @click="event=>{if(event.target===dialog&&!savingSelection)dialog.close()}">
    <!-- Formulario de esta sección. Agrupa los campos y ejecuta la acción de guardado o búsqueda al enviarlo. -->
    <form v-if="product" class="product-customization" novalidate @submit.prevent="save()">
      <div ref="dialogBody" class="product-dialog-body">
        <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
        <header class="product-dialog-header">
          <!-- Usa el componente FotoProductoMenu para el funcionamiento de dialogo opciones producto. -->
          <FotoProductoMenu :product="product" />
          <div class="product-dialog-intro">
            <h2 id="product-options-title">{{ product.name }}</h2>
            <span v-if="unitNumber !== null" class="product-unit">Unidad {{ unitNumber }}</span>
            <div class="product-price-comparison">
              <del v-if="unitPriceChanged" :aria-label="'Precio original ' + money(product.price)">{{ money(product.price) }}</del>
              <strong>{{ money(unitPrice) }} <small>por unidad</small></strong>
            </div>
            <p v-if="product.description">{{ product.description }}</p>
          </div>
          <!-- Botón «Cerrar edición de producto». Prepara los datos de ventana que usa esta operación. -->
          <button class="dialog-close" type="button" autofocus :disabled="savingSelection" aria-label="Cerrar edición de producto" @click="dialog.close()"><IconoAplicacion name="close" /></button>
        </header>
        <div v-if="recipeAvailability && (!reserve || selectionConfirmed)" class="recipe-availability" :class="{ 'recipe-availability-low': availableAfterSelection === 0 }" role="status">
          <strong v-if="insufficientStock && !isDrink">No hay suficientes insumos para esta selección.</strong>
          <strong v-else>{{ availabilityLabel }}</strong>
          <span v-if="!isDrink && availableAfterSelection === 0">Insumos que limitan la disponibilidad: {{ recipeAvailability.limitingIngredients.join(', ') }}.</span>
        </div>
        <p v-if="reserving || availabilityPending" role="status">{{ reserving ? 'Confirmando apartado…' : 'Calculando disponibilidad…' }}</p>
        <p v-if="availabilityError" class="field-error" role="alert">{{ availabilityError }} <button type="button" class="text-button" @click="refreshCompositionAvailability">Reintentar</button></p>
        <div v-if="isDrink" class="modal-quantity"><label for="product-quantity">Cantidad</label><div class="quantity-control"><button type="button" :disabled="reserving || quantity<=minimumQuantity" aria-label="Disminuir cantidad del producto" @click="ajustarCantidad(-1)"><IconoAplicacion name="minus" /></button><input id="product-quantity" v-model.number="quantity" :disabled="reserving" type="number" @change="reserveQuantity()" :min="minimumQuantity" max="99" step="1" inputmode="numeric" :aria-invalid="Boolean(validation)"><button type="button" :disabled="reserving || availabilityPending || Boolean(availabilityError) || quantity>=99 || (recipeAvailability !== null && (reserve ? selectionConfirmed && availableAfterSelection === 0 : quantity >= recipeAvailability.capacity))" aria-label="Aumentar cantidad del producto" @click="ajustarCantidad(1)"><IconoAplicacion name="plus" /></button></div></div>
        <div v-if="drinkStockShortage || (!isDrink && hasMarkedShortages)" class="composition-stock-alert" role="alert">
          <IconoAplicacion name="warning" />
          <div>
            <strong>{{ isDrink ? 'Producto sin stock' : 'Insumos insuficientes' }}</strong>
            <p v-if="!isDrink">Selecciona otro insumo en las filas señaladas.</p>
          </div>
        </div>
        <p v-if="validation" class="field-error" role="alert">{{ validation }} <button v-if="reserve && !reserving && !reservationShortages.length" type="button" class="text-button" @click="reserveQuantity(recoverableHold || undefined)">{{ recoverableHold ? 'Recuperar apartado' : 'Reintentar' }}</button></p>
        <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
        <section v-if="batchMode && reviewingBatch" class="dish-batch" aria-labelledby="dish-batch-title">
          <h3 id="dish-batch-title" ref="batchHeading" tabindex="-1">Platillos de esta selección</h3>
          <ul>
            <li v-for="(dish,index) in dishes" :key="index">
              <div class="dish-batch-item">
                <strong>Platillo {{ index+1 }} · {{ money(dish.price) }}</strong>
                <small>{{ dish.summary.join(' · ') || 'Receta original' }}</small>
              </div>
              <div class="dish-batch-row-actions">
                <!-- Botón «Editar platillo». Permite usar esta acción con el ratón o el teclado. -->
                <button type="button" class="dish-batch-button dish-batch-edit"
                  :aria-label="`Editar platillo ${index+1}`" :disabled="reserving || availabilityPending" @click="switchDish(index)">
                  <IconoAplicacion name="edit" />Editar platillo
                </button>
                <!-- Botón «Copiar este platillo». Permite usar esta acción con el ratón o el teclado. -->
                <button type="button" class="dish-batch-button dish-batch-copy" :disabled="cannotSave || dishes.length>=maxUnits" @click="copyDish(index)">Copiar este platillo</button>
              </div>
              <button v-if="dishes.length>1" type="button" class="dish-batch-remove"
                :disabled="reserving || availabilityPending" :aria-label="`Quitar platillo ${index+1}`" @click="removeDish(index)">
                <IconoAplicacion name="trash" />
              </button>
            </li>
          </ul>
          <div class="dish-batch-actions">
            <!-- Botón «Agregar». Permite usar esta acción con el ratón o el teclado. -->
            <button type="button" class="dish-batch-button dish-batch-add" :disabled="cannotSave || dishes.length>=maxUnits" @click="addDish()">Agregar</button>
          </div>
        </section>
        <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
        <section v-if="!isDrink && !reviewingBatch" class="dish-composition">
          <!-- Botón de esta sección. Prepara los datos de abierto que usa esta operación. -->
          <button ref="ingredientsHeading" type="button" class="dish-disclosure-toggle" :aria-expanded="ingredientsOpen"
            aria-controls="dish-ingredients-panel" @click="ingredientsOpen=!ingredientsOpen">
            <strong>{{ batchMode ? `Ingredientes del platillo ${activeDish+1}` : 'Ingredientes del platillo' }}</strong>
            <IconoAplicacion name="chevron" />
          </button>
          <div id="dish-ingredients-panel" class="dish-disclosure-panel" :class="{expanded:ingredientsOpen}" :inert="!ingredientsOpen">
            <div class="dish-disclosure-clip">
              <div class="dish-composition-content">
                <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
                <header v-if="!hasRecipe || changes.length"><p v-if="!hasRecipe">Este producto no tiene una receta configurada.</p><button v-if="changes.length" :disabled="reserving" type="button" class="composition-reset" @click="restablecerComposicion">Restablecer</button></header>
                <div class="composition-table-wrap">
                  <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
                  <table class="composition-table"><thead><tr><th>Ingrediente</th><th class="composition-portions">Porciones</th><th v-if="!reserve || hasRecipe">Acciones</th></tr></thead>
                    <tbody>
                      <tr v-for="row in composition" :key="row.key" :class="{ 'composition-stock-shortage': insufficientSupplyIds.has(row.supplyId) }">
                        <td>
                          <strong>{{ row.name }}</strong>
                          <small v-if="insufficientSupplyIds.has(row.supplyId)" :id="`ingredient-stock-error-${row.key}`" class="composition-stock-note">
                            <IconoAplicacion name="warning" />
                            <span>Sin insumo suficiente. Selecciona otro insumo.</span>
                          </small>
                          <small v-if="removalErrorKey === row.key" :id="`ingredient-removal-error-${row.key}`" class="composition-removal-error" role="alert">No puedes eliminar este insumo. El platillo debe conservar al menos un ingrediente.</small>
                          <small class="composition-mobile-portions">{{ row.portions }} {{ row.portions===1?'porción':'porciones' }}</small>
                        </td>
                        <td class="composition-portions">{{ row.portions }}</td>
                        <td v-if="!reserve || hasRecipe" class="composition-actions-cell">
                          <button type="button" class="composition-change" :disabled="reserving" :aria-label="`Cambiar ${row.name}`"
                            :aria-describedby="insufficientSupplyIds.has(row.supplyId) ? `ingredient-stock-error-${row.key}` : undefined" @click="openReplacement(row,$event)">
                            <IconoAplicacion name="refresh" /><span>Cambiar</span>
                          </button>
                          <button type="button" class="composition-delete" :disabled="reserving" :aria-label="`Eliminar ${row.name}`"
                            :aria-describedby="removalErrorKey === row.key ? `ingredient-removal-error-${row.key}` : undefined" @click="deleteIngredient(row.key)">
                            <IconoAplicacion name="trash" /><span>Eliminar</span>
                          </button>
                        </td>
                      </tr>
                      <tr v-if="!composition.length"><td :colspan="reserve && !hasRecipe ? 2 : 3" class="composition-empty">Sin ingredientes en esta selección.</td></tr>
                    </tbody>
                  </table>
                </div>
                <div v-if="!reserve || hasRecipe" class="composition-actions"><button type="button" class="composition-add" :disabled="reserving || composition.length>=60" @click="openReplacement(null,$event)"><IconoAplicacion name="plus" /> Agregar extra</button></div>
                <p v-if="loadingSupplies" role="status">Consultando extras…</p>
                <p v-if="suppliesError" role="alert">{{ suppliesError }} <button type="button" class="composition-retry" @click="loadSupplies">Reintentar</button></p>
                <div v-if="changes.length" class="composition-summary"><strong>Cambios</strong>
                  <ul class="composition-change-list" aria-label="Cambios">
                    <li v-for="(change, index) in changeRows" :key="index">
                      <span v-if="change.label">{{ change.label }}</span>
                      <div v-else class="composition-substitution">
                        <span>{{ change.from }}</span>
                        <span aria-hidden="true">→</span>
                        <span class="sr-only">se reemplaza por</span>
                        <strong>{{ change.to }}<template v-if="change.quantity > 1"> ({{ change.quantity }} porciones)</template></strong>
                      </div>
                    </li>
                  </ul>
                  <small v-if="pricing.missing.length">Sin precio de venta en Extras para: {{ pricing.missing.join(', ') }}. Se mantiene el precio base hasta configurar esas tarifas.</small>
                  <div v-else-if="pricing.valid && pricing.delta" class="product-price-comparison">
                    <small>Ajuste por ingredientes {{ signedMoney(pricing.delta) }} por platillo</small>
                    <del :aria-label="'Precio original ' + money(product.price)">{{ money(product.price) }}</del>
                    <strong class="adjusted-price">{{ money(unitPrice) }}</strong>
                  </div>
                  <small v-else-if="pricing.valid">Quitar ingredientes mantiene el precio base.</small>
                  <small v-else>Revisa los precios de Extras antes de continuar.</small>
                </div>
              </div>
            </div>
          </div>
        </section>
        <fieldset v-if="!isDrink && !reviewingBatch && !reserve && product.options.length" class="product-options"><legend>Opciones frecuentes</legend><div><label v-for="option in product.options" :key="option.id"><input v-model="optionIds" type="checkbox" :value="option.id" @change="reconcile(option.id)"><span>{{ option.label }}<span v-if="option.price"> (+ {{ money(option.price) }})</span></span></label></div></fieldset>
        <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
        <section v-if="!isDrink && !reviewingBatch" class="dish-composition product-notes">
          <!-- Botón de esta sección. Prepara los datos de notas, abierto que usa esta operación. -->
          <button type="button" class="dish-disclosure-toggle" :aria-expanded="notesOpen"
            aria-controls="dish-notes-panel" @click="notesOpen=!notesOpen">
            <strong>Observaciones adicionales</strong>
            <IconoAplicacion name="chevron" />
          </button>
          <div id="dish-notes-panel" class="dish-disclosure-panel" :class="{expanded:notesOpen}" :inert="!notesOpen">
            <div class="dish-disclosure-clip">
              <div class="dish-composition-content">
                <div class="quick-notes" role="group" aria-label="Observaciones frecuentes"><button v-for="text in ['Salsa aparte','Sin sal','Bien cocido']" :key="text" type="button" :disabled="notes.includes(text)" @click="agregarObservacionRapida(text)">{{ text }}</button></div>
                <textarea id="product-notes" v-model="notes" aria-label="Observaciones adicionales" maxlength="200" rows="3" placeholder="Ej. Sin cebolla" />
                <div class="notes-count">{{ notes.length }}/200</div>
              </div>
            </div>
          </div>
        </section>
        <div :id="inlineTotalId" class="product-inline-total"></div>
      </div>
      <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
      <footer class="product-dialog-footer">
        <Teleport :to="`#${inlineTotalId}`" :disabled="!compactLayout" defer>
          <div class="product-dialog-total">
            <span>Total de esta selección</span>
            <div class="product-price-comparison">
              <del v-if="totalChanged" :aria-label="'Total original ' + money(originalTotal)">{{ money(originalTotal) }}</del>
              <strong :class="{'adjusted-price':totalChanged}">{{ selectionTotal===null?'—':money(selectionTotal) }}</strong>
            </div>
          </div>
        </Teleport>
        <div class="product-dialog-actions">
          <!-- Botón «Retirar unidad». Quita los datos que corresponden a unidad. -->
          <button v-if="editingUnit !== null" type="button" class="secondary-button" @click="removeUnit">Retirar unidad</button>
          <!-- Botón «Volver atrás». Prepara los datos de lote que usa esta operación. -->
          <button v-if="batchMode && !reviewingBatch && dishes.some(Boolean)" type="button" class="secondary-button" :disabled="reserving || availabilityPending" @click="backToBatch">Volver atrás</button>
          <button v-else type="button" class="secondary-button" :disabled="savingSelection" @click="dialog.close()">Cancelar</button>
          <!-- Botón «Preparar varios». Permite usar esta acción con el ratón o el teclado. -->
          <button v-if="!compactLayout && batchMode && dishes.length === 1 && !reviewingBatch && !editingBatchDish && maxUnits > 1" type="button" class="secondary-button" :disabled="cannotSave" @click="save(true)">Preparar varios</button>
          <button type="submit" class="primary-button" :disabled="savingSelection || cannotSave || (batchMode && dishes.length > maxUnits)">{{ savingSelection ? 'Guardando…' : batchMode && !reviewingBatch && (editingBatchDish || dishes.length > 1) ? 'Guardar platillo' : editingId===null?'Agregar al carrito':'Guardar cambios' }}</button>
        </div>
      </footer>
    </form>
  </dialog>
  <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
  <dialog ref="replacementDialog" class="ingredient-replacement-dialog" aria-labelledby="replacement-title"
    @close="closeReplacement" @cancel="applyingReplacement && $event.preventDefault()">
    <div class="replacement-layout">
      <div class="replacement-body">
        <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
        <header><div><h2 id="replacement-title">{{ replacementKey===null?'Agregar extra':'Cambiar ingrediente' }}</h2><p>Selecciona una opción disponible.</p></div><button type="button" class="dialog-close" :disabled="applyingReplacement" aria-label="Cerrar selección de extras" @click="replacementDialog.close()"><IconoAplicacion name="close" /></button></header>
        <label class="extra-search">Buscar extra<input v-model="extraSearch" type="search" autofocus placeholder="Buscar por nombre…"></label>
        <p v-if="loadingSupplies" role="status">Consultando extras…</p>
        <p v-else-if="suppliesError" role="alert">{{ suppliesError }} <button type="button" class="composition-retry" @click="loadSupplies">Reintentar</button></p>
        <div v-else-if="visibleExtras.length" class="extra-matrix">
          <button v-for="extra in visibleExtras" :key="extra.id" type="button" class="extra-card"
            :class="{'extra-card-unavailable':!canSelectExtra(extra)}" :disabled="applyingReplacement || !canSelectExtra(extra)"
            :aria-pressed="replacementKey===null?undefined:extra.id===selectedReplacementId" @click="selectExtra(extra)">
            <small v-if="!canSelectExtra(extra)" class="extra-stock-badge">{{ extra.availablePortions===0?'Insumo sin stock':'Stock insuficiente' }}</small>
            <!-- Usa el componente FotoProductoMenu para el funcionamiento de dialogo opciones producto. -->
            <FotoProductoMenu :product="extra" />
            <strong>{{ extra.name }}</strong>
            <small>{{ extra.ingredients[0].name }} · 1 porción</small>
            <small class="extra-stock-count">{{ extra.availablePortions }} {{ extra.availablePortions===1?'porción disponible':'porciones disponibles' }}</small>
            <span>{{ money(extra.price) }}</span>
            <small v-if="replacementKey!==null && extra.id===selectedReplacementId" class="extra-selected"><IconoAplicacion name="check" />Seleccionado</small>
          </button>
        </div>
        <div v-else class="extra-empty"><IconoAplicacion name="search" /><strong>{{ extraSearch?'No hay extras que coincidan.':'No hay extras disponibles.' }}</strong><p>Los extras se registran en Configuración del menú, vinculados a una porción y con su precio de venta.</p></div>
        <p v-if="replacementError" role="alert">{{ replacementError }}</p>
      </div>
      <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
      <footer>
        <!-- Botón «Regresar». Prepara los datos de ventana que usa esta operación. -->
        <button type="button" class="replacement-back" :disabled="applyingReplacement" @click="replacementDialog.close()">Regresar</button>
        <button v-if="replacementKey!==null" type="button" class="replacement-confirm"
          :disabled="applyingReplacement || !selectedReplacement || loadingSupplies || Boolean(suppliesError)" @click="confirmReplacement">{{ applyingReplacement?'Confirmando…':'Confirmar' }}</button>
      </footer>
    </div>
  </dialog>
</template>

<style scoped>
/* Composición del diálogo y variantes de personalización por pantalla. */
/* Ajusta el tamaño y el espacio de «producto · opciones · ventana». */
.product-options-dialog,
.ingredient-replacement-dialog {
  width: min(720px, calc(100% - 24px));
  max-width: none;
}
.product-options-dialog {
  max-height: calc(100dvh - 24px - env(safe-area-inset-top) - env(safe-area-inset-bottom));
  box-sizing: border-box;
  overflow: hidden;
  padding: 0;
  border-radius: 20px;
  --dialog-spacing: clamp(14px, 3vw, 24px);
  --custom-surface: #fff;
  --custom-field: #f5f7fb;
  --custom-border: #dce3ee;
  --custom-text: #26364e;
  --custom-muted: #5c6b82;
}
.product-options-dialog.drink-options-dialog {
  width: min(504px, calc(100% - 24px));
}
.product-options-dialog.dish-review-dialog {
  width: min(576px, calc(100% - 24px));
}
.product-options-dialog:focus {
  outline: none;
}
/* Ajusta el aspecto de «lote». */
#dish-batch-title:focus {
  outline: none;
}
.dish-batch {
  display: grid;
  gap: 8px;
  margin-top: 16px;
}
.dish-batch h3 {
  margin: 0;
  font-size: 15px;
}
.dish-batch ul {
  display: grid;
  gap: 6px;
  list-style: none;
  padding: 0;
  margin: 0;
}
.dish-batch li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 6px;
  border: 1px solid var(--custom-border);
  border-radius: 10px;
  background: var(--custom-field);
}
.dish-batch-item {
  display: grid;
  gap: 3px;
  flex: 1 1 120px;
  min-width: 0;
  padding: 7px 10px;
  overflow-wrap: anywhere;
  color: var(--custom-text);
}
.dish-batch-item small {
  color: var(--custom-muted);
}
.dish-batch-button {
  min-height: 44px;
  padding: 8px 14px;
  border: 1px solid var(--batch-button-border);
  border-radius: 9px;
  background: var(--batch-button-background);
  color: var(--batch-button-text);
  font-weight: 600;
}
/* Ajusta el aspecto de «lote · botón». */
.dish-batch-button:disabled {
  opacity: .55;
}
.dish-batch-row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  max-width: 100%;
}
.dish-batch-edit {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.dish-batch-edit svg {
  width: 16px;
  height: 16px;
  flex: none;
}
.dish-batch-copy,.dish-batch-edit {
  flex: none;
  --batch-button-border: #bfd4f5;
  --batch-button-background: #eaf2ff;
  --batch-button-hover: #dceaff;
  --batch-button-text: #214e91;
}
.dish-batch-add {
  --batch-button-border: #b4ddd0;
  --batch-button-background: #e7f6ef;
  --batch-button-hover: #d5efe3;
  --batch-button-text: #17604b;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (hover: hover) {
  /* Ajusta los colores y bordes de «lote · botón». */
  .dish-batch-button:not(:disabled):hover {
    background: var(--batch-button-hover);
  }
}
.dish-batch-remove {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  flex: none;
  border: 1px solid var(--custom-border);
  border-radius: 8px;
  background: var(--custom-field);
  color: var(--custom-text);
}
.dish-batch-remove svg {
  width: 18px;
  height: 18px;
}
.dish-batch-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «receta». */
.recipe-availability {
  display: grid;
  gap: 4px;
  margin-top: 16px;
  padding: 10px 12px;
  border-inline-start: 3px solid #269366;
  border-radius: 8px;
  background: var(--custom-field);
  color: var(--custom-text);
  font-size: 14px;
  line-height: 1.45;
}
.recipe-availability-low {
  border-inline-start-color: #d38b2b;
}
.recipe-availability span {
  color: var(--custom-muted);
}
/* Ajusta los colores y bordes de «producto · opciones · ventana». */
.product-options-dialog::backdrop {
  background: #101b3266;
  backdrop-filter: blur(4px);
}
.product-customization {
  display: flex;
  flex-direction: column;
  max-height: calc(100dvh - 26px - env(safe-area-inset-top) - env(safe-area-inset-bottom));
}
.product-dialog-body {
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: var(--dialog-spacing);
}
/* Ajusta el tamaño y el espacio de «producto · opciones · ventana». */
.product-options-dialog.ingredient-editor-dialog {
  height: 630px;
}
.ingredient-editor-dialog .product-customization {
  height: 100%;
}
.ingredient-editor-dialog .product-dialog-body{
  flex:1;
  scrollbar-gutter:stable;
  overflow-anchor:none;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «producto · opciones · ventana». */
.product-options-dialog .product-dialog-header {
  position: relative;
  grid-template-columns: clamp(64px,14vw,112px) minmax(0,1fr);
  align-items: center;
  gap: clamp(10px,2.5vw,18px);
  padding: 0 48px 0 0;
}
.product-dialog-header > :deep(.menu-photo) {
  width: 100%;
  height: auto;
  aspect-ratio: 1;
  align-self: start;
  border-radius: 14px;
}
.product-dialog-intro {
  min-width: 0;
  overflow-wrap: anywhere;
}
/* Ajusta el tamaño y el espacio de «producto · opciones · ventana». */
.product-options-dialog .product-dialog-header h2 {
  max-width: none;
  margin: 0;
  font-size: clamp(20px,4vw,30px);
  line-height: 1.12;
  letter-spacing: -.025em;
}
.product-dialog-intro strong {
  display: block;
  margin-top: 8px;
  font-size: 18px;
}
.product-dialog-intro small,.product-unit {
  color: var(--custom-muted);
  font-size: 13px;
  font-weight: 500;
}
.product-dialog-intro p {
  margin: 6px 0 0;
  color: var(--custom-muted);
  font-size: 14px;
  line-height: 1.45;
}
.product-dialog-header .dialog-close {
  right: 0;
  top: 0;
  width: 44px;
  height: 44px;
  border: 1px solid var(--custom-border);
  border-radius: 12px;
  background: var(--custom-field);
  color: var(--custom-muted);
}
/* Ajusta los colores y bordes, el tamaño y el espacio de «composición». */
.dish-composition {
  margin: 20px 0;
  border: 1px solid var(--custom-border);
  border-radius: 14px;
  background: var(--custom-surface);
  color: var(--custom-text);
}
.dish-disclosure-toggle {
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:10px;
  width:100%;
  min-height:44px;
  padding:12px 16px;
  border:0;
  border-radius:inherit;
  background:transparent;
  color:inherit;
  text-align:start;
  cursor:pointer;
  font-size:18px;
}
.dish-disclosure-toggle svg {
  width: 18px;
  height: 18px;
  flex: none;
}
.dish-disclosure-toggle[aria-expanded="true"] svg {
  transform: rotate(180deg);
}
.dish-disclosure-panel {
  display: grid;
  grid-template-rows: minmax(0,0fr);
  opacity: 0;
  visibility: hidden;
}
.dish-disclosure-panel.expanded {
  grid-template-rows: minmax(0,1fr);
  opacity: 1;
  visibility: visible;
}
.dish-disclosure-clip {
  min-height: 0;
  overflow: hidden;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «composición · contenido». */
.dish-composition-content {
  display: grid;
  gap: 12px;
  padding: 0 16px 16px;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (prefers-reduced-motion: no-preference) {
  /* Ajusta el aspecto de «composición». */
  .dish-composition {
    --disclosure-duration: 420ms;
    --disclosure-easing: cubic-bezier(.3, 0, .25, 1);
  }
  .dish-disclosure-toggle svg {
    transition: transform var(--disclosure-duration) var(--disclosure-easing);
  }
  .dish-disclosure-panel {
    transition: grid-template-rows var(--disclosure-duration) var(--disclosure-easing),
      opacity var(--disclosure-duration) var(--disclosure-easing),
      visibility var(--disclosure-duration);
  }
}
.dish-composition-content > header {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: start;
  justify-content: flex-end;
}
.dish-composition-content > header p {
  margin-inline-end: auto;
}
.dish-composition p {
  font-size: 14px;
  line-height: 1.45;
  margin: 0;
  color: var(--custom-muted);
}
/* Ajusta los colores y bordes, el tamaño y el espacio de «composición». */
.composition-state {
  font-size: 12px;
  white-space: nowrap;
  border-radius: 20px;
  padding: 5px 9px;
  background: #2864b815;
  color: var(--custom-text);
}
.composition-row {
  display: grid;
  grid-template-columns: minmax(0,1fr) 90px 44px;
  gap: 8px;
  align-items: end;
}
.composition-row label {
  display: grid;
  gap: 6px;
  font-size: 14px;
  min-width: 0;
}
.composition-row :is(select,input) {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  height: 44px;
  padding: 8px 10px;
  border: 1px solid var(--custom-border);
  border-radius: 8px;
  font: inherit;
  font-size: 16px;
  background: var(--custom-field);
  color: var(--custom-text);
}
.composition-row select option {
  background: var(--custom-field);
  color: var(--custom-text);
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «composición». */
.composition-remove {
  height: 44px;
  border: 1px solid #df234130;
  border-radius: 8px;
  color: #df2341;
  background: #df23410c;
  display: grid;
  place-items: center;
}.composition-remove svg {
  width: 19px;
  height: 19px;
}
.composition-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}.composition-actions button,.composition-retry {
  min-height: 44px;
  font: inherit;
  font-size: 14px;
}
.composition-actions svg {
  width: 17px;
  height: 17px;
}
.composition-actions .composition-add {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border: 1px solid var(--extra-border, #b4ddd0);
  border-radius: 9px;
  background: var(--extra-background, #e7f6ef);
  color: var(--extra-text, #17604b);
  font-weight: 600;
}
/* Ajusta el aspecto de «composición». */
.composition-add:disabled {
  opacity: .55;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (hover: hover) {
  /* Ajusta los colores y bordes de «composición». */
  .composition-add:not(:disabled):hover {
    background: var(--extra-hover, #d5efe3);
  }
}
.composition-reset,.composition-retry {
  background: none;
  border: 0;
  color: #2864b8;
  text-decoration: underline;
  cursor: pointer;
}
.quick-notes {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin: 14px 0;
}.quick-notes button {
  min-height: 36px;
  padding: 7px 12px;
  border-radius: 18px;
  border: 1px solid var(--custom-border);
  background: var(--custom-field);
  color: var(--custom-text);
  font: inherit;
  font-size: 13px;
}.quick-notes button:disabled {
  opacity: .55;
}
/* Ajusta los colores y bordes, el tamaño y el espacio de «composición». */
.composition-summary {
  padding: 12px;
  border-radius: 8px;
  background: #2864b80d;
  font-size: 14px;
  line-height: 1.5;
}.composition-summary .composition-change-list {
  list-style: none;
  margin: 6px 0;
  padding: 0;
}
.composition-change-list li {
  padding-block: 4px;
}
.composition-change-list li + li {
  border-top: 1px solid var(--custom-border);
}
.composition-substitution {
  display: grid;
  grid-template-columns: minmax(0,2fr) auto minmax(0,3fr);
  gap: 8px;
  align-items: baseline;
  overflow-wrap: anywhere;
}
.composition-substitution > span:first-child {
  color: var(--custom-muted);
}.composition-summary small {
  color: var(--custom-muted);
}
/* Ajusta los colores y bordes, el tamaño y el espacio de «producto · opciones · ventana». */
.product-options-dialog textarea {
  box-sizing: border-box;
  width: 100%;
  font: inherit;
  font-size: 16px;
  background: var(--custom-field);
  color: var(--custom-text);
  border: 1px solid var(--custom-border);
  border-radius: 8px;
  padding: 12px;
  line-height: 1.45;
}
.product-options-dialog .modal-quantity {
  margin: 16px 0 0;
  padding: 8px 12px;
  border-radius: 12px;
  background: var(--custom-field);
}
.product-options-dialog .modal-quantity label {
  font-size: 15px;
}
.product-options-dialog .quantity-control {
  min-width: 0;
  height: auto;
  gap: 4px;
  overflow: visible;
}
.product-options-dialog .quantity-control button,.product-options-dialog .quantity-control input {
  min-width: 44px;
  min-height: 44px;
  box-sizing: border-box;
}
.product-options-dialog .quantity-control input {
  width: 50px;
}
.product-options-dialog :is(button,input,select,textarea):focus-visible {
  outline: 2px solid #2864b8;
  outline-offset: 2px;
}
/* Ajusta el tamaño y el espacio de «producto · notas». */
.product-notes .quick-notes {
  margin: 0 0 10px;
}
.product-notes .quick-notes button {
  min-height: 44px;
}
.product-notes .notes-count {
  color: var(--custom-muted);
  font-size: 12px;
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «producto · ventana». */
.product-dialog-footer {
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  padding: 10px var(--dialog-spacing);
  background: var(--custom-field);
  border-top: 1px solid var(--custom-border);
}
.product-dialog-total {
  display: grid;
  gap: 2px;
  margin: 0;
  font-size: 12px;
  color: var(--custom-muted);
}
.product-dialog-total strong {
  font-size: 22px;
  color: var(--custom-text);
  font-variant-numeric: tabular-nums;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «producto · precio». */
.product-price-comparison {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
}
.product-dialog-intro .product-price-comparison {
  margin-top: 8px;
}
.product-dialog-intro .product-price-comparison strong {
  margin: 0;
}
/* Ajusta los colores y bordes de «producto · precio». */
.product-price-comparison del {
  color: var(--custom-muted);
}
.product-price-comparison .adjusted-price {
  color: var(--adjusted-price,#c81d34);
  font-weight: 700;
}
.product-dialog-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  max-width: 100%;
}
.product-dialog-actions button {
  min-height: 44px;
  padding: 8px 14px;
  font-size: 14px;
}
.product-dialog-actions .primary-button {
  flex: 1 0 auto;
}
.android-product-dialog .product-inline-total{
 margin-top:12px;
 padding:8px 12px;
 border:1px solid var(--custom-border);
 border-radius:10px;
 background:var(--custom-field);
}
.android-product-dialog .product-dialog-footer {
  padding-block: 6px;
  background: var(--custom-surface);
}
.android-product-dialog .product-dialog-actions {
  flex: 1 1 100%;
  justify-content: flex-end;
}
.android-product-dialog .product-dialog-actions button {
  min-height: 40px;
  padding: 4px 8px;
  font-size: 13px;
}
.android-product-dialog .product-dialog-actions :is(.primary-button,.secondary-button) {
  flex: 0 1 auto;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(max-width:480px){
 /* Ajusta el aspecto de «lote». */
 .dish-batch-item {
    flex-basis: 100%;
  }
 .dish-disclosure-toggle {
    padding-inline: 10px;
  }
 .dish-composition-content {
    padding-inline: 10px;
  }
 /* Ajusta la posición y la distribución de «composición · fila». */
 .composition-row {
    grid-template-columns: minmax(0,1fr) 72px 44px;
  }
 .product-dialog-actions {
    flex: 1 1 100%;
  }
 .product-dialog-actions button {
    padding-inline: 9px;
  }
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(max-height:420px){
 /* Ajusta el tamaño y el espacio de «producto · ventana». */
 .product-dialog-footer {
    padding-block: 6px;
  }
}
</style>
<style>
/* Ajusta el aspecto de «producto · opciones · ventana». */
html[data-theme="dark"] .product-options-dialog {
  --custom-surface: #252b39;
  --custom-field: #202632;
  --custom-border: #4b5870;
  --custom-text: #edf1f9;
  --custom-muted: #b1bfd4;
  --adjusted-price: #ff9aa9;
}
html[data-theme="dark"] .product-options-dialog :is(.composition-reset,.composition-retry) {
  color: #96baff;
}
html[data-theme="dark"] .product-options-dialog :is(.dish-batch-copy,.dish-batch-edit) {
  --batch-button-border: #40609a;
  --batch-button-background: #233957;
  --batch-button-hover: #2c476b;
  --batch-button-text: #c0d8ff;
}
html[data-theme="dark"] .product-options-dialog .dish-batch-add {
  --batch-button-border: #356354;
  --batch-button-background: #203d34;
  --batch-button-hover: #294d40;
  --batch-button-text: #a6e5cb;
}
html[data-theme="dark"] .product-options-dialog .composition-add {
  --extra-border: #356354;
  --extra-background: #203d34;
  --extra-text: #a6e5cb;
  --extra-hover: #294d40;
}
</style>

<style scoped>
/* Ajusta los colores y bordes, el tamaño y el espacio de «composición · mesa». */
.composition-table-wrap {
  min-width: 0;
  overflow: auto;
  border: 1px solid var(--custom-border);
  border-radius: 9px;
}
.composition-table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
  font-size: 14px;
  table-layout: auto;
}
.composition-table th {
  font-size: 12px;
  font-weight: 600;
  color: var(--custom-muted);
  background: var(--custom-field);
}
.composition-table :is(th,td) {
  padding: 10px 12px;
  vertical-align: middle;
}.composition-table tr+tr td {
  border-top: 1px solid var(--custom-border);
}
.composition-table td:first-child {
  overflow-wrap: anywhere;
  min-width: 0;
}.composition-table td strong {
  font-weight: 500;
}
/* Ajusta el tamaño y el espacio de «composición». */
.composition-portions {
  width: 65px;
  text-align: center;
}.composition-actions-cell {
  white-space: nowrap;
  width: 180px;
}
.composition-actions-cell button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 40px;
  padding: 7px 9px;
  border: 1px solid var(--custom-border);
  border-radius: 7px;
  font: inherit;
  font-size: 12px;
  background: var(--custom-field);
  cursor: pointer;
}.composition-actions-cell button+button {
  margin-left: 6px;
}
.composition-actions-cell svg {
  width: 15px;
  height: 15px;
}/* Ajusta los colores y bordes de «composición». */ .composition-change {
  color: #2864b8;
}.composition-delete {
  color: #df2341;
}.composition-mobile-portions {
  display: none;
}/* Ajusta los colores y bordes de «composición». */ .composition-empty {
  text-align: center;
  color: var(--custom-muted);
}
.composition-actions-cell button {
  min-height: 44px;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (hover:hover) {
 /* Ajusta el aspecto de «composición». */
 .composition-actions-cell button:hover,.product-dialog-header .dialog-close:hover {
    border-color: currentColor;
  }
}
.ingredient-replacement-dialog {
  box-sizing: border-box;
  max-height: calc(100dvh - 24px - env(safe-area-inset-top) - env(safe-area-inset-bottom));
  overflow: hidden;
  padding: 0;
  --replacement-spacing: 24px;
  border: 1px solid var(--custom-border,#d6deeb);
  border-radius: 16px;
  background: var(--custom-surface,#fff);
  color: var(--custom-text,#26364e);
  --custom-border: #d6deeb;
  --custom-surface: #fff;
  --custom-field: #f8fafc;
  --custom-text: #26364e;
  --custom-muted: #6f7d93;
}
.ingredient-replacement-dialog::backdrop {
  background: #080e1b80;
  backdrop-filter: blur(3px);
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de los elementos que coinciden con replacement-body. */
.replacement-body > header {
  position: relative;
  padding-right: 44px;
  margin-bottom: 18px;
}.ingredient-replacement-dialog h2 {
  font-size: 24px;
  margin: 0 0 6px;
}.ingredient-replacement-dialog p {
  font-size: 14px;
  line-height: 1.5;
  color: var(--custom-muted);
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «búsqueda». */
.extra-search {
  display: grid;
  gap: 6px;
  font-size: 14px;
  margin-bottom: 16px;
}.extra-search input {
  box-sizing: border-box;
  width: 100%;
  min-height: 44px;
  border: 1px solid var(--custom-border);
  border-radius: 8px;
  padding: 10px 12px;
  font: inherit;
  font-size: 16px;
  background: var(--custom-field);
  color: var(--custom-text);
}
.extra-search input:focus-visible {
  outline: 2px solid var(--custom-muted);
  outline-offset: 1px;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de los elementos que coinciden con extra-matrix. */
.extra-matrix {
  display: grid;
  grid-template-columns: repeat(3,minmax(0,1fr));
  gap: 12px;
}.extra-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 8px;
  padding: 10px;
  border: 1px solid var(--custom-border);
  border-radius: 12px;
  background: var(--custom-field);
  color: var(--custom-text);
  text-align: left;
  font: inherit;
  cursor: pointer;
  overflow-wrap: anywhere;
}.extra-card:hover {
  border-color: #2864b8;
  box-shadow: 0 0 0 1px #2864b8;
}.extra-card strong {
  font-size: 15px;
}.extra-card small {
  font-size: 12px;
  color: var(--custom-muted);
}.extra-card>span {
  font-weight: 700;
  color: #df2341;
}.extra-card :deep(.menu-photo) {
  width: 100%;
  height: 105px;
  border-radius: 8px;
}/* Ajusta la posición y la distribución, el tamaño y el espacio de los elementos que coinciden con extra-empty. */ .extra-empty {
  padding: 30px 12px;
  text-align: center;
  display: grid;
  gap: 8px;
}.extra-empty>svg {
  width: 32px;
  height: 32px;
  margin: auto;
}.ingredient-replacement-dialog footer button {
  min-height: 44px;
  padding: 10px 18px;
}
/* Ajusta los colores y bordes de los elementos que coinciden con extra-card. */
.extra-card[aria-pressed="true"] {
  border-color: var(--replacement-accent, #218264);
  box-shadow: inset 0 0 0 1px var(--replacement-accent, #218264);
  background: var(--replacement-selection, #e8f7ef);
}
.extra-card.extra-card-unavailable {
  border-color: var(--custom-border);
  background: var(--custom-field);
  color: var(--custom-muted);
  cursor: not-allowed;
  box-shadow: none;
}
.extra-card-unavailable :deep(.menu-photo) {
  filter: grayscale(1);
  opacity: .65;
}
.extra-card.extra-card-unavailable > span {
  color: var(--custom-muted);
}
.extra-card .extra-stock-badge {
  align-self: flex-start;
  padding: 3px 8px;
  border: 1px solid var(--custom-border);
  border-radius: 6px;
  color: var(--custom-text);
  font-weight: 700;
}
.extra-card .extra-stock-count {
  font-weight: 700;
}
.extra-card .extra-selected {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--replacement-label, #185c48);
  font-weight: 700;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «selección». */
.extra-selected svg {
  width: 16px;
  height: 16px;
  flex: none;
}
.replacement-layout {
  display: flex;
  flex-direction: column;
  max-height: calc(100dvh - 26px - env(safe-area-inset-top) - env(safe-area-inset-bottom));
}
.replacement-body {
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  padding: var(--replacement-spacing);
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «ingrediente · ventana». */
.ingredient-replacement-dialog footer {
  display: flex;
  flex: none;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
  padding: 10px var(--replacement-spacing);
  border-top: 1px solid var(--custom-border);
  background: var(--custom-field);
}
.ingredient-replacement-dialog footer button {
  border: 1px solid transparent;
  border-radius: 9px;
  font-weight: 600;
}
.replacement-back {
  background: var(--replacement-back-bg, #e8effc);
  color: var(--replacement-back-text, #254a87);
}
/* Ajusta los colores y bordes de los elementos que coinciden con replacement-confirm. */
.replacement-confirm {
  background: var(--replacement-confirm-bg, #15694f);
  color: #fff;
}
.replacement-confirm:disabled {
  opacity: .55;
  cursor: default;
}
.ingredient-replacement-dialog footer button:not(:disabled):hover {
  border-color: currentColor;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(max-width:550px){/* Ajusta la posición y la distribución de los elementos que coinciden con extra-matrix. */ .extra-matrix {
    grid-template-columns: repeat(2,minmax(0,1fr));
  }.ingredient-replacement-dialog {
    --replacement-spacing: 18px;
  }.composition-table :is(th,td) {
    padding: 8px;
  }/* Ajusta el tamaño y el espacio de «composición». */ .composition-actions-cell {
    width: auto;
  }.composition-actions-cell button {
    min-height: 44px;
  }}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(max-width:420px){/* Ajusta la posición y la distribución de «composición». */ .composition-portions {
    display: none;
  }.composition-mobile-portions {
    display: block;
    margin-top: 5px;
    font-size: 12px;
    color: var(--custom-muted);
  }.composition-actions-cell button span {
    display: none;
  }.composition-actions-cell button {
    width: 44px;
    padding: 0;
  }.composition-actions-cell svg {
    width: 18px;
    height: 18px;
  }}
</style>
<style>
/* Ajusta el aspecto de «ingrediente · ventana». */
html[data-theme="dark"] .ingredient-replacement-dialog {
  --custom-surface: #252b39;
  --custom-field: #202632;
  --custom-border: #4b5870;
  --custom-text: #edf1f9;
  --custom-muted: #b1bfd4;
}
html[data-theme="dark"] .ingredient-replacement-dialog {
  --replacement-accent: #78ceb0;
  --replacement-selection: #203e34;
  --replacement-label: #afe7d1;
  --replacement-back-bg: #263c60;
  --replacement-back-text: #c1d8ff;
  --replacement-confirm-bg: #1c775b;
}
html[data-theme="dark"] .composition-change {
  color: #96baff;
}
/* Ajusta los colores y bordes de «composición». */
html[data-theme="dark"] .composition-delete {
  color: #ff8c9e;
}
.product-options-dialog {
  --stock-alert-text: #a31b34;
  --stock-alert-background: #fff0f2;
}
html[data-theme="dark"] .product-options-dialog {
  --stock-alert-text: #ff9aab;
  --stock-alert-background: #412835;
}
.composition-stock-alert {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-block: 12px;
  padding: 12px;
  border-inline-start: 3px solid currentColor;
  border-radius: 8px;
  background: var(--stock-alert-background);
  color: var(--stock-alert-text);
}
.composition-stock-alert p {
  margin: 4px 0 0;
}
.composition-table .composition-stock-shortage > td {
  background: var(--stock-alert-background);
}
.composition-stock-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-block-start: 4px;
  color: var(--stock-alert-text);
  line-height: 1.4;
}
.composition-stock-alert svg, .composition-stock-note svg {
  width: 16px;
  height: 16px;
  flex: none;
}
.composition-table .composition-removal-error {
  display: block;
  margin-block-start: .25rem;
  color: #b4233c;
  white-space: normal;
  overflow-wrap: anywhere;
}
html[data-theme="dark"] .composition-table .composition-removal-error {
  color: #ff8c9e;
}
</style>
