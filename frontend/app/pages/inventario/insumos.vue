<script setup>
/* Este archivo reúne el funcionamiento de insumos. */
import { vInventoryNumber } from '~/utils/inventoryNumericInput'
import { drinkVolumeOptions, isBottledDrinkCategory } from '~/utils/softDrinkVolumes.js'
import { inventorySupplyUnits } from '~/utils/inventorySupplyUnits.js'
import { compatibleConservation, conservationOptions } from '~/utils/inventoryConservation'
import { compatibleInventoryMode } from '~/utils/inventoryStorageMode'
import { operationUuid } from '~/utils/operationUuid.js'
import IlustracionCategoriaInsumo from '~/components/inventario/IlustracionCategoriaInsumo.vue'
/* Configura la página y las comprobaciones que se hacen al entrar. */
definePageMeta({middleware:['auth','inventory-read']})
/* Define el título que muestra el navegador. */
useHead({title:'Categorías | FastRestaurant'})
const {session}=useAuth()
const route=useRoute()
const receiptSupply=useState('receipt-supply-return',()=>null)
/* Mantiene al día los datos de recepción cuando cambia la información de la que dependen. */
const receiptOrigin=computed(()=>{
 const user=session.value
 const owner=user?JSON.stringify([user.empresa,user.sucursal.nombre,user.usuario.identificador]):''
 return route.query.desde==='recepcion'&&receiptSupply.value?.owner===owner?receiptSupply.value:null
})
// Al abrir el catálogo desde una recepción, limita las categorías a la conservación de la ubicación.
function categoriaCompatibleConRecepcion(categoria) {
  const origen = receiptOrigin.value
  if (!origen) return true
  return compatibleConservation(true, origen.conservationType, categoria?.conservation)
}
/* Prepara los datos de recepción que usa esta operación. */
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
 if(creating.value)return cancelEditor()
 dialog.value.close()
}
function cancelEditor(){
 if(openedProduct&&supplyReturn.value?.path)return returnToOrigin()
 creating.value=false
 editing.value=null
 formError.value=''
 highlightMinimum.value=false
}
/* Cancela los datos que corresponden a ventana. */
function cancelDialog(event){if(saving.value||returning.value||creating.value||openedProduct&&supplyReturn.value?.path){event.preventDefault();if(!saving.value)closeCatalog()}}

/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const search=ref(''),listSearch=ref(''),selected=ref(null),dialog=ref(null),creating=ref(false),notice=ref(''),page=ref(1)
const {data:catalog,pending,error,refresh,initialRead}=useInventoryRead('/api/inventario/insumos')
const saving=ref(false)
const registeringCategory=ref(false)
const portionedFoodsCategoryId='alimentos-porcionados'
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const selectedStockMode=ref(null)
const stockModes=[{id:'bruto',name:'Insumos en Bruto',label:'En bruto',description:'Productos clasificados para almacenamiento en bruto.'},{id:'porcionado',name:'Insumos Porcionados',label:'Porcionado',description:'Productos clasificados para almacenamiento por porciones.'}]
const availableStockModes=computed(()=>receiptOrigin.value
 ? stockModes.filter(mode=>compatibleInventoryMode(receiptOrigin.value.mode,mode.id))
 : stockModes)
/* Prepara los datos de existencias, modo, etiqueta que usa esta operación. */
const stockModeLabel=value=>value==='mixto'?'Híbrida':stockModes.find(mode=>mode.id===value)?.label||'Sin modalidad'
/* Prepara los datos de modo, categorías que usa esta operación. */
const modeCategories=mode=>visibleCategories.value.filter(category=>category.previewMode
 ? category.previewMode===mode&&!category.inactive&&!categoryOverrides[category.id]?.inactive
 : count(category.id,mode)>0)
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const catalogModes = computed(() => availableStockModes.value.filter(mode =>
 !receiptOrigin.value || compatibleInventoryMode(receiptOrigin.value.mode, mode.id)))
const catalogModeIndex = ref(0)
const catalogMode = computed(() => catalogModes.value[catalogModeIndex.value] || catalogModes.value[0])
const catalogPanel = ref(null)
useTabPanelMotion(catalogMode, catalogPanel)

/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(catalogModes, modes => {
 catalogModeIndex.value = Math.max(0, Math.min(catalogModeIndex.value, modes.length - 1))
})

function navegarModalidadesCatalogo(event) {
  const count = catalogModes.value.length;
  if (!count) return;
  const index = catalogModeIndex.value;
  const next = {
    ArrowLeft: (index - 1 + count) % count,
    ArrowRight: (index + 1) % count,
    Home: 0,
    End: count - 1
  }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  catalogModeIndex.value = next;
  event.currentTarget.querySelectorAll('[role="tab"]')[next]?.focus();
}

/* Crea los datos que corresponden a modo. */
function crearEnModalidad(mode) {
  open(null, mode);
  create();
}
const registrationTime=ref(null)
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const registrationFormatter=computed(()=>new Intl.DateTimeFormat('es-HN',{
 dateStyle:'medium',timeStyle:'medium',timeZone:session.value?.sucursal.zonaHoraria || 'America/Tegucigalpa'
}))
let createRequest
const previewSupplies=ref([])
const confirmationDialog=ref(null)
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const confirmation=ref(null)
const editing=ref(null)
const pageSize=15
const codeOrder=new Intl.Collator('es',{numeric:true,sensitivity:'base'})
/* Mantiene al día los datos de productos cuando cambia la información de la que dependen. */
const products=computed(()=>[...(catalog.value?.products||[]).map(p=>({
  id:p.id, code:p.codigo, name:p.nombre, category:catalog.value?.categories?.find(c=>c.categoria_id===p.categoria_id&&c.modalidad_stock===p.modalidad_stock)?.id||categoryKey(p.categoria),
  categoryName:p.categoria, unit:p.unidad_base, contentUnit:p.unidad_contenido, portionSize:p.contenido_presentacion, presentation:p.presentacion_tipo, perishable:p.perecedero, type:p.tipo,
  provider:p.proveedor??'', description:p.descripcion??'', conservation:p.indicaciones_conservacion||'', version:p.version,
  stockMode:p.modalidad_stock, conservationTypes:p.tipos_conservacion, modeNeedsReview:p.modalidad_por_revisar, minimum:p.stock_minimo, stockVersion:p.stock_version, locations:p.ubicaciones,
 })),...previewSupplies.value].sort((a,b)=>codeOrder.compare(a.code,b.code)))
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
 {id:portionedFoodsCategoryId,name:'Alimentos Porcionados',description:'Alimentos listos para usar en porciones individuales.',tone:'#85a0bd'},
 {id:'granos',name:'Granos básicos',description:'Arroz, frijoles, avena y otros granos.',tone:'#c4a272'},
 {id:'abarrotes',name:'Abarrotería',description:'Productos secos y suministros de despensa.',tone:'#ab94ce'},
 {id:'condimentos',name:'Condimentos',description:'Especias, sazonadores, salsas y aderezos.',tone:'#c58d62'},
 {id:'panificacion',name:'Panes y horneados',description:'Harinas, panes e ingredientes de panadería.',tone:'#c5a17c'},
 {id:'limpieza',name:'Limpieza',description:'Productos de limpieza, separados de alimentos.',tone:'#63b4b8'}
]
const normalize=value=>String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
/* Prepara los datos de categoría, clave que usa esta operación. */
function categoryKey(name){
 const key=normalize(name).trim()
 return ({'alimentos porcionados':portionedFoodsCategoryId,'bebidas alcoholicas':'alcoholicas',pescados:'mariscos',pescado:'mariscos',panes:'panificacion','panes y horneados':'panificacion','granos basicos':'granos',abarroteria:'abarrotes'})[key]||key
}
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const previewCategories=ref([])
const persistentCategories=computed(()=>(catalog.value?.categories||[]).map(c=>({id:c.id,code:c.codigo,name:c.nombre,mode:c.modalidad_stock,previewMode:c.modalidad_stock,unit:c.unidad==='L'?'L':c.unidad.toLowerCase(),conservation:c.tipos_conservacion,comments:c.comentarios,inactive:!c.activa,real:true,version:c.actualizado_en,description:c.comentarios})))
const importingCatalog=ref(false)
const importStatus=ref('')
async function importLocalCatalog(){
 if(importingCatalog.value)return
 importingCatalog.value=true
 try{
  const snapshot={version:catalogPreviewVersion,categories:JSON.parse(JSON.stringify(previewCategories.value)),supplies:JSON.parse(JSON.stringify(previewSupplies.value)),overrides:JSON.parse(JSON.stringify(categoryOverrides))}
  sessionStorage.setItem(previewStorageKey.value+':respaldo',JSON.stringify(snapshot))
  localStorage.setItem(previewStorageKey.value+':respaldo',JSON.stringify(snapshot))
  const result=await $fetch('/api/inventario/catalogo/importar',{method:'POST',headers:{'X-FastRestaurant-Request':'1'},body:snapshot})
  await refresh({preserveData:true})
  if(!catalog.value?.categories?.length)throw Error('Importación confirmada; vuelve a consultar el catálogo antes de continuar.')
  previewCategories.value=[]
  previewSupplies.value=[]
  for(const id of Object.keys(categoryOverrides))delete categoryOverrides[id]
  importStatus.value=`Guardados en PostgreSQL: ${result.categories} categorías y ${result.supplies} insumos. Respaldo conservado.`
 }catch(error){importStatus.value=error.data?.message||error.message||'No se pudo importar. La vista previa se conserva.'}
 finally{importingCatalog.value=false}
}
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const categoryManager=ref(null)
const categoryManagerMode=ref(null)
const categoryManagerPanel=ref(null)
useTabPanelMotion(categoryManagerMode,categoryManagerPanel)
/* Prepara los datos de categoría, modo que usa esta operación. */
function cambiarModalidadDelGestor(mode){
 categoryManagerMode.value=mode
 categorySearch.value=''
 categoryNotice.value=''
}
function navegarModalidadesDelGestor(event){
 const index=categoryModes.findIndex(mode=>mode.id===categoryManagerMode.value?.id)
 let next=index
 if(event.key==='ArrowRight')next=(index+1)%categoryModes.length
 else if(event.key==='ArrowLeft')next=(index-1+categoryModes.length)%categoryModes.length
 else if(event.key==='Home')next=0
 else if(event.key==='End')next=categoryModes.length-1
 else return
 event.preventDefault()
 cambiarModalidadDelGestor(categoryModes[next])
 event.currentTarget.querySelectorAll('[role="tab"]')[next]?.focus()
}
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const categoryName=ref('')
const categorySearch=ref('')
const categoryCreating=ref(false)
const categoryEditing=ref(null), categoryDetails=ref(null)
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const categoryCreateButton=ref(null), categoryNameInput=ref(null), categoryBackButton=ref(null)
let categoryActionTrigger
const categoryNotice=ref('')
const categoryDraft=reactive({mode:'',conservation:[],unit:'',comments:''})
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const categoryOverrides=reactive({})
const previewStorageKey=computed(()=>{
 const user=session.value
 if(!user?.permisos.includes('inventario.recibir'))return ''
 return 'fastrestaurant:catalog-preview:'+JSON.stringify([user.empresa,user.sucursal.nombre,user.usuario.identificador])
})
const catalogPreviewVersion=3
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(()=>{
 let loadedKey=''
 function persistPreview(){
  if(!loadedKey||loadedKey!==previewStorageKey.value)return
  try{
   sessionStorage.setItem(loadedKey,JSON.stringify({
    version:catalogPreviewVersion,
    categories:previewCategories.value,supplies:previewSupplies.value,overrides:categoryOverrides
   }))
  }catch{}
 }
 watch(previewStorageKey,key=>{
  loadedKey=''
  let saved
  if(key){
   try{saved=JSON.parse(sessionStorage.getItem(key))}catch{}
  }
  const migrate=false
  previewCategories.value=!migrate && Array.isArray(saved?.categories)?saved.categories:[]
  previewSupplies.value=!migrate && Array.isArray(saved?.supplies)?saved.supplies:[]
  for(const id of Object.keys(categoryOverrides))delete categoryOverrides[id]
  if(!migrate)Object.assign(categoryOverrides,saved?.overrides)
  loadedKey=key
  if(migrate)persistPreview()
 },{immediate:true,flush:'sync'})
 watch([previewCategories,previewSupplies,categoryOverrides],persistPreview,{deep:true,flush:'sync'})
 if(previewCategories.value.length||previewSupplies.value.length)importLocalCatalog()
})
/* Define las opciones de categoría que se usan en esta sección. */
const categoryModes=[...stockModes]
/* Prepara los datos de categoría, modo, etiqueta que usa esta operación. */
const categoryModeLabel=mode=>categoryModes.find(item=>item.id===mode)?.label||'Sin definir'
const categoryUnits=computed(()=>inventorySupplyUnits(categoryDraft.mode))
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(()=>categoryDraft.mode,()=>{
 if(!categoryUnits.value.some(([unit])=>unit===categoryDraft.unit))categoryDraft.unit=''
})
/* Prepara los datos de categoría, código que usa esta operación. */
const categoryCode=(prefix,index)=>`CAT-${prefix}-${String(index).padStart(3,'0')}`
/* Prepara los datos de vista previa que usa esta operación. */
function nextPreviewNumber(records){
 const numbers=records.map(({id})=>Number(id.split('-').at(-1))).filter(Number.isFinite)
 return Math.max(0,...numbers)+1
}
const nextCategoryCode=computed(()=>categoryCode('N',nextPreviewNumber(previewCategories.value)))
/* Mantiene al día los datos de categorías cuando cambia la información de la que dependen. */
const managedCategories=computed(()=>[...persistentCategories.value,
 ...categoryModes.flatMap(({id:mode})=>categories.flatMap((category,index)=>{
  if(!count(category.id,mode))return []
  return [{...category,id:`base-${mode}-${category.id}`,mode,code:categoryCode(mode[0].toUpperCase(),index+1)}]
 })),
 ...previewCategories.value.map(category=>({...category,mode:category.previewMode}))
].map(category=>({...category,...categoryOverrides[category.id]})))
const categoriesInMode=computed(()=>managedCategories.value.filter(c=>c.mode===categoryManagerMode.value?.id))
const categoryRows=computed(()=>categoriesInMode.value
 .filter(c=>normalize(`${c.code} ${c.name}`).includes(normalize(categorySearch.value.trim()))))
