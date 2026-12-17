<script setup>
import { hondurasPhoneError, hondurasPhonePattern, isHondurasPhone, sanitizeHondurasPhone } from "../../../../shared/honduras-phone.mjs"
/* Este archivo reúne el funcionamiento de proveedores. */
import {operationUuid} from '~/utils/operationUuid'
import {supplierReport} from '~/utils/supplierReport.client'

/* Configura la página y las comprobaciones que se hacen al entrar. */
definePageMeta({middleware:['auth','inventory-read']})
/* Define el título que muestra el navegador. */
useHead({title:'Proveedores | FastRestaurant'})
const {session}=useAuth()
const search=ref(''),tab=ref('suppliers'),status=ref('all'),page=ref(1)
const suppliersPanel=ref(null)
useTabPanelMotion(tab,suppliersPanel)
const {data:supplierData,pending,error,refresh,initialRead}=useInventoryRead('/api/inventario/proveedores')
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const suppliers=computed(()=>supplierData.value||[])
const canCreate=computed(()=>session.value?.permisos.includes('inventario.recibir'))
const canEdit=computed(()=>session.value?.permisos.includes('inventario.insumos.editar'))
const editor=ref(null),saving=ref(false),reportBusy=ref(false),operation=ref(''),version=ref('')
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const readOnly=ref(false)
const editing=ref(null),formError=ref(''),notice=ref(''),sort=ref('name'),direction=ref(1)
const confirmation=ref(null),pendingSupplier=ref(null),nameInput=ref(null)
let noticeTimer
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(notice,()=>clearTimeout(noticeTimer),{flush:'sync'})
/* Limpia los recursos de la pantalla antes de salir de ella. */
onBeforeUnmount(()=>clearTimeout(noticeTimer))
/* Muestra los datos que corresponden a estado. */
function showStatusNotice(){
 clearTimeout(noticeTimer)
 notice.value='Estado del proveedor actualizado.'
 noticeTimer=setTimeout(()=>{notice.value=''},4000)
}

/* Define las opciones de opciones que se usan en esta sección. */
const businessOptions=[
 'Abarrotes y granos básicos','Carnes rojas y embutidos','Aves y huevos','Pollo',
 'Pescados y mariscos','Frutas y verduras','Lácteos y derivados',
 'Panadería y repostería','Bebidas no alcohólicas','Refrescos','Cervezas, vinos y licores',
 'Café, té e infusiones','Especias, salsas y condimentos','Productos congelados',
 'Limpieza e higiene','Empaques y desechables','Equipos y utensilios de cocina','Otros'
]
const departmentOptions=[
 'Atlántida','Choluteca','Colón','Comayagua','Copán','Cortés',
 'El Paraíso','Francisco Morazán','Gracias a Dios','Intibucá','Islas de la Bahía',
 'La Paz','Lempira','Ocotepeque','Olancho','Santa Bárbara','Valle','Yoro'
]
const blank=()=>({name:'',taxId:'',business:'',phone:'',email:'',contact:'',position:'',address:'',city:'',region:'',active:true})
const form=reactive(blank())
function limpiarCampoProveedor(texto, campo) {
  if (campo === 'phone') return sanitizeHondurasPhone(texto)
  if (campo === 'taxId') return texto.replace(/[^0-9]/g, '').slice(0, 14)
  return texto.replace(/\p{N}/gu, '')
}

// Valida el valor completo para permitir reemplazar una parte del campo sin sobrepasar sus límites.
function bloquearCaracteresInvalidos(evento, campo) {
  if (!evento.data) return
  const entrada = evento.target
  const prefijo = entrada.value.slice(0, entrada.selectionStart)
  const sufijo = entrada.value.slice(entrada.selectionEnd)
  const textoPropuesto = prefijo + evento.data + sufijo
  if (limpiarCampoProveedor(textoPropuesto, campo) !== textoPropuesto) {
    evento.preventDefault()
  }
}

