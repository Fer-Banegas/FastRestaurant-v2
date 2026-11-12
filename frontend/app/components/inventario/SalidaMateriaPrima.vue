<script setup>
import PaginacionSistema from '~/components/comunes/PaginacionSistema.vue'
import {operationUuid} from '~/utils/operationUuid'
import {outgoingReport,outgoingPrintHtml,outgoingColumns,outgoingMoney,outgoingQuantityTotals,outgoingReviewLines} from '~/utils/inventoryOutgoingReport'
import {printInventoryHtml,inventoryTablePdf,downloadStatus} from '~/utils/inventoryStatusExport.client'
const emit=defineEmits(['registered'])
const {session}=useAuth()
const dialog=ref(null),sourceId=ref(''),catalog=ref(null),history=ref([]),tab=ref('new'),detail=ref(null),loading=ref(false),saving=ref(false),exporting=ref(false),error=ref(''),search=ref(''),destination=ref(''),reason=ref(''),confirmed=ref(false),operation=ref('')
const review=ref(null),successDialog=ref(null),successActive=ref(false)
const displayDetail=computed(()=>detail.value||review.value)
const shareMenu=ref(null),shareFeedback=ref('')
const confirmationDialog=ref(null),productPage=ref(1),historyPage=ref(1),detailPage=ref(1)
const pageSize=10
const quantities=reactive({}),selected=reactive({})
const canRegister=computed(()=>session.value?.permisos?.includes('inventario.salidas.registrar'))
const transferOrigin=computed(()=>detail.value?.document.origen_nombre||catalog.value?.source.nombre||'Ubicación de origen')
const transferDestination=computed(()=>detail.value?.document.destino_nombre||catalog.value?.destinations.find(place=>place.id===destination.value)?.nombre||'Seleccionar destino')
let request=0
const number=v=>new Intl.NumberFormat('es-HN',{maximumFractionDigits:6}).format(Number(v))
const products=computed(()=>{
 const groups=new Map()
 const minimums=new Map((catalog.value?.minimums||[]).map(item=>[item.insumo_id,item.minimo]))
 for(const lot of catalog.value?.lots||[]){let row=groups.get(lot.insumo_id);if(!row){row={id:lot.insumo_id,name:lot.nombre,code:lot.codigo,unit:lot.unidad,count:lot.unidad_dimension==='conteo',available:0n,minimum:minimums.get(lot.insumo_id)??null,unknownCost:false};groups.set(row.id,row)}row.available+=units(lot.disponible);row.unknownCost||=lot.costo_unitario===null}
 return [...groups.values()].sort((a,b)=>a.name.localeCompare(b.name,'es',{sensitivity:'base'}))
})
const visibleProducts=computed(()=>products.value.filter(p=>(p.name+' '+p.code).toLocaleLowerCase().includes(search.value.toLocaleLowerCase())))
const productPages=computed(()=>Math.max(1,Math.ceil(visibleProducts.value.length/pageSize)))
const historyPages=computed(()=>Math.max(1,Math.ceil(history.value.length/pageSize)))
const detailPages=computed(()=>Math.max(1,Math.ceil((displayDetail.value?.rows.length||0)/pageSize)))
const pageProducts=computed(()=>visibleProducts.value.slice((productPage.value-1)*pageSize,productPage.value*pageSize))
const pageHistory=computed(()=>history.value.slice((historyPage.value-1)*pageSize,historyPage.value*pageSize))
const pageDetails=computed(()=>(displayDetail.value?.rows||[]).slice((detailPage.value-1)*pageSize,detailPage.value*pageSize))
watch(search,()=>productPage.value=1)
watch(productPages,pages=>productPage.value=Math.min(productPage.value,pages))
watch(historyPages,pages=>historyPage.value=Math.min(historyPage.value,pages))
watch(displayDetail,()=>detailPage.value=1)
function units(value){if(!/^\d+(?:\.\d{1,6})?$/.test(String(value)))return 0n;const [a,b='']=String(value).split('.');return BigInt(a)*1000000n+BigInt(b.padEnd(6,'0'))}
const rows=computed(()=>products.value.filter(p=>selected[p.id]).map(p=>({productId:p.id,quantity:quantities[p.id]||''})))
const invalid=computed(()=>!destination.value||!reason.value.trim()||!rows.value.length||rows.value.length>30||rows.value.some(r=>{const p=products.value.find(p=>p.id===r.productId),q=units(r.quantity);return !/^\d{1,9}(?:\.\d{1,6})?$/.test(r.quantity)||q<=0n||q>p.available||p.unknownCost||(p.count||p.unit==='UNIDAD')&&q%1000000n!==0n}))
function quantityError(product){
 if(!selected[product.id]||!quantities[product.id])return ''
 const value=quantities[product.id]
 if(!/^\d{1,9}(?:\.\d{1,6})?$/.test(value))return 'Usa un número positivo con hasta seis decimales.'
 const quantity=units(value)
 if(quantity>product.available)return `La cantidad supera el disponible: ${number(Number(product.available)/1000000)} ${product.unit}.`
 if(quantity<=0n)return 'La cantidad debe ser mayor que cero.'
 if((product.count||product.unit==='UNIDAD')&&quantity%1000000n!==0n)return 'Ingresa una cantidad entera de unidades.'
 return ''
}
const quantityAlerts=computed(()=>products.value.map(product=>({id:product.id,name:product.name,message:quantityError(product)})).filter(item=>item.message))
const minimumAlerts=computed(()=>products.value.flatMap(product=>{
 const value=quantities[product.id]
 if(!selected[product.id]||!value||product.minimum===null||quantityError(product))return []
 const remaining=product.available-units(value)
 const minimum=units(product.minimum)
 if(remaining>minimum)return []
 return [{id:product.id,name:product.name,remaining:number(Number(remaining)/1000000),unit:product.unit,atMinimum:remaining===minimum}]
}))
const detailQuantityTotals=computed(()=>outgoingQuantityTotals(displayDetail.value?.rows||[]))
const estimated=computed(()=>{
 let total=0n
 for(const r of rows.value){let remaining=units(r.quantity);for(const lot of catalog.value?.lots.filter(l=>l.insumo_id===r.productId)||[]){const q=remaining<units(lot.disponible)?remaining:units(lot.disponible);if(q)total+=q*units(lot.costo_unitario||'0');remaining-=q;if(!remaining)break}}
 return (Number((total+5000000000n)/10000000000n)/100).toFixed(2)
})
async function load(){const current=++request;loading.value=true;error.value='';try{
 const [data,past]=await Promise.all([$fetch('/api/inventario/salidas/catalogo',{query:{origen:sourceId.value}}),$fetch('/api/inventario/salidas',{query:{origen:sourceId.value}})])
 if(current!==request)return;catalog.value=data;history.value=past.documents
 }catch(e){if(current===request)error.value=e.data?.message||'No se pudo consultar el inventario.'}finally{if(current===request)loading.value=false}}
