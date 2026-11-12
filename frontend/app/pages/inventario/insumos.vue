<script setup>
import { drinkVolumeOptions, isBottledDrinkCategory } from '~/utils/softDrinkVolumes.js'
import { inventorySupplyUnits } from '~/utils/inventorySupplyUnits.js'
import { operationUuid } from '~/utils/operationUuid.js'
import IlustracionCategoriaInsumo from '~/components/inventario/IlustracionCategoriaInsumo.vue'
definePageMeta({middleware:['auth','inventory-read']})
useHead({title:'Insumos | FastRestaurant'})
const {session}=useAuth()
const route=useRoute()
const supplyReturn=useState('supply-edit-return',()=>null)
const minimumInput=ref(null),highlightMinimum=ref(false),minimumGuided=ref(false),returning=ref(false)
let openedProduct=null
async function returnToOrigin(){
 if(returning.value)return
 returning.value=true
 const origin=supplyReturn.value
 try{
  if(origin?.path){
   // A failed refresh must not trap a successfully saved edit in its dialog.
   let snapshot=origin.snapshot
   if(origin.minimumList){
    try{snapshot=await $fetch('/api/inventario')}catch{}
   }else if(origin.locationId){
    try{snapshot=await $fetch(`/api/inventario/ubicaciones/${encodeURIComponent(origin.locationId)}`)}catch{}
   }
   supplyReturn.value={...origin,snapshot,returning:true}
  }
  await navigateTo(origin?.path||'/inventario',{replace:true})
 }catch(error){
  returning.value=false
  formError.value=error.data?.message||'No se pudo regresar al inventario. Intenta nuevamente.'
 }
}

function finishEditor(){
 if(openedProduct&&supplyReturn.value?.path)return returnToOrigin()
 creating.value=false
 highlightMinimum.value=false
}
function closeCatalog(){
 if(saving.value||returning.value)return
 if(openedProduct&&supplyReturn.value?.path)return returnToOrigin()
 dialog.value.close()
}
function cancelEditor(){if(openedProduct&&supplyReturn.value?.path)return returnToOrigin();creating.value=false}
function cancelDialog(event){if(saving.value||returning.value||openedProduct&&supplyReturn.value?.path){event.preventDefault();if(!saving.value)closeCatalog()}}

const search=ref(''),listSearch=ref(''),selected=ref(null),dialog=ref(null),creating=ref(false),notice=ref(''),page=ref(1)
const {data:catalog,pending,error,refresh}=useInventoryRead('/api/inventario/insumos')
const saving=ref(false)
const supplierOpen=ref(false),supplierQuery=ref('')
const supplierMatches=computed(()=>(catalog.value?.suppliers||[]).filter(p=>p.nombre.toLocaleLowerCase().includes(supplierQuery.value.toLocaleLowerCase())))
function closeSupplierSearch(){setTimeout(()=>supplierOpen.value=false,150)}
const selectedStockMode=ref(null)
const stockModes=[{id:'bruto',name:'Insumos en bruto',label:'En bruto',description:'Productos clasificados para almacenamiento en bruto.'},{id:'porcionado',name:'Insumos porcionados',label:'Porcionado',description:'Productos clasificados para almacenamiento por porciones.'}]
const stockModeLabel=value=>value==='mixto'?'Híbrida':stockModes.find(mode=>mode.id===value)?.label||'Sin modalidad'
const modeCategories=mode=>visibleCategories.value.filter(category=>(['refrescos','alcoholicas'].includes(category.id)&&mode==='porcionado')||count(category.id,mode)>0)
function createInMode(mode){open(null,mode);create()}
const registrationTime=ref(null)
const registrationFormatter=computed(()=>new Intl.DateTimeFormat('es-HN',{
 dateStyle:'medium',timeStyle:'medium',timeZone:session.value?.sucursal.zonaHoraria || 'America/Tegucigalpa'
}))
let createRequest
const previewChanges=reactive(new Map())
const confirmationDialog=ref(null)
const confirmation=ref(null)
const editing=ref(null)
const pageSize=15
const codeOrder=new Intl.Collator('es',{numeric:true,sensitivity:'base'})
const products=computed(()=>(catalog.value?.products||[]).map(p=>({
  id:p.id, code:p.codigo, name:p.nombre, category:categoryKey(p.categoria),
  categoryName:p.categoria, unit:p.unidad_base, contentUnit:p.unidad_contenido, portionSize:p.contenido_presentacion, presentation:p.presentacion_tipo, perishable:p.perecedero, type:p.tipo,
  provider:p.proveedor??'', description:p.descripcion??'', version:p.version,
  stockMode:p.modalidad_stock, modeNeedsReview:p.modalidad_por_revisar, minimum:p.stock_minimo, stockVersion:p.stock_version, locations:p.ubicaciones,
  ...previewChanges.get(p.id)
 })).sort((a,b)=>codeOrder.compare(a.code,b.code)))
