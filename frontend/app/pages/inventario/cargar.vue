<script setup>
import {inventoryLocations} from '~/data/inventoryPreview'
import {parseInventoryDecimal,estimatedLineCents,inventoryMoney} from '~/utils/inventoryDecimal'
import {branchLocalMinute} from '~/data/orderFlowPreview'
definePageMeta({middleware:['auth','inventory-preview']})
useHead({title:'Cargar inventario | FastRestaurant',htmlAttrs:{lang:'es'}})
const {session}=useAuth()
const {rows,products,suppliers,total,recordDate,add,chooseProduct,loadExample,remove,clear,createProduct,finish}=useInventoryPreview()
const search=ref('')
const addMenu=ref(null)
const picker=ref(null)
const codeDialog=ref(null)
const productDialog=ref(null)
const confirmation=ref(null)
const clearDialog=ref(null)
const pickerSearch=ref('')
const code=ref('')
const codeError=ref('')
const errors=ref({})
const formError=ref('')
const snapshot=ref(null)
const timezone=computed(()=>session.value?.sucursal.zonaHoraria || 'America/Tegucigalpa')
if(!recordDate.value)recordDate.value=branchLocalMinute(timezone.value).slice(0,10)
const normalize=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const filteredProducts=computed(()=>products.value.filter(p=>normalize(`${p.name} ${p.code} ${p.category}`).includes(normalize(pickerSearch.value))))
function openPicker(){if(addMenu.value)addMenu.value.open=false;pickerSearch.value=search.value;picker.value.showModal()}
function addExisting(id){add(id);picker.value.close();formError.value='';errors.value={}}
function openNew(){if(addMenu.value)addMenu.value.open=false;navigateTo('/inventario/nuevo')}
function addNew(product){createProduct(product);formError.value=''}
function scanCode(){
 const found=products.value.find(p=>p.code.toLowerCase()===code.value.trim().toLowerCase())
 if(!found){codeError.value='El código no coincide con un insumo de esta vista previa.';return}
 add(found.id);codeDialog.value.close();code.value='';codeError.value=''
}
function changeLocation(row){const p=products.value.find(p=>p.id===row.productId);row.current=p?.location===row.location?p.current:'0'}
function clearRows(){clear();errors.value={};formError.value='';clearDialog.value.close()}
function review(){
 errors.value={};formError.value=''
 if(!rows.value.length){formError.value='Agrega al menos un insumo para revisar la carga.';return}
 const ids=new Set()
 for(const row of rows.value){
  const error={};const quantity=parseInventoryDecimal(row.quantity),cost=parseInventoryDecimal(row.cost)
  if(quantity===null||quantity<=0n)error.quantity='Cantidad positiva; máximo 6 decimales.'
  if(cost===null)error.cost='Costo válido, no negativo; máximo 6 decimales.'
  if(!row.supplier)error.supplier='Selecciona proveedor.'
  if(row.expiry && row.expiry<recordDate.value)error.expiry='El vencimiento no puede ser anterior a la fecha de la vista previa.'
  if(!products.value.some(p=>p.id===row.productId)||!inventoryLocations.some(l=>l.id===row.location)||ids.has(row.id))error.quantity='Revisa el insumo y su ubicación.'
  ids.add(row.id)
  if(Object.keys(error).length)errors.value[row.id]=error
 }
 if(Object.keys(errors.value).length){formError.value='Revisa los campos indicados antes de continuar.';nextTick(()=>document.querySelector('.inventory-load-table [aria-invalid="true"]')?.focus());return}
 snapshot.value={rows:rows.value.map(row=>({...row,product:{...products.value.find(p=>p.id===row.productId)}})),total:total.value.toString(),locations:new Set(rows.value.map(row=>row.location)).size,date:recordDate.value,user:session.value.usuario.nombre}
 confirmation.value.showModal()
}
async function confirmPreview(){
 // Sin await/red y sin efecto en existencias: cierre exclusivo de la revisión visual.
 finish();confirmation.value.close();await navigateTo('/inventario/resultado')
}
</script>
<template><EstructuraSistema v-if="session" v-model:search="search" view="inventario" search-placeholder="Buscar insumo, categoría, código o ubicación…" search-label="Buscar insumo para la carga de ejemplo"><main class="inventory-main inventory-load-main"><header class="inventory-page-heading"><div><h1>Cargar inventario</h1><p>Prepara una entrada de insumos para revisar la interfaz.</p></div><NuxtLink class="inventory-secondary-button" to="/inventario"><IconoAplicacion name="arrow" class="inventory-back-icon" />Volver al inicio</NuxtLink></header><section class="inventory-load-panel"><header class="inventory-load-panel-heading"><IconoAplicacion name="list" /><div><h2>Insumos a cargar</h2><p>Productos de distintos proveedores en una misma vista previa.</p></div><div class="inventory-load-actions"><button class="inventory-blue-button" @click="codeError='';code='';codeDialog.showModal()"><IconoAplicacion name="barcode" />Escanear código</button><details ref="addMenu" class="inventory-add-menu"><summary class="inventory-primary-button"><IconoAplicacion name="plus" />Agregar producto<IconoAplicacion name="chevron" /></summary><div><button @click="openPicker"><IconoAplicacion name="bag" /><span><strong>Agregar producto existente</strong><small>Selecciona un insumo del catálogo de ejemplo.</small></span></button><button @click="openNew"><IconoAplicacion name="plus" /><span><strong>Crear nuevo insumo</strong><small>Agregar a la maqueta, sin registrarlo en la base.</small></span></button></div></details></div></header><div class="inventory-load-metadata"><label class="flow-field"><span>Usuario que registra esta carga</span><div class="inventory-locked-field"><IconoAplicacion name="user" /><input :value="session.usuario.nombre" readonly aria-label="Usuario que registra esta carga"><IconoAplicacion name="lock" /></div><small>Usuario de la sesión actual; no puede modificarse.</small></label><label class="flow-field" for="inventory-record-date"><span>Fecha de registro de esta carga</span><input id="inventory-record-date" :value="recordDate" type="date" readonly><small>Fecha de vista previa en la zona de la sucursal.</small></label></div><p v-if="formError" class="inventory-validation-banner" role="alert">{{ formError }}</p><TablaCargaInventario v-if="rows.length" :rows="rows" :products="products" :suppliers="suppliers" :errors="errors" @choose="chooseProduct" @location="changeLocation" @remove="remove" /><div v-else class="inventory-empty inventory-empty-load"><IconoAplicacion name="box" /><h3>Agrega los insumos de la carga</h3><p>Selecciona productos de ejemplo o crea un insumo local.</p><button class="inventory-primary-button" @click="openPicker"><IconoAplicacion name="plus" />Agregar producto existente</button></div><div class="inventory-example-actions"><button @click="loadExample();errors={};formError=''">Usar los 8 insumos del prototipo</button><span>Reemplaza las filas de esta maqueta. No cambia existencias.</span></div></section><section class="inventory-load-total"><IconoAplicacion name="bag" /><div><h2>Total de la carga</h2><p>{{ rows.length }} insumos · Valor estimado de la selección</p></div><div class="inventory-total-count"><IconoAplicacion name="box" /><div><small>Productos</small><strong>{{ rows.length }} <span>insumos</span></strong></div></div><div class="inventory-total-money"><IconoAplicacion name="coins" /><div><small>Total estimado</small><strong>{{ inventoryMoney(total) }}</strong></div></div></section><footer class="inventory-load-footer"><p><span class="preview-badge">Vista previa</span>No guarda insumos ni aumenta stock.</p><button class="inventory-secondary-button" :disabled="!rows.length" @click="clearDialog.showModal()"><IconoAplicacion name="refresh" />Limpiar</button><button class="inventory-primary-button" @click="review"><IconoAplicacion name="save" />Revisar carga</button></footer></main>
<DialogoInsumo ref="productDialog" @create="addNew" />
<dialog ref="picker" class="inventory-small-dialog" aria-labelledby="inventory-picker-title"><header class="inventory-dialog-heading"><div><h2 id="inventory-picker-title">Agregar producto existente</h2><p>Catálogo de ejemplo de esta vista previa.</p></div><button class="dialog-close" aria-label="Cerrar catálogo" @click="picker.close()"><IconoAplicacion name="close" /></button></header><label class="flow-field"><span>Buscar insumo</span><input v-model="pickerSearch" type="search" maxlength="100" placeholder="Nombre, categoría o código" aria-label="Buscar insumo en catálogo"></label><ul class="inventory-product-picker"><li v-for="product in filteredProducts" :key="product.id"><button @click="addExisting(product.id)"><IconoAplicacion name="box" /><span><strong>{{ product.name }}</strong><small>{{ product.code }} · {{ product.category }} · {{ product.unit }}</small></span><IconoAplicacion name="plus" /></button></li></ul><p v-if="!filteredProducts.length" class="inventory-preview-note">No hay insumos con esta búsqueda.</p></dialog>
<dialog ref="codeDialog" class="inventory-small-dialog" aria-labelledby="inventory-code-title"><header class="inventory-dialog-heading"><div><h2 id="inventory-code-title">Escanear código</h2><p>Usa un lector en modo teclado o ingresa el código manualmente.</p></div><button class="dialog-close" aria-label="Cerrar ingreso de código" @click="codeDialog.close()"><IconoAplicacion name="close" /></button></header><form @submit.prevent="scanCode"><label class="flow-field" for="inventory-code"><span>Código de ejemplo</span><input id="inventory-code" v-model="code" maxlength="60" placeholder="Ej. INS-001" :aria-invalid="Boolean(codeError)"><small v-if="codeError" class="field-error">{{ codeError }}</small></label><p class="inventory-preview-note">Esta pantalla no activa la cámara ni certifica compatibilidad con un lector físico.</p><button class="inventory-primary-button" type="submit">Agregar por código</button></form></dialog>
<dialog ref="clearDialog" class="inventory-small-dialog" aria-labelledby="clear-inventory-title"><header class="inventory-dialog-heading"><h2 id="clear-inventory-title">¿Limpiar la carga?</h2></header><p class="inventory-preview-note">Se quitarán las filas de esta vista previa. No hay una carga guardada.</p><footer class="table-action-footer"><button class="secondary-button" @click="clearDialog.close()">Conservar</button><button class="primary-button" @click="clearRows">Limpiar filas</button></footer></dialog>
<dialog ref="confirmation" class="inventory-confirm-dialog" aria-labelledby="confirm-inventory-title"><template v-if="snapshot"><header class="inventory-dialog-heading"><span class="inventory-confirm-icon"><IconoAplicacion name="check" /></span><div><h2 id="confirm-inventory-title">Confirmar carga de inventario</h2><p>Revisa los datos de esta maqueta. No se registrarán movimientos ni se actualizarán existencias.</p></div><button class="dialog-close" aria-label="Cerrar confirmación de carga" @click="confirmation.close()"><IconoAplicacion name="close" /></button></header><div class="inventory-confirm-metadata"><div><IconoAplicacion name="user" /><span><small>Usuario que revisa</small><strong>{{ snapshot.user }}</strong></span></div><div><IconoAplicacion name="calendar" /><span><small>Fecha de vista previa</small><strong>{{ snapshot.date }}</strong></span></div><div><IconoAplicacion name="list" /><span><small>Insumos a revisar</small><strong>{{ snapshot.rows.length }}</strong></span></div><div><IconoAplicacion name="box" /><span><small>Ubicaciones</small><strong>{{ snapshot.locations }}</strong></span></div></div><h3 class="inventory-confirm-title">Resumen de insumos a cargar</h3><TablaCargaInventario :rows="snapshot.rows" :products="products" readonly /><div class="inventory-confirm-total"><IconoAplicacion name="bag" /><div><h3>Total de la carga</h3><p>{{ snapshot.rows.length }} insumos · Valor estimado de la selección</p></div><strong>{{ inventoryMoney(BigInt(snapshot.total)) }}</strong></div><footer class="inventory-confirm-footer"><p><IconoAplicacion name="info" />Solo completa la revisión visual. No confirma una entrada real.</p><button class="inventory-secondary-button" @click="confirmation.close()">Cancelar</button><button class="inventory-primary-button" @click="confirmPreview"><IconoAplicacion name="check" />Finalizar vista previa</button></footer></template></dialog>
</EstructuraSistema></template>