function resetSelection(){destination.value='';reason.value='';confirmed.value=false;operation.value=operationUuid();for(const key of Object.keys(quantities))delete quantities[key];for(const key of Object.keys(selected))delete selected[key]}
async function open(source){review.value=null;successActive.value=false;shareFeedback.value='';productPage.value=1;historyPage.value=1;detailPage.value=1;sourceId.value=source;catalog.value=null;history.value=[];detail.value=null;tab.value='new';search.value='';resetSelection();dialog.value.showModal();await load()}
function close(){if(saving.value)return;if(shareMenu.value)shareMenu.value.open=false;confirmationDialog.value?.close();successDialog.value?.close();successActive.value=false;request++;dialog.value.close()}
function continueReview(){if(saving.value||invalid.value||!confirmed.value||!canRegister.value)return;error.value='';try{review.value={...outgoingReviewLines(rows.value,catalog.value.lots),document:{origen_nombre:transferOrigin.value,destino_nombre:transferDestination.value,responsable_nombre:session.value.usuario.nombre,motivo:reason.value}};detailPage.value=1;dialog.value.scrollTop=0}catch(e){error.value=e.message}}
function dismissSuccess(){successDialog.value.close();successActive.value=false}
function requestConfirmation(){if(!review.value||saving.value||invalid.value||!confirmed.value||!canRegister.value)return;confirmationDialog.value.showModal()}
async function approveOutgoing(){confirmationDialog.value.close();await save()}
async function view(id){loading.value=true;error.value='';try{detail.value=await $fetch(`/api/inventario/salidas/${id}`)}catch(e){error.value=e.data?.message||'No se pudo abrir el comprobante.'}finally{loading.value=false}}
async function save(){if(!review.value||saving.value||invalid.value||!confirmed.value||!canRegister.value)return;saving.value=true;error.value='';try{
 detail.value=await $fetch('/api/inventario/salidas',{method:'POST',headers:{'X-FastRestaurant-Request':'1'},body:{operation:operation.value,source:sourceId.value,destination:destination.value,reason:reason.value,snapshot:catalog.value.snapshot,rows:rows.value,confirm:true}})
 review.value=null;emit('registered');resetSelection();await load();successActive.value=true;await nextTick();successDialog.value.showModal()
 }catch(e){error.value=e.data?.message||'No se pudo confirmar la salida. Conserva la selección y reintenta con esta misma operación.'}finally{saving.value=false}}