const canCreate=computed(()=>session.value?.permisos.includes('inventario.recibir'))
const canEdit=computed(()=>session.value?.permisos.includes('inventario.insumos.editar'))
const categories=[
 {id:'carnes',name:'Carnes',description:'Res, cerdo, pollo y otros cortes.',tone:'#e76c7c'},
 {id:'mariscos',name:'Mariscos',description:'Pescados, camarones, calamares y otros mariscos.',tone:'#e19a67'},
 {id:'lacteos',name:'Lácteos',description:'Leche, quesos, crema y derivados.',tone:'#9b9ce3'},
 {id:'verduras',name:'Verduras',description:'Vegetales y hortalizas para cocina.',tone:'#55b98c'},
 {id:'frutas',name:'Frutas',description:'Frutas frescas y pulpas.',tone:'#daa558'},
 {id:'enlatados',name:'Enlatados',description:'Conservas y alimentos enlatados.',tone:'#85a0bd'},
 {id:'bebidas',name:'Bebidas',description:'Agua, jugos y otras bebidas.',tone:'#6baac0'},
 {id:'alcoholicas',name:'Bebidas alcohólicas',description:'Cervezas, vinos y licores por envase y volumen.',tone:'#c4a272'},
 {id:'refrescos',name:'Refrescos',description:'Latas y botellas de refresco por presentación y volumen.',tone:'#e76c7c'},
 {id:'granos',name:'Granos básicos',description:'Arroz, frijoles, avena y otros granos.',tone:'#c4a272'},
 {id:'abarrotes',name:'Abarrotería',description:'Productos secos y suministros de despensa.',tone:'#ab94ce'},
 {id:'condimentos',name:'Condimentos',description:'Especias, sazonadores, salsas y aderezos.',tone:'#c58d62'},
 {id:'panificacion',name:'Panes y horneados',description:'Harinas, panes e ingredientes de panadería.',tone:'#c5a17c'},
 {id:'limpieza',name:'Limpieza',description:'Productos de limpieza, separados de alimentos.',tone:'#63b4b8'}
]
const normalize=value=>String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
function categoryKey(name){
 const key=normalize(name).trim()
 return ({'bebidas alcoholicas':'alcoholicas',pescados:'mariscos',pescado:'mariscos',panes:'panificacion','panes y horneados':'panificacion','granos basicos':'granos',abarroteria:'abarrotes'})[key]||key
}
const visibleCategories=computed(()=>categories.filter(c=>normalize(c.name+' '+c.description).includes(normalize(search.value))))
const count=(id,mode)=>products.value.filter(p=>p.category===id&&(!mode||p.stockMode===mode)&&!p.inactive).length
const form=reactive({name:'',category:'',provider:'',unit:'lb',perishable:true,conservation:'',description:'',minimum:'',portionSize:'',packSize:'',softDrinkVolume:'',stockMode:'bruto'})
const softDrink=computed(()=>isBottledDrinkCategory(form.category))
const volumeOptions=computed(()=>drinkVolumeOptions(form.category))
const beveragePack=computed(()=>editing.value?editing.value.unit==='UNIDAD'&&editing.value.presentation==='caja':form.category==='bebidas'&&['caja','carton'].includes(form.unit))
const portionCount=computed(()=>editing.value?editing.value.unit==='PORCION':form.stockMode==='porcionado'&&!beveragePack.value&&!softDrink.value)
const legacyPortioned=computed(()=>Boolean(editing.value&&form.stockMode==='porcionado'&&!portionCount.value&&!beveragePack.value&&!softDrink.value))
const minimumUnit=computed(()=>softDrink.value||beveragePack.value?'unidades':portionCount.value?'porciones':editing.value?.unit||form.unit)
const formUnits=computed(()=>inventorySupplyUnits(form.stockMode,form.category))
watch([()=>form.stockMode,()=>form.category],()=>{
 if(softDrink.value)form.stockMode='porcionado'
 if(!editing.value&&!formUnits.value.some(([unit])=>unit===form.unit))form.unit=formUnits.value[0]?.[0]||''
})
const formCategory=computed(()=>categories.find(category=>category.id===form.category))
const selectedCategory=computed(()=>categories.find(category=>category.id===selected.value))
const formError=ref('')
const matchesView=product=>(!selectedStockMode.value||product.stockMode===selectedStockMode.value)&&(!selected.value||(selected.value==='materia_prima'?product.type==='materia_prima':selected.value==='perecederos'?product.perishable:product.category===selected.value))
const selectedRows=computed(()=>products.value.filter(p=>matchesView(p)&&normalize([p.code,p.name,categories.find(c=>c.id===p.category)?.name||p.categoryName,p.provider,p.unit].join(' ')).includes(normalize(listSearch.value))))
const pages=computed(()=>Math.max(1,Math.ceil(selectedRows.value.length/pageSize)))
const visibleRows=computed(()=>selectedRows.value.slice((page.value-1)*pageSize,page.value*pageSize))
const title=computed(()=>selected.value==='perecederos'?'Productos perecederos':selected.value==='materia_prima'?'Materias primas':categories.find(c=>c.id===selected.value)?.name||'Todos los insumos')
const listDescription=computed(()=>selectedCategory.value?.description || ({
 perecederos:'Insumos identificados como perecederos en el catálogo.',
 materia_prima:'Ingredientes y materias primas utilizados en las preparaciones.'
})[selected.value] || 'Consulta las fichas de todas las categorías del catálogo.')
watch(creating,(isOpen,_,onCleanup)=>{
 if(!isOpen)return
 registrationTime.value=new Date()
 const clock=setInterval(()=>registrationTime.value=new Date(),1000)
 onCleanup(()=>clearInterval(clock))
})
watch(listSearch,()=>page.value=1,{flush:'sync'})
watch(pages,max=>page.value=Math.min(page.value,max))
function open(id=null,mode=null){selectedStockMode.value=mode;selected.value=id;creating.value=false;listSearch.value='';page.value=1;notice.value='';dialog.value.showModal()}
function create(){
 if(!dialog.value.open) open()
 creating.value=true
 editing.value=null
 createRequest=null
 formError.value=''
 notice.value=''
 Object.assign(form,{name:'',category:selectedCategory.value?.id||'',provider:'',unit:inventorySupplyUnits(selectedStockMode.value||'bruto',selectedCategory.value?.id||'')[0][0],perishable:true,conservation:'',description:'',minimum:'',portionSize:'',packSize:'',softDrinkVolume:'',stockMode:selectedStockMode.value||'bruto'})
}
function openEditor(product){
 if(!canEdit.value)return
 highlightMinimum.value=false
 editing.value=product
 const {name,category,provider='',unit,perishable,conservation='',description='',minimum,stockMode,portionSize}=product
 Object.assign(form,{name,category,provider,perishable,conservation,description,minimum:minimum??'',stockMode,portionSize:portionSize||'',softDrinkVolume:isBottledDrinkCategory(category)?String(Number(portionSize)):'',packSize:product.presentation==='caja'&&product.unit==='UNIDAD'?String(Number(portionSize)):'',unit:isBottledDrinkCategory(category)?'ml':product.presentation==='caja'&&product.unit==='UNIDAD'?'caja':product.unit==='PORCION'?({L:'L',ML:'ml'}[product.contentUnit]||product.contentUnit.toLowerCase()):unit})
 formError.value=''
 notice.value=''
 creating.value=true
}
watch([products,canEdit,()=>route.query.editar],async()=>{
 const id=route.query.editar
 if(!import.meta.client||!id||!canEdit.value||openedProduct===id)return
 const product=products.value.find(p=>p.id===id)
 if(!product)return
 await nextTick()
 if(!dialog.value)return
 openedProduct=id
 open()
 openEditor(product)
 await nextTick()
 if(route.query.campo==='minimo'){
  highlightMinimum.value=true
  minimumGuided.value=true
  minimumInput.value?.scrollIntoView({block:'center',behavior:'smooth'})
  minimumInput.value?.focus({preventScroll:true})
 }
},{immediate:true,flush:'post'})
function requestConfirmation(title,message,label,apply,allowed=canCreate){
 confirmation.value={title,message,label,apply,allowed:()=>allowed.value}
 confirmationDialog.value.showModal()
}
function confirmAction(){
 const request=confirmation.value
 confirmationDialog.value.close()
 if(request?.allowed())request.apply()
}
function updatePreview(product,changes){
 previewChanges.set(product.id,{...previewChanges.get(product.id),...changes})
}
function inactivatePreview(product){
 requestConfirmation('Inactivar insumo',`¿Deseas inactivar «${product.name}» en la vista previa?`,'Inactivar',()=>{
  updatePreview(product,{inactive:true})
  notice.value='Insumo inactivado en la vista previa.'
 })
}
function save(){
 if(!editing.value&&!softDrink.value&&selectedStockMode.value&&form.stockMode!==selectedStockMode.value){
  formError.value='La modalidad debe corresponder a la sección desde la que abriste el formulario.'
  return
 }
 if(!editing.value&&form.minimum===''){formError.value='Introduce el stock mínimo del insumo.';minimumInput.value?.focus();return}
 const name=form.name.trim()
 if(!name||!form.category){
  formError.value='Completa el nombre y selecciona una categoría.'
  return
 }
 if(softDrink.value&&!volumeOptions.value.some(([volume])=>volume===form.softDrinkVolume)){
  formError.value='Selecciona el volumen por envase.'
  return
 }
 if(!editing.value&&beveragePack.value&&(!/^\d{1,6}$/.test(form.packSize)||!/[1-9]/.test(form.packSize))){
  formError.value='Indica cuántas unidades contiene cada caja o cartón.'
  return
 }
 if(!editing.value&&portionCount.value&&(!/^\d{1,9}(?:\.\d{1,6})?$/.test(form.portionSize)||!/[1-9]/.test(form.portionSize))){
  formError.value='Indica el peso o volumen de cada porción, por ejemplo 8 onzas.'
  return
 }
 if(!legacyPortioned.value&&(portionCount.value||beveragePack.value||softDrink.value)&&form.minimum!==''&&!/^\d+$/.test(form.minimum.replace(/\.0+$/,''))){
  formError.value='El mínimo debe ser un número entero de '+minimumUnit.value+'.'
  return
 }
 if(form.minimum!==''&&!/^\d{1,14}(?:\.\d{1,6})?$/.test(form.minimum)){
  formError.value='Introduce un stock mínimo positivo o cero, con hasta seis decimales.'
  return
 }
 formError.value=''
 const changes={...form,name,minimum:legacyPortioned.value?'':form.minimum}
 if(editing.value){
  const {id,version,stockVersion}=editing.value
  requestConfirmation('Guardar cambios','¿Deseas guardar los cambios de este insumo?','Guardar cambios',
   ()=>saveEdit(id,{name,description:changes.description,provider:changes.provider,category:changes.category,perishable:changes.perishable,softDrinkVolume:softDrink.value?changes.softDrinkVolume:undefined,version,minimum:changes.minimum,stockVersion,stockMode:changes.stockMode}),canEdit)
  return
 }
 requestConfirmation('Crear insumo','¿Está seguro de que desea crear este insumo?','Crear insumo',()=>registerSupply(changes))
}
async function saveEdit(id,changes){
 if(saving.value)return
 saving.value=true
 try{
  await $fetch(`/api/inventario/insumos/${id}`,{
   method:'PATCH',headers:{'X-FastRestaurant-Request':'1'},body:changes
  })
  await returnToOrigin()
 }catch(error){
  formError.value=error.data?.message||'No se pudo confirmar la edición.'
  if(error.statusCode===409)await refresh({preserveData:true})
  await nextTick()
  dialog.value?.querySelector('[role="alert"]')?.scrollIntoView({block:'nearest',behavior:'smooth'})
 }finally{
  saving.value=false
 }
}
async function registerSupply(changes){
 if(saving.value)return
 saving.value=true
 try{
  const fingerprint=JSON.stringify(changes)
  if(createRequest?.fingerprint!==fingerprint)createRequest={fingerprint,operation:operationUuid()}
  const result=await $fetch('/api/inventario/insumos',{
   method:'POST',headers:{'X-FastRestaurant-Request':'1'},
   body:{...changes,operation:createRequest.operation}
  })
  await refresh({preserveData:true})
  const registeredAt=registrationFormatter.value.format(new Date(result.creado_en))
  const registered=`Se registró ${changes.name} (${result.codigo}) el ${registeredAt}.`
  notice.value=registered+(error.value
   ? ' Cierra el listado y reintenta la consulta del catálogo.'
   : ' Ya puedes seleccionarlo al cargar inventario.')
  listSearch.value=''
  creating.value=false
  const index=selectedRows.value.findIndex(product=>product.id===result.id)
  page.value=index<0?1:Math.floor(index/pageSize)+1
 }catch(error){
  formError.value=error.data?.message||'No se pudo confirmar el alta. Reintenta con los mismos datos.'
 }finally{
  saving.value=false
 }
}
</script>
<template>
 <EstructuraSistema v-if="session" v-model:search="search" view="inventario" search-placeholder="Buscar categoría de insumos…" search-label="Buscar categoría de insumos">
 <main class="inventory-main supply-catalog"><header class="supply-heading"><div><h1>Insumos</h1><p>Encuentra tus productos por categoría y organiza sus fichas en un solo lugar.</p></div><button v-if="canCreate" class="inventory-primary-button" @click="create">Registrar nuevo insumo</button></header>
 <p v-if="pending&&!catalog" role="status">Consultando catálogo…</p><p v-else-if="error" role="alert">{{ error }} <button class="inventory-secondary-button" @click="refresh()">Reintentar</button></p>
 <section class="supply-shortcuts" aria-label="Vistas del catálogo"><button @click="open()"><IconoAplicacion name="box"/><span>Todos los insumos<strong>{{ products.length }}</strong></span></button><button @click="open('perecederos')"><IconoAplicacion name="clock"/><span>Productos perecederos<strong>{{ products.filter(p=>p.perishable).length }}</strong></span></button><button @click="open('materia_prima')"><IconoAplicacion name="bag"/><span>Materias primas<strong>{{ products.filter(p=>p.type==='materia_prima').length }}</strong></span></button>
 </section>
 <section class="supply-categories"><header><div><h2>Insumos por modalidad de almacenamiento</h2><p>Consulta cada modalidad por categoría. Puedes cambiar su clasificación desde la ficha del insumo.</p></div></header>
  <section v-for="mode in stockModes" :key="mode.id" class="supply-mode-section" :aria-labelledby="`mode-${mode.id}`">
   <header class="supply-mode-heading"><div><h3 :id="`mode-${mode.id}`">{{ mode.name }}</h3><p>{{ mode.description }}</p></div><button v-if="canCreate" class="inventory-secondary-button" @click="createInMode(mode.id)">Registrar insumo</button></header>
   <div v-if="modeCategories(mode.id).length" class="supply-category-grid"><button v-for="category in modeCategories(mode.id)" :key="category.id" class="supply-category" :style="{'--category-color':category.tone}" @click="open(category.id,mode.id)"><div class="supply-category-top"><IlustracionCategoriaInsumo :kind="category.id"/><span>{{ count(category.id,mode.id) }} insumos</span></div><h3>{{ category.name }}</h3><p>{{ category.description }}</p><footer><span class="supply-category-action">Ver Insumos</span></footer></button></div>
   <p v-else class="supply-mode-empty">{{ search ? 'No hay categorías que coincidan con la búsqueda en esta modalidad.' : 'Todavía no hay insumos en esta modalidad.' }}</p>
  </section>
 </section>
 </main>

 <dialog ref="dialog" class="supply-dialog" :class="creating ? 'supply-dialog-editing' : 'supply-dialog-list'" @cancel="cancelDialog" @close="finishEditor" aria-labelledby="supply-dialog-title"><header class="supply-heading"><div><span class="supply-eyebrow">CATÁLOGO</span><h2 id="supply-dialog-title">{{ creating?(editing?'Editar insumo':'Registrar nuevo insumo'):title }}</h2><p>{{ creating?(editing?'Edita el nombre, la modalidad, las observaciones y el stock mínimo de la ficha.':'Registra la ficha para seleccionarla en una recepción de inventario.'):listDescription }}</p></div><button class="inventory-status-close" aria-label="Cerrar catálogo" :disabled="saving" @click="closeCatalog">×</button></header>
 <form v-if="creating" class="supply-form" @submit.prevent="save">
  <fieldset :disabled="saving" class="supply-form-fields">
  <div class="supply-form-category" :style="{'--category-color':formCategory?.tone}">
   <IlustracionCategoriaInsumo :kind="formCategory?.id"/>
   <strong>{{ formCategory?.name || editing?.categoryName || 'Selecciona una categoría' }}</strong>
  </div>
  <label>Nombre del producto *<input v-model="form.name" required maxlength="120" placeholder="Nombre del producto"/></label>
  <label>Categoría *<select v-model="form.category" :disabled="!editing && Boolean(selectedCategory)" required><option value="">Selecciona…</option><option v-if="editing && !formCategory" :value="form.category">{{ editing.categoryName }}</option><option v-for="c in categories" :key="c.id" :value="c.id">{{ c.name }}</option></select></label>
  <label class="supply-provider-search">Proveedor de referencia<input v-model="form.provider" maxlength="120" placeholder="Buscar proveedor…" autocomplete="off" role="combobox" :aria-expanded="supplierOpen" @focus="supplierQuery='';supplierOpen=true" @click="supplierOpen=true" @input="supplierQuery=form.provider;supplierOpen=true" @blur="closeSupplierSearch" @keydown.escape="supplierOpen=false"/><span v-if="supplierOpen" class="supply-provider-options" role="listbox"><button v-for="supplier in supplierMatches" :key="supplier.id" type="button" role="option" @mousedown.prevent @click="form.provider=supplier.nombre;supplierOpen=false"><strong>{{ supplier.nombre }}</strong><small>{{ supplier.codigo }}</small></button><span v-if="!supplierMatches.length">No hay proveedores coincidentes.</span></span></label>
  <label>Modalidad de almacenamiento *<select v-model="form.stockMode" :disabled="softDrink || (!editing && Boolean(selectedStockMode))" required><option v-if="editing?.stockMode==='mixto' && form.stockMode==='mixto'" value="mixto" disabled>Híbrida (existente)</option><option v-for="mode in stockModes" :key="mode.id" :value="mode.id">{{ mode.label }}</option></select><small>{{ softDrink ? 'Porcionado: cada lata o botella se cuenta como una unidad.' : !editing && selectedStockMode ? 'Modalidad fijada por la sección desde la que abriste el formulario.' : 'Clasifica el insumo; no convierte unidades ni existencias.' }}</small></label>
  <p v-if="editing?.modeNeedsReview" class="supply-mode-note">Modalidad inicial sugerida según la presentación de la ficha anterior. Confírmala al guardar.</p>
  <label v-if="softDrink">Volumen *<select v-model="form.softDrinkVolume" required><option value="">Selecciona una presentación…</option><option v-for="[volume,label] in volumeOptions" :key="volume" :value="volume">{{ label }}</option></select><small>El volumen corresponde a una lata o botella. El inventario y el mínimo se cuentan en unidades individuales. Si la ficha ya tiene recepciones, un volumen diferente requiere una ficha nueva.</small></label>
  <label v-if="portionCount && !softDrink">Peso, volumen o contenido por porción *<input v-model="form.portionSize" :disabled="Boolean(editing)" inputmode="decimal" maxlength="16" required placeholder="Ej. 8"/><small>Cada tamaño debe tener su propia ficha: res de 8 oz, arroz de 150 g, camarones de 6 oz, etc.</small></label>
  <label v-if="!softDrink">{{ portionCount ? 'Unidad del contenido de la porción' : 'Unidad de medida' }}<select v-model="form.unit" :disabled="Boolean(editing)" required><option v-if="editing && !formUnits.some(([unit])=>unit===form.unit)" :value="form.unit">{{ form.unit }} · Unidad actual</option><option v-for="[unit,label] in formUnits" :key="unit" :value="unit">{{ label }}</option></select><small v-if="editing">La unidad actual se conserva para mantener el historial y las existencias.</small><small v-else-if="!beveragePack && ['caja','carton'].includes(form.unit)">Se registra el número de cajas o cartones completos, sin convertir su contenido a peso, volumen ni unidades sueltas.</small></label>
  <label v-if="beveragePack">Unidades por caja o cartón *<input v-model="form.packSize" :disabled="Boolean(editing)" inputmode="numeric" maxlength="6" required placeholder="Ej. 24"/><small>El inventario y el mínimo se cuentan en unidades individuales. Ejemplo: 2 cajas de 24 = 48 unidades.</small></label>
  <p v-if="legacyPortioned" class="supply-mode-note">Esta ficha anterior controla existencias en {{ editing.unit }}, no porciones. Registra una ficha de porciones para definir su mínimo por cantidad; los saldos anteriores se conservan.</p>
  <p v-if="softDrink" class="supply-mode-note">Unidad de almacenamiento: <strong>Unidades</strong>. El volumen describe el contenido de cada envase.</p>
  <label>Stock mínimo ({{ minimumUnit }}){{ !editing ? ' *' : '' }}<input ref="minimumInput" :class="{'minimum-guided':minimumGuided,'minimum-attention':highlightMinimum}" :required="!editing" @input="highlightMinimum=false" :disabled="legacyPortioned" v-model="form.minimum" type="text" inputmode="decimal" maxlength="21" :placeholder="editing && editing.minimum == null ? 'Sin mínimo uniforme' : 'Ingresa el mínimo'" aria-describedby="supply-minimum-help"/>
   <small v-if="beveragePack || softDrink">Ejemplo: mínimo 50 = 50 latas o botellas individuales.</small><small v-if="portionCount">Ejemplo: mínimo 20 = 20 porciones de {{ form.portionSize || '…' }} {{ form.unit }} listas para usar.</small>
   <small id="supply-minimum-help">Se aplica a todas las ubicaciones activas de esta sucursal, en {{ minimumUnit }}. {{ editing ? 'Dejar vacío conserva los mínimos existentes.' : 'Obligatorio al crear el insumo; puedes indicar cero.' }}</small>
  </label>
  <div class="supply-perishable">
  <label class="supply-checkbox"><input v-model="form.perishable" type="checkbox"/>Producto perecedero</label>
  <label v-if="form.perishable && !editing" class="supply-conservation">Indicaciones de conservación<textarea v-model="form.conservation" rows="2" maxlength="300" placeholder="Ej. Mantener refrigerado según las indicaciones del fabricante."/></label>
  </div>
   <label>Observaciones<textarea v-model="form.description" rows="4" :maxlength="editing ? 815 : 500" placeholder="Comentarios sobre el producto…"/></label>
   <div class="supply-form-actions">
    <footer><button type="submit" class="inventory-primary-button">{{ saving ? 'Registrando…' : editing ? 'Guardar cambios' : 'Crear insumo' }}</button><button type="button" class="inventory-secondary-button" @click="cancelEditor">Cancelar</button></footer>
    <small>El lote, el vencimiento y el estado del producto se registran al recibir inventario.</small>
   </div>
  <p v-if="formError" class="supply-wide" role="alert">{{ formError }}</p>
  <dl v-if="registrationTime" class="supply-registration">
   <div><dt>Usuario responsable</dt><dd>{{ session.usuario.nombre }}</dd></div>
   <div><dt>Fecha y hora de registro</dt><dd><time :datetime="registrationTime.toISOString()">{{ registrationFormatter.format(registrationTime) }}</time></dd></div>
  </dl>
  </fieldset>
 </form>
 <section v-else class="supply-list-content">
  <div class="supply-list-tools">
   <input v-model="listSearch" type="search" aria-label="Buscar insumo" placeholder="Buscar por código, nombre, categoría o proveedor…"/>
   <button v-if="canCreate" class="inventory-primary-button" @click="create">Registrar nuevo insumo</button>
  </div>
  <p v-if="selectedStockMode" class="supply-mode-note">Modalidad: {{ stockModeLabel(selectedStockMode) }}</p>
  <p v-if="canCreate" class="supply-preview">La inactivación se aplica a la vista previa de este catálogo.</p>
  <p v-if="notice" class="supply-list-notice" role="status">{{ notice }}</p>
  <div class="supply-table supply-catalog-table" role="region" :aria-label="`Insumos de ${title}`" tabindex="0">
   <table>
    <thead>
     <tr><th scope="col">Código</th><th scope="col">Nombre</th><th scope="col">Categoría</th><th scope="col">Modalidad</th><th scope="col">Unidad</th><th scope="col">Stock mínimo</th><th scope="col">Proveedor de referencia</th><th scope="col">Perecedero</th><th v-if="canCreate || canEdit" scope="col">Acciones</th></tr>
    </thead>
    <tbody>
     <tr v-for="p in visibleRows" :key="p.id">
      <td><span class="supply-code">{{ p.code }}</span></td>
      <td><strong>{{ p.name }}</strong><small v-if="p.inactive" class="supply-row-status">Inactivo · vista previa</small></td>
      <td>{{ categories.find(c=>c.id===p.category)?.name || p.categoryName }}</td>
      <td>{{ stockModeLabel(p.stockMode) }}</td><td>{{ isBottledDrinkCategory(p.category)&&p.unit==='UNIDAD' ? `${Number(p.portionSize)} ml / unidad` : p.presentation==='caja'&&p.unit==='UNIDAD' ? `Caja/cartón de ${Number(p.portionSize)} unidades` : p.unit==='PORCION' ? `Porción de ${Number(p.portionSize)} ${p.contentUnit.toLowerCase()}` : p.unit }}</td><td>{{ p.minimum == null ? 'Sin mínimo uniforme' : new Intl.NumberFormat('es-HN',{maximumFractionDigits:6}).format(Number(p.minimum)) }}</td>
      <td>{{ p.provider || 'Sin definir' }}</td>
      <td>{{ p.perishable ? 'Sí' : 'No' }}</td>
      <td v-if="canCreate || canEdit">
       <div v-if="!p.inactive" class="supply-row-actions">
        <button v-if="canEdit" type="button" class="inventory-secondary-button" :aria-label="`Editar ${p.name}`" title="Editar insumo" @click="openEditor(p)">
         <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5M7 8h3M7 12h1M11 15l1-4 7-7a2 2 0 0 1 3 3l-7 7-4 1zM18 5l3 3"/></svg>
        </button>
        <button v-if="canCreate" type="button" class="inventory-secondary-button supply-inactivate" :aria-label="`Inactivar ${p.name}`" title="Inactivar insumo" @click="inactivatePreview(p)">
         <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/></svg>
        </button>
       </div>
      </td>
     </tr>
     <tr v-if="!visibleRows.length"><td :colspan="canCreate || canEdit ? 9 : 8"><div class="supply-list-empty"><IconoAplicacion name="box"/><h3>No hay insumos en esta vista</h3><p>Los insumos registrados aparecerán aquí según su categoría.</p></div></td></tr>
    </tbody>
   </table>
  </div>
  <PaginacionSistema v-model="page" :pages="pages" label="Paginación de insumos">
   <span aria-live="polite">{{ selectedRows.length ? (page-1)*pageSize+1 : 0 }}–{{ Math.min(page*pageSize,selectedRows.length) }} de {{ selectedRows.length }}</span>
  </PaginacionSistema>
 </section>
 </dialog>
 <dialog ref="confirmationDialog" class="supply-dialog supply-confirmation" aria-labelledby="supply-confirmation-title" aria-describedby="supply-confirmation-message" @close="confirmation=null">
  <h2 id="supply-confirmation-title" tabindex="-1" autofocus>{{ confirmation?.title }}</h2>
  <p id="supply-confirmation-message">{{ confirmation?.message }}</p>
  <footer>
   <button type="button" class="inventory-secondary-button" @click="confirmationDialog.close()">Cancelar</button>
   <button type="button" class="inventory-primary-button" @click="confirmAction">{{ confirmation?.label }}</button>
  </footer>
 </dialog>
 </EstructuraSistema>
