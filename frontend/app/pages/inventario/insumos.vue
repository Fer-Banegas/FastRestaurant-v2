<script setup>
import { vInventoryNumber } from '~/utils/inventoryNumericInput'
import { drinkVolumeOptions, isBottledDrinkCategory } from '~/utils/softDrinkVolumes.js'
import { inventorySupplyUnits } from '~/utils/inventorySupplyUnits.js'
import { compatibleConservation, conservationOptions } from '~/utils/inventoryConservation'
import { compatibleInventoryMode } from '~/utils/inventoryStorageMode'
import { operationUuid } from '~/utils/operationUuid.js'
import IlustracionCategoriaInsumo from '~/components/inventario/IlustracionCategoriaInsumo.vue'
definePageMeta({middleware:['auth','inventory-read']})
useHead({title:'Insumos | FastRestaurant'})
const {session}=useAuth()
const route=useRoute()
const receiptSupply=useState('receipt-supply-return',()=>null)
const receiptOrigin=computed(()=>{
 const user=session.value
 const owner=user?JSON.stringify([user.empresa,user.sucursal.nombre,user.usuario.identificador]):''
 return route.query.desde==='recepcion'&&receiptSupply.value?.owner===owner?receiptSupply.value:null
})
async function returnToReceipt(){
 if(receiptOrigin.value)await navigateTo(receiptOrigin.value.returnPath,{replace:true})
}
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
const {data:catalog,pending,error,refresh,initialRead}=useInventoryRead('/api/inventario/insumos')
const saving=ref(false)
const selectedStockMode=ref(null)
const stockModes=[{id:'bruto',name:'Insumos en Bruto',label:'En bruto',description:'Productos clasificados para almacenamiento en bruto.'},{id:'porcionado',name:'Insumos Porcionados',label:'Porcionado',description:'Productos clasificados para almacenamiento por porciones.'}]
const availableStockModes=computed(()=>receiptOrigin.value
 ? stockModes.filter(mode=>compatibleInventoryMode(receiptOrigin.value.mode,mode.id))
 : stockModes)
const stockModeLabel=value=>value==='mixto'?'Híbrida':stockModes.find(mode=>mode.id===value)?.label||'Sin modalidad'
const modeCategories=mode=>visibleCategories.value.filter(category=>category.previewMode
 ? category.previewMode===mode&&!categoryOverrides[category.id]?.inactive
 : (['refrescos','alcoholicas'].includes(category.id)&&mode==='porcionado')||count(category.id,mode)>0)
const mixedStockMode = { id: 'mixto', name: 'Insumos Mixtos', description: 'Productos con modalidad híbrida.' }
const catalogModes = computed(() => [...availableStockModes.value, mixedStockMode].filter(mode =>
 !receiptOrigin.value || compatibleInventoryMode(receiptOrigin.value.mode, mode.id)))
const catalogModeIndex = ref(0)
const catalogMode = computed(() => catalogModes.value[catalogModeIndex.value] || catalogModes.value[0])
const catalogPanel = ref(null)
useTabPanelMotion(catalogMode, catalogPanel)

watch(catalogModes, modes => {
 catalogModeIndex.value = Math.max(0, Math.min(catalogModeIndex.value, modes.length - 1))
})

function navigateCatalogModes(event) {
 const count = catalogModes.value.length
 if (!count) return
 const index = catalogModeIndex.value
 const next = {
  ArrowLeft: (index - 1 + count) % count,
  ArrowRight: (index + 1) % count,
  Home: 0,
  End: count - 1,
 }[event.key]
 if (next === undefined) return
 event.preventDefault()
 catalogModeIndex.value = next
 event.currentTarget.querySelectorAll('[role="tab"]')[next]?.focus()
}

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
  stockMode:p.modalidad_stock, conservationTypes:p.tipos_conservacion, modeNeedsReview:p.modalidad_por_revisar, minimum:p.stock_minimo, stockVersion:p.stock_version, locations:p.ubicaciones,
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
const previewCategories=ref([])
const categoryManager=ref(null)
const categoryManagerMode=ref(null)
const categoryName=ref('')
const categorySearch=ref('')
const categoryCreating=ref(false)
const categoryEditing=ref(null), categoryDetails=ref(null)
const categoryCreateButton=ref(null), categoryNameInput=ref(null), categoryBackButton=ref(null)
let categoryActionTrigger
const categoryNotice=ref('')
const categoryDraft=reactive({mode:'',conservation:[],unit:'',comments:''})
const categoryOverrides=reactive({})
const categoryModes=[...stockModes,{...mixedStockMode,label:'Mixto'}]
const categoryModeLabel=mode=>categoryModes.find(item=>item.id===mode)?.label||'Sin definir'
const categoryUnits=computed(()=>inventorySupplyUnits(categoryDraft.mode))
watch(()=>categoryDraft.mode,()=>{
 if(!categoryUnits.value.some(([unit])=>unit===categoryDraft.unit))categoryDraft.unit=''
})
const categoryCode=(prefix,index)=>`CAT-${prefix}-${String(index).padStart(3,'0')}`
const nextCategoryCode=computed(()=>categoryCode('N',previewCategories.value.length+1))
const managedCategories=computed(()=>[
 ...categoryModes.flatMap(({id:mode})=>categories.flatMap((category,index)=>{
  if(!products.value.some(p=>p.category===category.id&&p.stockMode===mode) &&
   !(mode==='porcionado'&&['refrescos','alcoholicas'].includes(category.id)))return []
  return [{...category,id:`base-${mode}-${category.id}`,mode,code:categoryCode(mode[0].toUpperCase(),index+1)}]
 })),
 ...previewCategories.value.map(category=>({...category,mode:category.previewMode}))
].map(category=>({...category,...categoryOverrides[category.id]})))
const categoriesInMode=computed(()=>managedCategories.value.filter(c=>c.mode===categoryManagerMode.value?.id))
const categoryRows=computed(()=>categoriesInMode.value
 .filter(c=>normalize(`${c.code} ${c.name}`).includes(normalize(categorySearch.value.trim()))))