const report=computed(()=>detail.value?outgoingReport(detail.value,session.value?.sucursal?.nombre||'',session.value?.sucursal?.zonaHoraria):null)
function shareWhatsApp(){if(!report.value)return;shareMenu.value.open=false;const r=report.value;const text=[r.title,...r.details,...r.records.map(row=>row.join(' · ')),'Salida descontada solo del origen; destino previsto sin ingreso automático.'].join('\n');window.open('https://wa.me/?text='+encodeURIComponent(text),'_blank','noopener,noreferrer')}
async function pdf(action='download'){if(!report.value||exporting.value)return;exporting.value=true;error.value='';shareFeedback.value='';if(shareMenu.value)shareMenu.value.open=false;try{
 const r=report.value;const blob=await inventoryTablePdf({title:r.title,details:[...r.details,'Solo rebaja el origen. Destino previsto; sin ingreso automático.'],columns:outgoingColumns,records:r.records,sections:[{title:'Registro manual de resultados · completar por el comercio',columns:['Insumo / cantidad','Producto obtenido','Cantidad / unidad obtenida','Ubicación / fecha de ingreso','Folio / sobrante'],widths:[170,180,140,170,140],records:Array.from({length:5},()=>Array(5).fill(''))}],widths:[85,180,95,65,65,90,100],footer:'Resultados e ingresos posteriores se registran manualmente por el comercio.',signatures:[['Entregado por',r.signer],['Recibido por','Nombre y firma: __________________']]});const name=`FastRestaurant-${r.code}.pdf`;
 if(action==='share'){
  const file=new File([blob],name,{type:'application/pdf'});
  if(navigator.share&&navigator.canShare?.({files:[file]})){await navigator.share({title:r.title,files:[file]});return}
  downloadStatus(blob,name);shareFeedback.value='PDF descargado. Puedes adjuntarlo en WhatsApp u otra aplicación.';return
 }
 downloadStatus(blob,name)
 }catch(e){if(e.name!=='AbortError')error.value='No se pudo exportar o compartir el PDF. Puedes intentar nuevamente o imprimir.'}finally{exporting.value=false}}