/* Prepara los datos de categoría, nombre, clave que usa esta operación. */
const categoryNameKey=name=>normalize(name.trim().replace(/\s+/g,' '))
const maxCategoryConservation=3
/* Mantiene al día los datos de categoría cuando cambia la información de la que dependen. */
const duplicateCategory=computed(()=>{
 const key=categoryNameKey(categoryName.value)
 if(!key)return false
 const edited=categoryEditing.value
 // Existing catalog categories can already appear in several modalities.
 const keepsName=edited && categoryNameKey(edited.name)===key
 if(keepsName && edited.mode===categoryDraft.mode)return false
 return managedCategories.value.some(c=>c.id!==edited?.id &&
  c.mode===categoryDraft.mode && categoryNameKey(c.name)===key)
})
/* Bloquea los datos que corresponden a categoría. */
function blockCategorySpecialCharacters(event){
 if(event.data && /[^\p{L}\p{M}\p{N} ]/u.test(event.data))event.preventDefault()
}
// Al limpiar caracteres pegados, conserva la posición relativa del cursor.
function limpiarNombreCategoria(evento) {
 const campo = evento.target
 const posicion = campo.selectionStart
 function limpiarTexto(texto) {
  return texto.replace(/[^\p{L}\p{M}\p{N} ]/gu, '').slice(0, 80)
 }
 const prefijoLimpio = limpiarTexto(campo.value.slice(0, posicion))
 campo.value = limpiarTexto(campo.value)
 categoryName.value = campo.value
 campo.setSelectionRange(prefijoLimpio.length, prefijoLimpio.length)
}
const categoryReady=computed(()=>Boolean(categoryName.value.trim() && !duplicateCategory.value &&
 !/[^\p{L}\p{M}\p{N} ]/u.test(categoryName.value) && categoryName.value.length<=80 &&
 categoryDraft.comments.length<=150 && categoryDraft.mode===(categoryEditing.value?.mode||categoryManagerMode.value?.id) &&
 categoryDraft.conservation.length>0 && categoryDraft.conservation.length<=maxCategoryConservation &&
 categoryUnits.value.some(([unit])=>unit===categoryDraft.unit)))
/* Muestra los datos que corresponden a categoría, formulario. */
function mostrarFormularioCategoria(category=null,event=null){
 categoryActionTrigger=event?.currentTarget
 categoryEditing.value=category
 Object.assign(categoryDraft,{mode:category?.mode||categoryManagerMode.value?.id,
  conservation:[...(category?.conservation||[])],unit:category?.unit||'',comments:category?.comments||''})
 categoryName.value=category?.name||''
 categoryNotice.value=''
 categoryCreating.value=true
 nextTick(()=>categoryNameInput.value?.focus())
}
/* Muestra los datos que corresponden a categoría. */
function mostrarDetalleCategoria(category,event){
 categoryActionTrigger=event.currentTarget
 categoryDetails.value=category
 nextTick(()=>categoryBackButton.value?.focus())
}
/* Muestra los datos que corresponden a categoría, lista. */
function mostrarListaCategorias(){
 categoryCreating.value=false
 categoryDetails.value=null
 nextTick(()=>{
  if(categoryActionTrigger?.isConnected)categoryActionTrigger.focus()
  else categoryCreateButton.value?.focus()
  categoryActionTrigger=null
 })
}
/* Prepara los datos de categoría, opción que usa esta operación. */
const categoryOptionLabels=(values,options)=>options.filter(([value])=>values?.includes(value)).map(([,label])=>label).join(', ')||'Sin definir'
/* Prepara los datos de insumo, unidad, etiqueta que usa esta operación. */
const supplyUnitLabel=unit=>inventorySupplyUnits('mixto').find(([value])=>value.toUpperCase()===String(unit).toUpperCase())?.[1]||unit
/* Prepara los datos de categoría, unidad, etiqueta que usa esta operación. */
const categoryUnitLabel=category=>inventorySupplyUnits(category.mode).find(([value])=>value===category.unit)?.[1]||'Sin definir'
/* Abre los datos que corresponden a categoría. */
function openCategoryManager(createFirst=false){
 if(!canCreate.value || !catalogMode.value)return
 categoryManagerMode.value=catalogMode.value
 categoryCreating.value=false
 categoryDetails.value=null
 categorySearch.value=''
 categoryNotice.value=''
 categoryManager.value?.showModal()
 if(createFirst)mostrarFormularioCategoria()
}
/* Guarda los datos que corresponden a vista previa, categoría. */
async function savePreviewCategory(){
 if(!canCreate.value || !categoryReady.value)return
 const name=categoryName.value.trim().replace(/\s+/g,' ')
 const {mode,unit,conservation,comments}=categoryDraft
 const changes={name,mode,unit,conservation:[...conservation],comments:comments.trim()}
 const edited=categoryEditing.value
 try{
  await $fetch('/api/inventario/categorias',{method:'POST',headers:{'X-FastRestaurant-Request':'1'},body:{...changes,id:edited?.real?edited.id:undefined,version:edited?.version}})
  await refresh({preserveData:true})
 }catch(error){categoryNotice.value=error.data?.message||'No se pudo guardar la categoría.';return}
 categoryManagerMode.value=categoryModes.find(item=>item.id===mode)
 const modeIndex=catalogModes.value.findIndex(item=>item.id===mode)
 if(modeIndex>=0){
  catalogModeIndex.value=modeIndex
  search.value=''
 }
 categorySearch.value=''
 categoryNotice.value=edited?`Se actualizó «${name}» en PostgreSQL.`:`Se creó «${name}» en PostgreSQL.`
 mostrarListaCategorias()
}
/* Alterna los datos que corresponden a vista previa, categoría. */
async function togglePreviewCategory(category){
 if(!canEdit.value||!category.real)return
 try{
  await $fetch('/api/inventario/categorias',{method:'POST',headers:{'X-FastRestaurant-Request':'1'},body:{...category,active:Boolean(category.inactive)}})
  await refresh({preserveData:true})
 }catch(error){categoryNotice.value=error.data?.message||'No se pudo cambiar el estado.'}
}
/* Mantiene al día los datos de categorías cuando cambia la información de la que dependen. */
const visibleCategories=computed(()=>[...persistentCategories.value,...categories,...previewCategories.value.filter(category=>
 categoryKey(category.name)!==portionedFoodsCategoryId||previewSupplies.value.some(supply=>supply.category===category.id)
)].filter(c=>categoriaCompatibleConRecepcion(c)&&normalize(c.name+' '+c.description).includes(normalize(search.value))))
/* Prepara los datos de conteo que usa esta operación. */
const count=(id,mode)=>products.value.filter(p=>p.category===id&&(!mode||p.stockMode===mode)&&!p.inactive).length
const catalogCategories=computed(()=>catalogMode.value ? modeCategories(catalogMode.value.id) : [])
const form=reactive({name:'',category:'',provider:'',unit:'lb',perishable:false,conservation:'',conservationTypes:[],description:'',minimum:'',portionSize:'',packSize:'',softDrinkVolume:'',stockMode:'bruto'})
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const softDrink=computed(()=>isBottledDrinkCategory(form.category))
const volumeOptions=computed(()=>drinkVolumeOptions(form.category))
const beveragePack=computed(()=>editing.value?editing.value.unit==='UNIDAD'&&editing.value.presentation==='caja':form.category==='bebidas'&&['caja','carton'].includes(form.unit))
const portionCount=computed(()=>editing.value?editing.value.unit==='PORCION':form.stockMode==='porcionado'&&!beveragePack.value&&!softDrink.value)
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const legacyPortioned=computed(()=>Boolean(editing.value&&form.stockMode==='porcionado'&&!portionCount.value&&!beveragePack.value&&!softDrink.value))
const lockedPhysicalUnit=computed(()=>Boolean(editing.value&&!editing.value.preview))
const minimumUnit=computed(()=>softDrink.value||beveragePack.value?'unidades':portionCount.value?'porciones':(editing.value?.preview?form.unit:editing.value?.unit)||form.unit)
const formUnits=computed(()=>inventorySupplyUnits(form.stockMode,form.category))
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch([()=>form.stockMode,()=>form.category],()=>{
 if(softDrink.value)form.stockMode='porcionado'
 if(!editing.value&&!formUnits.value.some(([unit])=>unit===form.unit))form.unit=formUnits.value[0]?.[0]||''
})
const selectedCategory=computed(()=>[...persistentCategories.value,...categories,...previewCategories.value].find(category=>category.id===selected.value))
const creatingPreviewSupply=computed(()=>!editing.value&&Boolean(selectedCategory.value?.previewMode)&&!selectedCategory.value?.real)
const canCreateInList=computed(()=>canCreate.value&&(!selectedCategory.value?.previewMode||!receiptOrigin.value))
/* Mantiene al día los datos de formulario, categorías cuando cambia la información de la que dependen. */
const formCategories=computed(()=>(persistentCategories.value.length ? persistentCategories.value.filter(c=>!c.inactive&&c.mode===form.stockMode) : creatingPreviewSupply.value ? [selectedCategory.value]
 : categories.filter(category=>{
  if(category.id===portionedFoodsCategoryId)return editing.value ? editing.value.category===category.id||editing.value.unit==='PORCION'&&form.stockMode==='porcionado' : form.stockMode==='porcionado'
  return editing.value||!selectedStockMode.value||selectedStockMode.value==='porcionado'||!isBottledDrinkCategory(category.id)
 })).filter(category=>editing.value||categoriaCompatibleConRecepcion(category)))