const categoryNameKey=name=>normalize(name.trim().replace(/\s+/g,' '))
const maxCategoryConservation=2
const duplicateCategory=computed(()=>{
 const key=categoryNameKey(categoryName.value)
 if(!key)return false
 const edited=categoryEditing.value
 // Existing catalog categories can already appear in several modalities.
 const keepsName=edited && categoryNameKey(edited.name)===key
 if(!keepsName && categories.some(c=>categoryNameKey(c.name)===key))return true
 if(keepsName && edited.mode===categoryDraft.mode)return false
 return managedCategories.value.some(c=>c.id!==edited?.id &&
  (!keepsName || c.mode===categoryDraft.mode) && categoryNameKey(c.name)===key)
})
const categoryReady=computed(()=>Boolean(categoryName.value.trim() && !duplicateCategory.value &&
 categoryDraft.conservation.length>0 && categoryDraft.conservation.length<=maxCategoryConservation &&
 categoryUnits.value.some(([unit])=>unit===categoryDraft.unit)))
function showCategoryForm(category=null,event=null){
 categoryActionTrigger=event?.currentTarget
 categoryEditing.value=category
 Object.assign(categoryDraft,{mode:category?.mode||categoryManagerMode.value?.id,
  conservation:[...(category?.conservation||[])],unit:category?.unit||'',comments:category?.comments||''})
 categoryName.value=category?.name||''
 categoryNotice.value=''
 categoryCreating.value=true
 nextTick(()=>categoryNameInput.value?.focus())
}
function showCategoryDetails(category,event){
 categoryActionTrigger=event.currentTarget
 categoryDetails.value=category
 nextTick(()=>categoryBackButton.value?.focus())
}
function showCategoryList(){
 categoryCreating.value=false
 categoryDetails.value=null
 nextTick(()=>{
  if(categoryActionTrigger?.isConnected)categoryActionTrigger.focus()
  else categoryCreateButton.value?.focus()
  categoryActionTrigger=null
 })
}
const categoryOptionLabels=(values,options)=>options.filter(([value])=>values?.includes(value)).map(([,label])=>label).join(', ')||'Sin definir'
const categoryUnitLabel=category=>inventorySupplyUnits(category.mode).find(([value])=>value===category.unit)?.[1]||'Sin definir'
function openCategoryManager(){
 if(!canCreate.value || !catalogMode.value)return
 categoryManagerMode.value=catalogMode.value
 categoryCreating.value=false
 categoryDetails.value=null
 categorySearch.value=''
 categoryNotice.value=''
 categoryManager.value?.showModal()
}
function savePreviewCategory(){
 if(!canCreate.value || !categoryReady.value)return
 const name=categoryName.value.trim().replace(/\s+/g,' ')
 const {mode,unit,conservation,comments}=categoryDraft
 const changes={name,mode,unit,conservation:[...conservation],comments:comments.trim()}
 const edited=categoryEditing.value
 if(edited){
  categoryOverrides[edited.id]={...categoryOverrides[edited.id],...changes}
  const preview=previewCategories.value.find(category=>category.id===edited.id)
  if(preview)Object.assign(preview,changes,{previewMode:mode})
 }else{
  const code=nextCategoryCode.value
  previewCategories.value.push({...changes,id:code,code,description:'Categoría de prueba',tone:'#85a0bd',previewMode:mode})
 }
 categoryManagerMode.value=categoryModes.find(item=>item.id===mode)
 categorySearch.value=''
 categoryNotice.value=edited?`Se actualizó «${name}» en esta vista previa.`:`Se creó «${name}» en esta vista previa.`
 showCategoryList()
}
function togglePreviewCategory(category){
 if(!canCreate.value)return
 categoryOverrides[category.id]={...categoryOverrides[category.id],inactive:!category.inactive}
 categoryNotice.value=`«${category.name}»: ${category.inactive?'activa':'inactiva'} en esta vista previa.`
}
const visibleCategories=computed(()=>[...categories,...previewCategories.value].filter(c=>normalize(c.name+' '+c.description).includes(normalize(search.value))))
const count=(id,mode)=>products.value.filter(p=>p.category===id&&(!mode||p.stockMode===mode)&&!p.inactive).length
const form=reactive({name:'',category:'',provider:'',unit:'lb',perishable:true,conservation:'',conservationTypes:[],description:'',minimum:'',portionSize:'',packSize:'',softDrinkVolume:'',stockMode:'bruto'})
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
const formCategories=computed(()=>!editing.value && selectedStockMode.value && selectedStockMode.value!=='porcionado'
 ? categories.filter(category=>!isBottledDrinkCategory(category.id))
 : categories)