defineExpose({open})
</script>
<template>
 <dialog ref="dialog" class="outgoing-dialog" aria-labelledby="outgoing-title" @cancel.prevent="close">
  <header class="outgoing-heading"><div><h2 id="outgoing-title">Transferir inventario</h2><p>Salida de materia prima · {{ catalog?.source.nombre || 'Ubicación de origen' }}</p></div><div class="outgoing-heading-actions"><template v-if="detail&&!successActive"><button type="button" class="inventory-secondary-button" @click="printInventoryHtml(outgoingPrintHtml(report))">Imprimir comprobante</button><button type="button" class="inventory-secondary-button" :disabled="exporting" @click="pdf()">Exportar PDF</button><details ref="shareMenu" class="outgoing-share" @keydown.esc.prevent="shareMenu.open=false"><summary class="inventory-secondary-button">Compartir</summary><div class="outgoing-share-options" aria-label="Opciones para compartir"><button type="button" class="inventory-secondary-button" :disabled="exporting" @click="pdf('share')">Compartir PDF…</button><button type="button" class="inventory-secondary-button" @click="shareWhatsApp">WhatsApp · enviar resumen</button></div></details></template><button type="button" class="inventory-secondary-button" :disabled="saving" aria-label="Cerrar salida" @click="close"><IconoAplicacion name="close" />Cerrar</button></div></header>
  <p v-if="shareFeedback" role="status" class="outgoing-share-feedback">{{ shareFeedback }}</p>
  <dl class="outgoing-user"><div><dt>Usuario</dt><dd>{{ session?.usuario.nombre }}</dd></div><div><dt>Cuenta</dt><dd>{{ session?.usuario.identificador }}</dd></div><div><dt>Sucursal</dt><dd>{{ session?.sucursal.nombre }}</dd></div></dl>
  <figure v-if="displayDetail" class="outgoing-flow" aria-label="Origen y destino previsto de la salida">
   <div class="outgoing-flow-route">
    <div class="outgoing-flow-place"><span class="outgoing-flow-icon"><IconoAplicacion name="fridge" /></span><div><small>Origen · Se descuenta</small><strong>{{ transferOrigin }}</strong></div></div>
    <svg class="outgoing-flow-arrow" viewBox="0 0 64 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 12h58M49 2l11 10-11 10" /></svg>
    <div class="outgoing-flow-place"><span class="outgoing-flow-icon"><IconoAplicacion name="fridge" /></span><div><small>Destino previsto</small><strong>{{ transferDestination }}</strong></div></div>
   </div>
   <figcaption>Salida desde <strong>{{ transferOrigin }}</strong><template v-if="destination||detail"> con destino previsto a <strong>{{ transferDestination }}</strong></template><template v-else>; selecciona la unidad de destino</template>.</figcaption>
  </figure>
  <p v-if="error" role="alert" class="inventory-validation-banner">{{ error }}</p>
  <p v-if="loading" role="status">Consultando inventario…</p>
  <template v-if="displayDetail">
   <h3>{{ detail ? 'Salida registrada · '+displayDetail.document.codigo : 'Revisar salida de inventario' }}</h3><p v-if="review" class="outgoing-notice">Revisa los productos, lotes y costos. El inventario todavía no se ha descontado.</p>
   <p>{{ displayDetail.document.origen_nombre }} → {{ displayDetail.document.destino_nombre }} (destino previsto)</p>
   <p>Responsable: {{ displayDetail.document.responsable_nombre }} · Costo total: <strong>{{ outgoingMoney(displayDetail.total) }}</strong></p>
   <div class="outgoing-table"><table><thead><tr><th>Insumo</th><th>Lote</th><th>Cantidad</th><th>Costo unitario</th><th>Costo de salida</th></tr></thead><tbody><tr v-for="(row,i) in pageDetails" :key="i"><td>{{ row.nombre_insumo }}</td><td>{{ row.lote }}</td><td>{{ number(row.cantidad) }} {{ row.unidad }}</td><td>{{ outgoingMoney(row.costo_unitario) }}</td><td>{{ outgoingMoney(row.subtotal) }}</td></tr></tbody><tfoot><tr><th scope="row" colspan="2">Total de la salida</th><td><strong>{{ detailQuantityTotals.join(' · ') }}</strong></td><td>—</td><td><strong>{{ outgoingMoney(displayDetail.total) }}</strong></td></tr></tfoot></table></div>
   <PaginacionSistema v-if="detailPages>1" v-model="detailPage" :pages="detailPages" label="Páginas del comprobante">{{ displayDetail.rows.length }} líneas · 10 por página</PaginacionSistema>
   <div v-if="review" class="outgoing-buttons outgoing-review-actions"><button type="button" class="inventory-secondary-button" :disabled="saving" @click="review=null">Volver a editar</button><button type="button" class="inventory-primary-button" :disabled="saving||invalid" @click="requestConfirmation">{{ saving?'Registrando…':'Confirmar salida de inventario' }}</button></div>
  </template>
  <template v-else>
   <nav class="outgoing-buttons" aria-label="Sección de salidas"><button class="inventory-secondary-button" :aria-pressed="tab==='new'" :disabled="saving" @click="tab='new'">Nueva salida</button><button class="inventory-secondary-button" :aria-pressed="tab==='history'" :disabled="saving" @click="tab='history'">Salidas registradas</button><button class="inventory-secondary-button" :disabled="loading||saving" @click="load">Actualizar saldos</button></nav>
   <template v-if="tab==='new'&&catalog">
    <form @submit.prevent="continueReview">
     <fieldset :disabled="saving||loading||!canRegister" class="outgoing-fields">
      <label class="outgoing-destination">Destino previsto<select v-model="destination" required><option value="">Seleccionar ubicación…</option><option v-for="place in catalog.destinations" :key="place.id" :value="place.id">{{ place.nombre }} · {{ place.modalidad_stock==='mixto'?'Mixto':'Porcionado' }}</option></select></label>
  <Transition name="outgoing-reveal">
   <div v-if="destination" class="outgoing-flow-reveal"><div class="outgoing-flow-clip">
  <figure class="outgoing-flow" aria-label="Origen y destino previsto de la salida">
   <div class="outgoing-flow-route">
    <div class="outgoing-flow-place"><span class="outgoing-flow-icon"><IconoAplicacion name="fridge" /></span><div><small>Origen · Se descuenta</small><strong>{{ transferOrigin }}</strong></div></div>
    <svg class="outgoing-flow-arrow" viewBox="0 0 64 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 12h58M49 2l11 10-11 10" /></svg>
    <div class="outgoing-flow-place"><span class="outgoing-flow-icon"><IconoAplicacion name="fridge" /></span><div><small>Destino previsto</small><strong>{{ transferDestination }}</strong></div></div>
   </div>
   <figcaption>Salida desde <strong>{{ transferOrigin }}</strong><template v-if="destination||detail"> con destino previsto a <strong>{{ transferDestination }}</strong></template><template v-else>; selecciona la unidad de destino</template>.</figcaption>
  <p class="outgoing-notice">Se rebaja únicamente el origen. El destino queda como referencia; las porciones y sus ingresos se registran después, manualmente.</p>
  </figure>
   </div></div>
  </Transition>
      <label v-if="destination" class="outgoing-reason">Motivo de la salida<textarea v-model="reason" required maxlength="500" rows="5" /></label>
      <label class="outgoing-search-field">Buscar insumo<input v-model="search" type="search" placeholder="Nombre o código" /></label>
      <div v-if="quantityAlerts.length" class="outgoing-quantity-alert" role="alert"><strong>Corrige las cantidades para continuar.</strong><ul><li v-for="alert in quantityAlerts" :key="alert.id">{{ alert.name }}: {{ alert.message }}</li></ul></div>
      <div class="outgoing-table"><table><thead><tr><th>Seleccionar</th><th>Insumo</th><th>Stock mínimo</th><th>Stock disponible</th><th>Cantidad a retirar</th></tr></thead><tbody><tr v-for="p in pageProducts" :key="p.id"><td><input v-model="selected[p.id]" type="checkbox" :disabled="p.unknownCost" :aria-label="`Seleccionar ${p.name}`" /></td><td><strong>{{ p.name }}</strong><small>{{ p.code }}<span v-if="p.unknownCost"> · Requiere revisión de costo</span></small></td><td>{{ p.minimum===null ? 'Sin mínimo' : `${number(p.minimum)} ${p.unit}` }}</td><td>{{ number(Number(p.available)/1000000) }} {{ p.unit }}</td><td><div class="outgoing-quantity"><input v-model="quantities[p.id]" :aria-invalid="quantityError(p)?'true':undefined" :aria-describedby="quantityError(p)?'outgoing-quantity-error-'+p.id:undefined" :disabled="!selected[p.id]" type="text" inputmode="decimal" maxlength="16" :aria-label="`Cantidad de ${p.name}`" placeholder="0" /><span>{{ p.unit }}</span></div><small v-if="quantityError(p)" :id="'outgoing-quantity-error-'+p.id" class="outgoing-field-error">{{ quantityError(p) }}</small></td></tr><tr v-if="!visibleProducts.length"><td colspan="5">No hay insumos disponibles para esta salida.</td></tr></tbody></table></div>
      <div v-if="minimumAlerts.length" class="outgoing-minimum-alert" role="status">
       <strong>Stock proyectado después de la transferencia</strong>
       <ul><li v-for="alert in minimumAlerts" :key="alert.id">
        {{ alert.name }}: el stock quedará {{ alert.atMinimum ? 'en el mínimo' : 'por debajo del mínimo' }} ({{ alert.remaining }} {{ alert.unit }} disponibles).
       </li></ul>
      </div>
      <PaginacionSistema v-if="productPages>1" v-model="productPage" :pages="productPages" :busy="saving||loading" label="Páginas de insumos" class="outgoing-pagination">{{ visibleProducts.length }} insumos · 10 por página</PaginacionSistema>
      <p class="outgoing-search">Se seleccionan lotes por vencimiento más próximo sin usar cantidades reservadas, bloqueadas ni vencidas.</p>
      <div class="outgoing-table outgoing-summary"><table aria-label="Resumen de la salida"><thead><tr><th>Insumos seleccionados</th><th>Costo estimado de salida</th></tr></thead><tbody><tr><td>{{ rows.length }}</td><td><strong>{{ outgoingMoney(estimated) }}</strong></td></tr></tbody></table></div>
      <label class="outgoing-confirm"><input v-model="confirmed" type="checkbox" />Confirmo la salida física y la rebaja del inventario de origen.</label>
      <div class="outgoing-continue-actions"><button class="inventory-primary-button" type="submit" :disabled="invalid||!confirmed||saving">Continuar</button></div>
     </fieldset>
    </form>
   </template>
   <template v-if="tab==='history'"><div class="outgoing-table"><table><thead><tr><th>Folio</th><th>Fecha</th><th>Responsable</th><th>Destino previsto</th><th>Costo</th><th>Ver</th></tr></thead><tbody><tr v-for="d in pageHistory" :key="d.id"><td>{{ d.codigo }}</td><td>{{ new Date(d.registrado_en).toLocaleString('es-HN',{timeZone:session?.sucursal?.zonaHoraria||'America/Tegucigalpa'}) }}</td><td>{{ d.responsable_nombre }}</td><td>{{ d.destino_nombre }}</td><td>{{ outgoingMoney(d.total) }}</td><td><button class="inventory-secondary-button" :aria-label="`Ver ${d.codigo}`" @click="view(d.id)"><IconoAplicacion name="eye" /></button></td></tr><tr v-if="!history.length"><td colspan="6">No hay salidas registradas en esta ubicación.</td></tr></tbody></table></div><PaginacionSistema v-if="historyPages>1" v-model="historyPage" :pages="historyPages" :busy="loading" label="Páginas de salidas registradas">{{ history.length }} salidas · 10 por página</PaginacionSistema></template>
  </template>
  <dialog ref="successDialog" class="outgoing-success-dialog" aria-labelledby="outgoing-success-title" @cancel.prevent="dismissSuccess">
   <template v-if="detail&&successActive">
    <button type="button" class="inventory-secondary-button outgoing-success-close" aria-label="Cerrar mensaje de salida registrada" @click="dismissSuccess"><IconoAplicacion name="close" /></button>
    <span class="outgoing-success-mark"><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="m6 16 7 7L27 8" /></svg></span>
    <h2 id="outgoing-success-title">Salida registrada</h2>
    <p>El servidor confirmó la rebaja del inventario de origen.</p>
    <strong class="outgoing-success-code">{{ detail.document.codigo }}</strong>
    <figure class="outgoing-flow outgoing-success-flow" aria-label="Origen y destino previsto de la salida registrada">
     <div class="outgoing-flow-route">
      <div class="outgoing-flow-place"><span class="outgoing-flow-icon"><IconoAplicacion name="fridge" /></span><div><small>Origen · Se descontó</small><strong>{{ detail.document.origen_nombre }}</strong></div></div>
      <svg class="outgoing-flow-arrow" viewBox="0 0 64 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 12h58M49 2l11 10-11 10" /></svg>
      <div class="outgoing-flow-place"><span class="outgoing-flow-icon"><IconoAplicacion name="fridge" /></span><div><small>Destino previsto</small><strong>{{ detail.document.destino_nombre }}</strong></div></div>
     </div>
    </figure>
    <p>El inventario y el historial de salidas se han actualizado.</p>
    <div class="outgoing-success-metadata"><div><span>Registrado por</span><strong>{{ detail.document.responsable_nombre }}</strong></div><div><span>Fecha y hora del registro</span><strong>{{ new Date(detail.document.registrado_en).toLocaleString('es-HN',{timeZone:session?.sucursal?.zonaHoraria||'America/Tegucigalpa'}) }}</strong></div></div>
    <p>Imprime el comprobante y completa la hoja de resultados cuando corresponda.</p>
    <p v-if="error" role="alert">{{ error }}</p><p v-if="shareFeedback" role="status">{{ shareFeedback }}</p>
    <div class="outgoing-buttons outgoing-success-actions"><button type="button" class="inventory-primary-button" @click="printInventoryHtml(outgoingPrintHtml(report))">Imprimir comprobante</button><button type="button" class="inventory-secondary-button" :disabled="exporting" @click="pdf()">Generar PDF</button><details ref="shareMenu" class="outgoing-share" @keydown.esc.prevent="shareMenu.open=false"><summary class="inventory-secondary-button">Compartir</summary><div class="outgoing-share-options"><button type="button" class="inventory-secondary-button" :disabled="exporting" @click="pdf('share')">Compartir PDF…</button><button type="button" class="inventory-secondary-button" @click="shareWhatsApp">WhatsApp · enviar resumen</button></div></details><button type="button" class="inventory-secondary-button" @click="close">Volver al inventario</button></div>
   </template>
  </dialog>
  <dialog ref="confirmationDialog" class="outgoing-confirm-dialog" aria-labelledby="outgoing-confirm-title" @cancel.prevent="confirmationDialog.close()">
   <h2 id="outgoing-confirm-title">¿Deseas dar de baja este inventario?</h2>
   <p>Se descontarán <strong>{{ rows.length }} insumos</strong> de <strong>{{ transferOrigin }}</strong>, por un costo estimado de <strong>{{ outgoingMoney(estimated) }}</strong>.</p>
   <p>Destino previsto: <strong>{{ transferDestination }}</strong>. No se ingresará inventario automáticamente en el destino.</p>
   <div class="outgoing-buttons"><button type="button" class="inventory-secondary-button" autofocus @click="confirmationDialog.close()">Cancelar</button><button type="button" class="inventory-primary-button" :disabled="saving||invalid" @click="approveOutgoing">Sí, dar de baja</button></div>
  </dialog>
 </dialog>
