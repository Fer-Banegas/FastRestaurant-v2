<script setup>
/* Este archivo reúne el funcionamiento de listado estado inventario. */
import {inventoryProductPresentation} from '~/utils/inventoryProductPresentation'
import {statusLabels as labels,quantity} from '~/utils/inventoryStatusReport'
import {statusPdf,statusXlsx,downloadStatus,printStatus} from '~/utils/inventoryStatusExport.client'
/* Recibe los datos que el componente padre le pasa a esta pieza. */
const props=defineProps({locations:{type:Array,default:()=>[]}})
const {session}=useAuth()
const shareRoot=ref(null),shareTrigger=ref(null)
const shareText=computed(()=>`FastRestaurant — ${title.value}\n${description.value}`)
function outside(event){if(!shareRoot.value?.contains(event.target))sharing.value=false}
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(()=>document.addEventListener('pointerdown',outside))
/* Limpia los recursos de la pantalla antes de salir de ella. */
onBeforeUnmount(()=>document.removeEventListener('pointerdown',outside))
function closeShare(){sharing.value=false;shareTrigger.value?.focus()}
const dialog=ref(null),rows=ref([]),loading=ref(false),error=ref(''),title=ref(''),search=ref(''),page=ref(1),busy=ref(false),notice=ref(''),sharing=ref(false),pdfFile=shallowRef(null),consulted=ref(''),zoneLabel=ref('')
let requestVersion=0
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const filtered=computed(()=>rows.value.filter(p=>[p.codigo,p.nombreVisible,p.categoria,p.zona,labels[p.estado]].join(' ').toLocaleLowerCase('es').includes(search.value.toLocaleLowerCase('es'))))
const pages=computed(()=>Math.max(1,Math.ceil(filtered.value.length/20)))
const visible=computed(()=>filtered.value.slice((page.value-1)*20,page.value*20))
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(search,()=>{page.value=1;sharing.value=false;pdfFile.value=null})
const description=computed(()=>`${title.value==='Total de insumos'?'Productos registrados':title.value==='Stock bajo'?'Productos con disponibilidad positiva igual o inferior al mínimo':title.value==='Sin stock'?'Productos sin cantidad disponible':'Productos con disponibilidad superior al mínimo'} en ${zoneLabel.value}. Cada fila corresponde a un producto y ubicación.`)
/* Prepara los datos de fecha que usa esta operación. */
const date=value=>new Intl.DateTimeFormat('es-HN',{dateStyle:'medium',timeStyle:'short',timeZone:session.value?.sucursal.zonaHoraria||'America/Tegucigalpa'}).format(new Date(value))
/* Prepara los datos de reporte que usa esta operación. */
function report(){return {title:title.value,description:description.value,company:session.value?.empresa||'FastRestaurant',branch:session.value?.sucursal.nombre||'',author:session.value?.usuario.nombre||'',generated:date(Date.now()),consulted:consulted.value,filter:search.value.trim()||'Sin búsqueda adicional',rows:filtered.value}}
async function open(state='',locationId=''){
 const version=++requestVersion;title.value=labels[state]||'Total de insumos';zoneLabel.value=props.locations.find(l=>l.id===locationId)?.name||'todas las ubicaciones de la sucursal';search.value='';page.value=1;sharing.value=false;pdfFile.value=null;notice.value='';rows.value=[];error.value='';loading.value=true
 try{const zones=props.locations.filter(l=>!locationId||l.id===locationId);const results=await Promise.all(zones.map(async l=>{const result=await $fetch(`/api/inventario/ubicaciones/${encodeURIComponent(l.id)}`);return result.products.map(p=>({...inventoryProductPresentation(p),zona:l.name,zonaId:l.id}))}));if(version!==requestVersion)return;rows.value=results.flat().filter(p=>!state||p.estado===state);consulted.value=date(Date.now())}catch{if(version===requestVersion)error.value='No se pudo consultar el listado. Cierra y vuelve a intentarlo.'}finally{if(version===requestVersion)loading.value=false}
 await nextTick()
 if (version === requestVersion && dialog.value && !dialog.value.open) dialog.value.showModal()
}
function print(){printStatus(report())}
/* Exporta los datos que corresponden a archivo. */
async function exportFile(type){busy.value=true;notice.value='';try{const r=report();downloadStatus(type==='pdf'?await statusPdf(r):statusXlsx(r),`FastRestaurant-${title.value.replaceAll(' ','-')}.${type}`)}catch{notice.value='No se pudo generar el archivo. Intenta nuevamente.'}finally{busy.value=false}}
async function prepareShare(){
 if(sharing.value){closeShare();return}
 sharing.value=true;notice.value='';if(pdfFile.value)return
 busy.value=true
 try{const r=report(),version=requestVersion,filter=search.value;const blob=await statusPdf(r);if(version!==requestVersion||filter!==search.value)return;pdfFile.value=new File([blob],'FastRestaurant-inventario.pdf',{type:'application/pdf'})}catch{notice.value='No se pudo preparar el PDF. Intenta nuevamente.'}finally{busy.value=false}
}
/* Mantiene al día los datos de archivo cuando cambia la información de la que dependen. */
const canShareFile=computed(()=>Boolean(pdfFile.value&&globalThis.navigator?.share&&globalThis.navigator?.canShare?.({files:[pdfFile.value]})))
const shareUnavailable=computed(()=>globalThis.isSecureContext?'Este navegador no admite compartir archivos PDF con aplicaciones. Prueba en un navegador compatible del teléfono o la tablet.':'Compartir el PDF con aplicaciones requiere una conexión HTTPS de confianza en este dispositivo. La conexión HTTP por la IP local no habilita esta función.')
async function nativeShare(){
 if(!canShareFile.value){notice.value=shareUnavailable.value;return}
 try{await navigator.share({files:[pdfFile.value],title:`FastRestaurant — ${title.value}`,text:shareText.value});sharing.value=false}catch(e){if(e.name!=='AbortError')notice.value='No se pudo compartir el PDF. Descárgalo y adjúntalo manualmente en WhatsApp.'}
}
async function copyCaption(){try{if(navigator.clipboard&&globalThis.isSecureContext)await navigator.clipboard.writeText(shareText.value);else{const field=document.createElement('textarea');field.value=shareText.value;shareRoot.value.append(field);field.select();const ok=document.execCommand('copy');field.remove();if(!ok)throw Error('copy')}notice.value='Texto breve copiado para acompañar el PDF.'}catch{notice.value='No se pudo copiar. El texto breve aparece bajo el título del listado.'}}
defineExpose({open})
</script>
<template>
 <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
 <dialog ref="dialog" class="inventory-status-dialog inventory-status-report inventory-list-dialog" :aria-label="title">
  <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
  <header class="inventory-dialog-heading">
   <div>
    <h2>{{ title }}</h2>
    <p class="inventory-status-description">{{ description }}</p>
   </div>
   <!-- Botón «Cerrar listado». Prepara los datos de ventana que usa esta operación. -->
   <button type="button" class="inventory-status-close" aria-label="Cerrar listado" @click="dialog.close()">×</button>
  </header>
  <div class="inventory-status-toolbar inventory-zone-filters">
   <label>
    Buscar
    <input v-model="search" type="search" aria-label="Buscar productos" placeholder="Buscar código, nombre, categoría o ubicación…" />
   </label>
   <div class="inventory-list-actions">
    <!-- Botón «Imprimir». Permite usar esta acción con el ratón o el teclado. -->
    <button class="inventory-secondary-button" :disabled="loading||busy||!!error" @click="print">Imprimir</button>
    <!-- Botón «Exportar PDF». Exporta los datos que corresponden a archivo. -->
    <button class="inventory-primary-button" :disabled="loading||busy||!!error" @click="exportFile('pdf')">Exportar PDF</button>
    <!-- Botón «Exportar Excel». Exporta los datos que corresponden a archivo. -->
    <button class="inventory-secondary-button" :disabled="loading||busy||!!error" @click="exportFile('xlsx')">Exportar Excel</button>
    <div ref="shareRoot" class="inventory-share-anchor" @keydown.esc.stop.prevent="closeShare">
     <!-- Botón «Compartir». Permite usar esta acción con el ratón o el teclado. -->
     <button ref="shareTrigger" class="inventory-secondary-button inventory-location-blue-action" :disabled="loading||!!error" :aria-expanded="sharing" aria-controls="inventory-share-menu" @click="prepareShare">Compartir <span class="inventory-share-chevron" :class="{'is-open':sharing}" aria-hidden="true">⌄</span>
     </button>
     <!-- Usa el componente Transition para el funcionamiento de listado estado inventario. -->
     <Transition name="inventory-share">
      <div v-if="sharing" id="inventory-share-menu" class="inventory-share-popover" aria-label="Opciones para compartir">
       <div class="inventory-share-heading"><strong>Compartir listado</strong><span>PDF · {{ filtered.length }} productos</span>
       </div>
       <p v-if="busy" role="status" class="inventory-share-loading">Preparando PDF completo…</p>
       <template v-else-if="pdfFile">
        <button class="inventory-share-option" :disabled="!canShareFile" @click="nativeShare"><span class="inventory-share-symbol whatsapp-symbol" aria-hidden="true">↗</span><span><strong>WhatsApp</strong><small>{{ canShareFile?'Abrir compartir con PDF y texto breve':'PDF no disponible para compartir aquí' }}</small></span>
        </button>
        <!-- Botón de esta sección. Descarga los datos que corresponden a estado. -->
        <button class="inventory-share-option" @click="downloadStatus(pdfFile,pdfFile.name);closeShare()"><span class="inventory-share-symbol" aria-hidden="true">↓</span><span><strong>Descargar PDF</strong><small>Listado completo con logo y autor</small></span>
        </button>
        <button class="inventory-share-option" @click="copyCaption"><span class="inventory-share-symbol" aria-hidden="true">≡</span><span><strong>Copiar texto breve</strong><small>Título y descripción para el documento</small></span>
        </button>
       </template>
       <p class="inventory-share-hint">{{ canShareFile?'Selecciona WhatsApp en el menú del dispositivo, elige destinatario y confirma el envío del PDF.':shareUnavailable }}</p>
      </div>
     </Transition>
    </div>
   </div>
  </div>
  <p v-if="notice" role="status" class="inventory-status-notice">{{ notice }}</p>
  <p v-if="loading" role="status">Consultando productos…</p>
  <p v-else-if="error" role="alert">{{ error }}</p>
  <template v-else>
   <p>{{ filtered.length }} ítems · Consulta: {{ consulted }} · 20 por página</p>
   <div class="inventory-list-panel inventory-detail-list">
    <div class="inventory-list-scroll" role="region" aria-label="Listado de productos" tabindex="0">
     <!-- Tabla de esta sección. El encabezado explica las columnas y el cuerpo dibuja las filas con los datos disponibles. -->
     <table class="inventory-list-table">
      <thead>
       <tr>
        <th>Código</th>
        <th>Nombre</th>
        <th>Ubicación</th>
        <th>Categoría</th>
        <th>Inventario actual</th>
        <th>Stock mínimo</th>
        <th>Estado</th>
       </tr>
      </thead>
      <tbody v-preserve-table-scroll="page">
       <!-- Repite esta fila una vez por cada registro disponible. -->
       <tr v-for="p in visible" :key="p.id+'-'+p.zonaId">
        <td>{{ p.codigo }}</td>
        <td><strong>{{ p.nombreVisible }}</strong></td>
        <td>{{ p.zona }}</td>
        <td>{{ p.categoria }}</td>
        <td class="inventory-list-amount"><strong>{{ quantity(p,p.fisicoVisible) }}</strong></td>
        <td class="inventory-list-amount">{{ quantity(p,p.minimoVisible) }}</td>
        <td class="inventory-list-amount">{{ labels[p.estado] || p.estado }}</td>
       </tr>
      </tbody>
     </table>
    </div>
    <div v-if="!filtered.length" class="inventory-empty">
     <IconoAplicacion name="search" />
     <h3>No hay productos que cumplan este filtro.</h3>
    </div>
   </div>
   <!-- Usa el componente PaginacionSistema para el funcionamiento de listado estado inventario. -->
   <PaginacionSistema v-model="page" :pages="pages" label="Paginación del listado">La impresión y las exportaciones incluyen todos los resultados filtrados.</PaginacionSistema>
  </template>
 </dialog>
</template>
