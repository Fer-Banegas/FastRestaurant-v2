<script setup>
/* Este archivo reúne el funcionamiento de resultado. */
import {inventoryMoney} from '~/utils/inventoryDecimal'
import {inventoryReport,downloadInventoryBlob} from '~/utils/inventoryReport'
/* Configura la página y las comprobaciones que se hacen al entrar. */
definePageMeta({middleware:['auth','inventory-preview']})
/* Define el título que muestra el navegador. */
useHead({title:'Revisión de carga | FastRestaurant',htmlAttrs:{lang:'es'}})
const {session}=useAuth()
const {result,clear}=useInventoryPreview()
const search=ref(''),busy=ref(''),exportError=ref(''),receiptDialog=ref(null),report=ref(null)
/* Muestra los datos que corresponden a recepción. */
function showReceipt(){report.value=inventoryReport(result.value);receiptDialog.value.showModal()}
async function download(kind){
 if(busy.value||!result.value)return
 busy.value=kind;exportError.value=''
 try{
  const data=inventoryReport(result.value)
  const blob=kind==='pdf'?await (await import('~/utils/inventoryStatusExport.client')).inventoryPdf(data):(await import('~/utils/inventoryXlsx')).inventoryXlsx(data)
  downloadInventoryBlob(blob,`vista_previa_inventario_${data.date}.${kind}`)
 }catch(error){exportError.value=error.message||'No se pudo generar el archivo. Intenta nuevamente.'}finally{busy.value=''}
}
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(()=>{if(!result.value)navigateTo('/inventario/cargar')})
async function another(){clear();await navigateTo('/inventario/cargar')}
</script>
<!-- Esta plantilla muestra el funcionamiento de resultado. -->
<template><EstructuraSistema v-if="session && result" v-model:search="search" view="inventario" search-label="Buscar insumos de ejemplo" search-placeholder="Buscar insumo, categoría, código o ubicación…"><main class="inventory-result-main"><section v-if="result" class="inventory-result-card"><div class="inventory-result-art" aria-hidden="true"><i /><i /><i /><i /><span><IconoAplicacion name="check" /></span></div><h1>¡Vista previa completada!</h1><p>La información de la carga fue revisada. No se agregaron insumos ni se actualizaron existencias.</p><span class="inventory-result-reference"><IconoAplicacion name="receipt" />Sin entrada registrada</span><div class="inventory-result-metrics"><div><span class="inventory-location-icon blue"><IconoAplicacion name="box" /></span><div><strong>{{ result.rows.length }}</strong><p>Insumos revisados</p></div></div><div><span class="inventory-location-icon purple"><IconoAplicacion name="pin" /></span><div><strong>{{ result.locations }}</strong><p>Ubicaciones incluidas</p></div></div></div><p class="inventory-result-estimate">Total estimado: <strong>{{ inventoryMoney(BigInt(result.totalCents)) }}</strong></p><p class="inventory-preview-note">Los archivos descargados son de prueba y llevan la marca «Vista previa — sin registro real».</p><div class="inventory-result-buttons"><button class="inventory-blue-button" :disabled="Boolean(busy)" @click="download('pdf')"><IconoAplicacion name="download" />{{ busy==='pdf'?'Generando PDF…':'Descargar PDF de prueba' }}</button><div><button class="inventory-secondary-button" :disabled="Boolean(busy)" @click="download('xlsx')"><IconoAplicacion name="grid" />{{ busy==='xlsx'?'Generando…':'Excel de prueba' }}</button><button class="inventory-secondary-button" disabled title="Impresión de entradas reales pendiente"><IconoAplicacion name="print" />Imprimir</button></div><button class="inventory-secondary-button" @click="showReceipt"><IconoAplicacion name="receipt" />Ver comprobante de prueba</button><p v-if="exportError" role="alert" class="inventory-validation-banner">{{ exportError }}</p><BotonRegresarInventario  to="/inventario">Volver al inicio</BotonRegresarInventario></div><footer><button class="text-button" @click="another"><IconoAplicacion name="plus" />Realizar otra carga</button></footer></section></main><dialog ref="receiptDialog" class="inventory-confirm-dialog inventory-receipt-dialog" aria-labelledby="receipt-dialog-title"><header class="inventory-dialog-heading"><h2 id="receipt-dialog-title">Comprobante de prueba</h2><button class="dialog-close" aria-label="Cerrar comprobante" @click="receiptDialog.close()"><IconoAplicacion name="close" /></button></header><ComprobanteInventario v-if="report" :report="report" /></dialog></EstructuraSistema></template>
