<script setup>
import {parseInventoryDecimal as decimal,displayInventoryDecimal as display,inventoryMoney} from '~/utils/inventoryDecimal'
import {EstructuraSistema} from '#components'
import {receiptLineCents} from '~/utils/inventoryReceiptCost'
const props=defineProps({embedded:{type:Boolean,default:false},locationId:{type:String,default:''}})
const emit=defineEmits(['registered','busy','draft'])
const {session}=useAuth(),route=useRoute()
const {data,pending,error,refresh:refreshLocations}=useInventoryRead('/api/inventario')
const {data:catalog,pending:catalogPending,error:catalogError,refresh:refreshCatalog}=useInventoryRead('/api/inventario/catalogo-recepcion')
const quantityInputs=new Map(),scrollRegion=ref(null),visibleWidth=ref(0)
onMounted(()=>{const observer=new ResizeObserver(entries=>{visibleWidth.value=entries[0].contentRect.width});if(scrollRegion.value)observer.observe(scrollRegion.value);onBeforeUnmount(()=>observer.disconnect())})
const productOptions=computed(()=>catalog.value?.products||[])
let nextId=1
const fresh=()=>({id:nextId++,mode:'existing',productId:'',lookup:'',expanded:false,codigo:'',nombre:'',categoria:'',tipo:'materia_prima',presentacion:'',contenido:'',unidad:'',cantidad:'',costo:'',minimo:'',ubicacion:String(props.locationId||route.query.ubicacion||''),proveedor:'',lote:'',perecedero:true,fabricacion:'',vencimiento:'',sinVencimiento:false,motivoVencimiento:'',temperatura:'',condicion:'',observaciones:''})
const rows=ref([fresh()]),errors=ref({}),snapshot=ref(null),dialog=ref(null),saving=ref(false),saveError=ref(''),saved=ref(null)
let requestBody=null
watch(saving,value=>emit('busy',value))
const canReceive=computed(()=>session.value?.permisos.includes('inventario.recibir'))
const header=reactive({fecha:'',documento:'',observaciones:''})
onMounted(()=>{header.fecha=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Tegucigalpa'}).format(new Date())})
const locations=computed(()=>data.value?.locations||[])
const columns=['Código','Nombre / selección','Categoría','Presentación','Ubicación','Inventario actual','A ingresar','Inventario nuevo','Costo unitario (L)','Subtotal (L)','Proveedor','Vencimiento','Detalles']
const units=[['lb','Libras'],['oz','Onzas de masa'],['kg','Kilogramos'],['g','Gramos'],['L','Litros'],['ml','Mililitros'],['unidad','Unidades']]
function presentation(row){if(row.presentacion==='arroba'){row.contenido='25';row.unidad='lb'}else{row.contenido=['granel','unidad'].includes(row.presentacion)?'1':'';row.unidad=row.presentacion==='unidad'?'unidad':''}}
function add(mode='new'){if(rows.value.length>=30)return;const row=fresh();row.mode=mode;row.expanded=mode==='new';rows.value.push(row);snapshot.value=null}
async function chooseExisting(r){
 const p=productOptions.value.find(p=>p.id===r.productId)
 if(!p){r.productId='';return}
 Object.assign(r,{productId:p.id,codigo:p.codigo,nombre:p.nombre,categoria:p.categoria,tipo:p.tipo,perecedero:p.perecedero,presentacion:p.presentacion_tipo||(p.unidad_base==='PORCION'?'porcion':p.unidad_base==='UNIDAD'?'unidad':'granel'),contenido:p.contenido_presentacion||'1',unidad:p.unidad_contenido?({L:'L',ML:'ml'}[p.unidad_contenido]||p.unidad_contenido.toLowerCase()):({KG:'kg',G:'g',OZ:'oz',LB:'lb',L:'L',ML:'ml',PORCION:'unidad',UNIDAD:'unidad'}[p.unidad_base]||''),minimo:'',cantidad:'',costo:'',expanded:false})
 await nextTick();quantityInputs.get(r.id)?.focus();quantityInputs.get(r.id)?.select()
}
const hasPresentation=r=>r.mode==='new'||Boolean(productOptions.value.find(p=>p.id===r.productId)?.presentacion_tipo)
const currentVisible=r=>{const q=decimal(current(r));return q===null?'—':display(q)}
const stockUnit=r=>r.productId?(productOptions.value.find(p=>p.id===r.productId)?.unidad_base||''):r.presentacion==='granel'?r.unidad:r.presentacion
function current(r){return r.productId?(catalog.value?.balances||[]).find(b=>b.product_id===r.productId&&b.ubicacion_id===r.ubicacion)?.cantidad||'0':'0'}
function projected(r){let sum=decimal(current(r));if(sum===null)return '—';for(const row of rows.value){if(row.ubicacion!==r.ubicacion||(r.productId?row.productId!==r.productId:row.productId||!r.codigo||row.codigo!==r.codigo))continue;const q=decimal(row.cantidad);if(q===null)return '—';sum+=q}return display(sum)}
function remove(id){rows.value=rows.value.filter(r=>r.id!==id);if(!rows.value.length)rows.value=[fresh()];errors.value={};snapshot.value=null}
function totalContent(r){const a=decimal(r.cantidad),b=decimal(r.contenido);return a===null||b===null?'—':display(a*b/1000000n)}
const unitLabel=r=>({KG:'kg',G:'g',LB:'lb',OZ:'oz',L:'L',ML:'ml',PORCION:'porc.',UNIDAD:'unid.',CAJA:'cajas',SACO:'sacos',BOTE:'botes',ARROBA:'arrobas'}[String(stockUnit(r)).toUpperCase()]||stockUnit(r))
const priceByPound=r=>r.presentacion==='granel'&&['KG','G','LB','OZ'].includes(String(stockUnit(r)).toUpperCase())
const priceUnit=r=>priceByPound(r)?'lb':unitLabel(r)
const lineCents=r=>receiptLineCents(r.cantidad,r.costo,stockUnit(r),priceByPound(r))
const total=computed(()=>inventoryMoney(rows.value.reduce((sum,r)=>sum+(lineCents(r)??0n),0n)))
function review(){
 const result={},seen=new Set()
 if(!/^\d{4}-\d{2}-\d{2}$/.test(header.fecha))result.header='Indica la fecha de recepción.'
 for(const r of rows.value){const e=[],content=decimal(r.contenido),q=decimal(r.cantidad),cost=decimal(r.costo)
 if(r.mode==='existing'&&!r.productId)e.push('Selecciona un insumo existente o utiliza Registrar nuevo insumo.');
 if(!r.nombre.trim()||!r.categoria.trim()||!r.presentacion||!r.proveedor.trim()||!r.lote.trim()||!locations.value.some(l=>l.id===r.ubicacion))e.push('Completa nombre, categoría, presentación, ubicación, proveedor y lote.')
 if(!r.codigo.trim())e.push('Indica un código interno; el servidor verificará su disponibilidad.')
 const key=`${r.codigo.trim().toUpperCase()}:${r.lote.trim()}:${r.ubicacion}`;if(seen.has(key))e.push('Producto, lote y ubicación repetidos; combina la cantidad en una sola fila.');seen.add(key)
 if(content===null||content<=0n||q===null||q<=0n||cost===null)e.push('Contenido y cantidad deben ser positivos; costo no negativo. Máximo 6 decimales.')
 if(['caja','bote','saco','arroba'].includes(r.presentacion)&&q!==null&&q%1000000n!==0n)e.push('Registra un número entero de empaques completos; usa granel para cantidades sueltas.')
 if(r.unidad==='unidad'&&content!==null&&content%1000000n!==0n)e.push('El contenido en unidades debe ser entero.')
 if(!units.some(([u])=>u===r.unidad))e.push('Selecciona la unidad del contenido.')
 if(r.minimo!==''&&decimal(r.minimo)===null)e.push('Stock mínimo debe ser no negativo.')
 if(!r.sinVencimiento&&!r.vencimiento)e.push('Indica vencimiento o justifica que no corresponde/no fue declarado.')
 if(r.sinVencimiento&&!r.motivoVencimiento.trim())e.push('Justifica la ausencia de vencimiento.')
 if(!r.sinVencimiento&&r.vencimiento&&r.vencimiento<header.fecha)e.push('El lote está vencido en la fecha de recepción; no se acepta en esta carga.')
 if(r.fabricacion&&r.fabricacion>(r.sinVencimiento?header.fecha:r.vencimiento||header.fecha))e.push('Revisa las fechas de fabricación y vencimiento.')
 if(r.temperatura!==''&&!/^-?\d{1,3}(?:\.\d{1,2})?$/.test(r.temperatura))e.push('Temperatura inválida.')
 if(r.condicion!=='integro')e.push('Confirma un empaque íntegro para continuar. Daños o incidencias requieren revisión, no aceptación automática.')
 if(e.length)result[r.id]=e.join(' ')
 }
 errors.value=result;if(Object.keys(result).length){for(const r of rows.value)if(result[r.id])r.expanded=true;return}
 snapshot.value={header:{...header},rows:rows.value.map(r=>({...r,total:totalContent(r),ubicacionNombre:locations.value.find(l=>l.id===r.ubicacion).nombre})),total:total.value};const payload={header:{...header},rows:rows.value.map(r=>({...r,productId:r.mode==='existing'?r.productId:null,costoUnidad:priceByPound(r)?'lb':'base'}))};if(!requestBody||JSON.stringify({...requestBody,operation:undefined})!==JSON.stringify(payload))requestBody={...payload,operation:crypto.randomUUID()};saveError.value='';dialog.value.showModal()
}
async function confirm(){
 if(saving.value||saved.value||!requestBody)return
 saving.value=true;saveError.value=''
 try{saved.value=await $fetch('/api/inventario/recepciones',{method:'POST',body:requestBody,headers:{'X-FastRestaurant-Request':'1'}});dialog.value.close();emit('registered',saved.value)}
 catch(e){saveError.value=e.data?.message||e.data?.data?.message||'No se pudo confirmar el resultado. Reintenta sin modificar los datos; se reutiliza la misma clave para evitar duplicados.'}
 finally{saving.value=false}
}
function newReceipt(){emit('draft');rows.value=[fresh()];errors.value={};snapshot.value=null;saved.value=null;requestBody=null;saveError.value='';header.documento='';header.observaciones='';refreshCatalog();refreshLocations()}
</script>
<template>
 <component :is="embedded?'div':EstructuraSistema" v-if="session" view="inventario"><main class="inventory-main inventory-entry-main"><header class="inventory-page-heading"><div><h1>Ingresar inventario</h1><p>Completa cada producto y el lote recibido. Agrega una fila por presentación, lote y ubicación.</p></div><NuxtLink v-if="!embedded" class="inventory-secondary-button" to="/inventario">Volver al inventario</NuxtLink></header>

 <p v-if="pending||catalogPending" role="status">Consultando ubicaciones e insumos…</p><p v-if="catalogError" role="alert">{{ catalogError }} <button type="button" class="inventory-secondary-button" @click="refreshCatalog">Reintentar catálogo</button></p><p v-if="error" role="alert">{{ error }}</p>
 <section v-if="saved" class="inventory-storage-panel" role="status"><h2>Recepción registrada</h2><p>{{ saved.codigo }}</p><p>El servidor confirmó el ingreso y sus movimientos.</p><NuxtLink class="inventory-secondary-button" to="/inventario">Ver inventario actualizado</NuxtLink><button type="button" class="inventory-primary-button" @click="newReceipt">Iniciar otra recepción</button></section>
 <p v-if="!canReceive" class="inventory-validation-banner">No tienes permiso para registrar recepciones.</p>
 <form :inert="Boolean(saved)||saving" class="inventory-storage-panel" novalidate @submit.prevent="review"><header class="inventory-storage-heading"><div><h2>Datos de la recepción</h2><p>Responsable: {{ session.usuario.nombre }} · {{ session.sucursal.nombre }} · Moneda: HNL</p></div></header>
 <div class="inventory-pack-grid"><label>Fecha de recepción *<input v-model="header.fecha" type="date" /></label><label>Factura / documento del proveedor<input v-model="header.documento" maxlength="100" /></label><label>Observaciones de la recepción<textarea v-model="header.observaciones" maxlength="1000" rows="5" /></label></div>
 <p class="inventory-preview-note">Selecciona un insumo por nombre o código para reabastecerlo; sus datos se completan y el foco pasa a A ingresar. Los 13 campos principales mantienen la secuencia; Detalles abre lote, controles y observaciones de esa misma fila. Inventario nuevo es una estimación del total final de las filas de esta recepción en la misma ubicación. El servidor confirma el saldo real.</p>
 <p v-if="errors.header" role="alert" class="inventory-validation-banner">{{ errors.header }}</p>
 <div ref="scrollRegion" :style="{'--entry-visible-width':visibleWidth+'px'}" class="inventory-entry-scroll inventory-entry-compact" role="region" aria-label="Captura de inventario con desplazamiento horizontal" tabindex="0"><table class="inventory-entry-grid"><thead><tr><th v-for="c in columns" :key="c" scope="col">{{ c }}</th></tr></thead><tbody><template v-for="(r,index) in rows" :key="r.id"><tr>
 <td data-label="Código" class="entry-sticky-code"><input v-if="r.mode==='new'" v-model="r.codigo" :aria-label="`Código fila ${index+1}`" maxlength="40" placeholder="Código" /><strong v-else>{{ r.codigo||'—' }}</strong></td>
 <td data-label="Nombre / selección" class="entry-sticky-name"><select v-if="r.mode==='existing'" v-model="r.productId" :aria-label="`Seleccionar insumo fila ${index+1}`" @change="chooseExisting(r)"><option value="" disabled>Selecciona un producto…</option><option v-for="p in productOptions" :key="p.id" :value="p.id">{{ p.codigo }} — {{ p.nombre }}</option></select><input v-else v-model="r.nombre" :aria-label="`Nombre fila ${index+1}`" maxlength="120" placeholder="Nombre" /><span v-if="r.productId" class="entry-selected-name" :title="r.nombre">{{ r.nombre }}</span></td>
 <td data-label="Categoría"><span v-if="r.mode==='existing'">{{ r.categoria||'—' }}</span><input v-else v-model="r.categoria" :aria-label="`Categoría fila ${index+1}`" list="entry-categories" maxlength="80" /></td>
 <td data-label="Presentación"><span>{{ r.presentacion||'Sin definir' }}</span><small v-if="r.contenido&&hasPresentation(r)">{{ r.contenido }} {{ r.unidad }}</small><small v-else-if="r.productId">Unidad base: {{ stockUnit(r) }}</small><button v-if="r.mode==='new'" type="button" class="entry-detail-button" @click="r.expanded=true">Definir</button></td>
 <td data-label="Ubicación"><select v-model="r.ubicacion" :aria-label="`Ubicación fila ${index+1}`"><option value="">Selecciona…</option><option v-for="l in locations" :key="l.id" :value="l.id">{{ l.nombre }}</option></select></td>
 <td data-label="Inventario actual"><span class="entry-inline-value"><strong>{{ currentVisible(r) }}</strong><span>{{ unitLabel(r) }}</span></span></td><td data-label="A ingresar" class="entry-incoming"><span class="entry-inline-input"><input :ref="el=>el?quantityInputs.set(r.id,el):quantityInputs.delete(r.id)" v-model="r.cantidad" :aria-label="`Cantidad fila ${index+1}`" inputmode="decimal" maxlength="16" placeholder="0" /><span>{{ unitLabel(r) }}</span></span></td><td data-label="Inventario nuevo" class="entry-projected"><span class="entry-inline-value"><strong>{{ projected(r) }}</strong><span>{{ unitLabel(r) }}</span></span></td>
 <td data-label="Costo unitario (L)"><span class="entry-inline-input"><input v-model="r.costo" :aria-label="`Costo fila ${index+1}`" inputmode="decimal" maxlength="16" /><span>/{{ priceUnit(r) }}</span></span></td><td data-label="Subtotal (L)">{{ inventoryMoney(lineCents(r)) }}</td>
 <td data-label="Proveedor"><input v-model="r.proveedor" :aria-label="`Proveedor fila ${index+1}`" maxlength="120" /></td><td data-label="Vencimiento"><input v-model="r.vencimiento" type="date" :disabled="r.sinVencimiento" :aria-label="`Vencimiento fila ${index+1}`" /><small v-if="r.sinVencimiento">Excepción justificada en Detalles</small></td>
 <td data-label="Detalles"><button type="button" class="entry-detail-button" :aria-expanded="r.expanded" :aria-label="`Detalles fila ${index+1}`" @click="r.expanded=!r.expanded">{{ r.expanded?'Ocultar':(!r.lote||!r.condicion?'Completar':'Detalles') }}</button><button type="button" class="inventory-entry-remove" :aria-label="`Quitar fila ${index+1}`" @click="remove(r.id)">Quitar</button></td>
 </tr><tr v-if="r.expanded" class="entry-expanded-row"><td :colspan="columns.length"><section class="entry-expanded-panel" :aria-label="`Datos adicionales fila ${index+1}`"><h3>Fila {{ index+1 }} · {{ r.codigo||'Nuevo insumo' }} · {{ r.nombre||'Completa el nombre' }}</h3><div class="entry-detail-fields">
 <label>Tipo de producto<select v-model="r.tipo" :disabled="r.mode==='existing'" :aria-label="`Tipo fila ${index+1}`"><option value="materia_prima">Materia prima</option><option value="preparado">Preparado recibido</option><option value="reventa">Reventa</option></select></label>
 <label>Presentación<select v-model="r.presentacion" :disabled="r.mode==='existing'" :aria-label="`Presentación fila ${index+1}`" @change="presentation(r)"><option value="">Selecciona…</option><option v-for="v in ['granel','porcion','unidad','caja','bote','saco','arroba']" :key="v" :value="v">{{ v==='arroba'?'Arroba (25 lb)':v }}</option></select></label>
 <label v-if="hasPresentation(r)">Contenido por presentación<input v-model="r.contenido" :readonly="r.mode==='existing'||r.presentacion==='arroba'" :aria-label="`Contenido fila ${index+1}`" inputmode="decimal" maxlength="16" /></label>
 <label v-if="hasPresentation(r)">Unidad del contenido<select v-model="r.unidad" :disabled="r.mode==='existing'||r.presentacion==='arroba'" :aria-label="`Unidad fila ${index+1}`"><option value="">Selecciona…</option><option v-for="[u,label] in units" :key="u" :value="u">{{ label }}</option></select></label>
 <label v-if="r.mode==='new'">Stock mínimo (unidad del contenido)<input v-model="r.minimo" :aria-label="`Mínimo fila ${index+1}`" inputmode="decimal" maxlength="16" placeholder="Opcional" /></label>
 <label>Lote del proveedor *<input v-model="r.lote" :aria-label="`Lote fila ${index+1}`" maxlength="100" /></label><label>Fecha de fabricación<input v-model="r.fabricacion" type="date" :aria-label="`Fabricación fila ${index+1}`" /></label>
 <label>Perecedero<input v-model="r.perecedero" :disabled="r.mode==='existing'" type="checkbox" :aria-label="`Perecedero fila ${index+1}`" /></label>
 <label><span>Vencimiento no aplica / no declarado</span><input v-model="r.sinVencimiento" type="checkbox" :aria-label="`Excepción vencimiento fila ${index+1}`" /></label><label v-if="r.sinVencimiento">Justificación *<textarea v-model="r.motivoVencimiento" :aria-label="`Motivo sin vencimiento fila ${index+1}`" maxlength="200" rows="3" /></label>
 <label>Temperatura recibida (°C)<input v-model="r.temperatura" :aria-label="`Temperatura fila ${index+1}`" inputmode="decimal" maxlength="8" placeholder="Cuando corresponda" /></label><label>Condición del empaque *<select v-model="r.condicion" :aria-label="`Condición fila ${index+1}`"><option value="">Selecciona…</option><option value="integro">Íntegro</option><option value="danado">Dañado / incidencia</option></select></label>
 <label class="entry-wide-observations">Observaciones / alérgenos<textarea v-model="r.observaciones" :aria-label="`Observaciones fila ${index+1}`" maxlength="500" rows="5" placeholder="Marca, alérgenos declarados, conservación, incidencias…" /></label>
 </div><p v-if="r.mode==='existing'" class="inventory-preview-note">La ficha y el mínimo existentes se conservan. Se recibe un lote nuevo en la unidad base original; no se convierte el stock histórico.</p></section></td></tr>
 <tr v-if="errors[r.id]"><td :colspan="columns.length" role="alert" class="inventory-entry-error">Fila {{ index+1 }}: {{ errors[r.id] }}</td></tr></template></tbody></table></div>

 <datalist id="entry-categories"><option v-for="c in ['Carnes','Pescados','Mariscos','Granos','Condimentos','Panificación','Bebidas','Verduras','Frutas','Lácteos']" :key="c" :value="c" /></datalist>
 <div class="inventory-entry-bottom"><div class="inventory-entry-button-stack"><button type="button" class="inventory-primary-button entry-add-only" :disabled="rows.length>=30" aria-label="Ingresar nuevo producto" title="Ingresar nuevo producto" @click="add('existing')"><IconoAplicacion name="plus" /></button><button type="button" class="inventory-secondary-button" :disabled="rows.length>=30" @click="add('new')">Registrar nuevo insumo</button></div><strong class="inventory-entry-total" aria-live="polite">Total estimado: {{ total }}</strong></div>
 <footer class="management-form-footer inventory-entry-review-footer"><button type="submit" class="inventory-primary-button" :disabled="pending||catalogPending||Boolean(error)||Boolean(catalogError)||!canReceive">Revisar ingreso</button></footer>
 </form>
 <dialog ref="dialog" class="inventory-confirm-dialog" aria-labelledby="entry-review-title"><header class="inventory-dialog-heading"><h2 id="entry-review-title">Revisar y confirmar recepción</h2><button type="button" class="dialog-close" :disabled="saving" aria-label="Cerrar revisión" @click="dialog.close()">×</button></header><template v-if="snapshot"><p>{{ snapshot.header.fecha }} · {{ snapshot.rows.length }} filas · {{ snapshot.total }}</p><article v-for="r in snapshot.rows" :key="r.id" class="inventory-entry-review"><h3>{{ r.codigo }} · {{ r.nombre }}</h3><p>{{ r.cantidad }} {{ r.presentacion }} × {{ r.contenido }} {{ r.unidad }} = {{ r.total }} {{ r.unidad }} · {{ r.ubicacionNombre }}</p><p>Proveedor: {{ r.proveedor }} · Lote: {{ r.lote }} · Vencimiento: {{ r.sinVencimiento?r.motivoVencimiento:r.vencimiento }}</p><p>Costo: L {{ r.costo }} por {{ priceUnit(r) }} · {{ inventoryMoney(lineCents(r)) }}</p></article><p class="inventory-preview-note">Confirmar registrará la recepción real en test. Las presentaciones recibidas no simulan producción interna. La captura de temperatura no sustituye la inspección ni confirma inocuidad automáticamente.</p></template><p v-if="saveError" role="alert" class="inventory-validation-banner">{{ saveError }}</p><button type="button" class="inventory-secondary-button" :disabled="saving" @click="dialog.close()">Volver a editar</button><button type="button" class="inventory-primary-button" :disabled="saving||!canReceive" @click="confirm">{{ saving?'Registrando…':'Confirmar y registrar inventario' }}</button></dialog>
 </main></component>
</template>