const formCategory=computed(()=>formCategories.value.find(category=>category.id===form.category))
const formError=ref('')
const duplicateNameMessage='Ya existe un insumo creado con este nombre.'
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const rejectedName=ref('')
/* Prepara los datos de insumo, nombre, clave que usa esta operación. */
const supplyNameKey=name=>name.trim().replace(/\s+/g,' ').toLowerCase()
const duplicateName=computed(()=>{
 const name=supplyNameKey(form.name)
 if(!name||editing.value&&name===supplyNameKey(editing.value.name))return false
 return rejectedName.value===`${form.stockMode}:${name}`||products.value.some(product=>product.id!==editing.value?.id&&product.stockMode===form.stockMode&&supplyNameKey(product.name)===name)
})
/* Prepara los datos de vista que usa esta operación. */
const matchesView=product=>(!selectedStockMode.value||product.stockMode===selectedStockMode.value)&&(!selected.value||(selected.value==='materia_prima'?product.type==='materia_prima':selected.value==='perecederos'?product.perishable:product.category===selected.value))
/* Mantiene al día los datos de selección, filas cuando cambia la información de la que dependen. */
// La búsqueda se aplica después de limitar los insumos a la categoría y modalidad activas.
const insumosFiltrados = computed(() => {
  const textoBuscado = normalize(listSearch.value)

  return products.value.filter(function coincideConLaBusqueda(insumo) {
    if (!matchesView(insumo)) return false

    const categoria = categories.find(categoria => categoria.id === insumo.category)
    const nombreCategoria = categoria?.name || insumo.categoryName
    const camposBuscables = [
      insumo.code,
      insumo.name,
      nombreCategoria,
      insumo.provider,
      insumo.unit,
    ]

    const textoDelInsumo = normalize(camposBuscables.join(' '))
    return textoDelInsumo.includes(textoBuscado)
  })
})
const pages=computed(()=>Math.max(1,Math.ceil(insumosFiltrados.value.length/pageSize)))
const visibleRows=computed(()=>insumosFiltrados.value.slice((page.value-1)*pageSize,page.value*pageSize))
const title=computed(()=>selected.value==='perecederos'?'Productos perecederos':selected.value==='materia_prima'?'Materias primas':selectedCategory.value?.name||'Todos los insumos')
/* Mantiene al día los datos de lista cuando cambia la información de la que dependen. */
const listDescription=computed(()=>selectedCategory.value?.description || ({
 perecederos:'Insumos identificados como perecederos en el catálogo.',
 materia_prima:'Ingredientes y materias primas utilizados en las preparaciones.'
})[selected.value] || '')
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(creating,(isOpen,_,onCleanup)=>{
 if(!isOpen)return
 registrationTime.value=new Date()
 const clock=setInterval(()=>registrationTime.value=new Date(),1000)
 onCleanup(()=>clearInterval(clock))
})
watch(listSearch,()=>page.value=1,{flush:'sync'})
watch(pages,max=>page.value=Math.min(page.value,max))
function open(id=null,mode=null){selectedStockMode.value=mode;selected.value=id;creating.value=false;listSearch.value='';page.value=1;notice.value='';dialog.value.showModal()}
async function create(){
 if(!canCreate.value||registeringCategory.value)return
 if(!dialog.value.open) open()
 if(selectedCategory.value?.id===portionedFoodsCategoryId){
  registeringCategory.value=true
  try{
   await $fetch('/api/inventario/insumos/categorias/alimentos-porcionados',{
    method:'POST',headers:{'X-FastRestaurant-Request':'1'},body:{}
   })
  }catch(error){
   notice.value=error.data?.message||'No se pudo registrar la categoría. Intenta nuevamente.'
   return
  }finally{
   registeringCategory.value=false
  }
  if(!dialog.value.open||selected.value!==portionedFoodsCategoryId)return
 }
 creating.value=true
 editing.value=null
 createRequest=null
 formError.value=''
 notice.value=''
 const stockMode=selectedStockMode.value||availableStockModes.value[0]?.id||'bruto'
 Object.assign(form,{name:'',category:selectedCategory.value?.id||'',provider:'',unit:inventorySupplyUnits(stockMode,selectedCategory.value?.id||'')[0][0],perishable:false,conservation:'',conservationTypes:[],description:'',minimum:'',portionSize:'',packSize:'',softDrinkVolume:'',stockMode})
}
function openEditor(product){
 if(product.preview){notice.value='Primero importa los datos pendientes a PostgreSQL para editarlos.';return}
 if(!canEdit.value)return
 highlightMinimum.value=false
 editing.value=product
 const {name,category,provider='',unit,perishable,conservation='',description='',minimum,stockMode,portionSize}=product
 Object.assign(form,{name,category,provider,perishable,conservation,conservationTypes:[...(product.conservationTypes||[])],description,minimum:minimum??'',stockMode,portionSize:portionSize||'',softDrinkVolume:isBottledDrinkCategory(category)?String(Number(portionSize)):'',packSize:product.presentation==='caja'&&product.unit==='UNIDAD'?String(Number(portionSize)):'',unit:isBottledDrinkCategory(category)?'ml':product.presentation==='caja'&&product.unit==='UNIDAD'?'caja':product.unit==='PORCION'?({L:'L',ML:'ml'}[product.contentUnit]||product.contentUnit.toLowerCase()):unit})
 form.unit=formUnits.value.find(([value])=>value.toUpperCase()===String(form.unit).toUpperCase())?.[0]||form.unit
 formError.value=''
 notice.value=''
 creating.value=true
}
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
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
/* Confirma los datos que corresponden a acción. */
function confirmAction(){
 const request=confirmation.value
 confirmationDialog.value.close()
 if(request?.allowed())request.apply()
}
/* Prepara los datos de vista previa que usa esta operación. */
function inactivatePreview(product){
 if(product.preview){formError.value='Importa la vista previa antes de modificar su estado.';return}
 requestConfirmation('Inactivar insumo',`¿Deseas inactivar «${product.name}»?`,'Inactivar',async()=>{
  try{
   await $fetch(`/api/inventario/insumos/${product.id}/estado`,{method:'POST',headers:{'X-FastRestaurant-Request':'1'},body:{active:false,version:product.version}})
   await refresh({preserveData:true})
   notice.value='Insumo inactivado en PostgreSQL.'
  }catch(error){notice.value=error.data?.message||'No se pudo inactivar el insumo.'}
 },canEdit)
}
function save(){
 if(duplicateName.value)return
 if(!editing.value&&receiptOrigin.value&&!formCategory.value){
  formError.value='Selecciona una categoría compatible con el tipo de conservación de la ubicación.'
  return
 }
 if(form.conservationTypes.length<1||form.conservationTypes.length>3){
  formError.value='Selecciona entre uno y tres tipos de conservación.'
  return
 }
 if(!editing.value&&receiptOrigin.value &&
   !compatibleConservation(true,receiptOrigin.value.conservationType,form.conservationTypes)){
  formError.value='Selecciona el tipo de conservación de la ubicación de la recepción.'
  return
 }
 if(!editing.value&&selectedStockMode.value&&form.stockMode!==selectedStockMode.value){
  formError.value='La modalidad debe corresponder a la sección desde la que abriste el formulario.'
  return
 }
 if(!legacyPortioned.value&&form.minimum===''){formError.value='Introduce el stock mínimo del insumo.';minimumInput.value?.focus();return}
 if(!editing.value&&receiptOrigin.value&&!compatibleInventoryMode(receiptOrigin.value.mode,form.stockMode)){
  formError.value='Selecciona una modalidad compatible con la ubicación de la recepción.'
  return
 }
 const name=form.name.trim()
 if(name.length>50||form.conservation.length>150||form.description.length>150){
  formError.value='El nombre debe tener hasta 50 caracteres; las indicaciones y observaciones, hasta 150 caracteres.'
  return
 }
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
 if(editing.value?.preview){formError.value='Importa esta ficha a PostgreSQL antes de editarla.';return}
 if(editing.value){
  const {id,version,stockVersion}=editing.value
  requestConfirmation('Guardar cambios','¿Deseas guardar los cambios de este insumo?','Guardar cambios',
   ()=>saveEdit(id,{name,description:changes.description,provider:changes.provider,category:changes.category,perishable:changes.perishable,softDrinkVolume:softDrink.value?changes.softDrinkVolume:undefined,version,minimum:changes.minimum,stockVersion,stockMode:changes.stockMode,conservationTypes:changes.conservationTypes,conservation:changes.conservation}),canEdit)
  return
 }
 if(creatingPreviewSupply.value){
  formError.value='Primero completa la recuperación del catálogo en PostgreSQL. No se guardarán nuevas fichas solo en el navegador.'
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
  if(openedProduct&&supplyReturn.value?.path)await returnToOrigin()
  else {await refresh({preserveData:true});creating.value=false;editing.value=null;notice.value='Cambios guardados en PostgreSQL.'}
 }catch(error){
  if(error.data?.message===duplicateNameMessage)rejectedName.value=`${changes.stockMode}:${supplyNameKey(changes.name)}`
  else formError.value=error.data?.message||'No se pudo confirmar la edición.'
  if(error.statusCode===409)await refresh({preserveData:true})
  await nextTick()
  dialog.value?.querySelector('[role="alert"]')?.scrollIntoView({block:'nearest',behavior:'smooth'})
 }finally{
  saving.value=false
 }
}
/* Registra los datos que corresponden a insumo. */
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
  const index=insumosFiltrados.value.findIndex(product=>product.id===result.id)
  page.value=index<0?1:Math.floor(index/pageSize)+1
 }catch(error){
  if(error.data?.message===duplicateNameMessage)rejectedName.value=`${changes.stockMode}:${supplyNameKey(changes.name)}`
  else formError.value=error.data?.message||'No se pudo confirmar el alta. Reintenta con los mismos datos.'
 }finally{
  saving.value=false
 }
}
await initialRead
const {page:categoryPage,pages:categoryPages,visible:visibleCategoryRows}=usePagedList(categoryRows,10,[categorySearch])
</script>
<template>
 <!-- Usa el componente EstructuraSistema para el funcionamiento de insumos. -->
 <EstructuraSistema v-if="session" v-model:search="search" view="inventario" search-placeholder="Buscar categoría de insumos…" search-label="Buscar categoría de insumos">
 <main class="inventory-main supply-catalog">
  <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
  <header class="supply-heading supply-page-heading">
   <div class="supply-page-title">
    <IconoAplicacion name="box" aria-hidden="true" />
    <div><h1>Categorías</h1><p>Administra el catálogo de insumos por modalidad y categoría.</p></div>
   </div>
   <!-- Usa el componente BotonRegresarInventario para el funcionamiento de insumos. -->
   <BotonRegresarInventario v-if="receiptOrigin"  @click="returnToReceipt">Volver a la carga</BotonRegresarInventario>
  </header>
  <p v-if="pending&&!catalog" role="status">Consultando catálogo…</p>
  <p v-else-if="error" role="alert">{{ error }} <button class="inventory-secondary-button" @click="refresh()">Reintentar</button></p>
  <p v-if="previewCategories.length || previewSupplies.length" class="supply-list-notice">Tienes {{ previewCategories.length }} categorías y {{ previewSupplies.length }} insumos locales pendientes. <button type="button" class="inventory-primary-button" :disabled="importingCatalog" @click="importLocalCatalog">{{ importingCatalog?'Guardando…':'Guardar vista previa en PostgreSQL' }}</button></p>
  <p v-if="importStatus" role="status" class="supply-list-notice">{{ importStatus }}</p>
  <div class="supply-navigation">
   <div class="configuration-tabs-scroll supply-mode-tabs">
    <div class="configuration-tabs" role="tablist" aria-label="Modalidades de insumos"
     :style="{ '--selected-tab': catalogModeIndex, '--tab-count': catalogModes.length }"
     @keydown="navegarModalidadesCatalogo">
     <!-- Botón de esta sección. Prepara los datos de modo que usa esta operación. -->
     <button v-for="(mode, index) in catalogModes" :id="`supply-tab-${mode.id}`" :key="mode.id"
      type="button" role="tab" aria-controls="supply-mode-panel" :aria-selected="catalogModeIndex === index"
      :tabindex="catalogModeIndex === index ? 0 : -1" @click="catalogModeIndex = index">{{ mode.name }}</button>
    </div>
   </div>
   <!-- Navegación que permite cambiar de sección o de página de resultados. -->
   <nav class="supply-catalog-views" aria-label="Vistas del catálogo">
    <!-- Botón «Todos los insumos». Permite usar esta acción con el ratón o el teclado. -->
    <button type="button" class="inventory-secondary-button" @click="open()">Todos los insumos</button>
    <!-- Botón «Perecederos». Permite usar esta acción con el ratón o el teclado. -->
    <button type="button" class="inventory-secondary-button" @click="open('perecederos')">Perecederos</button>
    <!-- Botón «Materias primas». Permite usar esta acción con el ratón o el teclado. -->
    <button type="button" class="inventory-secondary-button" @click="open('materia_prima')">Materias primas</button>
   </nav>
  </div>
  <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
  <section v-if="catalogMode" id="supply-mode-panel" ref="catalogPanel"
   class="inventory-list-panel inventory-detail-list supply-category-list" role="tabpanel" tabindex="0"
   :aria-labelledby="`supply-tab-${catalogMode.id}`">
   <h2 class="inventory-list-title">Listado de categorías</h2>
   <div class="supply-category-tools">
    <label class="supply-category-search">
     <IconoAplicacion name="search" aria-hidden="true" />
     <span class="sr-only">Buscar categoría</span>
     <input v-model="search" type="search" placeholder="Buscar categoría o descripción…" />
    </label>
    <div v-if="canCreate" class="supply-category-actions">
     <!-- Botón «Administrar categorías». Abre los datos que corresponden a categoría. -->
     <button type="button" class="inventory-secondary-button" aria-label="Administrar categorías" title="Administrar categorías" @click="openCategoryManager()">
      <IconoAplicacion name="settings" aria-hidden="true" />
     </button>
     <!-- Botón «Nueva categoría». Abre los datos que corresponden a categoría. -->
     <button type="button" class="inventory-primary-button" @click="openCategoryManager(true)">
      Nueva categoría
     </button>
    </div>
   </div>
   <div v-if="catalogCategories.length" class="cuadricula-categorias-insumos">
    <article v-for="category in catalogCategories" :key="category.id" class="tarjeta-categoria-insumo">
     <h3>{{ category.name }}</h3>
     <dl>
      <div><dt>Conservación</dt><dd>{{ categoryOptionLabels(category.conservation,conservationOptions) }}</dd></div>
      <div><dt>Unidad de medida</dt><dd>{{ categoryUnitLabel({...category,mode:category.previewMode || catalogMode.id}) }}</dd></div>
     </dl>
     <footer class="pie-tarjeta-categoria-insumo">
      <span class="conteo-tarjeta-categoria-insumo">{{ count(category.id,catalogMode.id) }} insumos</span>
      <button type="button" :aria-label="`Ver insumos de ${category.name}`" @click="open(category.id,catalogMode.id)">
       Ver insumos <IconoAplicacion name="arrow" aria-hidden="true" />
      </button>
     </footer>
    </article>
   </div>
   <div v-if="catalog && !error && !catalogCategories.length" class="supply-category-empty">
    <IconoAplicacion :name="search.trim() ? 'search' : 'box'" aria-hidden="true" />
    <h3>{{ search.trim() ? 'No hay categorías que coincidan con la búsqueda' : receiptOrigin ? 'No hay categorías compatibles con esta ubicación en esta modalidad' : 'Todavía no hay categorías en esta modalidad' }}</h3>
    <!-- Botón «Agregar primera categoría». Abre los datos que corresponden a categoría. -->
    <button v-if="canCreate && !search.trim()" type="button" class="inventory-primary-button" @click="openCategoryManager(true)">Agregar primera categoría</button>
   </div>
   <p v-if="catalog && !error" class="supply-category-count" aria-live="polite">{{ catalogCategories.length }} {{ catalogCategories.length === 1 ? 'categoría' : 'categorías' }}</p>
  </section>
 </main>

 <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
 <dialog ref="categoryManager" class="supply-dialog supply-category-manager" :class="{'supply-category-manager-form':categoryDetails, 'supply-category-manager-editing':categoryCreating, 'supply-category-manager-registering':categoryCreating && !categoryEditing}" aria-labelledby="supply-category-manager-title">
  <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
  <header class="supply-heading">
   <div><h2 id="supply-category-manager-title">{{ categoryCreating ? (categoryEditing ? 'Editar categoría' : 'Nueva categoría') : categoryDetails ? 'Detalles de la categoría' : 'Administrar categorías' }}</h2><p v-if="categoryCreating">{{ categoryModes.find(mode=>mode.id===categoryDraft.mode)?.name }}</p><p v-else>{{ categoryManagerMode?.name }} · PostgreSQL</p></div>
   <!-- Botón «Cerrar administración de categorías». Prepara los datos de categoría que usa esta operación. -->
   <button type="button" class="inventory-status-close" aria-label="Cerrar administración de categorías" @click="categoryManager.close()">×</button>
  </header>
  <div v-if="!categoryCreating && !categoryDetails" class="configuration-tabs-scroll supply-manager-tabs">
   <div class="configuration-tabs" role="tablist" aria-label="Modalidades de categorías" :style="{'--selected-tab':Math.max(0,categoryModes.findIndex(mode=>mode.id===categoryManagerMode?.id)),'--tab-count':categoryModes.length}" @keydown="navegarModalidadesDelGestor">
    <!-- Botón de esta sección. Prepara los datos de categoría, modo que usa esta operación. -->
    <button v-for="mode in categoryModes" :id="`category-manager-tab-${mode.id}`" :key="mode.id" type="button" role="tab" aria-controls="category-manager-panel" :aria-selected="categoryManagerMode?.id===mode.id" :tabindex="categoryManagerMode?.id===mode.id?0:-1" @click="cambiarModalidadDelGestor(mode)">{{ mode.name }}</button>
   </div>
  </div>
  <!-- Formulario de esta sección. Agrupa los campos y ejecuta la acción de guardado o búsqueda al enviarlo. -->
  <form v-if="categoryCreating" class="supply-form" @submit.prevent="savePreviewCategory">
   <p v-if="categoryNotice" class="supply-wide" role="alert">{{ categoryNotice }}</p>
   <label>Código de la categoría<input :value="categoryEditing?.code || nextCategoryCode" readonly tabindex="-1"></label>
   <label>Nombre de la categoría *
    <input ref="categoryNameInput" v-model="categoryName" @beforeinput="blockCategorySpecialCharacters" @input="limpiarNombreCategoria" maxlength="80" required :aria-invalid="duplicateCategory" :aria-describedby="duplicateCategory ? 'supply-category-duplicate' : undefined">
    <small v-if="duplicateCategory" id="supply-category-duplicate" role="status">Ya existe una categoría con este nombre.</small>
   </label>
   <label>Modalidad de almacenamiento *
    <select v-model="categoryDraft.mode" disabled required><option v-for="mode in categoryModes" :key="mode.id" :value="mode.id">{{ mode.label }}</option></select>
   </label>
   <fieldset class="supply-manager-options" aria-describedby="category-conservation-limit">
    <legend>Tipos de conservación permitidos *</legend>
    <small id="category-conservation-limit">Selecciona de una a tres opciones.</small>
    <label v-for="[value,label] in conservationOptions" :key="value"><input v-model="categoryDraft.conservation" type="checkbox" :value="value" :disabled="categoryDraft.conservation.length >= maxCategoryConservation && !categoryDraft.conservation.includes(value)">{{ label }}</label>
   </fieldset>
   <label>Unidad de medida *
    <select v-model="categoryDraft.unit" required><option value="" disabled>Selecciona una unidad…</option><option v-for="[value,label] in categoryUnits" :key="value" :value="value">{{ label }}</option></select>
   </label>
   <label>Comentarios<textarea v-model="categoryDraft.comments" rows="3" maxlength="150"></textarea></label>
   <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
   <footer class="supply-actions">
    <!-- Botón «Cancelar». Muestra los datos que corresponden a categoría, lista. -->
    <button type="button" class="inventory-secondary-button" @click="mostrarListaCategorias">Cancelar</button>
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
   <!-- Usa el componente BotonRegresarInventario para el funcionamiento de insumos. -->
   <BotonRegresarInventario ref="categoryBackButton"  @click="mostrarListaCategorias">Volver al listado</BotonRegresarInventario>
  </section>
  <section v-else id="category-manager-panel" ref="categoryManagerPanel" role="tabpanel" :aria-labelledby="`category-manager-tab-${categoryManagerMode?.id}`" class="inventory-list-panel inventory-detail-list supply-catalog-table supply-manager-list">
   <div class="supply-list-heading">
    <h3 id="supply-category-list-title" class="inventory-list-title">Listado de categorías</h3>
    <!-- Botón «Nueva categoría». Muestra los datos que corresponden a categoría, formulario. -->
    <button ref="categoryCreateButton" type="button" class="inventory-primary-button" @click="mostrarFormularioCategoria()">Nueva categoría</button>
   </div>
   <p v-if="categoryNotice" class="supply-list-notice" role="status">{{ categoryNotice }}</p>
   <div class="supply-list-tools"><input v-model="categorySearch" type="search" aria-label="Buscar categoría" placeholder="Buscar por código o nombre…"></div>
   <div class="supply-table-scroll" role="region" aria-label="Tabla de categorías" tabindex="0">
    <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
    <table class="inventory-list-table">
     <thead><tr><th scope="col">Código</th><th scope="col">Nombre</th><th scope="col">Modalidad de almacenamiento</th><th scope="col">Conservación permitida</th><th scope="col">Unidad de medida</th><th scope="col">Comentarios</th><th scope="col">Acciones</th></tr></thead>
     <tbody v-preserve-table-scroll="categoryPage">
      <!-- Repite esta fila una vez por cada registro disponible. -->
      <tr v-for="category in visibleCategoryRows" :key="category.id">
       <td class="supply-code">{{ category.code }}</td><td><strong>{{ category.name }}</strong><small v-if="category.inactive" class="supply-row-status">Inactiva</small></td>
       <td>{{ categoryModeLabel(category.mode) }}</td>
       <td>{{ categoryOptionLabels(category.conservation,conservationOptions) }}</td>
       <td>{{ categoryUnitLabel(category) }}</td>
       <td>{{ category.comments || '—' }}</td>
       <td><div class="supply-row-actions">
        <!-- Botón «Ver detalles». Muestra los datos que corresponden a categoría. -->
        <button type="button" class="inventory-secondary-button" :aria-label="`Ver detalles de ${category.name}`" title="Ver detalles" @click="mostrarDetalleCategoria(category,$event)"><IconoAplicacion name="eye"/></button>
        <!-- Botón «Editar». Muestra los datos que corresponden a categoría, formulario. -->
        <button type="button" class="inventory-secondary-button" :aria-label="`Editar ${category.name}`" title="Editar" @click="mostrarFormularioCategoria(category,$event)"><IconoAplicacion name="edit"/></button>
        <!-- Botón de esta sección. Alterna los datos que corresponden a vista previa, categoría. -->
        <button type="button" class="inventory-secondary-button" :class="{'supply-inactivate':!category.inactive}" :aria-label="`${category.inactive?'Reactivar':'Inactivar'} ${category.name}`" :title="category.inactive?'Reactivar':'Inactivar'" @click="togglePreviewCategory(category)"><IconoAplicacion :name="category.inactive?'refresh':'ban'"/></button>
       </div></td>
      </tr>
      <tr v-if="!categoryRows.length"><td colspan="7">No hay categorías que coincidan en esta modalidad.</td></tr>
     </tbody>
    </table>
   </div>