// Al limpiar texto pegado, devuelve el cursor a la posición equivalente.
function actualizarCampoProveedor(evento, campo) {
  const entrada = evento.target
  const prefijo = entrada.value.slice(0, entrada.selectionStart)
  const posicion = limpiarCampoProveedor(prefijo, campo).length
  const textoLimpio = limpiarCampoProveedor(entrada.value, campo)
  if (entrada.value !== textoLimpio) {
    entrada.value = textoLimpio
    entrada.setSelectionRange(posicion, posicion)
  }
  form[campo] = textoLimpio
}
const normalize=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const duplicateMessages={
 name:'Esta razón social pertenece a otro proveedor. Favor verificar.',
 taxId:'Este RTN está ligado a otro proveedor. Favor verificar.',
 phone:'Este teléfono pertenece a otro proveedor. Favor verificar.',
 email:'Este correo pertenece a otro proveedor. Favor verificar.'
}
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const rejectedDuplicates=ref({})
/* Prepara los datos de clave que usa esta operación. */
const duplicateKey=value=>String(value??'').trim().toLowerCase()
const duplicateErrors=computed(()=>{
 const errors={}
 if(readOnly.value)return errors
 for(const field of Object.keys(duplicateMessages)){
  const value=duplicateKey(form[field])
  if(value && (rejectedDuplicates.value[field]===value || suppliers.value.some(s=>s.id!==editing.value&&duplicateKey(s[field])===value))){
   errors[field]=duplicateMessages[field]
  }
 }
 return errors
})
const collator=new Intl.Collator('es',{numeric:true,sensitivity:'base'})
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const filtered=computed(()=>suppliers.value.filter(s=>(status.value==='all'||s.active===(status.value==='active'))&&normalize(Object.values(s).join(' ')).includes(normalize(search.value))).filter(s=>tab.value!=='contacts'||s.contact||s.phone||s.email).sort((a,b)=>Number(b.active)-Number(a.active)||direction.value*collator.compare(a[sort.value]||'',b[sort.value]||'')))
const pages=computed(()=>Math.max(1,Math.ceil(filtered.value.length/10)))
const visible=computed(()=>filtered.value.slice((page.value-1)*10,page.value*10))
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch([search,tab,status],()=>page.value=1)
watch(pages,value=>page.value=Math.min(page.value,value))
function sortBy(key){direction.value=sort.value===key?-direction.value:1;sort.value=key}
/* Abre los datos que corresponden a formulario. */
async function openForm(item=null,viewOnly=false){readOnly.value=viewOnly;editing.value=item?.id??null;Object.assign(form,Object.fromEntries(Object.keys(blank()).map(key=>[key,item?(item[key]??blank()[key]):blank()[key]])));formError.value='';rejectedDuplicates.value={};operation.value=viewOnly?'':operationUuid();version.value=item?.version||'';await nextTick();editor.value.showModal();nameInput.value?.focus({preventScroll:true})}
async function editDetails(){
 if(!canEdit.value||!editing.value||saving.value)return
 operation.value=operationUuid();readOnly.value=false;formError.value=''
 await nextTick();nameInput.value?.focus({preventScroll:true})
}
/* Cierra los datos que corresponden a formulario. */
function closeForm(){if(saving.value)return;editor.value?.close();editing.value=null;readOnly.value=false;formError.value='';Object.assign(form,blank())}
async function save(){
 if(readOnly.value||saving.value)return
 const entry=Object.fromEntries(Object.entries(form).map(([key,value])=>[key,typeof value==='string'?value.trim():value]))
 if(!entry.name){formError.value='Ingresa el nombre o razón social.';nameInput.value?.focus();return}
 if(entry.phone&&!isHondurasPhone(entry.phone)){formError.value=hondurasPhoneError;return}
 if(entry.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(entry.email)){formError.value='Ingresa un correo electrónico válido.';return}
 if(Object.keys(duplicateErrors.value).length)return
 saving.value=true;formError.value=''
 try{
  await $fetch('/api/inventario/proveedores'+(editing.value?'/'+editing.value:''),{method:editing.value?'PATCH':'POST',headers:{'X-FastRestaurant-Request':'1'},body:{...entry,operation:operation.value,version:version.value}})
  notice.value=editing.value?'Proveedor actualizado.':'Proveedor registrado y disponible en Inventario.'
  saving.value=false;closeForm();await refresh({preserveData:true})
 }catch(e){
  if(Array.isArray(e.data?.fields)){
   for(const field of e.data.fields){
    if(field in duplicateMessages)rejectedDuplicates.value[field]=duplicateKey(entry[field])
   }
  }
  formError.value=e.data?.fields?.length?'':e.data?.message||'No se pudo guardar el proveedor. Puedes volver a intentar.'
 }finally{saving.value=false}
}
/* Prepara los datos de estado que usa esta operación. */
function askStatus(item){pendingSupplier.value=item;confirmation.value.showModal()}
/* Cambia los datos que corresponden a estado. */
async function changeStatus(){
 if(saving.value)return
 saving.value=true
 const item=pendingSupplier.value
 try{await $fetch('/api/inventario/proveedores/'+item.id,{method:'PATCH',headers:{'X-FastRestaurant-Request':'1'},body:{...Object.fromEntries(Object.keys(blank()).map(key=>[key,item[key]??''])),active:!item.active,operation:operationUuid(),version:item.version}});confirmation.value.close();showStatusNotice();await refresh({preserveData:true})}
 catch(e){notice.value=e.data?.message||'No se pudo actualizar el estado.';confirmation.value.close()}finally{saving.value=false}
}
/* Exporta los datos que corresponden a reporte. */
async function exportReport(pdf){if(reportBusy.value)return;reportBusy.value=true;try{await supplierReport(filtered.value,`Sucursal: ${session.value?.sucursal.nombre||''}`,pdf)}catch{notice.value='No se pudo generar el reporte. Vuelve a intentar.'}finally{reportBusy.value=false}}


await initialRead
</script>

