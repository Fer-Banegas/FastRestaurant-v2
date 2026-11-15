<script setup>
import { compatibleConservation, conservationOptions } from '~/utils/inventoryConservation'
import {operationUuid} from '~/utils/operationUuid'
import IlustracionAlmacenaje from './IlustracionAlmacenaje.vue'
const emit=defineEmits(['changed','receive'])
const {session}=useAuth()
const canReceive=computed(()=>session.value?.permisos.includes('inventario.recibir'))
function receive(location){if(!location.activa||!canReceive.value)return;dialog.value.close();emit('receive',location.id)}
const dialog=ref(null),data=ref([]),mode=ref('list'),loading=ref(false),busy=ref(false),error=ref(''),selected=ref(null),destination=ref(''),reason=ref(''),confirmed=ref(false),operation=ref('')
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
const turnDirection=ref(1)
function selectKind(index){if(busy.value)return;turnDirection.value=index>=kinds.findIndex(k=>k[0]===form.storageClass)?1:-1;form.storageClass=kinds[index][0]}
function rotateKind(step=1){if(busy.value)return;turnDirection.value=step;const index=kinds.findIndex(k=>k[0]===form.storageClass);form.storageClass=kinds[(index+step+kinds.length)%kinds.length][0]}
function creationDate(value){if(!value||!Number.isFinite(new Date(value).getTime()))return 'No registrada';return new Intl.DateTimeFormat('es-HN',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Tegucigalpa'}).format(new Date(value))}
const form=reactive({name:'',storageClass:'almacen_seco',conservationType:'',stockMode:'mixto',weightUnit:'',portionUnit:'',address:'',comments:''})
const nameExamples={almacen_seco:'Ej. Almacén seco 1',freezer:'Ej. Freezer 2',refrigerador:'Ej. Refrigerador 1',bodega:'Ej. Bodega patio',camara_fria:'Ej. Cámara fría 1',cocina:'Ej. Cocina principal',estante:'Ej. Estante 1',otra:'Ej. Área de reserva'}
const bulkUnits=[['lb','Libras (lb)'],['kg','Kilogramos (kg)']]
const portionUnits=[['oz','Onzas (oz)'],['g','Gramos (g)'],['unidad','Unidades (conteo)']]
const primaryUnits=computed(()=>form.stockMode==='porcionado'?portionUnits:bulkUnits)
watch(()=>form.stockMode,()=>{if(!primaryUnits.value.some(u=>u[0]===form.weightUnit))form.weightUnit='';if(form.stockMode!=='mixto')form.portionUnit='';fieldErrors.value={}})
const fieldErrors=ref({})
watch(()=>[form.name,form.weightUnit,form.portionUnit],()=>{fieldErrors.value={}})
const unitLabels={lb:'Libras (lb)',kg:'Kilogramos (kg)',oz:'Onzas (oz)',g:'Gramos (g)',unidad:'Unidades'}
function storageUnits(location){
 const portioned=location.modalidad_stock==='porcionado'
 const primary=location.unidad_pesaje_preferida||(portioned?'oz':'lb')
 const units=[primary]
 if(location.modalidad_stock==='mixto')units.push(location.unidad_porcionado_preferida||'oz')
 return units.map(unit=>unitLabels[unit]||unit).join(' · ')
}
const search=ref(''),page=ref(1)
const filtered=computed(()=>data.value.filter(l=>[l.codigo,l.nombre,labels[l.clase_almacenaje],storageUnits(l),l.activa?'Activa':'Inactiva'].join(' ').toLocaleLowerCase().includes(search.value.toLocaleLowerCase())))
const pages=computed(()=>Math.max(1,Math.ceil(filtered.value.length/8)))
const visible=computed(()=>filtered.value.slice((page.value-1)*8,page.value*8))
watch(search,()=>{page.value=1})
const codePreview=computed(()=>{const prefix=kinds.find(k=>k[0]===form.storageClass)?.[2]||'OT';if(mode.value==='detail'&&selected.value.clase_almacenaje===form.storageClass)return selected.value.codigo;const numbers=data.value.map(l=>new RegExp('^'+prefix+'[ -]?(\\d+)$').exec(l.codigo)).filter(Boolean).map(m=>Number(m[1]));return prefix+' '+String(Math.max(0,...numbers)+1).padStart(2,'0')})
function details(l){fieldErrors.value={};selected.value=l;mode.value='detail';Object.assign(form,{name:l.nombre,storageClass:l.clase_almacenaje,conservationType:l.tipo_conservacion||'',stockMode:l.modalidad_stock,weightUnit:l.unidad_pesaje_preferida||'',portionUnit:l.unidad_porcionado_preferida||'',address:l.direccion_fisica||'',comments:l.comentarios||''});operation.value=operationUuid();error.value=''}
function back(){mode.value='list';error.value=''}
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
async function open(id = null) {
 if (loading.value) return
 mode.value = 'list'
 await load()
 if (typeof id === 'string' && !error.value) {
  const location = data.value.find(item => item.id === id)
  if (location) details(location)
 }
 await nextTick()
 if (dialog.value && !dialog.value.open) dialog.value.showModal()
}
function create(){fieldErrors.value={};mode.value='create';Object.assign(form,{name:'',storageClass:'almacen_seco',conservationType:'',stockMode:'mixto',weightUnit:'',portionUnit:'',address:'',comments:''});operation.value=operationUuid();error.value=''}
function deactivate(l){mode.value='deactivate';selected.value=l;destination.value='';reason.value='';confirmed.value=false;operation.value=operationUuid();error.value=''}
async function save(){fieldErrors.value={};if(!form.name.trim()&&['create','detail'].includes(mode.value)){fieldErrors.value.name='Escribe el nombre de la ubicación.';return}if(!(form.weightUnit===''||primaryUnits.value.some(u=>u[0]===form.weightUnit))||!(form.portionUnit===''||(form.stockMode==='mixto'&&portionUnits.some(u=>u[0]===form.portionUnit)))){fieldErrors.value.weightUnit='Selecciona una unidad válida.';return}busy.value=true;error.value='';try{const body=['create','detail'].includes(mode.value)?{action:mode.value==='create'?'create':'update',source:selected.value?.id,expectedUpdate:selected.value?.actualizado_en,operation:operation.value,...form}:{action:'deactivate',operation:operation.value,source:selected.value.id,snapshot:selected.value.snapshot,destination:destination.value,reason:reason.value,confirmReceived:confirmed.value};await $fetch('/api/inventario/ubicaciones-gestion',{method:'POST',headers:{'X-FastRestaurant-Request':'1'},body});emit('changed');mode.value='list';await load()}catch(e){error.value=e.data?.message||'No fue posible confirmar. Actualiza y revisa antes de reintentar.'}finally{busy.value=false}}
defineExpose({open})
</script>
<template>
<dialog ref="dialog" class="inventory-status-dialog storage-manager" aria-labelledby="storage-manager-title" @cancel="busy&&$event.preventDefault()">
 <header class="storage-heading"><div><span class="storage-eyebrow">INVENTARIO · ORGANIZACIÓN</span><h2 id="storage-manager-title">{{ mode==='create'?'Nueva ubicación':mode==='detail'?'Detalles de la ubicación':mode==='deactivate'?'Inactivar ubicación':'Ubicaciones de almacenamiento' }}</h2><p>{{ mode==='list'?'Organiza tus espacios, configura su uso y consulta sus características.':'Configura el espacio sin modificar las existencias ni su historial.' }}</p></div><button class="inventory-status-close" :disabled="busy" aria-label="Cerrar gestión" @click="dialog.close()">×</button></header>
 <p v-if="error" role="alert" class="inventory-validation-banner">{{ error }}</p><p v-if="loading" role="status">Consultando ubicaciones…</p>
 <template v-else-if="mode==='list'">
  <div class="storage-toolbar"><label class="storage-search"><IconoAplicacion name="search" aria-hidden="true" /><input v-model="search" type="search" placeholder="Buscar código, nombre o tipo…" aria-label="Buscar ubicación"/></label><button class="inventory-primary-button" @click="create">Agregar ubicación</button></div>
  <div class="storage-grid storage-directory" role="region" aria-label="Listado de ubicaciones" tabindex="0"><table><thead><tr><th scope="col">Código</th><th scope="col">Ubicación</th><th>Tipo de almacenaje</th><th>Tipo de inventario</th><th>Unidades de almacenamiento</th><th>Estado</th><th>Acciones</th></tr></thead><tbody><tr v-for="l in visible" :key="l.id"><td><span class="storage-code">{{ l.codigo }}</span></td><td><strong>{{ l.nombre }}</strong><small>{{ l.direccion_fisica || 'Sin referencia física' }}</small></td><td>{{ labels[l.clase_almacenaje] || l.tipo }}<small>{{ conservationOptions.find(([type])=>type===l.tipo_conservacion)?.[1] || 'Conservación pendiente' }}</small></td><td>{{ l.modalidad_stock==='bruto'?'Bruto':l.modalidad_stock==='porcionado'?'Porcionado':'Mixto' }}</td><td>{{ storageUnits(l) }}</td><td><span class="storage-badge" :class="{'is-inactive':!l.activa}">{{ l.activa?'Activa':'Inactiva' }}</span></td><td><div class="storage-row-actions storage-administration-actions">
   <button v-if="l.activa && canReceive" type="button" class="inventory-primary-button" title="Ingresar inventario" :aria-label="`Ingresar inventario en ${l.nombre}`" @click="receive(l)"><IconoAplicacion name="box" /></button>
   <NuxtLink v-if="l.activa" class="inventory-secondary-button" title="Ver productos" :aria-label="`Ver productos de ${l.nombre}`" :to="`/inventario/ubicaciones/${l.id}`" @click="dialog.close()"><IconoAplicacion name="eye" /></NuxtLink>
   <button type="button" class="inventory-secondary-button" title="Editar ubicación" :aria-label="`Editar ${l.nombre}`" @click="details(l)"><IconoAplicacion name="edit" /></button>
   <button v-if="l.activa" type="button" class="inventory-secondary-button storage-inactivate" title="Inactivar ubicación" :aria-label="`Inactivar ${l.nombre}`" @click="deactivate(l)"><IconoAplicacion name="ban" /></button>
  </div></td></tr><tr v-if="!visible.length"><td colspan="7">No hay ubicaciones para esta búsqueda.</td></tr></tbody></table></div>
  <PaginacionSistema v-model="page" :pages="pages" label="Paginación de ubicaciones">{{ filtered.length }} ubicaciones</PaginacionSistema>
 </template>
 <form v-else-if="['create','detail'].includes(mode)" @submit.prevent="save">
  <div class="storage-detail-layout"><aside class="storage-visual storage-selector">
   <div class="storage-carousel"><button type="button" class="storage-carousel-arrow previous" aria-label="Tipo de almacenamiento anterior" :disabled="busy" @click="rotateKind(-1)">‹</button><div class="storage-carousel-stage"><Transition :name="turnDirection>0?'storage-turn-next':'storage-turn-prev'" mode="out-in"><IlustracionAlmacenaje :key="form.storageClass" :tipo="form.storageClass"/></Transition></div><button type="button" class="storage-carousel-arrow next" aria-label="Siguiente tipo de almacenamiento" :disabled="busy" @click="rotateKind(1)">›</button></div>
   <span class="storage-code">{{ codePreview }}</span><h3>{{ form.name || labels[form.storageClass] }}</h3><p class="storage-selected-type" aria-live="polite">{{ labels[form.storageClass] }} · {{ kinds.findIndex(k=>k[0]===form.storageClass)+1 }} de {{ kinds.length }}</p>
   <nav class="storage-carousel-indicators" aria-label="Tipos de almacenamiento"><button v-for="(kind,index) in kinds" :key="kind[0]" type="button" :aria-label="`Seleccionar ${kind[1]}`" :aria-current="form.storageClass===kind[0]?'true':undefined" :disabled="busy" @click="selectKind(index)"><span aria-hidden="true"/></button></nav>
   <p class="storage-type-description">{{ descriptions[form.storageClass] }}</p>
   <span v-if="mode==='detail'" class="storage-badge" :class="{'is-inactive':!selected.activa}">{{ selected.activa?'Activa':'Inactiva' }}</span>
  </aside>
  <div class="storage-fields"><div class="storage-form-grid"><label class="flow-field">Código<input :value="codePreview" disabled class="storage-generated-code"/><small>{{ mode==='create'?'Asignación automática al guardar.':'El prefijo se actualiza si cambias el tipo.' }}</small></label><label class="flow-field">Nombre de la ubicación *<input v-model="form.name" required maxlength="100" :placeholder="nameExamples[form.storageClass]" :aria-invalid="Boolean(fieldErrors.name)" aria-describedby="storage-name-error"/><small v-if="fieldErrors.name" id="storage-name-error" class="storage-field-error" role="alert">{{ fieldErrors.name }}</small></label><label class="flow-field">Tipo de almacenaje<input :value="labels[form.storageClass]" readonly class="storage-kind-text"/></label><label class="flow-field">Tipo de conservación *<select v-model="form.conservationType" required><option value="" disabled>Selecciona un tipo</option><option v-for="[value,label] in conservationOptions" :key="value" :value="value">{{ label }}</option></select></label><label class="flow-field">Tipo de inventario *<select v-model="form.stockMode"><option value="bruto">Producto bruto · libras</option><option value="porcionado">Producto porcionado · onzas</option><option value="mixto">Mixto · según presentación</option></select><small class="storage-use-description">{{ useDescriptions[form.stockMode] }}</small></label><div class="storage-unit-pair storage-full"><label class="flow-field">{{ form.stockMode==='mixto'?'Unidades preferidas · bruto':'Unidad preferida' }}<select v-model="form.weightUnit" :aria-invalid="Boolean(fieldErrors.weightUnit)"><option value="">{{ form.stockMode==='porcionado'?'Onzas (predeterminado)':'Libras (predeterminado)' }}</option><option v-for="u in primaryUnits" :key="u[0]" :value="u[0]">{{ u[1] }}</option></select></label><label v-if="form.stockMode==='mixto'" class="flow-field">Unidades preferidas · porcionado<select v-model="form.portionUnit" :aria-invalid="Boolean(fieldErrors.weightUnit)"><option value="">Onzas (predeterminado)</option><option v-for="u in portionUnits" :key="u[0]" :value="u[0]">{{ u[1] }}</option></select></label><small v-if="fieldErrors.weightUnit" class="storage-field-error storage-full" role="alert">{{ fieldErrors.weightUnit }}</small></div><label class="flow-field storage-full">Referencia física<input v-model="form.address" maxlength="200" placeholder="Ej. Área de preparación, planta baja"/></label><label class="flow-field storage-full">Comentarios<textarea v-model="form.comments" maxlength="1000" rows="4" placeholder="Indicaciones de organización, conservación o uso del espacio…"/><small>{{ form.comments.length }}/1000</small></label>
  <div class="storage-creation storage-full"><div><span>{{ mode==='create'?'Usuario Responsable':'Creada por' }}</span><strong>{{ mode==='create'?(session?.usuario.nombre || session?.usuario.identificador):selected.creado_por_nombre || 'No registrado' }}</strong></div><div><span>Fecha y hora de creación</span><strong>{{ mode==='create'?'Se registrará al guardar':creationDate(selected.creado_en) }}</strong></div></div></div></div></div>
  <footer class="inventory-management-footer"><button type="button" class="inventory-secondary-button" :disabled="busy" @click="back">Volver al listado</button><button class="inventory-primary-button" :disabled="busy">{{ busy?'Guardando…':mode==='create'?'Crear ubicación':'Guardar cambios' }}</button></footer>
 </form>
 <form v-else @submit.prevent="save"><h3>{{ selected.codigo }} · {{ selected.nombre }}</h3><p v-if="!selected.products.length">Esta ubicación no tiene existencias que trasladar.</p><template v-else><p>Mueve físicamente todo el inventario al destino antes de confirmar. Se conservan productos, lotes y costos.</p><div class="storage-grid"><table><thead><tr><th>Código</th><th>Producto</th><th>Cantidad</th><th>Unidad</th><th>Reservado</th></tr></thead><tbody><tr v-for="p in selected.products" :key="p.id"><td>{{ p.codigo }}</td><td>{{ p.nombre }}</td><td>{{ p.cantidad }}</td><td>{{ p.unidad }}</td><td>{{ p.cantidad_reservada }}</td></tr></tbody></table></div><label class="flow-field">Trasladar todo a<select v-model="destination" required><option value="">Selecciona un destino</option><option v-for="l in transferDestinations" :key="l.id" :value="l.id">{{ l.codigo }} · {{ l.nombre }}</option></select><small v-if="enforceConservation && !transferDestinations.length">No hay un destino compatible con todos los insumos de esta ubicación.</small></label><label class="inventory-transfer-confirm"><input v-model="confirmed" type="checkbox" required/>Confirmo que todo el inventario fue trasladado y recibido físicamente en el destino.</label></template><label class="flow-field">Motivo de inactivación<textarea v-model="reason" required maxlength="300" rows="3"/></label><footer class="inventory-management-footer"><button type="button" class="inventory-secondary-button" :disabled="busy" @click="back">Volver</button><button class="inventory-primary-button" :disabled="busy">{{ busy?'Guardando…':selected.products.length?'Confirmar traslado e inactivar':'Confirmar inactivación' }}</button></footer></form>
</dialog>
</template>

<style scoped>
.storage-manager{overscroll-behavior:contain}
.storage-heading{padding-bottom:16px;border-bottom:1px solid var(--storage-line)}
.storage-heading > div{min-width:0}
.storage-eyebrow{display:block;font-size:clamp(11.2px,1.12vw,14.4px);line-height:1.35;letter-spacing:.09em}
.storage-search{position:relative;flex:1 1 240px;max-width:440px;min-width:0}
.storage-search :deep(svg){position:absolute;inset-inline-start:12px;top:50%;transform:translateY(-50%);width:16px;height:16px;color:var(--storage-muted);pointer-events:none}
.storage-toolbar .storage-search input{width:100%;min-height:44px;padding-inline-start:38px}
.storage-toolbar > button{min-height:44px}
.storage-directory{overscroll-behavior-x:contain}
.storage-directory th{background:var(--storage-alt);color:var(--storage-ink);border-right:0;border-bottom:2px solid #ed142c}
.storage-directory td{border-right:0}
.storage-directory .storage-code{display:inline-block;padding:4px 7px;border:1px solid var(--storage-line);border-radius:6px;background:var(--storage-alt);white-space:nowrap}
.storage-administration-actions{display:flex;flex-wrap:nowrap;gap:6px}
.storage-manager .storage-administration-actions :is(button,a){display:grid;place-items:center;flex:0 0 auto;width:36px;height:36px;min-height:36px;padding:0}
.storage-administration-actions :deep(svg){width:17px;height:17px}
.storage-manager .storage-administration-actions .storage-inactivate{color:#ed6677}
@media(pointer:coarse){.storage-manager .storage-administration-actions :is(button,a){width:44px;height:44px;min-height:44px}}
@media(max-width:480px){.storage-search{max-width:none}.storage-toolbar .storage-search input{font-size:16px}}
</style>