const formCategory=computed(()=>categories.find(category=>category.id===form.category))
const selectedCategory=computed(()=>[...categories,...previewCategories.value].find(category=>category.id===selected.value))
const formError=ref('')
const duplicateNameMessage='Ya existe un insumo creado con este nombre.'
const rejectedName=ref('')
const supplyNameKey=name=>name.trim().replace(/\s+/g,' ').toLowerCase()
const duplicateName=computed(()=>{
 const name=supplyNameKey(form.name)
 if(!name||editing.value&&name===supplyNameKey(editing.value.name))return false
 return rejectedName.value===name||products.value.some(product=>product.id!==editing.value?.id&&supplyNameKey(product.name)===name)
})
const matchesView=product=>(!selectedStockMode.value||product.stockMode===selectedStockMode.value)&&(!selected.value||(selected.value==='materia_prima'?product.type==='materia_prima':selected.value==='perecederos'?product.perishable:product.category===selected.value))
const selectedRows=computed(()=>products.value.filter(p=>matchesView(p)&&normalize([p.code,p.name,categories.find(c=>c.id===p.category)?.name||p.categoryName,p.provider,p.unit].join(' ')).includes(normalize(listSearch.value))))
const pages=computed(()=>Math.max(1,Math.ceil(selectedRows.value.length/pageSize)))
const visibleRows=computed(()=>selectedRows.value.slice((page.value-1)*pageSize,page.value*pageSize))
const title=computed(()=>selected.value==='perecederos'?'Productos perecederos':selected.value==='materia_prima'?'Materias primas':selectedCategory.value?.name||'Todos los insumos')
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
 const stockMode=selectedStockMode.value||availableStockModes.value[0]?.id||'bruto'
 Object.assign(form,{name:'',category:selectedCategory.value?.id||'',provider:'',unit:inventorySupplyUnits(stockMode,selectedCategory.value?.id||'')[0][0],perishable:true,conservation:'',conservationTypes:[],description:'',minimum:'',portionSize:'',packSize:'',softDrinkVolume:'',stockMode})
}
function openEditor(product){
 if(!canEdit.value)return
 highlightMinimum.value=false
 editing.value=product
 const {name,category,provider='',unit,perishable,conservation='',description='',minimum,stockMode,portionSize}=product
 Object.assign(form,{name,category,provider,perishable,conservation,conservationTypes:[...(product.conservationTypes||[])],description,minimum:minimum??'',stockMode,portionSize:portionSize||'',softDrinkVolume:isBottledDrinkCategory(category)?String(Number(portionSize)):'',packSize:product.presentation==='caja'&&product.unit==='UNIDAD'?String(Number(portionSize)):'',unit:isBottledDrinkCategory(category)?'ml':product.presentation==='caja'&&product.unit==='UNIDAD'?'caja':product.unit==='PORCION'?({L:'L',ML:'ml'}[product.contentUnit]||product.contentUnit.toLowerCase()):unit})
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
 if(duplicateName.value)return
 if(form.conservationTypes.length<1||form.conservationTypes.length>2){
  formError.value='Selecciona uno o dos tipos de conservación.'
  return
 }
 if(!editing.value&&receiptOrigin.value &&
   !compatibleConservation(receiptOrigin.value.conservationEnforced,receiptOrigin.value.conservationType,form.conservationTypes)){
  formError.value='Selecciona el tipo de conservación de la ubicación de la recepción.'
  return
 }
 if(!editing.value&&selectedStockMode.value&&form.stockMode!==selectedStockMode.value){
  formError.value='La modalidad debe corresponder a la sección desde la que abriste el formulario.'
  return
 }
 if(!editing.value&&form.minimum===''){formError.value='Introduce el stock mínimo del insumo.';minimumInput.value?.focus();return}
 if(!editing.value&&receiptOrigin.value&&!compatibleInventoryMode(receiptOrigin.value.mode,form.stockMode)){
  formError.value='Selecciona una modalidad compatible con la ubicación de la recepción.'
  return
 }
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
   ()=>saveEdit(id,{name,description:changes.description,provider:changes.provider,category:changes.category,perishable:changes.perishable,softDrinkVolume:softDrink.value?changes.softDrinkVolume:undefined,version,minimum:changes.minimum,stockVersion,stockMode:changes.stockMode,conservationTypes:changes.conservationTypes}),canEdit)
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
  if(error.data?.message===duplicateNameMessage)rejectedName.value=supplyNameKey(changes.name)
  else formError.value=error.data?.message||'No se pudo confirmar la edición.'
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
  if(receiptOrigin.value){
   receiptOrigin.value.productId=result.id
   receiptOrigin.value.notice=`Se creó el insumo «${changes.name}» (${result.codigo}).`
   creating.value=false
   dialog.value?.close()
   await returnToReceipt()
   return
  }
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
  if(error.data?.message===duplicateNameMessage)rejectedName.value=supplyNameKey(changes.name)
  else formError.value=error.data?.message||'No se pudo confirmar el alta. Reintenta con los mismos datos.'
 }finally{
  saving.value=false
 }
}
await initialRead
</script>
<template>
 <EstructuraSistema v-if="session" v-model:search="search" view="inventario" search-placeholder="Buscar categoría de insumos…" search-label="Buscar categoría de insumos">
 <main class="inventory-main supply-catalog"><header class="supply-heading"><div><h1>Insumos</h1><p>Encuentra tus productos por categoría y organiza sus fichas en un solo lugar.</p></div><div class="supply-actions"><button v-if="receiptOrigin" type="button" class="inventory-secondary-button" @click="returnToReceipt">Volver a la carga</button></div></header>
 <p v-if="pending&&!catalog" role="status">Consultando catálogo…</p><p v-else-if="error" role="alert">{{ error }} <button class="inventory-secondary-button" @click="refresh()">Reintentar</button></p>
 <section class="supply-shortcuts" aria-label="Vistas del catálogo"><button @click="open()"><IconoAplicacion name="box"/><span>Todos los insumos<strong>{{ products.length }}</strong></span></button><button @click="open('perecederos')"><IconoAplicacion name="clock"/><span>Productos perecederos<strong>{{ products.filter(p=>p.perishable).length }}</strong></span></button><button @click="open('materia_prima')"><IconoAplicacion name="bag"/><span>Materias primas<strong>{{ products.filter(p=>p.type==='materia_prima').length }}</strong></span></button>
 </section>
 <section class="supply-categories"><header><div><h2>Insumos por Modalidad de Almacenamiento</h2><p>Consulta cada modalidad por categoría. Puedes cambiar su clasificación desde la ficha del insumo.</p></div>
  <div v-if="canCreate && catalogMode" class="supply-actions supply-category-actions">
   <button type="button" class="inventory-secondary-button" aria-label="Administrar categorías" title="Administrar categorías" @click="openCategoryManager"><IconoAplicacion name="settings"/></button>
   <button type="button" class="inventory-primary-button" @click="createInMode(catalogMode.id)">Registrar nuevo insumo</button>
  </div>
 </header>
  <div class="configuration-tabs-scroll supply-mode-tabs">
   <div class="configuration-tabs" role="tablist" aria-label="Modalidades de insumos"
    :style="{ '--selected-tab': catalogModeIndex, '--tab-count': catalogModes.length }"
    @keydown="navigateCatalogModes">
    <button v-for="(mode, index) in catalogModes" :id="`supply-tab-${mode.id}`" :key="mode.id"
     type="button" role="tab" aria-controls="supply-mode-panel" :aria-selected="catalogModeIndex === index"
     :tabindex="catalogModeIndex === index ? 0 : -1" @click="catalogModeIndex = index">{{ mode.name }}</button>
   </div>
  </div>
  <section v-if="catalogMode" id="supply-mode-panel" ref="catalogPanel" role="tabpanel" tabindex="0"
   :aria-labelledby="`supply-tab-${catalogMode.id}`">
   <header class="supply-mode-heading"><div><h3 :id="`mode-${catalogMode.id}`">{{ catalogMode.name }}</h3><p>{{ catalogMode.description }}</p></div></header>
   <div v-if="modeCategories(catalogMode.id).length" class="supply-category-grid"><button v-for="category in modeCategories(catalogMode.id)" :key="category.id" class="supply-category" :style="{'--category-color':category.tone}" @click="open(category.id,catalogMode.id)"><div class="supply-category-top"><IlustracionCategoriaInsumo :kind="category.id"/><span>{{ count(category.id,catalogMode.id) }} insumos</span></div><h3>{{ category.name }}</h3><p>{{ category.description }}</p><footer><span class="supply-category-action">Ver Insumos</span></footer></button></div>
   <p v-else class="supply-mode-empty">{{ search ? 'No hay categorías que coincidan con la búsqueda en esta modalidad.' : 'Todavía no hay insumos en esta modalidad.' }}</p>
  </section>
 </section>
 </main>

 <dialog ref="categoryManager" class="supply-dialog supply-category-manager" :class="{'supply-category-manager-form':categoryDetails, 'supply-category-manager-editing':categoryCreating}" aria-labelledby="supply-category-manager-title">
  <header class="supply-heading">
   <div><h2 id="supply-category-manager-title">{{ categoryCreating ? (categoryEditing ? 'Editar categoría' : 'Nueva categoría') : categoryDetails ? 'Detalles de la categoría' : 'Administrar categorías' }}</h2><p v-if="categoryCreating">{{ categoryModes.find(mode=>mode.id===categoryDraft.mode)?.name }}</p><p v-else>{{ categoryManagerMode?.name }} · Vista previa</p></div>
   <button type="button" class="inventory-status-close" aria-label="Cerrar administración de categorías" @click="categoryManager.close()">×</button>
  </header>
  <form v-if="categoryCreating" class="supply-form" @submit.prevent="savePreviewCategory">
   <label>Código de la categoría<input :value="categoryEditing?.code || nextCategoryCode" readonly tabindex="-1"></label>
   <label>Nombre de la categoría *
    <input ref="categoryNameInput" v-model="categoryName" maxlength="80" required :aria-invalid="duplicateCategory" :aria-describedby="duplicateCategory ? 'supply-category-duplicate' : undefined">
    <small v-if="duplicateCategory" id="supply-category-duplicate" role="status">Ya existe una categoría con este nombre.</small>
   </label>
   <label>Modalidad de almacenamiento *
    <select v-model="categoryDraft.mode" required><option v-for="mode in categoryModes" :key="mode.id" :value="mode.id">{{ mode.label }}</option></select>
   </label>
   <fieldset class="supply-manager-options" aria-describedby="category-conservation-limit">
    <legend>Tipos de conservación permitidos *</legend>
    <small id="category-conservation-limit">Selecciona una o dos opciones.</small>
    <label v-for="[value,label] in conservationOptions" :key="value"><input v-model="categoryDraft.conservation" type="checkbox" :value="value" :disabled="categoryDraft.conservation.length >= maxCategoryConservation && !categoryDraft.conservation.includes(value)">{{ label }}</label>
   </fieldset>
   <label>Unidad de medida *
    <select v-model="categoryDraft.unit" required><option value="" disabled>Selecciona una unidad…</option><option v-for="[value,label] in categoryUnits" :key="value" :value="value">{{ label }}</option></select>
   </label>
   <label>Comentarios<textarea v-model="categoryDraft.comments" rows="3" maxlength="300"></textarea></label>
   <footer class="supply-actions">
    <button type="button" class="inventory-secondary-button" @click="showCategoryList">Cancelar</button>
    <button type="submit" class="inventory-primary-button" :disabled="!categoryReady">{{ categoryEditing ? 'Guardar cambios' : 'Crear categoría' }}</button>
   </footer>
  </form>
  <section v-else-if="categoryDetails">
   <dl class="supply-category-details">
    <dt>Código</dt><dd>{{ categoryDetails.code }}</dd>
    <dt>Nombre</dt><dd>{{ categoryDetails.name }}</dd>
    <dt>Modalidad de almacenamiento</dt><dd>{{ categoryModeLabel(categoryDetails.mode) }}</dd>
    <dt>Conservación permitida</dt><dd>{{ categoryOptionLabels(categoryDetails.conservation,conservationOptions) }}</dd>
    <dt>Unidad de medida</dt><dd>{{ categoryUnitLabel(categoryDetails) }}</dd>
    <dt>Comentarios</dt><dd>{{ categoryDetails.comments || '—' }}</dd>
    <dt>Estado</dt><dd>{{ categoryDetails.inactive ? 'Inactiva' : 'Activa' }}</dd>
   </dl>
   <button ref="categoryBackButton" type="button" class="inventory-secondary-button" @click="showCategoryList">Volver al listado</button>
  </section>
  <section v-else class="inventory-list-panel inventory-detail-list supply-catalog-table supply-manager-list" aria-labelledby="supply-category-list-title">
   <div class="supply-list-heading">
    <h3 id="supply-category-list-title" class="inventory-list-title">Listado de categorías</h3>
    <button ref="categoryCreateButton" type="button" class="inventory-primary-button" @click="showCategoryForm()">Nueva categoría</button>
   </div>
   <p v-if="categoryNotice" class="supply-list-notice" role="status">{{ categoryNotice }}</p>
   <div class="supply-list-tools"><input v-model="categorySearch" type="search" aria-label="Buscar categoría" placeholder="Buscar por código o nombre…"></div>
   <div class="supply-table-scroll" role="region" aria-label="Tabla de categorías" tabindex="0">
    <table class="inventory-list-table">
     <thead><tr><th scope="col">Código</th><th scope="col">Nombre</th><th scope="col">Modalidad de almacenamiento</th><th scope="col">Conservación permitida</th><th scope="col">Unidad de medida</th><th scope="col">Comentarios</th><th scope="col">Acciones</th></tr></thead>
     <tbody>
      <tr v-for="category in categoryRows" :key="category.id">
       <td class="supply-code">{{ category.code }}</td><td><strong>{{ category.name }}</strong><small v-if="category.inactive" class="supply-row-status">Inactiva</small></td>
       <td>{{ categoryModeLabel(category.mode) }}</td>
       <td>{{ categoryOptionLabels(category.conservation,conservationOptions) }}</td>
       <td>{{ categoryUnitLabel(category) }}</td>
       <td>{{ category.comments || '—' }}</td>
       <td><div class="supply-row-actions">
        <button type="button" class="inventory-secondary-button" :aria-label="`Ver detalles de ${category.name}`" title="Ver detalles" @click="showCategoryDetails(category,$event)"><IconoAplicacion name="eye"/></button>
        <button type="button" class="inventory-secondary-button" :aria-label="`Editar ${category.name}`" title="Editar" @click="showCategoryForm(category,$event)"><IconoAplicacion name="edit"/></button>
        <button type="button" class="inventory-secondary-button" :class="{'supply-inactivate':!category.inactive}" :aria-label="`${category.inactive?'Reactivar':'Inactivar'} ${category.name}`" :title="category.inactive?'Reactivar':'Inactivar'" @click="togglePreviewCategory(category)"><IconoAplicacion :name="category.inactive?'refresh':'ban'"/></button>
       </div></td>
      </tr>
      <tr v-if="!categoryRows.length"><td colspan="7">No hay categorías que coincidan en esta modalidad.</td></tr>
     </tbody>
    </table>
   </div>
   <p class="supply-manager-total"><strong>Total de categorías: {{ categoriesInMode.length }}</strong><span v-if="categorySearch.trim()"> · Mostrando {{ categoryRows.length }}</span></p>
  </section>
 </dialog>

 <dialog ref="dialog" class="supply-dialog" :class="{ 'supply-dialog-editing': creating, 'supply-dialog-registering': creating && !editing, 'supply-dialog-list': !creating }" @cancel="cancelDialog" @close="finishEditor" aria-labelledby="supply-dialog-title"><header class="supply-heading"><div><span class="supply-eyebrow">CATÁLOGO</span><h2 id="supply-dialog-title">{{ creating?(editing?'Editar insumo':'Registrar nuevo insumo'):title }}</h2><p>{{ creating?(editing?'Edita el nombre, la modalidad, las observaciones y el stock mínimo de la ficha.':'Registra la ficha para seleccionarla en una recepción de inventario.') :listDescription }}</p>
  <p v-if="!creating && selectedStockMode">Modalidad: {{ stockModeLabel(selectedStockMode) }}</p>
 </div><button class="inventory-status-close" aria-label="Cerrar catálogo" :disabled="saving" @click="closeCatalog">×</button></header>
 <form v-if="creating" class="supply-form" @submit.prevent="save">
  <fieldset :disabled="saving" class="supply-form-fields">
  <div class="supply-form-category" :style="{'--category-color':formCategory?.tone}">
   <IlustracionCategoriaInsumo :kind="formCategory?.id"/>
   <strong>{{ formCategory?.name || editing?.categoryName || 'Selecciona una categoría' }}</strong>
  </div>
  <label>Nombre del producto *<input v-model="form.name" required maxlength="120" placeholder="Nombre del producto" :aria-invalid="duplicateName || undefined" :aria-describedby="duplicateName ? 'supply-duplicate-name' : undefined"/><small v-if="duplicateName" id="supply-duplicate-name" class="supply-duplicate-name" role="status">{{ duplicateNameMessage }}</small></label>
  <label>Categoría *<select v-model="form.category" :disabled="!editing && Boolean(selectedCategory)" required><option value="">Selecciona…</option><option v-if="editing && !formCategory" :value="form.category">{{ editing.categoryName }}</option><option v-for="c in formCategories" :key="c.id" :value="c.id">{{ c.name }}</option></select></label>
  <label class="supply-provider-search">Proveedor de referencia<SelectorProveedor v-model="form.provider" :options="catalog?.suppliers || []" label="Proveedor de referencia" /></label>
  <label>Modalidad de almacenamiento *<select v-model="form.stockMode" :disabled="softDrink || (!editing && Boolean(selectedStockMode))" required><option v-if="form.stockMode==='mixto'" value="mixto" :disabled="Boolean(editing)">Híbrida</option><option v-for="mode in (editing ? stockModes : availableStockModes)" :key="mode.id" :value="mode.id">{{ mode.label }}</option></select><small>{{ softDrink ? 'Porcionado: cada lata o botella se cuenta como una unidad.' : !editing && selectedStockMode ? 'Modalidad fijada por la sección desde la que abriste el formulario.' : 'Clasifica el insumo; no convierte unidades ni existencias.' }}</small></label>
  <fieldset class="supply-conservation-options">
   <legend>Tipos de conservación permitidos *</legend>
   <small>Selecciona una o dos opciones.</small>
   <label v-for="[value,label] in conservationOptions" :key="value" class="supply-conservation-option">
    <input v-model="form.conservationTypes" type="checkbox" :value="value"
     :disabled="form.conservationTypes.length>=2 && !form.conservationTypes.includes(value)">
    {{ label }}
   </label>
  </fieldset>
  <p v-if="editing?.modeNeedsReview" class="supply-mode-note">Modalidad inicial sugerida según la presentación de la ficha anterior. Confírmala al guardar.</p>
  <label v-if="softDrink">Volumen *<select v-model="form.softDrinkVolume" required><option value="">Selecciona una presentación…</option><option v-for="[volume,label] in volumeOptions" :key="volume" :value="volume">{{ label }}</option></select><small>El volumen corresponde a una lata o botella. El inventario y el mínimo se cuentan en unidades individuales. Si la ficha ya tiene recepciones, un volumen diferente requiere una ficha nueva.</small></label>
  <label v-if="portionCount && !softDrink">Peso, volumen o contenido por porción *<input v-inventory-number v-model="form.portionSize" :disabled="Boolean(editing)" inputmode="decimal" maxlength="16" required placeholder="Ej. 8"/><small>Cada tamaño debe tener su propia ficha: res de 8 oz, arroz de 150 g, camarones de 6 oz, etc.</small></label>
  <label v-if="!softDrink">{{ portionCount ? 'Unidad del contenido de la porción' : 'Unidad de medida' }}<select v-model="form.unit" :disabled="Boolean(editing)" required><option v-if="editing && !formUnits.some(([unit])=>unit===form.unit)" :value="form.unit">{{ form.unit }} · Unidad actual</option><option v-for="[unit,label] in formUnits" :key="unit" :value="unit">{{ label }}</option></select><small v-if="editing">La unidad actual se conserva para mantener el historial y las existencias.</small><small v-else-if="!beveragePack && ['caja','carton'].includes(form.unit)">Se registra el número de cajas o cartones completos, sin convertir su contenido a peso, volumen ni unidades sueltas.</small></label>
  <label v-if="beveragePack">Unidades por caja o cartón *<input v-inventory-number v-model="form.packSize" :disabled="Boolean(editing)" inputmode="numeric" maxlength="6" required placeholder="Ej. 24"/><small>El inventario y el mínimo se cuentan en unidades individuales. Ejemplo: 2 cajas de 24 = 48 unidades.</small></label>
  <p v-if="legacyPortioned" class="supply-mode-note">Esta ficha anterior controla existencias en {{ editing.unit }}, no porciones. Registra una ficha de porciones para definir su mínimo por cantidad; los saldos anteriores se conservan.</p>
  <p v-if="softDrink" class="supply-mode-note">Unidad de almacenamiento: <strong>Unidades</strong>. El volumen describe el contenido de cada envase.</p>
  <label>Stock mínimo ({{ minimumUnit }}){{ !editing ? ' *' : '' }}<input v-inventory-number ref="minimumInput" :class="{'minimum-guided':minimumGuided,'minimum-attention':highlightMinimum}" :required="!editing" @input="highlightMinimum=false" :disabled="legacyPortioned" v-model="form.minimum" type="text" :inputmode="portionCount||beveragePack||softDrink?'numeric':'decimal'" maxlength="21" :placeholder="editing && editing.minimum == null ? 'Sin mínimo uniforme' : 'Ingresa el mínimo'" aria-describedby="supply-minimum-help"/>
   <small v-if="beveragePack || softDrink">Ejemplo: mínimo 50 = 50 latas o botellas individuales.</small><small v-if="portionCount">Ejemplo: mínimo 20 = 20 porciones de {{ form.portionSize || '…' }} {{ form.unit }} listas para usar.</small>
   <small id="supply-minimum-help">Se aplica a todas las ubicaciones activas de esta sucursal, en {{ minimumUnit }}. {{ editing ? 'Dejar vacío conserva los mínimos existentes.' : 'Obligatorio al crear el insumo; puedes indicar cero.' }}</small>
  </label>
  <div class="supply-perishable">
  <label class="supply-checkbox"><input v-model="form.perishable" type="checkbox"/>Producto perecedero</label>
  <label v-if="form.perishable && !editing" class="supply-conservation">Indicaciones de conservación<textarea v-model="form.conservation" rows="4" maxlength="300" placeholder="Ej. Mantener refrigerado según las indicaciones del fabricante."/></label>
  </div>
   <label>Observaciones<textarea v-model="form.description" rows="4" :maxlength="editing ? 815 : 500" placeholder="Comentarios sobre el producto…"/></label>
   <div class="supply-form-actions">
    <footer><button type="submit" class="inventory-primary-button" :disabled="saving || duplicateName">{{ saving ? 'Registrando…' : editing ? 'Guardar cambios' : 'Crear insumo' }}</button><button type="button" class="inventory-secondary-button" @click="cancelEditor">Cancelar</button></footer>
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
  <p v-if="notice" class="supply-list-notice" role="status">{{ notice }}</p>
  <section class="inventory-list-panel inventory-detail-list supply-catalog-table" aria-labelledby="supply-list-title">
   <div class="supply-list-heading">
    <h3 id="supply-list-title" class="inventory-list-title">Listado de insumos</h3>
    <button v-if="canCreate && !selectedCategory?.previewMode && selectedStockMode !== 'mixto'" type="button" class="inventory-primary-button" @click="create">Registrar nuevo insumo</button>
   </div>
  <div class="supply-list-tools">
   <input v-model="listSearch" type="search" aria-label="Buscar insumo" placeholder="Buscar por código, nombre, categoría o proveedor…"/>
  </div>
   <div class="supply-table-scroll" role="region" :aria-label="`Insumos de ${title}`" tabindex="0">
   <table class="inventory-list-table">
    <thead>
     <tr><th scope="col">Código</th><th scope="col">Nombre</th><th scope="col">Categoría</th><th scope="col">Modalidad</th><th scope="col">Unidad</th><th scope="col">Stock mínimo</th><th scope="col">Proveedor de referencia</th><th scope="col">Perecedero</th><th v-if="canCreate || canEdit" scope="col">Acciones</th></tr>
    </thead>
    <tbody>
     <tr v-for="p in visibleRows" :key="p.id">
      <td class="supply-code">{{ p.code }}</td>
      <td><strong>{{ p.name }}</strong><small v-if="p.inactive" class="supply-row-status">Inactivo · vista previa</small></td>
      <td>{{ categories.find(c=>c.id===p.category)?.name || p.categoryName }}</td>
      <td>{{ stockModeLabel(p.stockMode) }}<small v-if="!p.conservationTypes" class="supply-row-status">Conservación pendiente</small></td><td>{{ isBottledDrinkCategory(p.category)&&p.unit==='UNIDAD' ? `${Number(p.portionSize)} ml / unidad` : p.presentation==='caja'&&p.unit==='UNIDAD' ? `Caja/cartón de ${Number(p.portionSize)} unidades` : p.unit==='PORCION' ? `Porción de ${Number(p.portionSize)} ${p.contentUnit.toLowerCase()}` : p.unit }}</td><td>{{ p.minimum == null ? 'Sin mínimo uniforme' : new Intl.NumberFormat('es-HN',{maximumFractionDigits:6}).format(Number(p.minimum)) }}</td>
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
  </section>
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
.supply-conservation-options {
  min-width: 0;
  margin: 0;
  border: 0;
  padding: 0;
}
.supply-form .supply-conservation-options .supply-conservation-option {
  display: flex;
  align-items: center;
  flex-direction: row;
  gap: .65rem;
  min-height: 2.75rem;
}
.supply-form .supply-conservation-options input[type="checkbox"] {
  width: 1.15rem;
  min-height: 0;
  height: 1.15rem;
  padding: 0;
  flex-shrink: 0;
  accent-color: var(--primary, #d41432);
}

.supply-catalog,.supply-dialog{--supply-panel:#fff;--supply-soft:#f5f7fb;--supply-line:#e0e6ef;--supply-ink:#24344b;--supply-muted:#7c8ba2;color:var(--supply-ink)}
:global(html[data-theme=dark] .supply-catalog),:global(html[data-theme=dark] .supply-dialog){--supply-panel:#22232e;--supply-soft:#2b2e3e;--supply-line:#ffffff20;--supply-ink:#e4e8f0;--supply-muted:#b0b8c8}
.supply-actions{display:flex;flex-wrap:wrap;gap:10px}
.supply-heading{display:flex;justify-content:space-between;align-items:center;gap:18px;margin-bottom:22px}.supply-heading h1{font-size:clamp(26px,3vw,36px);margin:7px 0}.supply-heading h2{font-size:25px;margin:7px 0}.supply-heading p,.supply-categories header p{font-size:13px;color:var(--supply-muted);line-height:1.6;margin:6px 0}.supply-eyebrow{font-size:10px;letter-spacing:2px;font-weight:700;color:#ed142c}.supply-preview{display:flex;gap:10px;align-items:center;font-size:12px;color:var(--supply-muted);line-height:1.6;margin:0 0 22px}.supply-preview>span{border:1px solid var(--supply-line);padding:4px 9px;border-radius:7px;white-space:nowrap}
.supply-shortcuts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-bottom:24px}.supply-shortcuts button{display:flex;align-items:center;text-align:left;gap:14px;padding:16px;border:1px solid var(--supply-line);border-radius:12px;background:var(--supply-panel);color:var(--supply-ink);cursor:pointer}.supply-shortcuts svg{width:28px;height:28px;color:#ed142c}.supply-shortcuts span{font-size:12px}.supply-shortcuts strong{display:block;font-size:22px;margin-top:5px}.supply-categories{background:var(--supply-panel);border:1px solid var(--supply-line);border-radius:15px;padding:20px}.supply-categories>header{display:flex;justify-content:space-between;align-items:center;gap:15px;margin-bottom:18px}.supply-categories > header{flex-wrap:wrap}
.supply-categories > header > div:first-child{flex:1 1 26rem;min-width:0}
.supply-categories > header h2{margin:0}
.supply-category-actions{margin-inline-start:auto;justify-content:flex-end}
.supply-category-actions svg{width:1.25rem;height:1.25rem}
dialog.supply-category-manager{width:min(68rem, calc(100% - 2rem));box-sizing:border-box}
dialog.supply-category-manager-form{width:min(38rem, calc(100% - 2rem))}
.supply-category-manager{padding-block-start:16px}
.supply-category-manager .supply-heading{margin-bottom:14px;flex-wrap:nowrap}
.supply-category-manager .supply-heading h2{margin:0;font-size:clamp(1.65rem,3.4vw,2.2rem);line-height:1.15}
.supply-category-manager .supply-heading p{font-size:1rem}
dialog.supply-category-manager-editing{width:min(29rem, calc(100% - 2rem));padding:clamp(16px,2.5vw,24px)}
.supply-category-manager-editing .supply-heading{align-items:flex-start;gap:10px;margin-bottom:14px}
.supply-category-manager-editing .supply-heading p{margin:4px 0 0;line-height:1.35}
.supply-category-manager-editing .supply-form{width:100%;box-sizing:border-box;padding:0;border:0;gap:12px}
.supply-category-manager-editing .supply-form :is(input,select,textarea):focus-visible {
 outline:2px solid var(--supply-muted);
 outline-offset:-2px;
}
.supply-category-manager-editing .supply-form input[readonly]:focus-visible {outline:none}
.supply-category-manager-editing .supply-manager-options small{color:var(--supply-muted);margin-bottom:2px}
.supply-category-manager-editing .supply-manager-options label:has(input:disabled){color:var(--supply-muted)}
.supply-category-manager .supply-form label{font-size:.875rem}
.supply-category-manager .supply-form :is(input,select,textarea){box-sizing:border-box}
.supply-category-manager .supply-manager-options{display:grid;gap:0}
.supply-category-manager .supply-manager-options label{min-height:44px}
.supply-category-details{display:grid;gap:4px;margin:0 0 1rem;overflow-wrap:anywhere}
.supply-category-details dt{font-weight:700}
.supply-category-details dd{margin:0 0 8px}
.supply-manager-list th:nth-child(7){width:1%}
.supply-manager-total{margin:12px 0 0;padding:10px 12px;border-radius:8px;background:var(--supply-soft)}
.supply-category-manager .supply-heading > button{flex-shrink:0}
.supply-manager-list td{overflow-wrap:anywhere}
.supply-manager-options{display:flex;flex-wrap:wrap;gap:4px 16px;min-width:0;margin:0;padding:8px 0 0;border:0}
.supply-manager-options legend{font-weight:700}
.supply-form .supply-manager-options label{flex-direction:row;align-items:center;min-height:44px}
.supply-form .supply-manager-options input{flex:none;width:18px;height:18px;min-height:0;padding:0;accent-color:#ed142c}
.supply-categories h2{font-size:clamp(24px,2.35vw,33px)}.supply-categories>header>span{font-size:12px;color:var(--supply-muted);white-space:nowrap}.supply-category-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:15px}.supply-category{display:flex;flex-direction:column;text-align:left;background:var(--supply-soft);border:1px solid var(--supply-line);border-radius:12px;padding:17px;color:var(--supply-ink);cursor:pointer;transition:transform .2s ease,border-color .2s ease}.supply-category:hover{transform:translateY(-3px);border-color:var(--category-color)}.supply-category:focus-visible{outline:2px solid #ed142c;outline-offset:3px}.supply-category-top{display:flex;align-items:start;justify-content:space-between;gap:8px}.supply-category svg{width:56px;height:56px;padding:9px;box-sizing:border-box;border-radius:14px;background:color-mix(in srgb,var(--category-color) 19%,var(--supply-panel));color:var(--category-color)}.supply-category-top>span{font-size:10px;border:1px solid var(--supply-line);padding:4px 7px;border-radius:15px;white-space:nowrap}.supply-category h3{font-size:16px;margin:12px 0 6px}.supply-category p{font-size:12px;line-height:1.6;color:var(--supply-muted);margin:0 0 16px}.supply-category footer{display:flex;justify-content:space-between;font-size:12px;padding-top:12px;border-top:1px solid var(--supply-line);margin-top:auto}.supply-dialog{width:min(1080px,95vw);max-height:92dvh;overflow:auto;padding:25px;border:1px solid var(--supply-line);border-radius:16px;background:var(--supply-panel)}.supply-dialog::backdrop{background:#050b18a6;backdrop-filter:blur(4px)}.supply-form{display:grid;grid-template-columns:1fr 1fr;gap:18px}.supply-form label{display:flex;flex-direction:column;gap:8px;font-size:12px}.supply-form :is(input,select,textarea),.supply-list-tools input{width:100%;min-width:0;min-height:40px;padding:10px 12px;background:var(--supply-soft);border:1px solid var(--supply-line);border-radius:8px;font:inherit;color:var(--supply-ink)}.supply-form textarea{resize:vertical}.supply-form .supply-checkbox{flex-direction:row;align-items:center}.supply-checkbox input{width:18px;height:18px;min-height:18px;accent-color:#ed142c}.supply-wide{grid-column:1/-1}.supply-form footer{display:flex;justify-content:flex-end;gap:10px}.supply-list-tools{display:flex;gap:12px;justify-content:space-between;margin-bottom:20px}.supply-list-tools input{max-width:530px;font-size:13px}.supply-list-empty{text-align:center;padding:30px;white-space:normal}.supply-list-empty svg{width:35px;height:35px;color:var(--supply-muted)}.supply-list-empty h3{margin:10px 0}.supply-list-empty p{color:var(--supply-muted);line-height:1.6}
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
.supply-dialog-editing{width:min(500px,94vw)}
.supply-dialog-registering{width:min(550px,94vw)}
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
.supply-catalog-table {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  min-height: 140px;
  container-type: inline-size;
  border-color: var(--inventory-detail-outline, var(--border-color, var(--supply-line)));
  color: var(--text-primary, var(--supply-ink));
}

.supply-table-scroll {
  overflow: auto;
  overscroll-behavior: contain;
}

.supply-catalog-table table { min-width: 810px; }
.supply-catalog-table :is(th, td) { padding: 9px clamp(6px, .7cqi, 12px); }
.supply-catalog-table tbody td { font-size: clamp(12px, 1.2cqi, 16px); }
.supply-catalog-table th:first-child { width: 10%; }
.supply-catalog-table th:nth-child(2),
.supply-catalog-table th:nth-child(7) { width: 16%; }
.supply-catalog-table th:nth-child(9) { width: 108px; }
.supply-code { white-space: nowrap; }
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
.supply-dialog-list .supply-heading { margin-bottom: 14px; flex-wrap: nowrap; }
.supply-dialog-list .supply-heading > div { min-width: 0; overflow-wrap: anywhere; }
.supply-dialog-list .supply-heading h2 { font-size: 34px; line-height: 1.2; }
.supply-dialog-list .supply-heading p,
.supply-dialog-editing .supply-heading p { font-size: 16px; margin-block: 4px; }
.supply-dialog-editing .supply-heading h2 { font-size: clamp(28px, 5vw, 34px); line-height: 1.2; }
.supply-dialog-list .supply-heading > button { flex-shrink: 0; }
.supply-list-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  margin-bottom: 10px;
}
.supply-list-heading .inventory-list-title { margin: 0; }
.supply-catalog-table .supply-list-tools { margin-bottom: 8px; }
.supply-catalog-table .supply-list-tools input { padding-inline: 9px; font-size: 15px; }
.supply-dialog-editing .supply-form-fields {
  width: 100%;
  max-width: 380px;
  justify-self: center;
}
.supply-dialog-editing .supply-form label { font-size: 15px; }
.supply-dialog-editing .supply-form small { font-size: 13px; }
.supply-conservation-options legend { font-size: 16px; font-weight: 700; }
.supply-form .supply-perishable { grid-template-columns: minmax(0, 1fr); }
.supply-conservation textarea { min-height: 108px; }
.supply-dialog-list[open]{display:flex;flex-direction:column}
.supply-list-content{display:flex;flex-direction:column;flex:1;min-height:0}
.supply-registration{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 24px;margin:0;padding-top:14px;border-top:1px solid var(--supply-line);font-size:13px}
.supply-registration > div:last-child{text-align:right}
.supply-registration dt{color:var(--supply-muted)}
.supply-registration dd{margin:4px 0 0;font-weight:600;overflow-wrap:anywhere}
.supply-category footer{justify-content:center}
.supply-category-action{display:inline-flex;align-items:center;justify-content:center;background:#ed142c;color:#fff;border:1px solid #ed142c;border-radius:8px;padding:10px 20px;min-height:44px;font-weight:600}
.supply-category:hover .supply-category-action{background:#d70f25}
.supply-form label small{color:var(--supply-muted);line-height:1.5}
.supply-form label .supply-duplicate-name{color:#bb1633;font-weight:600}
:global(html[data-theme=dark] .supply-form label .supply-duplicate-name){color:#ff9ba8}
.supply-mode-tabs { margin-bottom: 20px; }
.supply-mode-heading{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:18px;flex-wrap:wrap}
.supply-mode-heading h3{margin:0;font-size:clamp(20px,2vw,28px)}
.supply-mode-heading p,.supply-mode-empty,.supply-mode-note{color:var(--supply-muted);font-size:13px;line-height:1.6}
.supply-mode-heading p{margin:6px 0 0}
.supply-provider-search {
  --entry-lines: var(--supply-line);
  --entry-control: var(--supply-soft);
  --entry-ink: var(--supply-ink);
}
.supply-dialog input.minimum-guided:focus-visible{outline:none;box-shadow:none}
.supply-dialog input.minimum-guided.minimum-attention{outline:3px solid #ed242e;outline-offset:4px}
</style>