</template>
<style scoped>
.outgoing-dialog{--bg-card:#fff;--bg-input:#f5f6fa;--text-primary:#172238;--border-color:#d8e1ef;box-sizing:border-box;width:min(1080px,calc(100% - 24px));max-height:calc(100dvh - 24px);overflow:auto;padding:24px;border:1px solid var(--border-color,#d8e1ef);border-radius:18px;background:var(--bg-card,#fff);color:var(--text-primary,#172238)}
.outgoing-dialog::backdrop{background:#10182799}.outgoing-heading{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}.outgoing-heading h2{margin:0}.outgoing-heading p{margin:8px 0 0}.outgoing-notice{grid-column:1/-1;margin:0;padding:12px;border:1px solid var(--border-color,#d8e1ef);border-radius:10px}.outgoing-buttons{display:flex;flex-wrap:wrap;gap:10px;margin:16px 0}.outgoing-buttons button[aria-pressed=true]{border-color:#ed142c}.outgoing-fields{border:0;padding:0;margin:0;display:grid;grid-template-columns:1fr 1fr;gap:16px;min-width:0}.outgoing-fields label:not(.outgoing-confirm){display:flex;flex-direction:column;gap:7px;min-width:0}.outgoing-fields input:not([type=checkbox]),.outgoing-fields select,.outgoing-fields textarea{box-sizing:border-box;width:100%;min-width:0;min-height:42px;padding:9px 12px;border:1px solid var(--border-color,#d8e1ef);border-radius:9px;background:var(--bg-input,#f5f6fa);color:inherit;font:inherit}.outgoing-fields :disabled{opacity:.55}.outgoing-search,.outgoing-table,.outgoing-confirm{grid-column:1/-1}.outgoing-table{min-width:0;max-width:100%;overflow:auto;border:1px solid var(--border-color);border-radius:12px;background:var(--bg-input)}.outgoing-table table{border-collapse:collapse;width:100%;text-align:left}.outgoing-table th,.outgoing-table td{padding:10px;border-bottom:1px solid var(--border-color,#d8e1ef);vertical-align:middle}.outgoing-table th{white-space:nowrap;border:1px solid var(--border-color,#d8e1ef);background:#ed142c;color:#fff;font-weight:600}.outgoing-table tbody td{border:1px solid var(--border-color);background:var(--outgoing-cell,#f6f7f9)}.outgoing-table tfoot th{color:inherit}.outgoing-continue-actions{grid-column:1/-1;display:flex;justify-content:flex-end}.outgoing-continue-actions button{width:auto;min-width:130px;min-height:42px;padding:10px 24px}.outgoing-table small{display:block;margin-top:4px}.outgoing-table input[type=checkbox],.outgoing-confirm input{width:22px;height:22px;accent-color:#ed142c;flex:none}.outgoing-quantity{display:flex;align-items:center;gap:8px}.outgoing-quantity input{max-width:130px;min-width:85px!important}.outgoing-confirm{display:flex;align-items:center;gap:12px}.outgoing-dialog :deep(svg){width:22px;height:22px}.outgoing-buttons button,.outgoing-heading button{display:inline-flex;align-items:center;gap:6px}
.outgoing-review-actions{justify-content:flex-end;gap:24px;margin-top:24px}.outgoing-success-dialog{position:relative;box-sizing:border-box;width:min(620px,calc(100% - 24px));max-height:calc(100dvh - 24px);overflow:auto;padding:38px 30px 28px;border:1px solid var(--border-color);border-radius:20px;background:var(--bg-card);color:var(--text-primary);text-align:center}.outgoing-success-dialog::backdrop{background:#080e1bb3;backdrop-filter:blur(5px)}.outgoing-success-close{position:absolute;right:14px;top:14px}.outgoing-success-close svg{width:20px;height:20px}.outgoing-success-mark{display:inline-grid;place-items:center;width:76px;height:76px;border-radius:50%;background:#14b88120;color:#12ad77;margin:10px 0 16px}.outgoing-success-mark svg{width:38px;height:38px}.outgoing-success-dialog h2{font-size:26px;margin:12px 0 20px}.outgoing-success-dialog p{line-height:1.6}.outgoing-success-code{display:block;overflow-wrap:anywhere;background:var(--bg-input);padding:16px;border-radius:10px;margin:22px 0}.outgoing-success-metadata{display:grid;grid-template-columns:1fr 1fr;gap:16px;text-align:left;border-top:1px solid var(--border-color);padding:18px 0;margin-top:20px}.outgoing-success-metadata span{display:block;opacity:.75;margin-bottom:6px}.outgoing-success-flow{text-align:left;margin:18px 0}.outgoing-success-flow .outgoing-flow-route{gap:14px}.outgoing-success-flow .outgoing-flow-arrow{width:40px!important}
.outgoing-success-actions{justify-content:center;gap:12px}.outgoing-success-actions button{min-height:42px}.outgoing-success-actions .outgoing-share{align-self:flex-start}@media(max-width:450px){.outgoing-success-dialog{padding:38px 18px 22px}.outgoing-success-metadata{grid-template-columns:1fr}}
.outgoing-share{position:relative}.outgoing-share summary{cursor:pointer;list-style:none;min-height:42px;display:flex;align-items:center}.outgoing-share summary::-webkit-details-marker{display:none}.outgoing-share-options{display:flex;flex-direction:column;gap:8px;padding-top:8px}.outgoing-share-options button{text-align:left}.outgoing-share-feedback{padding:10px;border:1px solid var(--border-color);border-radius:8px}
.outgoing-heading-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap}.outgoing-heading>div:first-child{min-width:0;flex:1}.outgoing-heading-actions button{white-space:nowrap}.outgoing-user{display:flex;flex-wrap:wrap;gap:10px 28px;margin:16px 0;font-size:13px}.outgoing-user>div{display:flex;gap:6px}.outgoing-user dt{opacity:.8}.outgoing-user dd{margin:0;font-weight:600}.outgoing-quantity-alert{grid-column:1/-1;padding:12px;border:1px solid #ed142c;border-radius:10px;background:#ed142c12;color:var(--text-primary)}.outgoing-quantity-alert ul{margin:8px 0 0;padding-left:20px}.outgoing-field-error{color:#bd1835;max-width:240px;line-height:1.4}.outgoing-fields input[aria-invalid=true]{border-color:#ed142c;outline:2px solid #ed142c44;outline-offset:1px}.outgoing-table tfoot td,.outgoing-table tfoot th{border-top:2px solid var(--border-color);background:var(--bg-input);font-weight:600}.outgoing-heading h2{overflow-wrap:anywhere}
:global(html[data-theme="dark"] .outgoing-field-error){color:#ff9aa8}
.outgoing-flow-reveal{grid-column:1/-1;display:grid;grid-template-rows:1fr;opacity:1;transform:translateY(0)}.outgoing-flow-clip{min-height:0;overflow:hidden}.outgoing-flow-clip>.outgoing-flow{margin:0}.outgoing-reveal-enter-active{transition:grid-template-rows 280ms cubic-bezier(.2,.7,.2,1),opacity 240ms ease,transform 280ms cubic-bezier(.2,.7,.2,1)}.outgoing-reveal-leave-active{transition:grid-template-rows 180ms ease,opacity 150ms ease,transform 180ms ease}.outgoing-reveal-enter-from,.outgoing-reveal-leave-to{grid-template-rows:0fr;opacity:0;transform:translateY(-8px)}
@media(prefers-reduced-motion:reduce){.outgoing-reveal-enter-active,.outgoing-reveal-leave-active{transition:none}.outgoing-reveal-enter-from,.outgoing-reveal-leave-to{transform:none}}.outgoing-flow .outgoing-notice{margin-top:12px;padding:0;border:0;line-height:1.5;font-size:13px}.outgoing-pagination,.outgoing-summary{grid-column:1/-1}.outgoing-summary table{min-width:0!important}.outgoing-summary td:last-child{text-align:right}.outgoing-confirm-dialog{box-sizing:border-box;width:min(520px,calc(100% - 24px));max-height:calc(100dvh - 24px);overflow:auto;padding:24px;border:1px solid var(--border-color);border-radius:14px;background:var(--bg-card);color:var(--text-primary)}.outgoing-confirm-dialog::backdrop{background:#101827aa}.outgoing-confirm-dialog h2{font-size:22px;margin:0 0 16px}.outgoing-confirm-dialog p{line-height:1.6}.outgoing-confirm-dialog button{min-height:42px}.outgoing-confirm-dialog .outgoing-buttons{justify-content:center;gap:24px;margin-top:24px}
.outgoing-destination{width:min(100%,260px)}.outgoing-reason{grid-column:1/-1;width:min(100%,326px)}.outgoing-fields .outgoing-destination select{height:44px;min-height:44px;line-height:24px;padding-block:9px}.outgoing-fields .outgoing-destination select{appearance:auto}.outgoing-fields .outgoing-reason textarea{box-sizing:border-box;height:132px;min-height:132px;resize:vertical}.outgoing-minimum-alert{grid-column:1/-1;padding:12px;border-inline-start:4px solid #c88721;border-radius:8px;background:#c887211c}.outgoing-minimum-alert ul{margin:6px 0 0;padding-inline-start:20px}.outgoing-search-field{grid-column:1;width:100%}
.outgoing-flow{margin:18px 0;padding:16px 18px;border:1px solid var(--border-color,#d8e1ef);border-radius:12px}.outgoing-flow-route{display:flex;align-items:center;gap:24px;max-width:760px}.outgoing-flow-place{display:flex;align-items:center;gap:12px;flex:1;min-width:0}.outgoing-flow-place>div{display:flex;flex-direction:column;gap:5px;min-width:0}.outgoing-flow-place strong{overflow-wrap:anywhere}.outgoing-flow-place small{font-size:12px;opacity:.8}.outgoing-flow-icon{display:grid;place-items:center;width:44px;height:44px;flex:none;border-radius:10px;background:var(--bg-input,#f5f6fa);color:#ed142c}.outgoing-flow-icon :deep(svg){width:29px;height:29px}.outgoing-flow-arrow{width:60px!important;height:24px!important;flex:none;color:#ed142c}.outgoing-flow figcaption{font-size:13px;margin-top:14px;line-height:1.5}
:global(html[data-theme="dark"] .outgoing-dialog){--outgoing-cell:#303646;--bg-card:#22222d;--bg-input:#252936;--text-primary:#e6edf8;--border-color:#35445a}
@media(max-width:650px){.outgoing-dialog{padding:16px}.outgoing-fields{grid-template-columns:1fr}.outgoing-heading{flex-wrap:wrap}.outgoing-heading-actions{width:100%;justify-content:flex-start}.outgoing-user{gap:8px 16px}.outgoing-user>div{flex-wrap:wrap}.outgoing-table table{min-width:500px}.outgoing-heading h2{font-size:22px}.outgoing-destination,.outgoing-reason{width:100%}.outgoing-flow{padding:14px}.outgoing-flow-route{gap:10px}.outgoing-flow-place{gap:8px}.outgoing-flow-icon{width:34px;height:38px}.outgoing-flow-arrow{width:30px!important}.outgoing-flow-place small{font-size:11px}}
</style>
