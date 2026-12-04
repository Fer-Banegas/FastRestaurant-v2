<script setup>
/* Este archivo reúne el funcionamiento de gestion ubicaciones inventario. */
import { compatibleConservation, conservationOptions } from '~/utils/inventoryConservation'
import {operationUuid} from '~/utils/operationUuid'
import IlustracionAlmacenaje from './IlustracionAlmacenaje.vue'
/* Declara los avisos que este componente puede enviar a quien lo contiene. */
const emit=defineEmits(['changed','receive','workspace-active'])
const {session}=useAuth()
const canReceive=computed(()=>session.value?.permisos.includes('inventario.recibir'))
async function receive(location) {
 if (!location.activa || !canReceive.value) return
 await closeWorkspace()
 emit('receive', location.id)
}
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const dialog=ref(null),data=ref([]),mode=ref('closed'),loading=ref(false),busy=ref(false),error=ref(''),selected=ref(null),destination=ref(''),reason=ref(''),confirmed=ref(false),operation=ref('')
const kinds=[['almacen_seco','Almacén seco','AS'],['freezer','Freezer','FR'],['refrigerador','Refrigerador','RF'],['bodega','Bodega','BD'],['camara_fria','Cámara fría','CF'],['cocina','Cocina','CO'],['estante','Estante','ES'],['otra','Otra','OT']]
const labels=Object.fromEntries(kinds.map(k=>[k[0],k[1]]))
const descriptions={
 almacen_seco:'Para productos que no requieren refrigeración: granos, harinas, conservas y empaques cerrados. Facilita organizar sacos, cajas y botes por producto.',
 freezer:'Para conservar productos congelados, como carnes, mariscos y preparados aptos para congelación. Organiza los lotes y separa los productos según su uso.',
 refrigerador:'Para productos que requieren refrigeración, como lácteos, vegetales y porciones listas para preparación. Ayuda a mantenerlos ordenados y accesibles.',
 bodega:'Espacio de reserva para abastecimiento: cajas, bebidas, empaques y otros productos según sus condiciones de conservación. Útil para reposición de otras áreas.',
 camara_fria:'Recinto refrigerado para almacenar mayor volumen de productos que requieren frío. Permite organizar zonas, estantes y lotes dentro del espacio.',
 cocina:'Área de trabajo para productos destinados a la preparación del servicio. Puede organizar materias primas, porciones y preparados según la operación.',
 estante:'Para clasificar productos en niveles o secciones identificadas. Útil para insumos secos, envases y suministros compatibles con el área.',
 otra:'Para un espacio con uso particular. Describe en los comentarios qué productos se almacenarán y cómo se organizarán.'
}
const useDescriptions={
 bruto:'Libras (lb) por defecto; puedes elegir otra unidad de pesaje. Ideal para materias primas y productos a granel que se reciben o almacenan antes de dividirlos en porciones.',
 porcionado:'Onzas (oz) por defecto para el peso individual; puedes elegir otra unidad. Ideal para productos ya pesados y divididos en porciones; las existencias se cuentan por porciones.',
 mixto:'Ideal para combinar cajas, sacos, botes, unidades y productos por peso. Cada producto conserva su presentación y unidad correspondiente.'
}
/* Prepara los datos de fecha que usa esta operación. */
function creationDate(value){if(!value||!Number.isFinite(new Date(value).getTime()))return 'No registrada';return new Intl.DateTimeFormat('es-HN',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Tegucigalpa'}).format(new Date(value))}
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const form=reactive({name:'',storageClass:'almacen_seco',conservationType:'',stockMode:'mixto',weightUnit:'',portionUnit:'',address:'',comments:''})
const configurationLocked=computed(()=>mode.value==='detail'&&selected.value?.configuration_locked===true)
const kindIndex = computed(() => kinds.findIndex(([value]) => value === form.storageClass))
const kindDirection = ref(1)

function selectKind(index, direction = index < kindIndex.value ? -1 : 1) {
 if(configurationLocked.value)return
 kindDirection.value = direction
 form.storageClass = kinds[index][0]
}

function stepKind(direction) {
 const index = (kindIndex.value + direction + kinds.length) % kinds.length
 selectKind(index, direction)
}

/* Define las opciones de nombre que se usan en esta sección. */
const nameExamples={almacen_seco:'Ej. Almacén seco 1',freezer:'Ej. Freezer 2',refrigerador:'Ej. Refrigerador 1',bodega:'Ej. Bodega patio',camara_fria:'Ej. Cámara fría 1',cocina:'Ej. Cocina principal',estante:'Ej. Estante 1',otra:'Ej. Área de reserva'}
const bulkUnits=[['lb','Libras (lb)'],['kg','Kilogramos (kg)']]
const portionUnits=[['oz','Onzas (oz)'],['g','Gramos (g)'],['unidad','Unidades (conteo)']]
const primaryUnits=computed(()=>form.stockMode==='porcionado'?portionUnits:bulkUnits)
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(()=>form.stockMode,()=>{if(!primaryUnits.value.some(u=>u[0]===form.weightUnit))form.weightUnit='';if(form.stockMode!=='mixto')form.portionUnit='';fieldErrors.value={}})
const fieldErrors=ref({})
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(()=>[form.name,form.weightUnit,form.portionUnit],()=>{fieldErrors.value={}})
/* Define las opciones de unidad que se usan en esta sección. */
const unitLabels={lb:'Libras (lb)',kg:'Kilogramos (kg)',oz:'Onzas (oz)',g:'Gramos (g)',unidad:'Unidades'}
/* Prepara los datos de almacenamiento, unidades que usa esta operación. */
function storageUnits(location){
 const portioned=location.modalidad_stock==='porcionado'
 const primary=location.unidad_pesaje_preferida||(portioned?'oz':'lb')
 const units=[primary]
 if(location.modalidad_stock==='mixto')units.push(location.unidad_porcionado_preferida||'oz')
 return units.map(unit=>unitLabels[unit]||unit).join(' · ')
}
const search=ref(''),page=ref(1)
const filtered=computed(()=>data.value.filter(l=>[l.codigo,l.nombre,labels[l.clase_almacenaje],storageUnits(l),l.activa?'Activa':'Inactiva'].join(' ').toLocaleLowerCase().includes(search.value.toLocaleLowerCase())))
/* Mantiene al día los datos de páginas cuando cambia la información de la que dependen. */
const pages=computed(()=>Math.max(1,Math.ceil(filtered.value.length/8)))
const visible=computed(()=>filtered.value.slice((page.value-1)*8,page.value*8))
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(search,()=>{page.value=1})
const codePreview=computed(()=>{const prefix=kinds.find(k=>k[0]===form.storageClass)?.[2]||'OT';if(mode.value==='detail'&&selected.value.clase_almacenaje===form.storageClass)return selected.value.codigo;const numbers=data.value.map(l=>new RegExp('^'+prefix+'[ -]?(\\d+)$').exec(l.codigo)).filter(Boolean).map(m=>Number(m[1]));return prefix+' '+String(Math.max(0,...numbers)+1).padStart(2,'0')})
function details(l){fieldErrors.value={};selected.value=l;mode.value='detail';Object.assign(form,{name:l.nombre,storageClass:l.clase_almacenaje,conservationType:l.tipo_conservacion||'',stockMode:l.modalidad_stock,weightUnit:l.unidad_pesaje_preferida||'',portionUnit:l.unidad_porcionado_preferida||'',address:l.direccion_fisica||'',comments:l.comentarios||''});operation.value=operationUuid();error.value=''}
const formActive = computed(() => mode.value === 'create' || mode.value === 'detail')
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const heading = ref(null)
let openedFromDirectory = false
let opener = null
let openerScroll = 0

/* Mantiene al día los datos de activo cuando cambia la información de la que dependen. */
const workspaceActive = computed(() => mode.value !== 'closed')
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(workspaceActive, active => emit('workspace-active', active), { flush: 'sync' })

async function focusHeading() {
 await nextTick()
 if (!workspaceActive.value) return
 window.scrollTo({ top: 0, behavior: 'instant' })
 heading.value?.focus({ preventScroll: true })
}

async function closeWorkspace() {
 mode.value = 'closed'
 error.value = ''
 await nextTick()
 window.scrollTo({ top: openerScroll, behavior: 'instant' })
 opener?.focus({ preventScroll: true })
}

function back() {
 if (!openedFromDirectory) return closeWorkspace()
 mode.value = 'list'
 error.value = ''
 return focusHeading()
}

function editFromDirectory(location) {
 openedFromDirectory = true
 details(location)
 return focusHeading()
}
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const enforceConservation=ref(false)
const transferDestinations=computed(()=>data.value.filter(location=>
 location.activa && location.id!==selected.value?.id &&
 selected.value?.products.every(product=>Number(product.cantidad)<=0 ||
  compatibleConservation(enforceConservation.value,location.tipo_conservacion,product.tipos_conservacion))))
async function load(){loading.value=true;error.value='';try{
 const result=await $fetch('/api/inventario/ubicaciones-gestion')
 data.value=result.locations
 enforceConservation.value=result.conservationEnforced
 }catch(e){error.value=e.data?.message||'No se pudieron consultar las ubicaciones.'}finally{loading.value=false}}
async function open(id = null, initialStockMode = null) {
 if (loading.value || busy.value || workspaceActive.value) return
 opener = document.activeElement
 openerScroll = window.scrollY
 openedFromDirectory = !id
 mode.value = 'list'
 const reading = load()
 await focusHeading()
 await reading

 if (!workspaceActive.value || error.value) return
 if (initialStockMode) return create(initialStockMode, false)
 if (!id) return
 const location = data.value.find(item => item.id === id)
 if (location) {
  details(location)
  await focusHeading()
 } else {
  openedFromDirectory = true
 }
}

function create(stockMode = 'mixto', fromDirectory = true) {
 openedFromDirectory = fromDirectory
 selected.value = null
 fieldErrors.value = {}
 Object.assign(form, { name:'', storageClass:'almacen_seco', conservationType:'', stockMode, weightUnit:'', portionUnit:'', address:'', comments:'' })
 operation.value = operationUuid()
 error.value = ''
 mode.value = 'create'
 return focusHeading()
}

async function deactivate(location) {
 selected.value = location
 destination.value = ''
 reason.value = ''
 confirmed.value = false
 operation.value = operationUuid()
 error.value = ''
 mode.value = 'deactivate'
 await nextTick()
 dialog.value?.showModal()
}

function closeDeactivation() {
 dialog.value?.close()
 mode.value = 'list'
 error.value = ''
}
async function save() {
 if (busy.value) return
 fieldErrors.value = {}
 if (formActive.value && !form.name.trim()) {
  fieldErrors.value.name = 'Escribe el nombre de la ubicación.'
  return
 }
 const validWeight = !form.weightUnit || primaryUnits.value.some(([unit]) => unit === form.weightUnit)
 const validPortion = !form.portionUnit || (form.stockMode === 'mixto' && portionUnits.some(([unit]) => unit === form.portionUnit))
 if (!validWeight || !validPortion) {
  fieldErrors.value.weightUnit = 'Selecciona una unidad válida.'
  return
 }
 busy.value = true
 error.value = ''
 try {
  const body = formActive.value ? {
   action: mode.value === 'create' ? 'create' : 'update',
   source: selected.value?.id,
   expectedUpdate: selected.value?.actualizado_en,
   operation: operation.value,
   ...form
  } : {
   action: 'deactivate',
   operation: operation.value,
   source: selected.value.id,
   snapshot: selected.value.snapshot,
   destination: destination.value,
   reason: reason.value,
   confirmReceived: confirmed.value
  }
  await $fetch('/api/inventario/ubicaciones-gestion', {
   method: 'POST',
   headers: { 'X-FastRestaurant-Request': '1' },
   body
  })
  emit('changed')
  if (mode.value === 'deactivate') closeDeactivation()
  else await back()
  if (mode.value === 'list') await load()
 } catch (e) {
  error.value = e.data?.message || 'No fue posible confirmar. Actualiza y revisa antes de reintentar.'
 } finally {
  busy.value = false
 }
}
defineExpose({open, openCreate: stockMode => open(null, stockMode)})
const { page: transferProductPage, pages: transferProductPages, visible: transferProductRows } = usePagedList(() => selected.value?.products ?? [], 10, [selected])
</script>
<template>
<main v-if="workspaceActive" class="inventory-main storage-manager storage-workspace" aria-labelledby="storage-manager-title">
 <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
 <header class="storage-heading">
  <div>
   <span class="storage-eyebrow">INVENTARIO · ORGANIZACIÓN</span>
   <h1 id="storage-manager-title" ref="heading" tabindex="-1">{{ mode==='create'?'Nueva ubicación':mode==='detail'?'Detalles de la ubicación':'Ubicaciones de almacenamiento' }}</h1>
   <p v-if="!formActive">Organiza tus espacios, configura su uso y consulta sus características.</p>
  </div>
  <!-- Usa el componente BotonRegresarInventario para el funcionamiento de gestion ubicaciones inventario. -->
  <BotonRegresarInventario class="storage-back" :disabled="busy" @click="formActive ? back() : closeWorkspace()" />
 </header>
 <p v-if="error && mode!=='deactivate'" role="alert" class="inventory-validation-banner">{{ error }}</p>
 <p v-if="loading" role="status">Consultando ubicaciones…</p>
 <template v-else-if="!formActive">
  <div class="storage-toolbar"><label class="storage-search"><IconoAplicacion name="search" aria-hidden="true" /><input v-model="search" type="search" placeholder="Buscar código, nombre o tipo…" aria-label="Buscar ubicación"/></label><button class="inventory-primary-button" @click="create()">Agregar ubicación</button></div>
  <div class="storage-grid storage-directory" role="region" aria-label="Listado de ubicaciones" tabindex="0"><table><thead><tr><th scope="col">Código</th><th scope="col">Ubicación</th><th scope="col">Tipo de almacenaje</th><th scope="col">Tipo de inventario</th><th scope="col">Unidades de almacenamiento</th><th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead><tbody v-preserve-table-scroll="page"><tr v-for="l in visible" :key="l.id"><td><span class="storage-code">{{ l.codigo }}</span></td><td><strong>{{ l.nombre }}</strong><small>{{ l.direccion_fisica || 'Sin referencia física' }}</small></td><td>{{ labels[l.clase_almacenaje] || l.tipo }}<small>{{ conservationOptions.find(([type])=>type===l.tipo_conservacion)?.[1] || 'Conservación pendiente' }}</small></td><td>{{ l.modalidad_stock==='bruto'?'Bruto':l.modalidad_stock==='porcionado'?'Porcionado':'Mixto' }}</td><td>{{ storageUnits(l) }}</td><td><span class="storage-badge" :class="{'is-inactive':!l.activa}">{{ l.activa?'Activa':'Inactiva' }}</span></td><td><div class="storage-row-actions storage-administration-actions">
   <!-- Botón «Ingresar inventario». Permite usar esta acción con el ratón o el teclado. -->
   <button v-if="l.activa && canReceive" type="button" class="inventory-primary-button" title="Ingresar inventario" :aria-label="`Ingresar inventario en ${l.nombre}`" @click="receive(l)"><IconoAplicacion name="box" /></button>
   <NuxtLink v-if="l.activa" class="inventory-secondary-button" title="Ver productos" :aria-label="`Ver productos de ${l.nombre}`" :to="`/inventario/ubicaciones/${l.id}`"><IconoAplicacion name="eye" /></NuxtLink>
   <!-- Botón «Editar ubicación». Permite usar esta acción con el ratón o el teclado. -->
   <button type="button" class="inventory-secondary-button" title="Editar ubicación" :aria-label="`Editar ${l.nombre}`" @click="editFromDirectory(l)"><IconoAplicacion name="edit" /></button>
   <!-- Botón «Inactivar ubicación». Permite usar esta acción con el ratón o el teclado. -->
   <button v-if="l.activa" type="button" class="inventory-secondary-button storage-inactivate" title="Inactivar ubicación" :aria-label="`Inactivar ${l.nombre}`" @click="deactivate(l)"><IconoAplicacion name="ban" /></button>
  </div></td></tr><tr v-if="!visible.length"><td colspan="7">No hay ubicaciones para esta búsqueda.</td></tr></tbody></table></div>
  <!-- Usa el componente PaginacionSistema para el funcionamiento de gestion ubicaciones inventario. -->
  <PaginacionSistema v-model="page" :pages="pages" label="Paginación de ubicaciones">{{ filtered.length }} ubicaciones</PaginacionSistema>
 </template>
 <form v-else-if="formActive" @submit.prevent="save">
  <fieldset class="storage-workspace-fields" :disabled="busy">
   <!-- Agrupa la parte de la pantalla llamada «Tipo de unidad de almacenamiento». -->
   <section class="storage-visual storage-selector" aria-label="Tipo de unidad de almacenamiento">
    <div class="storage-carousel">
     <!-- Botón «Tipo de almacenamiento anterior». Permite usar esta acción con el ratón o el teclado. -->
     <button type="button" class="storage-carousel-arrow previous" :disabled="configurationLocked" aria-label="Tipo de almacenamiento anterior" @click="stepKind(-1)">‹</button>
     <div class="storage-carousel-stage">
      <!-- Usa el componente Transition para el funcionamiento de gestion ubicaciones inventario. -->
      <Transition :name="kindDirection > 0 ? 'storage-turn-next' : 'storage-turn-prev'" mode="out-in">
       <!-- Usa el componente IlustracionAlmacenaje para el funcionamiento de gestion ubicaciones inventario. -->
       <IlustracionAlmacenaje :key="form.storageClass" :tipo="form.storageClass" />
      </Transition>
     </div>
     <!-- Botón «Siguiente tipo de almacenamiento». Permite usar esta acción con el ratón o el teclado. -->
     <button type="button" class="storage-carousel-arrow next" :disabled="configurationLocked" aria-label="Siguiente tipo de almacenamiento" @click="stepKind(1)">›</button>
    </div>
    <h3>{{ form.name || labels[form.storageClass] }}</h3>
    <p class="storage-selected-type" aria-live="polite">{{ labels[form.storageClass] }} · {{ kindIndex + 1 }} de {{ kinds.length }}</p>
    <div class="storage-carousel-indicators" role="group" aria-label="Tipos de almacenamiento">
     <button v-for="([value, label], index) in kinds" :key="value" type="button"
      :disabled="configurationLocked" :aria-label="label" :aria-pressed="form.storageClass === value"
      :aria-current="form.storageClass === value ? 'true' : undefined" @click="selectKind(index)">
      <span aria-hidden="true" />
     </button>
    </div>
    <p class="storage-selector-code">
     <span class="storage-code-field">Código: <strong class="storage-code">{{ codePreview }}</strong></span>
     <small>{{ mode==='create'?'Asignación automática al guardar.':configurationLocked?'Código conservado por su historial de inventario.':'El prefijo se actualiza si cambias el tipo.' }}</small>
    </p>
    <p class="storage-type-description">{{ descriptions[form.storageClass] }}</p>
    <span v-if="mode==='detail'" class="storage-badge" :class="{'is-inactive':!selected.activa}">{{ selected.activa?'Activa':'Inactiva' }}</span>
   </section>
   <div class="storage-form-grid"><p v-if="configurationLocked" class="storage-full storage-configuration-note">Esta ubicación ya tiene historial de inventario. Solo puedes modificar su nombre.</p>
    <label class="flow-field storage-full storage-short-field">
     Nombre de la unidad *
     <input v-model="form.name" required maxlength="100" :placeholder="nameExamples[form.storageClass]"
      :aria-invalid="Boolean(fieldErrors.name)" :aria-describedby="fieldErrors.name ? 'storage-name-error' : undefined" />
     <small v-if="fieldErrors.name" id="storage-name-error" class="storage-field-error" role="alert">{{ fieldErrors.name }}</small>
    </label>
    <label class="flow-field storage-full storage-short-field">
     Tipo de conservación *
     <select v-model="form.conservationType" :disabled="configurationLocked" required>
      <option value="" disabled>Selecciona un tipo</option>
      <option v-for="[value, label] in conservationOptions" :key="value" :value="value">{{ label }}</option>
     </select>
    </label>
    <label class="flow-field storage-full storage-short-field">
     Tipo de inventario *
     <select v-model="form.stockMode" :disabled="configurationLocked">
      <option value="bruto">Producto en bruto</option>
      <option value="porcionado">Producto porcionado</option>
      <option value="mixto">Mixto (bruto y porcionado)</option>
     </select>
     <small class="storage-use-description">{{ useDescriptions[form.stockMode] }}</small>
    </label>
    <div class="storage-unit-pair storage-full">
     <label class="flow-field">
      {{ form.stockMode==='mixto'?'Unidad preferida · bruto':'Unidad preferida' }}
      <select v-model="form.weightUnit" :disabled="configurationLocked" :aria-invalid="Boolean(fieldErrors.weightUnit)">
       <option value="">{{ form.stockMode==='porcionado'?'Onzas (predeterminado)':'Libras (predeterminado)' }}</option>
       <option v-for="[value, label] in primaryUnits" :key="value" :value="value">{{ label }}</option>
      </select>
     </label>
     <label v-if="form.stockMode==='mixto'" class="flow-field">
      Unidad preferida · porcionado
      <select v-model="form.portionUnit" :disabled="configurationLocked" :aria-invalid="Boolean(fieldErrors.weightUnit)">
       <option value="">Onzas (predeterminado)</option>
       <option v-for="[value, label] in portionUnits" :key="value" :value="value">{{ label }}</option>
      </select>
     </label>
     <small v-if="fieldErrors.weightUnit" class="storage-field-error storage-full" role="alert">{{ fieldErrors.weightUnit }}</small>
    </div>
    <label class="flow-field storage-full storage-short-field">
     Referencia física
     <input v-model="form.address" :disabled="configurationLocked" maxlength="200" placeholder="Ej. Área de preparación, planta baja" />
    </label>
    <label class="flow-field storage-full">
     Comentarios
     <textarea v-model="form.comments" :disabled="configurationLocked" maxlength="1000" rows="4" placeholder="Indicaciones de organización, conservación o uso del espacio…" />
     <small>{{ form.comments.length }}/1000</small>
    </label>
    <div class="storage-creation storage-full">
     <div>
      <span>{{ mode==='create'?'Usuario creador':'Creada por' }}</span>
      <strong>{{ mode==='create'?(session?.usuario.nombre || session?.usuario.identificador):selected.creado_por_nombre || 'No registrado' }}</strong>
     </div>
     <div>
      <span>Fecha y hora de creación</span>
      <strong>{{ mode==='create'?'Se registrará al guardar':creationDate(selected.creado_en) }}</strong>
     </div>
    </div>
   </div>
  </fieldset>
  <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
  <footer class="inventory-management-footer">
   <!-- Botón «Cancelar». Permite usar esta acción con el ratón o el teclado. -->
   <button type="button" class="inventory-secondary-button" :disabled="busy" @click="back">Cancelar</button>
   <button type="submit" class="inventory-primary-button" :disabled="busy">{{ busy?'Guardando…':mode==='create'?'Crear ubicación':'Guardar cambios' }}</button>
  </footer>
 </form>
</main>
<!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
<dialog v-if="mode==='deactivate'" ref="dialog" class="inventory-status-dialog storage-manager"
 aria-labelledby="storage-deactivate-title" @cancel.prevent="!busy && closeDeactivation()">
 <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
 <header class="storage-heading">
  <h2 id="storage-deactivate-title">Inactivar ubicación</h2>
  <!-- Botón «Cerrar inactivación». Permite usar esta acción con el ratón o el teclado. -->
  <button type="button" class="inventory-status-close" :disabled="busy" aria-label="Cerrar inactivación" @click="closeDeactivation">×</button>
 </header>
 <p v-if="error" role="alert" class="inventory-validation-banner">{{ error }}</p>
 <!-- Formulario de esta sección. Agrupa los campos y ejecuta la acción de guardado o búsqueda al enviarlo. -->
 <form @submit.prevent="save"><h3>{{ selected.codigo }} · {{ selected.nombre }}</h3><p v-if="!selected.products.length">Esta ubicación no tiene existencias que trasladar.</p><template v-else><p>Mueve físicamente todo el inventario al destino antes de confirmar. Se conservan productos, lotes y costos.</p><div class="storage-grid"><table><thead><tr><th>Código</th><th>Producto</th><th>Cantidad</th><th>Unidad</th><th>Reservado</th></tr></thead><tbody v-preserve-table-scroll="transferProductPage"><tr v-for="p in transferProductRows" :key="p.id"><td>{{ p.codigo }}</td><td>{{ p.nombre }}</td><td>{{ p.cantidad }}</td><td>{{ p.unidad }}</td><td>{{ p.cantidad_reservada }}</td></tr></tbody></table>
<PaginacionSistema v-if="transferProductPages > 1" v-model="transferProductPage" :pages="transferProductPages" label="Paginación de insumos a trasladar" /></div><label class="flow-field">Trasladar todo a<select v-model="destination" required><option value="">Selecciona un destino</option><option v-for="l in transferDestinations" :key="l.id" :value="l.id">{{ l.codigo }} · {{ l.nombre }}</option></select><small v-if="enforceConservation && !transferDestinations.length">No hay un destino compatible con todos los insumos de esta ubicación.</small></label><label class="inventory-transfer-confirm"><input v-model="confirmed" type="checkbox" required/>Confirmo que todo el inventario fue trasladado y recibido físicamente en el destino.</label></template><label class="flow-field">Motivo de inactivación<textarea v-model="reason" required maxlength="300" rows="3"/></label><footer class="inventory-management-footer"><BotonRegresarInventario  :disabled="busy" @click="closeDeactivation">Volver</BotonRegresarInventario><button class="inventory-primary-button" :disabled="busy">{{ busy?'Guardando…':selected.products.length?'Confirmar traslado e inactivar':'Confirmar inactivación' }}</button></footer></form>
</dialog>
</template>

<style scoped>
/* Ajusta los colores y bordes, el tamaño y el espacio de «almacenamiento». */
.storage-manager.storage-workspace {
 container: storage-workspace / inline-size;
 width: 100%;
 max-width: none;
 max-height: none;
 min-width: 0;
 overflow: visible;
 border: 0;
 padding: clamp(16px, 3vw, 32px);
 background: transparent;
}
.storage-workspace .storage-heading h1 {
 margin: 0;
 font-size: clamp(24px, 3.2vw, 36px);
 overflow-wrap: anywhere;
}
.storage-workspace .storage-heading h1:focus { outline: none; }
.storage-workspace .storage-back { min-height: 44px; }
.storage-workspace-fields {
 display: grid;
 grid-template-columns: clamp(240px, 28cqi, 320px) minmax(0, 1fr);
 align-items: start;
 gap: clamp(16px, 2cqi, 28px);
 margin: 0;
 padding: 0;
 border: 0;
 min-inline-size: 0;
}
.storage-workspace .storage-selector {
 width: min(100%, 320px);
 margin: 0;
 padding: clamp(12px, 2vw, 20px);
}
.storage-workspace .storage-selector h3 { max-width: 100%; overflow-wrap: anywhere; }
.storage-workspace .storage-carousel { padding-inline: 42px; }
/* Ajusta el tamaño y el espacio de «almacenamiento». */
.storage-workspace .storage-carousel-arrow { width: 44px; }
.storage-workspace .storage-carousel-arrow.previous { inset-inline-start: 0; }
.storage-workspace .storage-carousel-arrow.next { inset-inline-end: 0; }
.storage-workspace .storage-carousel-indicators { width: 100%; justify-content: center; }
.storage-workspace .storage-carousel-indicators button { min-width: 0; min-height: 32px; }
.storage-workspace .storage-carousel-indicators button span { max-width: 80%; }
.storage-workspace .storage-selector-code {
 margin: 0 0 14px;
 color: var(--storage-ink);
 line-height: 1.4;
}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «almacenamiento · código · campo». */
.storage-code-field {
 display: inline-block;
 max-width: 100%;
 padding: 8px 16px;
 border: 1px solid var(--storage-line);
 border-radius: 8px;
 background: color-mix(in srgb, var(--storage-row) 95%, var(--storage-ink));
 font-size: 15px;
}
.storage-selector-code .storage-code { color: #ed142c; }
html[data-theme="dark"] .storage-selector-code .storage-code { color: var(--storage-ink); }
.storage-selector-code small { display: block; margin-top: 4px; color: var(--storage-muted); }
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «almacenamiento». */
.storage-workspace .storage-form-grid {
 min-width: 0;
 grid-template-columns: minmax(0, 1fr);
 padding: clamp(12px, 2vw, 20px);
 border: 1px solid var(--storage-line);
 border-radius: 12px;
 background: var(--storage-bg);
}
.storage-workspace .storage-form-grid .storage-short-field > :is(input, select) {
 width: clamp(min(100%, 16rem), 42%, 100%);
}
.storage-workspace :is(.inventory-management-footer button, .inventory-status-close) { min-height: 44px; }
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media (pointer: coarse) {
 /* Ajusta el tamaño y el espacio de «almacenamiento». */
 .storage-workspace.storage-manager .flow-field :is(input, select, textarea) { font-size: 16px; }
}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container storage-workspace (max-width: 700px) {
 /* Ajusta la posición y la distribución de «almacenamiento · campos». */
 .storage-workspace-fields { grid-template-columns: minmax(0, 1fr); }
 .storage-workspace .storage-selector { justify-self: center; }
}
/* Adapta este bloque al ancho de su contenedor, aunque el resto de la pantalla tenga otro ancho. */
@container storage-workspace (max-width: 490px) {
 /* Ajusta el tamaño y el espacio de «almacenamiento». */
 .storage-workspace .storage-form-grid .storage-short-field > :is(input, select) { width: 100%; }
}
.storage-manager{overscroll-behavior:contain}
.storage-heading{padding-bottom:16px;border-bottom:1px solid var(--storage-line)}
.storage-heading > div{min-width:0}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «almacenamiento». */
.storage-eyebrow{display:block;font-size:clamp(11.2px,1.12vw,14.4px);line-height:1.35;letter-spacing:.09em}
.storage-search{position:relative;flex:1 1 240px;max-width:440px;min-width:0}
.storage-search :deep(svg){position:absolute;inset-inline-start:12px;top:50%;transform:translateY(-50%);width:16px;height:16px;color:var(--storage-muted);pointer-events:none}
/* Ajusta el tamaño y el espacio de «almacenamiento». */
.storage-toolbar .storage-search input{width:100%;min-height:44px;padding-inline-start:38px}
.storage-toolbar > button{min-height:44px}
.storage-directory{overscroll-behavior-x:contain}
.storage-directory :is(th,td){overflow-wrap:anywhere}
.storage-directory thead th {
  background: #d61129;
  color: #fff;
  border-right: 0;
  font-weight: 800;
  white-space: nowrap;
}
.storage-directory td { border-right: 0; }
.storage-directory tr > :nth-child(6),
.storage-directory thead th:last-child { text-align: center; }
.storage-directory .storage-administration-actions { justify-content: center; }
.storage-directory .storage-code{display:inline-block;padding:4px 7px;border:1px solid var(--storage-line);border-radius:6px;background:var(--storage-alt);white-space:nowrap}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «almacenamiento». */
.storage-administration-actions{display:flex;flex-wrap:nowrap;gap:6px}
.storage-manager .storage-administration-actions :is(button,a){display:grid;place-items:center;flex:0 0 auto;width:36px;height:36px;min-height:36px;padding:0}
.storage-administration-actions :deep(svg){width:17px;height:17px}
/* Ajusta los colores y bordes de «almacenamiento». */
.storage-manager .storage-administration-actions .storage-inactivate{color:#ed6677}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(pointer:coarse){/* Ajusta el tamaño y el espacio de «almacenamiento». */ .storage-manager .storage-administration-actions :is(button,a){width:44px;height:44px;min-height:44px}}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(max-width:480px){/* Ajusta el tamaño y el espacio de «almacenamiento · búsqueda». */ .storage-search{max-width:none}.storage-toolbar .storage-search input{font-size:16px}}

.storage-workspace .storage-form-grid :is(input, select, textarea):disabled {
  background-color: color-mix(in srgb, var(--storage-alt) 85%, var(--storage-muted));
  border-color: var(--storage-line);
  color: var(--storage-muted);
  -webkit-text-fill-color: var(--storage-muted);
  opacity: 1;
  cursor: not-allowed;
}
.storage-workspace .storage-carousel-arrow:disabled {
  background: color-mix(in srgb, var(--storage-alt) 85%, var(--storage-muted));
  border-color: var(--storage-line);
  color: var(--storage-muted);
  opacity: 1;
  cursor: not-allowed;
}
</style>