<PaginacionSistema v-if="categoryPages>1" v-model="categoryPage" :pages="categoryPages" label="Paginación de categorías"></PaginacionSistema>
   <p class="supply-manager-total"><strong>Total de categorías: {{ categoriesInMode.length }}</strong><span v-if="categorySearch.trim()"> · Mostrando {{ categoryRows.length }}</span></p>
  </section>
 </dialog>

 <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
 <dialog ref="dialog" class="supply-dialog" :class="{ 'supply-dialog-editing': creating, 'supply-dialog-registering': creating && !editing, 'supply-dialog-list': !creating }" @cancel="cancelDialog" @close="finishEditor" aria-labelledby="supply-dialog-title"><header class="supply-heading"><div><span v-if="creating" class="supply-eyebrow">CATÁLOGO</span><h2 id="supply-dialog-title" tabindex="-1" autofocus>{{ creating?(editing?'Editar insumo':'Registrar nuevo insumo'):title }}</h2><p v-if="creating || listDescription">{{ creating?(editing?'Edita el nombre, la modalidad, las observaciones y el stock mínimo de la ficha.':'Registra la ficha para seleccionarla en una recepción de inventario.') :listDescription }}</p>
  <span v-if="!creating && selectedStockMode" class="supply-list-mode">{{ stockModeLabel(selectedStockMode) }}</span>
 </div><button class="inventory-status-close" aria-label="Cerrar catálogo" :disabled="saving" @click="closeCatalog">×</button></header>
 <!-- Formulario de esta sección. Agrupa los campos y ejecuta la acción de guardado o búsqueda al enviarlo. -->
 <form v-if="creating" class="supply-form" @submit.prevent="save">
  <fieldset :disabled="saving" class="supply-form-fields">
  <p v-if="creatingPreviewSupply" class="supply-mode-note">Vista previa. La ficha se conserva en esta pestaña del navegador.</p>
  <div class="supply-form-category" :style="{'--category-color':formCategory?.tone}">
   <!-- Usa el componente IlustracionCategoriaInsumo para el funcionamiento de insumos. -->
   <IlustracionCategoriaInsumo :kind="formCategory?.id"/>
   <strong>{{ formCategory?.name || editing?.categoryName || 'Selecciona una categoría' }}</strong>
  </div>
  <label>Nombre del producto *<input v-model="form.name" required maxlength="50" placeholder="Nombre del producto" :aria-invalid="duplicateName || undefined" :aria-describedby="duplicateName ? 'supply-duplicate-name' : undefined"/><small v-if="duplicateName" id="supply-duplicate-name" class="supply-duplicate-name" role="status">{{ duplicateNameMessage }}</small></label>
  <label>Categoría *<select v-model="form.category" :disabled="Boolean(selectedCategory) || Boolean(editing)" required><option value="">Selecciona…</option><option v-if="editing && !formCategory" :value="form.category">{{ editing.categoryName }}</option><option v-for="c in formCategories" :key="c.id" :value="c.id">{{ c.name }}</option></select></label>
  <label class="supply-provider-search">Proveedor de referencia<SelectorProveedor v-model="form.provider" :options="catalog?.suppliers || []" label="Proveedor de referencia" /></label>
  <label>Modalidad de almacenamiento *<select v-model="form.stockMode" :disabled="softDrink || form.category===portionedFoodsCategoryId || Boolean(editing) || Boolean(selectedStockMode)" required><option v-if="form.stockMode==='mixto'" value="mixto" :disabled="Boolean(editing)">Híbrida</option><option v-for="mode in (editing ? stockModes : availableStockModes)" :key="mode.id" :value="mode.id">{{ mode.label }}</option></select><small>{{ softDrink ? 'Porcionado: cada lata o botella se cuenta como una unidad.' : form.category===portionedFoodsCategoryId ? 'Esta categoría controla el inventario en porciones.' : !editing && selectedStockMode ? 'Modalidad fijada por la sección desde la que abriste el formulario.' : 'Clasifica el insumo; no convierte unidades ni existencias.' }}</small></label>
  <fieldset class="supply-conservation-options">
   <legend>Tipos de conservación permitidos *</legend>
   <small>Selecciona de una a tres opciones.</small>
   <label v-for="[value,label] in conservationOptions" :key="value" class="supply-conservation-option">
    <input v-model="form.conservationTypes" type="checkbox" :value="value"
     :disabled="form.conservationTypes.length>=3 && !form.conservationTypes.includes(value)">
    {{ label }}
   </label>
  </fieldset>
  <p v-if="editing?.modeNeedsReview" class="supply-mode-note">Modalidad inicial sugerida según la presentación de la ficha anterior. Confírmala al guardar.</p>
  <label v-if="softDrink">Volumen *<select v-model="form.softDrinkVolume" required><option value="">Selecciona una presentación…</option><option v-for="[volume,label] in volumeOptions" :key="volume" :value="volume">{{ label }}</option></select><small>El volumen corresponde a una lata o botella. El inventario y el mínimo se cuentan en unidades individuales. Si la ficha ya tiene recepciones, un volumen diferente requiere una ficha nueva.</small></label>
  <label v-if="portionCount && !softDrink">Peso, volumen o contenido por porción *<input v-inventory-number v-model="form.portionSize" :disabled="lockedPhysicalUnit" inputmode="decimal" maxlength="16" required placeholder="Ej. 8"/><small>Cada tamaño debe tener su propia ficha: res de 8 oz, arroz de 150 g, camarones de 6 oz, etc.</small></label>
  <label v-if="!softDrink">{{ portionCount ? 'Unidad del contenido de la porción' : 'Unidad de medida' }}<select v-model="form.unit" :disabled="lockedPhysicalUnit" required><option v-if="editing && !formUnits.some(([unit])=>unit===form.unit)" :value="form.unit">{{ form.unit }} · Unidad actual</option><option v-for="[unit,label] in formUnits" :key="unit" :value="unit">{{ label }}</option></select><small v-if="lockedPhysicalUnit">La unidad actual se conserva para mantener el historial y las existencias.</small><small v-else-if="!beveragePack && ['caja','carton'].includes(form.unit)">Se registra el número de cajas o cartones completos, sin convertir su contenido a peso, volumen ni unidades sueltas.</small></label>
  <label v-if="beveragePack">Unidades por caja o cartón *<input v-inventory-number v-model="form.packSize" :disabled="lockedPhysicalUnit" inputmode="numeric" maxlength="6" required placeholder="Ej. 24"/><small>El inventario y el mínimo se cuentan en unidades individuales. Ejemplo: 2 cajas de 24 = 48 unidades.</small></label>
  <p v-if="legacyPortioned" class="supply-mode-note">Esta ficha anterior controla existencias en {{ editing.unit }}, no porciones. Registra una ficha de porciones para definir su mínimo por cantidad; los saldos anteriores se conservan.</p>
  <p v-if="softDrink" class="supply-mode-note">Unidad de almacenamiento: <strong>Unidades</strong>. El volumen describe el contenido de cada envase.</p>
  <label>Stock mínimo ({{ minimumUnit }}){{ legacyPortioned ? '' : ' *' }}<input v-inventory-number ref="minimumInput" :class="{'minimum-guided':minimumGuided,'minimum-attention':highlightMinimum}" :required="!legacyPortioned" @input="highlightMinimum=false" :disabled="legacyPortioned" v-model="form.minimum" type="text" :inputmode="portionCount||beveragePack||softDrink?'numeric':'decimal'" maxlength="21" :placeholder="editing && editing.minimum == null ? 'Sin mínimo uniforme' : 'Ingresa el mínimo'" :aria-describedby="legacyPortioned ? undefined : 'supply-minimum-help'"/>
   <small v-if="beveragePack || softDrink">Ejemplo: mínimo 50 = 50 latas o botellas individuales.</small><small v-if="portionCount">Ejemplo: mínimo 20 = 20 porciones de {{ form.portionSize || '…' }} {{ form.unit }} listas para usar.</small>
   <small v-if="!legacyPortioned" id="supply-minimum-help">{{ creatingPreviewSupply ? 'Indica un mínimo de referencia para la vista previa. Puedes indicar cero.' : `Mínimo del catálogo de esta sucursal, en ${minimumUnit}. Se usa donde ingreses este insumo; no lo asigna a ninguna ubicación. Puedes indicar cero.` }}</small>
  </label>
  <div class="supply-perishable">
  <label class="supply-checkbox"><input v-model="form.perishable" type="checkbox"/>Producto perecedero</label>
  <label v-if="form.perishable" class="supply-conservation">Indicaciones de conservación<textarea v-model="form.conservation" rows="4" maxlength="150" placeholder="Ej. Mantener refrigerado según las indicaciones del fabricante."/></label>
  </div>
   <label>Observaciones<textarea v-model="form.description" rows="4" maxlength="150" placeholder="Comentarios sobre el producto…"/></label>
   <div class="supply-form-actions">
    <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
    <footer><button type="submit" class="inventory-primary-button" :disabled="saving || duplicateName">{{ saving ? 'Registrando…' : editing ? 'Guardar cambios' : 'Crear insumo' }}</button><button type="button" class="inventory-secondary-button" @click="cancelEditor">Cancelar</button></footer>
    <small v-if="!creatingPreviewSupply">El lote, el vencimiento y el estado del producto se registran al recibir inventario.</small>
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
  <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
  <section class="supply-catalog-table" aria-labelledby="supply-list-title">
   <div class="supply-list-heading">
    <h3 id="supply-list-title" class="inventory-list-title">Listado de insumos</h3>
   </div>
  <div class="supply-list-tools">
   <label class="supply-category-search">
    <IconoAplicacion name="search" aria-hidden="true" />
    <input v-model="listSearch" type="search" aria-label="Buscar insumo" placeholder="Buscar por código, nombre, categoría o proveedor…"/>
   </label>
   <button v-if="canCreateInList" type="button" class="inventory-primary-button" :disabled="registeringCategory" @click="create">{{ registeringCategory ? 'Preparando categoría…' : 'Registrar nuevo insumo' }}</button>
  </div>
   <div class="supply-table-scroll" role="region" :aria-label="`Insumos de ${title}`" tabindex="0">
   <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
   <table class="inventory-list-table">
    <thead>
     <tr><th scope="col">Código</th><th scope="col">Nombre</th><th scope="col">Categoría</th><th scope="col">Modalidad</th><th scope="col">Unidad</th><th scope="col">Stock mínimo</th><th scope="col">Proveedor de referencia</th><th scope="col">Perecedero</th><th v-if="canCreate || canEdit" scope="col">Acciones</th></tr>
    </thead>
    <tbody v-preserve-table-scroll="page">
     <!-- Repite esta fila una vez por cada registro disponible. -->
     <tr v-for="p in visibleRows" :key="p.id">
      <td class="supply-code">{{ p.code }}</td>
      <td><strong>{{ p.name }}</strong><small v-if="p.inactive || p.preview" class="supply-row-status">{{ p.inactive ? 'Inactivo · vista previa' : 'Vista previa' }}</small></td>
      <td>{{ selectedCategory?.id===p.category ? selectedCategory.name : categories.find(c=>c.id===p.category)?.name || p.categoryName }}</td>
      <td>{{ stockModeLabel(p.stockMode) }}<small v-if="!p.conservationTypes" class="supply-row-status">Conservación pendiente</small></td><td>{{ isBottledDrinkCategory(p.category)&&p.unit==='UNIDAD' ? `${Number(p.portionSize)} ml / unidad` : p.presentation==='caja'&&p.unit==='UNIDAD' ? `Caja/cartón de ${Number(p.portionSize)} unidades` : p.unit==='PORCION' ? `Porción de ${Number(p.portionSize)} ${String(p.contentUnit).toUpperCase()==='UNIDAD' ? (Number(p.portionSize)===1?'unidad':'unidades') : p.contentUnit.toLowerCase()}` : supplyUnitLabel(p.unit) }}</td><td class="supply-cell-centered">{{ p.minimum == null ? 'Sin mínimo uniforme' : new Intl.NumberFormat('es-HN',{maximumFractionDigits:6}).format(Number(p.minimum)) }}</td>
      <td>{{ p.provider || 'Sin definir' }}</td>
      <td class="supply-cell-centered">{{ p.perishable ? 'Sí' : 'No' }}</td>
      <td v-if="canCreate || canEdit">
       <div v-if="!p.inactive" class="supply-row-actions">
        <!-- Botón «Editar insumo». Permite usar esta acción con el ratón o el teclado. -->
        <button v-if="p.preview ? canCreate : canEdit" type="button" class="inventory-secondary-button" :aria-label="`Editar ${p.name}`" title="Editar insumo" @click="openEditor(p)">
         <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5M7 8h3M7 12h1M11 15l1-4 7-7a2 2 0 0 1 3 3l-7 7-4 1zM18 5l3 3"/></svg>
        </button>
        <!-- Botón «Inactivar insumo». Prepara los datos de vista previa que usa esta operación. -->
        <button v-if="canEdit" type="button" class="inventory-secondary-button supply-inactivate" :aria-label="`Inactivar ${p.name}`" title="Inactivar insumo" @click="inactivatePreview(p)">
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
  <!-- Usa el componente PaginacionSistema para el funcionamiento de insumos. -->
  <PaginacionSistema v-if="pages > 1" v-model="page" :pages="pages" label="Paginación de insumos">
   <span aria-live="polite">{{ insumosFiltrados.length ? (page-1)*pageSize+1 : 0 }}–{{ Math.min(page*pageSize,insumosFiltrados.length) }} de {{ insumosFiltrados.length }}</span>
  </PaginacionSistema>
  <p v-else class="supply-list-count" aria-live="polite">{{ insumosFiltrados.length }} {{ insumosFiltrados.length === 1 ? 'insumo' : 'insumos' }}</p>
 </section>
 </dialog>
 <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
 <dialog ref="confirmationDialog" class="supply-dialog supply-confirmation" aria-labelledby="supply-confirmation-title" aria-describedby="supply-confirmation-message" @close="confirmation=null">
  <h2 id="supply-confirmation-title" tabindex="-1" autofocus>{{ confirmation?.title }}</h2>
  <p id="supply-confirmation-message">{{ confirmation?.message }}</p>
  <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
  <footer>
   <!-- Botón «Cancelar». Prepara los datos de ventana que usa esta operación. -->
   <button type="button" class="inventory-secondary-button" @click="confirmationDialog.close()">Cancelar</button>
   <!-- Botón de esta sección. Confirma los datos que corresponden a acción. -->
   <button type="button" class="inventory-primary-button" @click="confirmAction">{{ confirmation?.label }}</button>
  </footer>
 </dialog>
 </EstructuraSistema>