<template>
 <!-- Usa el componente EstructuraSistema para el funcionamiento de proveedores. -->
 <EstructuraSistema v-if="session" v-model:search="search" view="inventario" search-placeholder="Buscar proveedor o contacto…" search-label="Buscar proveedores">
  <main class="inventory-main suppliers-page">
   <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
   <header class="suppliers-heading"><div class="suppliers-title"><IconoAplicacion name="truck"/><div><h1>Proveedores</h1><p>Administra el catálogo de proveedores del restaurante.</p></div></div></header>
   <div class="suppliers-navigation"><div class="suppliers-tabs configuration-tabs" :style="{ '--selected-tab': tab === 'suppliers' ? 0 : 1 }" role="tablist" aria-label="Vistas de proveedores"><button id="suppliers-tab" ref="suppliersTab" role="tab" :aria-selected="tab==='suppliers'" aria-controls="suppliers-list" :tabindex="tab==='suppliers'?0:-1" @click="tab='suppliers'" @keydown.right.prevent="tab='contacts';$refs.contactsTab.focus()">Proveedores</button><button id="contacts-tab" ref="contactsTab" role="tab" :aria-selected="tab==='contacts'" aria-controls="suppliers-list" :tabindex="tab==='contacts'?0:-1" @click="tab='contacts'" @keydown.left.prevent="tab='suppliers';$refs.suppliersTab?.focus()">Contactos</button></div><div class="suppliers-report-actions"><button class="inventory-secondary-button" :disabled="reportBusy||!suppliers.length" @click="exportReport(false)">Imprimir listado</button><button class="inventory-secondary-button" :disabled="reportBusy||!suppliers.length" @click="exportReport(true)">Generar PDF</button></div></div><p v-if="error" role="alert">{{ error }} <button @click="refresh()">Reintentar</button></p><p v-if="pending&&!supplierData" role="status">Cargando proveedores…</p>
   <p v-if="notice" class="suppliers-notice" role="status">{{ notice }}</p>
   <div class="suppliers-layout" >
    <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
    <section ref="suppliersPanel" id="suppliers-list" class="suppliers-list inventory-list-panel inventory-detail-list" role="tabpanel" :aria-busy="pending" :aria-labelledby="tab==='suppliers'?'suppliers-tab':'contacts-tab'">
     <h2 class="inventory-list-title">{{ tab === 'suppliers' ? 'Listado de proveedores' : 'Listado de contactos' }}</h2>
     <div class="suppliers-tools"><label class="suppliers-search"><IconoAplicacion name="search"/><input v-model="search" type="search" maxlength="120" aria-label="Buscar proveedor por nombre, identificación fiscal o contacto" placeholder="Buscar proveedor, identificación fiscal o contacto…"/></label><select v-model="status" aria-label="Filtrar proveedores por estado"><option value="all">Todos los estados</option><option value="active">Activos</option><option value="inactive">Inactivos</option></select>
      <!-- Botón «Registrar proveedor». Abre los datos que corresponden a formulario. -->
      <button v-if="canCreate" type="button" class="inventory-primary-button suppliers-register" @click="openForm()"><IconoAplicacion name="plus"/>Registrar proveedor</button>
     </div>
     <div class="suppliers-table-wrap" tabindex="0" :aria-label="tab==='suppliers'?'Listado de proveedores':'Listado de contactos'" role="region">
      <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
      <table class="inventory-list-table"><thead><tr v-if="tab==='suppliers'"><th class="supplier-code">Código</th><th :aria-sort="sort==='name'?(direction===1?'ascending':'descending'):'none'"><button class="inventory-sort-button" @click="sortBy('name')">Proveedor <span aria-hidden="true">{{ sort === 'name' ? (direction === 1 ? '↑' : '↓') : '↕' }}</span></button></th><th :aria-sort="sort==='taxId'?(direction===1?'ascending':'descending'):'none'"><button class="inventory-sort-button" @click="sortBy('taxId')">RTN / ID fiscal <span aria-hidden="true">{{ sort === 'taxId' ? (direction === 1 ? '↑' : '↓') : '↕' }}</span></button></th><th :aria-sort="sort==='phone'?(direction===1?'ascending':'descending'):'none'"><button class="inventory-sort-button" @click="sortBy('phone')">Teléfono <span aria-hidden="true">{{ sort === 'phone' ? (direction === 1 ? '↑' : '↓') : '↕' }}</span></button></th><th>Estado</th><th scope="col">Acciones</th></tr><tr v-else><th class="supplier-code">Código</th><th>Contacto</th><th>Proveedor</th><th>Teléfono / correo</th><th>Cargo</th><th><span class="sr-only">Acciones</span></th></tr></thead>
       <tbody v-preserve-table-scroll="page"><tr v-for="supplier in visible" :key="supplier.id"><td>{{ supplier.code }}</td>
        <!-- Muestra este bloque únicamente cuando se cumple la condición indicada. -->
        <template v-if="tab==='suppliers'"><td><div class="supplier-name"><div><strong>{{ supplier.name }}</strong><small>{{ supplier.business || 'Sin giro especificado' }}</small></div></div></td><td>{{ supplier.taxId || '—' }}</td><td>{{ supplier.phone || '—' }}</td><td><span class="supplier-state" :class="{'is-active':supplier.active}">{{ supplier.active?'Activo':'Inactivo' }}</span></td></template>
        <template v-else><td><strong>{{ supplier.contact || 'Contacto general' }}</strong></td><td>{{ supplier.name }}</td><td>{{ supplier.phone || '—' }}<small>{{ supplier.email || 'Sin correo registrado' }}</small></td><td>{{ supplier.position || '—' }}</td></template>
        <td><div class="supplier-row-actions"><button :aria-label="`Ver detalles de ${supplier.name}`" title="Ver detalles del proveedor" @click="openForm(supplier,true)"><IconoAplicacion name="eye"/></button><template v-if="canEdit"><button :aria-label="`Editar ${supplier.name}`" title="Editar proveedor" @click="openForm(supplier)"><IconoAplicacion name="edit"/></button><button :aria-label="`${supplier.active?'Inactivar':'Activar'} ${supplier.name}`" :title="supplier.active?'Inactivar proveedor':'Activar proveedor'" :class="{'is-reactivate':!supplier.active}" @click="askStatus(supplier)"><IconoAplicacion :name="supplier.active?'ban':'refresh'"/></button></template></div></td>
       </tr></tbody></table>
      <div v-if="supplierData&&!filtered.length" class="suppliers-empty"><IconoAplicacion :name="tab==='contacts'?'users':'truck'"/><h2>{{ suppliers.length?'Sin resultados':tab==='contacts'?'Aún no hay contactos':'Aún no hay proveedores en esta vista' }}</h2><p>{{ suppliers.length?'Prueba otro nombre o cambia el filtro de estado.':'Registra un proveedor para comenzar el catálogo.' }}</p><button v-if="suppliers.length" class="inventory-secondary-button" @click="search='';status='all'">Limpiar filtros</button></div>
     </div>
     <!-- Usa el componente PaginacionSistema para el funcionamiento de proveedores. -->
     <PaginacionSistema v-if="pages>1" v-model="page" :pages="pages" label="Paginación de proveedores">Mostrando {{ (page-1)*10+1 }}–{{ Math.min(page*10,filtered.length) }} de {{ filtered.length }}</PaginacionSistema><p v-else class="suppliers-count">{{ filtered.length }} {{ tab==='contacts'?'contactos':'proveedores' }}</p>
    </section>

   </div>
  </main>
  <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
  <dialog ref="editor" class="suppliers-page supplier-dialog" aria-labelledby="supplier-form-title" @cancel="saving?$event.preventDefault():closeForm()">    <section class="suppliers-panel supplier-editor" aria-labelledby="supplier-form-title"><header><div><div><span class="supplier-form-eyebrow">CATÁLOGO · PROVEEDORES</span><div class="supplier-title-row"><h2 id="supplier-form-title">{{ readOnly?'Detalles del proveedor':editing?'Editar proveedor':'Registrar proveedor' }}</h2><button v-if="readOnly&&canEdit" type="button" class="inventory-secondary-button supplier-edit-details" @click="editDetails"><IconoAplicacion name="edit"/>Editar proveedor</button></div><p>{{ readOnly?'Consulta los datos registrados del proveedor.':editing?'Actualiza los datos del proveedor.':'Ingresa los datos del nuevo proveedor.' }}</p></div></div><button type="button" class="supplier-close" aria-label="Cerrar formulario" @click="closeForm"><IconoAplicacion name="close"/></button></header>
     <!-- Formulario de esta sección. Agrupa los campos y ejecuta la acción de guardado o búsqueda al enviarlo. -->
     <form @submit.prevent="save"><div v-if="editing" class="supplier-edit-overview"><p class="supplier-form-code"><span>Código del proveedor</span><strong>{{ suppliers.find(s=>s.id===editing)?.code }}</strong></p><div class="supplier-active-control"><div><span id="supplier-active-label">Proveedor activo</span><small>{{ form.active?'Disponible para nuevas recepciones':'Inactivo para nuevas recepciones' }}</small></div><button type="button" role="switch" aria-labelledby="supplier-active-label" :aria-checked="form.active" :disabled="saving||readOnly" class="supplier-active-switch" @click="form.active=!form.active"><span aria-hidden="true" /></button></div></div>
      <fieldset class="supplier-general-fields" :disabled="readOnly"><legend>Información general</legend><label>Nombre o razón social *<input ref="nameInput" v-model="form.name" required maxlength="150" placeholder="Ingresa el nombre del proveedor" :aria-invalid="Boolean(duplicateErrors.name)" aria-describedby="supplier-name-duplicate"/><small v-if="duplicateErrors.name" id="supplier-name-duplicate" class="supplier-duplicate-message" aria-live="polite">{{ duplicateErrors.name }}</small></label><label>RTN / identificación fiscal<input :value="form.taxId" inputmode="numeric" pattern="[0-9]{0,14}" maxlength="14" @beforeinput="bloquearCaracteresInvalidos($event, 'taxId')" @input="actualizarCampoProveedor($event, 'taxId')" placeholder="Identificación fiscal del proveedor" :aria-invalid="Boolean(duplicateErrors.taxId)" aria-describedby="supplier-taxId-duplicate"/><small v-if="duplicateErrors.taxId" id="supplier-taxId-duplicate" class="supplier-duplicate-message" aria-live="polite">{{ duplicateErrors.taxId }}</small></label><label>Giro o tipo de productos<select v-model="form.business"><option value="">Selecciona un rubro…</option><option v-if="form.business&&!businessOptions.includes(form.business)" :value="form.business">{{ form.business }} (actual)</option><option v-for="business in businessOptions" :key="business" :value="business">{{ business }}</option></select></label></fieldset>
      <fieldset :disabled="readOnly"><legend>Datos de contacto</legend><div class="supplier-fields"><label>Teléfono<input  :value="form.phone" type="tel" inputmode="numeric" :pattern="hondurasPhonePattern" maxlength="8" @beforeinput="bloquearCaracteresInvalidos($event, 'phone')" @input="actualizarCampoProveedor($event, 'phone')" autocomplete="tel" placeholder="Ingresa el teléfono" :aria-invalid="Boolean(duplicateErrors.phone)" aria-describedby="supplier-phone-duplicate"/><small v-if="duplicateErrors.phone" id="supplier-phone-duplicate" class="supplier-duplicate-message" aria-live="polite">{{ duplicateErrors.phone }}</small></label><label>Correo electrónico<input v-model="form.email" type="email" maxlength="160" autocomplete="email" placeholder="correo@ejemplo.com" :aria-invalid="Boolean(duplicateErrors.email)" aria-describedby="supplier-email-duplicate"/><small v-if="duplicateErrors.email" id="supplier-email-duplicate" class="supplier-duplicate-message" aria-live="polite">{{ duplicateErrors.email }}</small></label><label>Persona de contacto<input :value="form.contact" maxlength="70" @beforeinput="bloquearCaracteresInvalidos($event, 'contact')" @input="actualizarCampoProveedor($event, 'contact')" placeholder="Nombre del contacto"/></label><label>Cargo<input v-model="form.position" maxlength="100" placeholder="Ej. Ejecutivo de ventas"/></label></div></fieldset>
      <fieldset class="supplier-address-fields" :disabled="readOnly"><legend>Dirección</legend><label>Dirección<input v-model="form.address" maxlength="150" autocomplete="street-address" placeholder="Calle, número, colonia…"/></label><div class="supplier-fields"><label>Ciudad<input :value="form.city" maxlength="50" @beforeinput="bloquearCaracteresInvalidos($event, 'city')" @input="actualizarCampoProveedor($event, 'city')" autocomplete="address-level2" placeholder="Ciudad"/></label><label>Departamento<select v-model="form.region" autocomplete="address-level1"><option value="">Selecciona un departamento…</option><option v-if="form.region&&!departmentOptions.includes(form.region)" :value="form.region">{{ form.region }} (actual)</option><option v-for="department in departmentOptions" :key="department" :value="department">{{ department }}</option></select></label></div></fieldset>

      <p v-if="formError" role="alert" class="supplier-error">{{ formError }}</p><footer><button type="button" class="inventory-secondary-button" @click="closeForm">{{ readOnly?'Cerrar':'Cancelar' }}</button><button v-if="!readOnly" class="inventory-primary-button" type="submit" :disabled="saving || Boolean(Object.keys(duplicateErrors).length)"><IconoAplicacion name="save"/>{{ editing?'Guardar cambios':'Guardar proveedor' }}</button></footer>
     </form>
    </section>
  </dialog>
  <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
  <dialog ref="confirmation" class="suppliers-confirm"><h2>{{ pendingSupplier?.active?'Inactivar':'Activar' }} proveedor</h2><p>¿Deseas {{ pendingSupplier?.active?'inactivar':'activar' }} a {{ pendingSupplier?.name }} ?</p><footer><button class="inventory-secondary-button" @click="confirmation.close()">Cancelar</button><button class="inventory-primary-button" @click="changeStatus">{{ pendingSupplier?.active?'Inactivar':'Activar' }}</button></footer></dialog>
 </EstructuraSistema>