</template>
<style scoped>
.supply-catalog,.supply-dialog{--supply-panel:#fff;--supply-soft:#f5f7fb;--supply-line:#e0e6ef;--supply-ink:#24344b;--supply-muted:#7c8ba2;color:var(--supply-ink)}
:global(html[data-theme=dark] .supply-catalog),:global(html[data-theme=dark] .supply-dialog){--supply-panel:#22232e;--supply-soft:#2b2e3e;--supply-line:#ffffff20;--supply-ink:#e4e8f0;--supply-muted:#b0b8c8}
.supply-heading{display:flex;justify-content:space-between;align-items:center;gap:18px;margin-bottom:22px}.supply-heading h1{font-size:clamp(26px,3vw,36px);margin:7px 0}.supply-heading h2{font-size:25px;margin:7px 0}.supply-heading p,.supply-categories header p{font-size:13px;color:var(--supply-muted);line-height:1.6;margin:6px 0}.supply-eyebrow{font-size:10px;letter-spacing:2px;font-weight:700;color:#ed142c}.supply-preview{display:flex;gap:10px;align-items:center;font-size:12px;color:var(--supply-muted);line-height:1.6;margin:0 0 22px}.supply-preview>span{border:1px solid var(--supply-line);padding:4px 9px;border-radius:7px;white-space:nowrap}
.supply-shortcuts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-bottom:24px}.supply-shortcuts button{display:flex;align-items:center;text-align:left;gap:14px;padding:16px;border:1px solid var(--supply-line);border-radius:12px;background:var(--supply-panel);color:var(--supply-ink);cursor:pointer}.supply-shortcuts svg{width:28px;height:28px;color:#ed142c}.supply-shortcuts span{font-size:12px}.supply-shortcuts strong{display:block;font-size:22px;margin-top:5px}.supply-categories{background:var(--supply-panel);border:1px solid var(--supply-line);border-radius:15px;padding:20px}.supply-categories>header{display:flex;justify-content:space-between;align-items:center;gap:15px;margin-bottom:18px}.supply-categories h2{font-size:20px}.supply-categories>header>span{font-size:12px;color:var(--supply-muted);white-space:nowrap}.supply-category-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:15px}.supply-category{display:flex;flex-direction:column;text-align:left;background:var(--supply-soft);border:1px solid var(--supply-line);border-radius:12px;padding:17px;color:var(--supply-ink);cursor:pointer;transition:transform .2s ease,border-color .2s ease}.supply-category:hover{transform:translateY(-3px);border-color:var(--category-color)}.supply-category:focus-visible{outline:2px solid #ed142c;outline-offset:3px}.supply-category-top{display:flex;align-items:start;justify-content:space-between;gap:8px}.supply-category svg{width:56px;height:56px;padding:9px;box-sizing:border-box;border-radius:14px;background:color-mix(in srgb,var(--category-color) 19%,var(--supply-panel));color:var(--category-color)}.supply-category-top>span{font-size:10px;border:1px solid var(--supply-line);padding:4px 7px;border-radius:15px;white-space:nowrap}.supply-category h3{font-size:16px;margin:12px 0 6px}.supply-category p{font-size:12px;line-height:1.6;color:var(--supply-muted);margin:0 0 16px}.supply-category footer{display:flex;justify-content:space-between;font-size:12px;padding-top:12px;border-top:1px solid var(--supply-line);margin-top:auto}.supply-dialog{width:min(1080px,95vw);max-height:92dvh;overflow:auto;padding:25px;border:1px solid var(--supply-line);border-radius:16px;background:var(--supply-panel)}.supply-dialog::backdrop{background:#050b18a6;backdrop-filter:blur(4px)}.supply-form{display:grid;grid-template-columns:1fr 1fr;gap:18px}.supply-form label{display:flex;flex-direction:column;gap:8px;font-size:12px}.supply-form :is(input,select,textarea),.supply-list-tools input{width:100%;min-width:0;min-height:40px;padding:10px 12px;background:var(--supply-soft);border:1px solid var(--supply-line);border-radius:8px;font:inherit;color:var(--supply-ink)}.supply-form textarea{resize:vertical}.supply-form .supply-checkbox{flex-direction:row;align-items:center}.supply-checkbox input{width:18px;height:18px;min-height:18px;accent-color:#ed142c}.supply-wide{grid-column:1/-1}.supply-form footer{display:flex;justify-content:flex-end;gap:10px}.supply-list-tools{display:flex;gap:12px;justify-content:space-between;margin-bottom:20px}.supply-list-tools input{max-width:530px;font-size:13px}.supply-table{overflow:auto;border:1px solid var(--supply-line);border-radius:11px}.supply-table table{border-collapse:collapse;width:100%;min-width:620px}.supply-table th{background:#ed142c;color:white;text-align:left;padding:13px;font-size:12px}.supply-table td{padding:13px;font-size:12px;border:1px solid var(--supply-line)}.supply-table tbody tr:nth-child(even){background:var(--supply-soft)}.supply-list-empty{text-align:center;padding:30px;white-space:normal}.supply-list-empty svg{width:35px;height:35px;color:var(--supply-muted)}.supply-list-empty h3{margin:10px 0}.supply-list-empty p{color:var(--supply-muted);line-height:1.6}
@media(max-width:1100px){.supply-category-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.supply-category{padding:13px}}
@media(max-width:700px){.supply-category-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.supply-heading{flex-wrap:wrap}.supply-dialog{padding:18px}.supply-category-top{flex-wrap:wrap}.supply-shortcuts{gap:8px}.supply-shortcuts button{flex-direction:column;align-items:start;padding:12px}.supply-form{grid-template-columns:1fr}.supply-list-tools{flex-wrap:wrap}.supply-preview{align-items:start}}
@media(max-width:390px){.supply-category-grid{gap:9px}.supply-category svg{width:65px;height:65px}.supply-category h3{font-size:14px}.supply-categories{padding:12px}}
@media(prefers-reduced-motion:reduce){.supply-category{transition:none}.supply-category:hover{transform:none}}
.supply-category-grid{grid-template-columns:repeat(4,minmax(0,1fr))}
.supply-category{padding:clamp(12px,1.4vw,20px);text-align:center}
.supply-category-top{position:relative;display:flex;justify-content:center;align-items:center;width:100%;padding-top:26px}
.supply-category-top>span{position:absolute;top:0;right:0}
.supply-category svg{width:clamp(60px,7vw,94px);height:clamp(60px,7vw,94px);padding:14px;border-radius:24px}
@media(max-width:740px){.supply-shortcuts,.supply-category-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
.supply-dialog-editing{width:min(620px,94vw)}
.supply-dialog .supply-eyebrow{font-size:16px}
.supply-form{grid-template-columns:minmax(0,1fr);padding:clamp(12px,2vw,22px);border:1px solid var(--supply-line);border-radius:12px}
.supply-dialog .supply-form select{height:40px}
.supply-form select:disabled{
 background:color-mix(in srgb,var(--supply-panel) 82%,gray);
 color:var(--supply-ink);
 opacity:1;
}
.supply-form-category{display:grid;justify-items:center;gap:8px;text-align:center}
.supply-form-category strong{font-size:2em;line-height:1.2;overflow-wrap:anywhere}
.supply-form-category svg{width:144px;height:144px;max-width:100%;padding:20px;border-radius:32px;color:var(--category-color,var(--supply-muted));background:var(--supply-soft)}
.supply-perishable{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.5fr);align-items:start;gap:12px}
.supply-perishable .supply-checkbox{min-height:40px}
.supply-form-actions{display:grid;gap:10px}
.supply-form-actions footer{flex-wrap:wrap}
.supply-form-actions small{color:var(--supply-muted)}
@media(max-width:480px){.supply-perishable{grid-template-columns:minmax(0,1fr)}}
.supply-confirmation{width:min(440px,94vw);box-sizing:border-box;border-top:3px solid #ed142c}
.supply-confirmation h2{font-size:21px;margin:0}
.supply-confirmation h2:focus{outline:none}
.supply-confirmation p{color:var(--supply-muted);line-height:1.5;margin:12px 0 22px}
.supply-confirmation footer{display:flex;justify-content:center;flex-wrap:wrap;gap:10px}
.supply-catalog-table table{min-width:740px}
.supply-catalog-table th{background:var(--supply-soft);color:var(--supply-ink);border-bottom:2px solid #ed142c}
.supply-catalog-table td{border-width:0 0 1px;overflow-wrap:anywhere}
.supply-catalog-table tr:last-child td{border-bottom:0}
.supply-code{display:inline-block;padding:4px 7px;border:1px solid var(--supply-line);border-radius:6px;background:var(--supply-soft);white-space:nowrap;font-weight:600}
.supply-row-status{display:block;color:var(--supply-muted);margin-top:4px}
.supply-row-actions{display:flex;gap:6px}
.supply-row-actions button{display:grid;place-items:center;width:34px;height:34px;min-height:34px;padding:0}
.supply-row-actions svg{width:17px;height:17px}
@media(pointer:coarse){.supply-row-actions button{width:44px;height:44px}}
.supply-row-actions .supply-inactivate{color:#ed142c}
.supply-list-notice{padding:10px 12px;border-inline-start:3px solid #ed142c;border-radius:6px;background:var(--supply-soft);margin-bottom:14px;font-size:13px}


.supply-form-fields{display:grid;gap:18px;min-width:0;padding:0;border:0;margin:0}
.supply-dialog{overscroll-behavior:contain}
.supply-dialog-list{box-sizing:border-box;height:min(700px,92dvh)}
.supply-dialog-list[open]{display:flex;flex-direction:column}
.supply-list-content{display:flex;flex-direction:column;flex:1;min-height:0}
.supply-list-content .supply-catalog-table{flex:1;min-height:140px;overscroll-behavior:contain}
.supply-list-content .supply-catalog-table table{table-layout:fixed}
.supply-registration{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 24px;margin:0;padding-top:14px;border-top:1px solid var(--supply-line);font-size:13px}
.supply-registration > div:last-child{text-align:right}
.supply-registration dt{color:var(--supply-muted)}
.supply-registration dd{margin:4px 0 0;font-weight:600;overflow-wrap:anywhere}
.supply-category footer{justify-content:center}
.supply-category-action{display:inline-flex;align-items:center;justify-content:center;background:#ed142c;color:#fff;border:1px solid #ed142c;border-radius:8px;padding:10px 20px;min-height:44px;font-weight:600}
.supply-category:hover .supply-category-action{background:#d70f25}
.supply-form label small{color:var(--supply-muted);line-height:1.5}
.supply-mode-section + .supply-mode-section{border-top:1px solid var(--supply-line);margin-top:26px;padding-top:24px}
.supply-mode-heading{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:18px;flex-wrap:wrap}
.supply-mode-heading h3{margin:0;font-size:clamp(20px,2vw,28px)}
.supply-mode-heading p,.supply-mode-empty,.supply-mode-note{color:var(--supply-muted);font-size:13px;line-height:1.6}
.supply-mode-heading p{margin:6px 0 0}
.supply-catalog-table table{min-width:960px}
.supply-provider-search{position:relative}.supply-provider-options{position:absolute;top:100%;left:0;right:0;z-index:5;max-height:240px;overflow:auto;background:var(--supply-input,#292d3e);border:1px solid #64748b;border-radius:8px;padding:6px}.supply-provider-options button{display:grid;width:100%;text-align:left;background:transparent;color:inherit;border:0;padding:12px;cursor:pointer}.supply-provider-options button:hover,.supply-provider-options button:focus-visible{background:#ed142c22}.supply-provider-options small{display:block}
.supply-dialog input.minimum-guided:focus-visible{outline:none;box-shadow:none}
.supply-dialog input.minimum-guided.minimum-attention{outline:3px solid #ed242e;outline-offset:4px}
</style>