</template>
<style scoped>
/* Diseño del catálogo, las tarjetas y los diálogos de categorías e insumos. */
/* Ajusta los colores y bordes, el tamaño y el espacio de «insumo · opciones». */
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

/* Ajusta los colores y bordes de «insumo». */
.supply-catalog,.supply-dialog {
  --supply-panel: #fff;
  --supply-soft: #f5f7fb;
  --supply-line: #e0e6ef;
  --supply-ink: #24344b;
  --supply-muted: #7c8ba2;
  color: var(--supply-ink);
}
:global(html[data-theme=dark] .supply-catalog),:global(html[data-theme=dark] .supply-dialog) {
  --supply-panel: #22232e;
  --supply-soft: #2b2e3e;
  --supply-line: #ffffff20;
  --supply-ink: #e4e8f0;
  --supply-muted: #b0b8c8;
}
.supply-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «insumo». */
.supply-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 18px;
  margin-bottom: 22px;
}.supply-heading h1 {
  font-size: clamp(26px,3vw,36px);
  margin: 7px 0;
}.supply-heading h2 {
  font-size: 25px;
  margin: 7px 0;
}.supply-heading p {
  font-size: 13px;
  color: var(--supply-muted);
  line-height: 1.6;
  margin: 6px 0;
}/* Ajusta los colores y bordes, el tamaño y el espacio de «insumo». */ .supply-eyebrow {
  font-size: 10px;
  letter-spacing: 2px;
  font-weight: 700;
  color: #ed142c;
}.supply-preview {
  display: flex;
  gap: 10px;
  align-items: center;
  font-size: 12px;
  color: var(--supply-muted);
  line-height: 1.6;
  margin: 0 0 22px;
}.supply-preview>span {
  border: 1px solid var(--supply-line);
  padding: 4px 9px;
  border-radius: 7px;
  white-space: nowrap;
}
/* Ajusta el tamaño y el espacio de «insumo · categoría». */
dialog.supply-category-manager {
  width: min(68rem, calc(100% - 2rem));
  box-sizing: border-box;
}
dialog.supply-category-manager-form {
  width: min(38rem, calc(100% - 2rem));
}
.supply-category-manager:not(.supply-category-manager-registering) {
  padding-block-start: 16px;
}
.supply-category-manager .supply-heading {
  margin-bottom: 14px;
  flex-wrap: nowrap;
}
.supply-category-manager .supply-heading h2 {
  margin: 0;
  font-size: clamp(1.65rem,3.4vw,2.2rem);
  line-height: 1.15;
}
.supply-category-manager .supply-heading p {
  font-size: 1rem;
}
dialog.supply-category-manager-editing:not(.supply-category-manager-registering) {
  width: min(29rem, calc(100% - 2rem));
  padding: clamp(16px,2.5vw,24px);
}
.supply-category-manager-editing .supply-heading {
  align-items: flex-start;
  gap: 10px;
  margin-bottom: 14px;
}
/* Ajusta el tamaño y el espacio de «insumo · categoría». */
.supply-category-manager-editing .supply-heading p {
  margin: 4px 0 0;
  line-height: 1.35;
}
.supply-category-manager-editing .supply-form {
  width: 100%;
  box-sizing: border-box;
  padding: 0;
  border: 0;
  gap: 12px;
}
.supply-category-manager-editing .supply-form :is(input,select,textarea):focus-visible {
 outline:2px solid var(--supply-muted);
 outline-offset:-2px;
}
.supply-category-manager-editing .supply-form input[readonly]:focus-visible {
  outline: none;
}
.supply-category-manager-editing .supply-manager-options small {
  color: var(--supply-muted);
  margin-bottom: 2px;
}
.supply-category-manager-editing .supply-manager-options label:has(input:disabled) {
  color: var(--supply-muted);
}
.supply-category-manager .supply-form label {
  font-size: .875rem;
}
.supply-category-manager .supply-form :is(input,select,textarea) {
  box-sizing: border-box;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «insumo · categoría». */
.supply-category-manager .supply-manager-options {
  display: grid;
  gap: 0;
}
.supply-category-manager .supply-manager-options label {
  min-height: 44px;
}
.supply-category-details {
  display: grid;
  gap: 4px;
  margin: 0 0 1rem;
  overflow-wrap: anywhere;
}
.supply-category-details dt {
  font-weight: 700;
}
.supply-category-details dd {
  margin: 0 0 8px;
}
/* Ajusta el tamaño y el espacio de «insumo · lista». */
.supply-manager-list th:nth-child(7) {
  width: 1%;
}
.supply-manager-total {
  margin: 12px 0 0;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--supply-soft);
}
.supply-category-manager .supply-heading > button {
  flex-shrink: 0;
}
/* Ajusta el aspecto de «insumo · lista». */
.supply-manager-list td {
  overflow-wrap: anywhere;
}
.supply-manager-options {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  min-width: 0;
  margin: 0;
  padding: 8px 0 0;
  border: 0;
}
.supply-manager-options legend {
  font-weight: 700;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «insumo · formulario». */
.supply-form .supply-manager-options label {
  flex-direction: row;
  align-items: center;
  min-height: 44px;
}
.supply-form .supply-manager-options input {
  flex: none;
  width: 18px;
  height: 18px;
  min-height: 0;
  padding: 0;
  accent-color: #ed142c;
}
.supply-dialog {
  width: min(1080px,95vw);
  max-height: 92dvh;
  overflow: auto;
  padding: 25px;
  border: 1px solid var(--supply-line);
  border-radius: 16px;
  background: var(--supply-panel);
}.supply-dialog::backdrop {
  background: #050b18a6;
  backdrop-filter: blur(4px);
}/* Ajusta la posición y la distribución, el tamaño y el espacio de «insumo · formulario». */ .supply-form {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 18px;
}.supply-form label {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 12px;
}.supply-form :is(input,select,textarea),.supply-list-tools input {
  width: 100%;
  min-width: 0;
  min-height: 40px;
  padding: 10px 12px;
  background: var(--supply-soft);
  border: 1px solid var(--supply-line);
  border-radius: 8px;
  font: inherit;
  color: var(--supply-ink);
}.supply-form textarea {
  resize: vertical;
}.supply-form .supply-checkbox {
  flex-direction: row;
  align-items: center;
}/* Ajusta el tamaño y el espacio de «insumo». */ .supply-checkbox input {
  width: 18px;
  height: 18px;
  min-height: 18px;
  accent-color: #ed142c;
}.supply-wide {
  grid-column: 1/-1;
}.supply-form footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}/* Ajusta la posición y la distribución, el tamaño y el espacio de «insumo · lista». */ .supply-list-tools {
  display: flex;
  gap: 12px;
  justify-content: space-between;
  margin-bottom: 20px;
}.supply-list-tools input {
  max-width: 530px;
  font-size: 13px;
}.supply-list-empty {
  text-align: center;
  padding: 30px;
  white-space: normal;
}.supply-list-empty svg {
  width: 35px;
  height: 35px;
  color: var(--supply-muted);
}.supply-list-empty h3 {
  margin: 10px 0;
}.supply-list-empty p {
  color: var(--supply-muted);
  line-height: 1.6;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(max-width:1100px){/* Ajusta la posición y la distribución de «insumo · categoría · cuadrícula». */ .supply-category-grid {
    grid-template-columns: repeat(3,minmax(0,1fr));
  }.supply-category {
    padding: 13px;
  }}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(max-width:700px){/* Ajusta el aspecto de «insumo». */ .supply-heading {
    flex-wrap: wrap;
  }.supply-dialog {
    padding: 18px;
  }.supply-form {
    grid-template-columns: 1fr;
  }/* Ajusta el aspecto de «insumo · lista». */ .supply-list-tools {
    flex-wrap: wrap;
  }.supply-preview {
    align-items: start;
  }}
.supply-dialog-editing {
  width: min(500px,94vw);
}
dialog.supply-category-manager-registering,
.supply-dialog-registering {
  width: min(550px,94vw);
}
/* Ajusta el tamaño y el espacio de «insumo · ventana». */
.supply-dialog .supply-eyebrow {
  font-size: 16px;
}
.supply-form {
  grid-template-columns: minmax(0,1fr);
  padding: clamp(12px,2vw,22px);
  border: 1px solid var(--supply-line);
  border-radius: 12px;
}
.supply-dialog .supply-form select {
  height: 40px;
}
/* Ajusta los colores y bordes de «insumo · formulario». */
.supply-form select:disabled{
 background:color-mix(in srgb,var(--supply-panel) 82%,gray);
 color:var(--supply-ink);
 opacity:1;
}
.supply-form-category {
  display: grid;
  justify-items: center;
  gap: 8px;
  text-align: center;
}
.supply-form-category strong {
  font-size: 2em;
  line-height: 1.2;
  overflow-wrap: anywhere;
}
.supply-form-category svg {
  width: 144px;
  height: 144px;
  max-width: 100%;
  padding: 20px;
  border-radius: 32px;
  color: var(--category-color,var(--supply-muted));
  background: var(--supply-soft);
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «insumo». */
.supply-perishable {
  display: grid;
  grid-template-columns: minmax(0,1fr) minmax(0,1.5fr);
  align-items: start;
  gap: 12px;
}
.supply-perishable .supply-checkbox {
  min-height: 40px;
}
.supply-form-actions {
  display: grid;
  gap: 10px;
}
.supply-form-actions footer {
  flex-wrap: wrap;
}
.supply-form-actions small {
  color: var(--supply-muted);
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(max-width:480px){/* Ajusta la posición y la distribución de «insumo». */ .supply-perishable {
    grid-template-columns: minmax(0,1fr);
  }}
.supply-confirmation {
  width: min(440px,94vw);
  box-sizing: border-box;
  border-top: 3px solid #ed142c;
}
.supply-confirmation h2 {
  font-size: 21px;
  margin: 0;
}
.supply-confirmation h2:focus {
  outline: none;
}
.supply-confirmation p {
  color: var(--supply-muted);
  line-height: 1.5;
  margin: 12px 0 22px;
}
.supply-confirmation footer {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 10px;
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «insumo · mesa». */
.supply-catalog-table {
  display: flex;
  flex-direction: column;
  min-width: 0;
  container-type: inline-size;
  color: var(--supply-ink);
}

.supply-table-scroll {
  overflow: auto;
  overscroll-behavior: contain;
  border: 1px solid var(--supply-line);
  border-radius: 10px;
}

.supply-catalog-table table {
  min-width: 810px;
  table-layout: auto;
}
.supply-catalog-table :is(th, td) {
  padding: 9px clamp(6px, .7cqi, 12px);
  white-space: nowrap;
}
.supply-catalog-table th {
  background: var(--supply-soft);
  color: var(--supply-ink);
  font-size: clamp(12px, 1.2cqi, 16px);
}
.supply-catalog-table :is(th, td):is(:nth-child(6), :nth-child(8)) {
  text-align: center;
}
.supply-catalog-table td:is(:nth-child(2), :nth-child(7)) {
  white-space: normal;
  overflow-wrap: anywhere;
}
.supply-catalog-table tbody tr:nth-child(even) {
  background: color-mix(in srgb, var(--supply-soft) 68%, var(--supply-panel));
}
.supply-catalog-table tbody tr:focus-within {
  background: var(--supply-soft);
}
.supply-catalog-table tbody td {
  font-size: clamp(13px, 1.3cqi, 17px);
}
.supply-catalog-table .supply-list-empty {
  white-space: normal;
}
.supply-catalog-table th:first-child {
  width: 10%;
}
/* Ajusta el tamaño y el espacio de «insumo · mesa». */
.supply-catalog-table th:nth-child(2),
.supply-catalog-table th:nth-child(7) {
  width: 16%;
}
.supply-catalog-table th:nth-child(9) {
  width: 108px;
}
.supply-code {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
/* Ajusta el aspecto de «insumo · mesa». */
.supply-table-scroll td.supply-cell-centered {
  text-align: center;
}
.supply-row-status {
  display: block;
  color: var(--supply-muted);
  margin-top: 4px;
}
.supply-row-actions {
  display: flex;
  gap: 6px;
}
.supply-row-actions button {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  min-height: 34px;
  padding: 0;
}
.supply-row-actions svg {
  width: 17px;
  height: 17px;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(pointer:coarse){/* Ajusta el tamaño y el espacio de «insumo · fila». */ .supply-row-actions button {
    width: 44px;
    height: 44px;
  }}
.supply-row-actions .supply-inactivate {
  color: #ed142c;
}
.supply-list-notice {
  padding: 10px 12px;
  border-inline-start: 3px solid #ed142c;
  border-radius: 6px;
  background: var(--supply-soft);
  margin-bottom: 14px;
  font-size: 13px;
}


/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «insumo · formulario · campos». */
.supply-form-fields {
  display: grid;
  gap: 18px;
  min-width: 0;
  padding: 0;
  border: 0;
  margin: 0;
}
.supply-dialog {
  overscroll-behavior: contain;
}
.supply-dialog-list {
  box-sizing: border-box;
}
.supply-dialog-list .supply-heading {
  margin-bottom: 14px;
  flex-wrap: nowrap;
}
.supply-dialog-list .supply-heading > div {
  min-width: 0;
  overflow-wrap: anywhere;
}
.supply-dialog-list .supply-heading h2 {
  font-size: clamp(24px, 3vw, 32px);
  line-height: 1.2;
}
#supply-dialog-title:focus {
  outline: none;
}
.supply-list-mode {
  display: inline-block;
  padding: 3px 8px;
  border-radius: 6px;
  color: var(--supply-ink);
  background: var(--supply-soft);
  font-size: .8125rem;
}
.supply-dialog-list .supply-heading p,
.supply-dialog-editing .supply-heading p {
  font-size: 16px;
  margin-block: 4px;
}
.supply-dialog-editing > .supply-heading {
  flex-wrap: nowrap;
  align-items: flex-start;
}
/* Ajusta el tamaño y el espacio de «insumo · ventana». */
.supply-dialog-editing > .supply-heading > div {
  min-width: 0;
  overflow-wrap: anywhere;
}
.supply-dialog-editing .supply-heading h2 {
  font-size: clamp(28px, 5vw, 34px);
  line-height: 1.2;
}
.supply-dialog > .supply-heading > button {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  align-self: flex-start;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 1px solid var(--supply-line);
  border-radius: 12px;
  background: var(--supply-soft);
  color: var(--supply-ink);
  font-size: 32px;
  line-height: 1;
  cursor: pointer;
}
.supply-dialog > .supply-heading > button:hover:not(:disabled) {
  color: #ed142c;
  border-color: #ed142c;
}
.supply-dialog > .supply-heading > button:focus-visible {
  outline: 2px solid #ed142c;
  outline-offset: 3px;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «insumo · lista». */
.supply-list-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  margin-bottom: 10px;
}
.supply-list-heading .inventory-list-title {
  margin: 0;
}
.supply-catalog-table .supply-list-tools {
  flex-wrap: wrap;
  margin-bottom: 10px;
}
.supply-catalog-table .supply-category-search {
  flex: 1 1 260px;
  max-width: 540px;
}
.supply-catalog-table .supply-category-search input {
  border: 0;
  background: transparent;
  padding: 0;
}
.supply-catalog-table .supply-list-tools > button {
  margin-inline-start: auto;
}
.supply-list-count {
  margin: 10px 0 0;
  color: var(--supply-muted);
  font-size: .875rem;
}
/* Ajusta el tamaño y el espacio de «insumo · ventana». */
.supply-dialog-editing .supply-form-fields {
  width: 100%;
  max-width: 380px;
  justify-self: center;
}
.supply-dialog-editing .supply-form label {
  font-size: 15px;
}
.supply-dialog-editing .supply-form small {
  font-size: 13px;
}
/* Ajusta el tamaño y el espacio de «insumo · opciones». */
.supply-conservation-options legend {
  font-size: 16px;
  font-weight: 700;
}
.supply-form .supply-perishable {
  grid-template-columns: minmax(0, 1fr);
}
.supply-conservation textarea {
  min-height: 108px;
}
/* Ajusta la posición y la distribución de «insumo · ventana · lista». */
.supply-dialog-list[open] {
  display: flex;
  flex-direction: column;
}
.supply-list-content {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}
.supply-registration {
  display: grid;
  grid-template-columns: repeat(2,minmax(0,1fr));
  gap: 12px 24px;
  margin: 0;
  padding-top: 14px;
  border-top: 1px solid var(--supply-line);
  font-size: 13px;
}
.supply-registration > div:last-child {
  text-align: right;
}
.supply-registration dt {
  color: var(--supply-muted);
}
.supply-registration dd {
  margin: 4px 0 0;
  font-weight: 600;
  overflow-wrap: anywhere;
}
/* Ajusta los colores y bordes de «insumo · formulario». */
.supply-form label small {
  color: var(--supply-muted);
  line-height: 1.5;
}
.supply-form label .supply-duplicate-name {
  color: #bb1633;
  font-weight: 600;
}
:global(html[data-theme=dark] .supply-form label .supply-duplicate-name) {
  color: #ff9ba8;
}
/* Ajusta el aspecto de «insumo». */
.supply-catalog {
  container: supply-catalog / inline-size;
}
.supply-page-heading {
  margin-bottom: 20px;
}
.supply-page-title {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}
.supply-page-title > svg {
  width: 36px;
  height: 36px;
  color: #ed142c;
  flex: none;
}
.supply-page-title h1 {
  margin: 0;
}
.supply-page-title p {
  margin: 6px 0 0;
  font-size: 14px;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «insumo». */
.supply-navigation {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px 16px;
  margin-bottom: 20px;
  border-bottom: 1px solid var(--supply-line);
}
.supply-navigation .supply-mode-tabs {
  min-width: 0;
  max-width: 100%;
  margin: 0;
}
.supply-navigation .configuration-tabs {
  border-bottom: 0;
  margin: 0;
}
.supply-navigation .configuration-tabs button {
  font-weight: 600;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «insumo». */
.supply-catalog-views {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding-bottom: 6px;
}
.supply-category-list {
  min-width: 0;
  background: var(--supply-panel);
}
.supply-category-list:focus {
  outline: none;
}
.supply-category-tools, .supply-category-actions {
  display: flex;
  align-items: stretch;
  flex-wrap: wrap;
  gap: 10px;
}
.supply-category-tools {
  margin-bottom: 20px;
}
.supply-category-actions {
  margin-inline-start: auto;
}
.supply-category-tools button, .supply-catalog-views button, .supply-category-empty button {
  min-height: 44px;
}
.supply-category-actions svg {
  width: 19px;
  height: 19px;
  flex: none;
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «insumo · categoría · búsqueda». */
.supply-category-search {
  display: flex;
  align-items: center;
  gap: 9px;
  flex: 0 1 40%;
  min-width: 0;
  min-height: 44px;
  padding-inline: 11px;
  border: 1px solid var(--supply-line);
  border-radius: 9px;
  background: var(--supply-soft);
}
.supply-category-search svg {
  width: 18px;
  height: 18px;
  color: var(--supply-muted);
  flex: none;
}
.supply-category-search input {
  width: 100%;
  min-width: 0;
  min-height: 42px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
}
.supply-category-search input::placeholder {
  color: var(--supply-muted);
}
.supply-category-search:focus-within {
  outline: 2px solid #ed142c;
  outline-offset: 2px;
}
.supply-category-search input:focus-visible {
  outline: none;
}
/* Ajusta el tamaño y el espacio de «insumo · pestañas». */
.supply-manager-tabs {
  max-width: 100%;
  margin: 0 0 20px;
}
.cuadricula-categorias-insumos {
 display: grid;
 grid-template-columns: repeat(auto-fill,minmax(min(100%, 220px),1fr));
 gap: 12px;
}
/* Superficie y colores de las tarjetas en ambos temas. */
.tarjeta-categoria-insumo {
 --category-accent: #a71a31;
 --category-tint: #fceef0;
 display: flex;
 flex-direction: column;
 gap: 14px;
 min-width: 0;
 padding: 14px;
 border: 1px solid var(--supply-line);
 border-radius: 12px;
 background: var(--supply-panel);
 box-shadow: 0 2px 6px #15213b08;
 overflow-wrap: anywhere;
}
html[data-theme=dark] .tarjeta-categoria-insumo {
 --category-accent: #ffb2bf;
 --category-tint: #402a38;
 background: #252733;
 box-shadow: none;
}
/* Nombre y datos de conservación y unidad. */
.tarjeta-categoria-insumo h3 {
 margin: 0;
 font-size: clamp(1.125rem, 1.9cqi, 1.375rem);
 font-weight: 700;
 line-height: 1.25;
}
.tarjeta-categoria-insumo dl {
 display: grid;
 gap: 8px;
 margin: 0;
}
.tarjeta-categoria-insumo dt {
 margin: 0;
 margin-bottom: 2px;
 color: color-mix(in srgb, var(--supply-muted) 70%, var(--supply-ink));
 font-size: .8125rem;
}
.tarjeta-categoria-insumo dd {
 margin: 0;
 font-size: .9375rem;
 line-height: 1.35;
}
/* El margen automático alinea el conteo y la acción al pie de cada tarjeta. */
.pie-tarjeta-categoria-insumo {
 display: flex;
 flex-wrap: wrap;
 align-items: center;
 justify-content: space-between;
 gap: 4px 8px;
 margin-top: auto;
 padding-top: 6px;
 border-top: 1px solid var(--supply-line);
}
.conteo-tarjeta-categoria-insumo {
 font-size: .8125rem;
 font-weight: 650;
 color: color-mix(in srgb, var(--supply-muted) 70%, var(--supply-ink));
}
.pie-tarjeta-categoria-insumo button {
 display: inline-flex;
 align-items: center;
 justify-content: center;
 gap: 6px;
 min-height: 44px;
 margin-inline-start: auto;
 padding: 4px 8px;
 border: 0;
 border-radius: 7px;
 background: transparent;
 color: var(--category-accent);
 font: inherit;
 font-size: .875rem;
 font-weight: 700;
 cursor: pointer;
}
.pie-tarjeta-categoria-insumo button svg {
 width: 15px;
 height: 15px;
 flex: none;
}
.pie-tarjeta-categoria-insumo button:is(:focus-visible,:active) {
 background: var(--category-tint);
}
.pie-tarjeta-categoria-insumo button:focus-visible {
 outline: 2px solid currentColor;
 outline-offset: 1px;
}
@media (hover:hover) {
 .pie-tarjeta-categoria-insumo button:hover {
  background: var(--category-tint);
 }
}
.supply-category-empty {
  padding: 42px 12px;
  text-align: center;
}
/* Ajusta los colores y bordes, el tamaño y el espacio de «insumo · categoría». */
.supply-category-empty > svg {
  width: 42px;
  height: 42px;
  color: #ed142c;
}
.supply-category-empty h3 {
  margin: 14px 0 16px;
  font-size: 17px;
  line-height: 1.4;
}
.supply-category-count {
  margin: 16px 0 0;
  color: var(--supply-muted);
  font-size: 12px;
}
/* Ajusta los colores y bordes, el tamaño y el espacio de «insumo · modo · nota». */
.supply-mode-note {
  color: var(--supply-muted);
  font-size: 13px;
  line-height: 1.6;
}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container supply-catalog (max-width:650px) {
 /* Ajusta la posición y la distribución de «insumo · categoría · búsqueda». */
 .supply-category-search {
    flex: 1 1 100%;
  }
 .supply-category-actions {
    margin-inline-start: 0;
  }
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (pointer:coarse) {
 /* Ajusta el tamaño y el espacio de «insumo · categoría · búsqueda». */
 .supply-category-search input {
    font-size: 16px;
  }
}
.supply-provider-search {
  --entry-lines: var(--supply-line);
  --entry-control: var(--supply-soft);
  --entry-ink: var(--supply-ink);
}
.supply-dialog input.minimum-guided:focus-visible {
  outline: none;
  box-shadow: none;
}
.supply-dialog input.minimum-guided.minimum-attention {
  outline: 3px solid #ed242e;
  outline-offset: 4px;
}
</style>