</template>

<style scoped>
/* Ajusta los colores y bordes de «página». */
.suppliers-page {
  --supplier-panel: #fff;
  --supplier-soft: #f6f7fb;
  --supplier-border: #e0e6ef;
  --supplier-ink: #24344b;
  --supplier-muted: #718096;
  color: var(--supplier-ink);
  container-type: inline-size;
}
:global(html[data-theme="dark"] .suppliers-page) {
  --supplier-panel: #22232e;
  --supplier-soft: #2b2e3e;
  --supplier-border: #ffffff20;
  --supplier-ink: #e4e8f0;
  --supplier-muted: #b0b8c8;
}
.suppliers-heading,.suppliers-title,.suppliers-register {
  display: flex;
  align-items: center;
  gap: 12px;
}.suppliers-heading {
  justify-content: space-between;
  flex-wrap: wrap;
  margin-bottom: 20px;
}/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de los elementos que coinciden con suppliers-title. */ .suppliers-title>svg {
  width: 36px;
  height: 36px;
  color: #ed142c;
  flex: none;
}.suppliers-title h1 {
  margin: 0;
  font-size: clamp(27px,3vw,36px);
}.suppliers-title p {
  color: var(--supplier-muted);
  font-size: 14px;
  margin: 6px 0 0;
  line-height: 1.5;
}/* Ajusta el tamaño y el espacio de «registro». */ .suppliers-register svg,form footer svg {
  width: 19px;
  height: 19px;
}
.suppliers-tabs {
  --tab-count: 2;
}
.suppliers-tabs button {
  font-weight: 600;
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «vista previa». */
.suppliers-preview {
  display: flex;
  gap: 8px;
  align-items: center;
  font-size: 12px;
  color: var(--supplier-muted);
  line-height: 1.5;
}.suppliers-preview svg {
  width: 17px;
  height: 17px;
  flex: none;
}.suppliers-notice {
  border-left: 3px solid #ed142c;
  background: var(--supplier-soft);
  padding: 12px;
  border-radius: 7px;
  font-size: 13px;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de los elementos que coinciden con suppliers-layout. */
.suppliers-layout {
  display: grid;
  grid-template-columns: minmax(0,1fr);
  gap: 20px;
  align-items: start;
}.suppliers-panel {
  min-width: 0;
  background: var(--supplier-panel);
  border: 1px solid var(--supplier-border);
  border-radius: 15px;
  box-shadow: 0 6px 20px #10182805;
}.suppliers-list {
 min-width: 0;
 background: var(--inventory-detail-surface, #fff);
 border-color: var(--inventory-detail-outline, #d9e3f1);
 color: var(--text-primary, inherit);
}/* Ajusta el tamaño y el espacio de «registro». */ .suppliers-register {
  margin-inline-start: auto;
}.suppliers-tools {
  display: flex;
  align-items: stretch;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 20px;
}.suppliers-search {
  display: flex;
  gap: 9px;
  align-items: center;
  flex: 0 1 40%;
  min-width: 0;
  border: 1px solid var(--supplier-border);
  border-radius: 9px;
  background: var(--supplier-soft);
  padding: 0 11px;
}.suppliers-search svg {
  width: 18px;
  height: 18px;
  flex: none;
  color: var(--supplier-muted);
}.suppliers-search input {
  border: 0!important;
  background: transparent!important;
  padding-left: 0!important;
}/* Ajusta la posición y la distribución, el tamaño y el espacio de los elementos que coinciden con suppliers-tools. */ .suppliers-tools select {
  flex: 0 1 190px;
  max-width: 190px;
  margin-left: 0;
}
.suppliers-page input::placeholder {
  color: var(--supplier-muted);
  opacity: 1;
}.suppliers-page input,.suppliers-page select {
  width: 100%;
  box-sizing: border-box;
  min-width: 0;
  min-height: 42px;
  border: 1px solid var(--supplier-border);
  border-radius: 8px;
  background: var(--supplier-soft);
  color: var(--supplier-ink);
  font: inherit;
  font-size: 13px;
  padding: 10px 11px;
}.suppliers-page :is(input,select,button,summary):focus-visible,.suppliers-confirm button:focus-visible {
  outline: 2px solid #ed142c;
  outline-offset: 3px;
}/* Ajusta el aspecto de «búsqueda». */ .suppliers-search:focus-within {
  border-color: #ed142c;
}.suppliers-search input:focus-visible {
  outline: none;
}
.suppliers-tools > :is(.suppliers-search, select, .suppliers-register) {
 min-height: 44px;
 box-sizing: border-box;
}
.suppliers-tools > select {
 align-self: stretch;
 height: auto;
}
/* Ajusta el aspecto de «mesa». */
.suppliers-table-wrap {
  overflow-x: auto;
}
.suppliers-table-wrap table {
  min-width: 650px;
}
.suppliers-table-wrap :is(th, td) {
  padding: 9px clamp(6px, .7cqi, 12px);
  vertical-align: middle;
}
.suppliers-table-wrap .supplier-code {
  width: 105px;
}
.suppliers-table-wrap th:last-child {
  width: 132px;
}
.suppliers-table-wrap td small {
  display: block;
  margin-top: 5px;
  color: var(--supplier-muted);
  line-height: 1.5;
}/* Ajusta la posición y la distribución, el tamaño y el espacio de «proveedor · nombre». */ .supplier-name {
  display: flex;
  gap: 10px;
  align-items: center;
}.supplier-name>div {
  min-width: 0;
}.supplier-avatar {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex: none;
  background: #ed142c10;
  color: #ed142c;
  border-radius: 10px;
}.supplier-avatar svg {
  width: 21px;
  height: 21px;
}/* Ajusta los colores y bordes, el tamaño y el espacio de «proveedor». */ .supplier-state {
  font-size: 11px;
  color: var(--supplier-muted);
}.supplier-state.is-active {
  color: #28996c;
}.suppliers-empty {
  text-align: center;
  padding: 45px 12px;
  color: var(--supplier-muted);
}.suppliers-empty>svg {
  width: 42px;
  height: 42px;
  color: #ed142c;
}.suppliers-empty h2 {
  font-size: 17px;
  color: var(--supplier-ink);
  margin: 14px 0 8px;
}.suppliers-empty p {
  font-size: 13px;
  line-height: 1.6;
}/* Ajusta los colores y bordes, el tamaño y el espacio de «conteo». */ .suppliers-count {
  padding-top: 16px;
  margin-bottom: 0;
  font-size: 12px;
  color: var(--supplier-muted);
}
.supplier-menu {
  position: relative;
}.supplier-menu summary {
  display: grid;
  place-items: center;
  width: 32px;
  min-height: 36px;
  cursor: pointer;
  list-style: none;
  border-radius: 7px;
}.supplier-menu summary::-webkit-details-marker {
  display: none;
}.supplier-menu summary svg {
  width: 20px;
  height: 20px;
}.supplier-menu>div {
  position: absolute;
  right: 0;
  top: 36px;
  z-index: 4;
  min-width: 170px;
  background: var(--supplier-panel);
  border: 1px solid var(--supplier-border);
  box-shadow: 0 8px 25px #0003;
  border-radius: 8px;
  padding: 5px;
}.supplier-menu button {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 42px;
  width: 100%;
  border: 0;
  background: transparent;
  color: var(--supplier-ink);
  font: inherit;
  font-size: 12px;
  text-align: left;
  padding: 8px;
  cursor: pointer;
}.supplier-menu button:hover {
  background: var(--supplier-soft);
}/* Ajusta la posición y la distribución, el tamaño y el espacio de «proveedor · menú». */ .supplier-menu button svg {
  width: 17px;
  height: 17px;
  flex: none;
}
.supplier-editor>header {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 20px;
  border-bottom: 1px solid var(--supplier-border);
}.supplier-editor>header>div {
  display: grid;
  grid-template-columns: 52px minmax(0,1fr);
  gap: 12px;
  align-items: center;
  min-width: 0;
}.supplier-editor>header>div>svg {
  width: 52px;
  height: 52px;
  color: #ed142c;
}.supplier-editor h2 {
  color: var(--supplier-ink);
  margin: 0;
  font-size: 22px;
}.supplier-editor header p {
  font-size: 13px;
  line-height: 1.5;
  margin: 5px 0 0;
  color: var(--supplier-muted);
}/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «proveedor». */ .supplier-close {
  display: grid;
  place-items: center;
  flex: none;
  width: 36px;
  height: 36px;
  border: 0;
  background: transparent;
  color: var(--supplier-muted);
  cursor: pointer;
}.supplier-close svg {
  width: 21px;
  height: 21px;
}.supplier-editor form {
  padding: 16px 18px;
}.supplier-editor fieldset {
  min-width: 0;
  border: 1px solid var(--supplier-border);
  border-radius: 10px;
  margin: 0 0 16px;
  padding: 12px;
  display: grid;
  gap: 13px;
}.supplier-editor legend {
  padding: 5px 8px;
  font-size: 14px;
  font-weight: 700;
  color: var(--supplier-ink);
  background: var(--supplier-panel);
  border-radius: 5px;
}.supplier-editor label {
  color: var(--supplier-ink);
  display: grid;
  gap: 7px;
  font-size: 12px;
  min-width: 0;
}/* Ajusta la posición y la distribución, el tamaño y el espacio de «proveedor · campos». */ .supplier-fields {
  display: grid;
  grid-template-columns: repeat(2,minmax(0,1fr));
  gap: 13px;
}.supplier-editor footer,.suppliers-confirm footer {
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 10px;
}.supplier-editor footer button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «proveedor · nota». */ .supplier-local-note {
  display: block;
  color: var(--supplier-muted);
  font-size: 11px;
  line-height: 1.5;
  margin-top: 12px;
}.supplier-error {
  color: #ed142c;
  font-size: 13px;
  line-height: 1.5;
}
.suppliers-confirm {
  width: min(430px,calc(100% - 30px));
  box-sizing: border-box;
  border: 1px solid #d1d7e0;
  border-radius: 14px;
  padding: 24px;
  background: #fff;
  color: #24344b;
}.suppliers-confirm::backdrop {
  background: #050b18a6;
  backdrop-filter: blur(4px);
}.suppliers-confirm h2 {
  font-size: 21px;
  margin: 0 0 12px;
}.suppliers-confirm p {
  font-size: 14px;
  line-height: 1.6;
  margin-bottom: 22px;
}:global(html[data-theme="dark"] .suppliers-confirm) {
  background: #22232e;
  color: #e4e8f0;
  border-color: #ffffff20;
}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container(max-width:900px){/* Ajusta la posición y la distribución de los elementos que coinciden con suppliers-layout. */ .suppliers-layout.has-form {
    grid-template-columns: minmax(0,1fr);
  }}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container(max-width:450px){/* Ajusta la posición y la distribución de «proveedor · campos». */ .supplier-fields {
    grid-template-columns: minmax(0,1fr);
  }.supplier-editor>header {
    padding: 16px;
  }.supplier-editor form,.suppliers-list {
    padding: 13px;
  }/* Ajusta la posición y la distribución, el tamaño y el espacio de «registro». */ .suppliers-register {
    width: 100%;
    margin-inline-start: 0;
    justify-content: center;
  }.supplier-editor footer>* {
    flex: 1;
  }.suppliers-tools select {
    max-width: none;
    margin-left: 0;
    flex: 1 1 100%;
  }/* Ajusta la posición y la distribución de «búsqueda». */ .suppliers-search {
    flex: 1 1 100%;
  }.suppliers-title>svg {
    width: 29px;
    height: 29px;
  }.suppliers-title p {
    font-size: 13px;
  }}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(pointer:coarse){/* Ajusta el tamaño y el espacio de «proveedor». */ .supplier-close,.supplier-menu summary {
    min-width: 44px;
    min-height: 44px;
  }}
.supplier-dialog {
  width: min(760px,calc(100% - 28px));
  max-height: calc(100dvh - 32px);
  padding: 0;
  border: 0;
  border-radius: 15px;
  background: var(--supplier-panel);
  overflow: auto;
  color: var(--supplier-ink);
}.supplier-dialog::backdrop {
  background: #050b1899;
  backdrop-filter: blur(6px);
}/* Ajusta la posición y la distribución, el tamaño y el espacio de «reporte». */ .suppliers-report-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  flex-wrap: wrap;
  margin: 16px 0;
}.supplier-dialog .supplier-editor {
  border: 0;
}
.supplier-row-actions {
  display: flex;
  gap: 6px;
}.supplier-row-actions button {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 1px solid var(--supplier-border);
  border-radius: 8px;
  background: var(--supplier-soft);
  color: var(--supplier-ink);
  cursor: pointer;
}.supplier-row-actions button:last-child {
  color: #ed142c;
}.supplier-row-actions svg {
  width: 18px;
  height: 18px;
}/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */ @media(pointer:coarse){/* Ajusta el tamaño y el espacio de «proveedor · fila». */ .supplier-row-actions button {
    width: 44px;
    height: 44px;
  }}
.suppliers-navigation {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  border-bottom: 1px solid var(--supplier-border);
  margin-bottom: 20px;
}.suppliers-navigation .suppliers-tabs {
  border-bottom: 0;
  margin: 0;
}.suppliers-navigation .suppliers-report-actions {
  margin: 0 0 8px;
  gap: 10px;
}/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */ @container(max-width:550px){/* Ajusta la posición y la distribución, el tamaño y el espacio de los elementos que coinciden con suppliers-navigation. */ .suppliers-navigation .suppliers-report-actions {
    width: 100%;
    justify-content: flex-start;
  }.suppliers-navigation .suppliers-report-actions button {
    flex: 1;
  }}
.supplier-form-code {
  display: grid;
  gap: 5px;
  margin: 10px 13px 22px;
  color: var(--supplier-ink);
}.supplier-form-code>span {
  font-size: 13px;
  color: var(--supplier-muted);
}.supplier-form-code>strong {
  font-size: 20px;
  font-weight: 650;
  letter-spacing: .03em;
}/* Ajusta la posición y la distribución, el tamaño y el espacio de «proveedor · activo». */ .supplier-active-control {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin: 6px 13px 20px;
  min-height: 44px;
}.supplier-active-control>div {
  display: grid;
  gap: 5px;
  font-size: 14px;
}.supplier-active-control small {
  font-size: 12px;
  color: var(--supplier-muted);
  line-height: 1.5;
}.supplier-active-switch {
  position: relative;
  flex: none;
  width: 52px;
  height: 30px;
  padding: 3px;
  border: 1px solid var(--supplier-muted);
  border-radius: 20px;
  background: var(--supplier-soft);
  cursor: pointer;
}.supplier-active-switch>span {
  display: block;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--supplier-muted);
  transition: transform .18s ease,background-color .18s ease;
}.supplier-active-switch[aria-checked=true] {
  background: #25996b;
  border-color: #25996b;
}.supplier-active-switch[aria-checked=true]>span {
  transform: translateX(22px);
  background: white;
}.supplier-active-switch:disabled {
  cursor: wait;
  opacity: .6;
}/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */ @media(prefers-reduced-motion:reduce){/* Ajusta el aspecto de «proveedor · activo». */ .supplier-active-switch>span {
    transition: none;
  }}
.supplier-edit-overview {
  display: grid;
  grid-template-columns: 1fr 1fr;
  align-items: center;
  margin: 6px 13px 22px;
  gap: 22px;
}.supplier-edit-overview .supplier-form-code {
  margin: 0;
}.supplier-edit-overview .supplier-active-control {
  margin: 0;
  padding-left: 22px;
  border-left: 1px solid var(--supplier-border);
  min-width: 0;
}/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */ @container(max-width:500px){/* Ajusta la posición y la distribución, el tamaño y el espacio de «proveedor». */ .supplier-edit-overview {
    grid-template-columns: 1fr;
    gap: 16px;
  }.supplier-edit-overview .supplier-active-control {
    padding: 16px 0 0;
    border-left: 0;
    border-top: 1px solid var(--supplier-border);
  }}
.supplier-row-actions button.is-reactivate {
  color: #28996c;
}
.supplier-editor fieldset:disabled :is(input,select) {
  opacity: 1;
  color: var(--supplier-ink);
  cursor: default;
}
/* Ajusta el aspecto de «proveedor · activo». */
.supplier-active-switch:disabled {
  cursor: default;
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(pointer:coarse){/* Ajusta el tamaño y el espacio de «mesa». */ .suppliers-table-wrap th:last-child {
    width: 156px;
  }}
.supplier-edit-details {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  margin-top: 0;
  min-height: 40px;
  font-size: 12px;
}.supplier-edit-details svg {
  width: 17px;
  height: 17px;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «proveedor · fila». */
.supplier-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 16px;
}.supplier-title-row .supplier-edit-details {
  flex: none;
}
.supplier-dialog .supplier-editor label:has(.supplier-duplicate-message) {
  position: relative;
}
.supplier-dialog .supplier-duplicate-message {
 position:absolute;
 inset-inline:0;
 top:calc(100% + 2px);
 z-index:2;
 padding:3px 6px;
 border-radius:5px;
 background:var(--supplier-panel);
 box-shadow:0 2px 6px #0002;
 font-size:11px;
 line-height:1.25;
 color:#b91c36;
 pointer-events:none;
}
html[data-theme="dark"] .supplier-dialog .supplier-duplicate-message {
  color: #ffadb8;
}
.supplier-dialog input[aria-invalid="true"] {
  border-color: #d92c47;
}
/* Shared form layout for registration, details and editing. */
.supplier-dialog {
 width:min(680px,calc(100% - 28px));
 max-height:calc(100dvh - 32px);
 border:1px solid var(--supplier-border);
 border-radius:16px;
 padding:clamp(16px,3vw,24px);
}
.supplier-dialog .supplier-editor {
  background: transparent;
  box-shadow: none;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «proveedor · ventana». */
.supplier-dialog .supplier-editor > header {
  padding: 0 0 20px;
  align-items: flex-start;
}
.supplier-dialog .supplier-editor > header > div {
  display: block;
}
.supplier-form-eyebrow {
  display: block;
  margin-bottom: 8px;
  font-size: 12px;
  line-height: 1.4;
  font-weight: 700;
  letter-spacing: .1em;
  color: #ed142c;
}
/* Ajusta el tamaño y el espacio de «proveedor · ventana». */
.supplier-dialog .supplier-editor h2 {
  font-size: clamp(27px,4vw,34px);
  line-height: 1.2;
}
.supplier-dialog .supplier-editor header p {
  font-size: 14px;
  margin: 8px 0 0;
}
.supplier-dialog .supplier-close {
  width: 36px;
  min-height: 36px;
  border: 1px solid var(--supplier-border);
  border-radius: 8px;
  background: var(--supplier-soft);
}
.supplier-dialog .supplier-editor form {
  padding: 20px 0 0;
}
.supplier-dialog .supplier-editor fieldset {
  border: 0;
  border-radius: 0;
  padding: 0;
  margin: 0 0 24px;
  gap: 16px;
}
.supplier-dialog .supplier-editor legend {
  width: 100%;
  padding: 0 0 10px;
  margin-bottom: 14px;
  border-bottom: 1px solid var(--supplier-border);
  border-radius: 0;
  background: transparent;
  font-size: 16px;
  font-weight: 700;
}
.supplier-dialog .supplier-editor label {
  font-size: 13px;
  gap: 7px;
}
.supplier-dialog .supplier-editor :is(input,select) {
  height: 44px;
  min-height: 44px;
  border-radius: 8px;
  box-sizing: border-box;
}
/* Ajusta el tamaño y el espacio de «proveedor · ventana». */
.supplier-dialog .supplier-editor .supplier-fields {
  gap: 16px;
}
.supplier-dialog .supplier-editor :is(.supplier-general-fields,.supplier-address-fields) {
 grid-template-columns:repeat(2,minmax(0,1fr));
}
.supplier-general-fields > label:first-of-type,
.supplier-address-fields > label {
  grid-column: 1/-1;
}
/* Ajusta la posición y la distribución de «proveedor · campos». */
.supplier-address-fields > .supplier-fields {
  display: contents;
}
.supplier-dialog .supplier-edit-overview {
  margin: 0 0 24px;
}
.supplier-dialog .supplier-editor footer {
  border-top: 1px solid var(--supplier-border);
  padding-top: 18px;
}
.supplier-dialog .supplier-editor footer button {
  min-height: 44px;
}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container(max-width:500px) {
 /* Ajusta la posición y la distribución de «proveedor · ventana». */
 .supplier-dialog .supplier-editor :is(.supplier-general-fields,.supplier-address-fields,.supplier-fields) {
  grid-template-columns:minmax(0,1fr);
 }
}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(pointer:coarse) {
 /* Ajusta el tamaño y el espacio de «proveedor · ventana». */
 .supplier-dialog .supplier-editor :is(input,select) {
    font-size: 16px;
  }
 .supplier-dialog .supplier-close {
    width: 44px;
    min-height: 44px;
  }
}
</style>
