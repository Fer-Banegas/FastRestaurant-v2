<script setup>
/* Este archivo reúne el funcionamiento de captura recepcion movil. */
import { vInventoryNumber } from '~/utils/inventoryNumericInput'
/* Recibe los datos que el componente padre le pasa a esta pieza. */
const props=defineProps({visible:Boolean,locationSuffix:{type:String,default:''},resumedRowId:Number,rows:{type:Array,required:true},helpers:{type:Object,required:true},errors:{type:Object,required:true},supplierOptions:{type:Array,default:()=>[]},sharedSupplier:{type:Object,required:true},minExpiry:{type:String,required:true},busy:Boolean})
const emit=defineEmits(['editando'])
const activeId=ref(null),search=ref(''),removal=ref(null),pendingRemoval=ref(null)
const selector=ref(null), alertaDuplicado=ref(null), duplicado=ref(null), editor=ref(null)
/* Prepara los datos de unidad, texto que usa esta operación. */
function unitText(unit,amount,singular=false){
 const one=singular||Number(String(amount).replaceAll(',',''))===1
 const names={lb:['libra','libras'],kg:['kilogramo','kilogramos'],g:['gramo','gramos'],oz:['onza','onzas'],l:['litro','litros'],ml:['mililitro','mililitros'],mg:['miligramo','miligramos'],porciones:['porción','porciones'],unidades:['unidad','unidades'],'unid.':['unidad','unidades'],cajas:['caja','cajas'],cartones:['cartón','cartones'],sacos:['saco','sacos'],botes:['bote','botes'],arrobas:['arroba','arrobas']}
 return names[String(unit).toLowerCase()]?.[one?0:1]||unit
}
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const selectorProveedor=ref(null), busquedaProveedor=ref('')
const textoProveedor=computed(()=>busquedaProveedor.value.trim())
const proveedoresFiltrados=computed(()=>props.supplierOptions.filter(proveedor=>
  `${proveedor.nombre} ${proveedor.codigo||''}`.toLocaleLowerCase().includes(textoProveedor.value.toLocaleLowerCase())
))
function cerrarSelectorProveedor(){
  if(selectorProveedor.value)selectorProveedor.value.open=false
  busquedaProveedor.value=''
}
function elegirProveedor(nombre){
  active.value.proveedor=nombre
  cerrarSelectorProveedor()
}
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(activeId,cerrarSelectorProveedor)
const active=computed(()=>props.rows.find(r=>r.id===activeId.value))
const cards=computed(()=>props.rows.filter(r=>!props.helpers.blankRow(r)))
const mostrarAgregar=computed(()=>!active.value&&cards.value.every(props.helpers.filaValida))
/* Calcula este valor a partir de otros datos y lo mantiene actualizado. */
const puedeAgregar=computed(()=>mostrarAgregar.value&&!props.busy&&(props.rows.length<30||props.rows.some(props.helpers.blankRow)))

/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(()=>Boolean(props.visible&&active.value),editando=>emit('editando',editando),{immediate:true})
/* Limpia los recursos de la pantalla antes de salir de ella. */
onBeforeUnmount(()=>emit('editando',false))

const matches=computed(()=>active.value?props.helpers.productsForRow(active.value).filter(p=>(p.nombre+' '+p.codigo).toLocaleLowerCase().includes(search.value.toLocaleLowerCase().trim())).slice(0,30):[])
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(()=>props.errors,errors=>{const row=props.rows.find(r=>errors[r.id]);if(row)activeId.value=row.id})
async function add(){
  if(!puedeAgregar.value)return
  props.helpers.add()
  await nextTick()
  const row=props.rows.find(props.helpers.blankRow)
  if(!row)return
  edit(row)
  await nextTick()
  if(!props.visible||!selector.value)return
  selector.value.querySelector('summary')?.focus({preventScroll:true})
  const reduceMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches
  editor.value?.scrollIntoView({block:'start',inline:'nearest',behavior:reduceMotion?'instant':'smooth'})
}
function edit(row){activeId.value=row.id;search.value=row.productId?'':row.lookup}
async function editarDesdeListado(row) {
  edit(row)
  await nextTick()
  editor.value?.scrollIntoView({ block: 'start' })
}
function cerrarSelector(){
  if(selector.value)selector.value.open=false
  search.value=''
}
function alCambiarSelector(event){
  if(!event.target.open)search.value=''
}
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(activeId,cerrarSelector)
function avisarDuplicado(productId){
  if(!productId)return false
  const repetido=props.rows.find(row=>row.id!==activeId.value&&row.productId===productId)
  if(!repetido)return false
  duplicado.value=repetido
  cerrarSelector()
  alertaDuplicado.value.showModal()
  return true
}
async function editarDuplicado(){
  const row=duplicado.value
  alertaDuplicado.value.close()
  edit(row)
  await nextTick()
  editor.value?.scrollIntoView({block:'start'})
}
function choose(product){
  if(avisarDuplicado(product.id))return
  const row=active.value
  row.productId=product.id
  row.lookup=product.nombre
  cerrarSelector()
  props.helpers.chooseExisting(row)
}
/* Prepara los datos de producto que usa esta operación. */
function newProduct(){
  const row=active.value
  cerrarSelector()
  if(row)return props.helpers.newFromSearch(row)
}
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(()=>props.resumedRowId,id=>{if(id)activeId.value=id},{immediate:true})
async function prepare(){
  if(avisarDuplicado(active.value.productId))return
  if(await props.helpers.prepare(active.value)){activeId.value=null;search.value=''}
}
function askRemove(row){pendingRemoval.value=row;removal.value.showModal()}
function remove(){props.helpers.remove(pendingRemoval.value);if(activeId.value===pendingRemoval.value.id)activeId.value=null;pendingRemoval.value=null;removal.value.close()}
</script>
<template>
<!-- Agrupa la parte de la pantalla llamada «Productos de la recepción». -->
<section v-show="visible" class="receipt-mobile-capture" aria-label="Productos de la recepción">
  <div class="receipt-mobile-list-panel">
    <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
    <header class="receipt-mobile-heading">
      <h3>Productos a Ingresar{{ locationSuffix }}</h3>
      <p>Agrega y revisa cada producto. Las existencias se registran solo al confirmar la recepción.</p>
    </header>
    <p v-if="!cards.length&&!active" class="inventory-preview-note">Todavía no agregaste productos a esta carga.</p>
    <div v-if="cards.some(row => row.id !== activeId)">
      <div class="receipt-mobile-columns">
        <span>#</span>
        <span>Producto</span>
        <span>Cantidad</span>
        <span>Costo Unitario</span>
        <span>Acciones</span>
      </div>
      <ol class="receipt-mobile-list" role="list">
        <li v-for="(row, index) in cards" v-show="row.id!==activeId" :key="row.id">
          <div class="receipt-mobile-row">
            <span>{{ index + 1 }}</span>
            <strong>{{ row.nombre || 'Producto pendiente' }}</strong>
            <span>{{ row.cantidad || '—' }} {{ helpers.incomingUnit(row) }}</span>
            <span>L {{ row.costo || '—' }} / {{ helpers.priceUnit(row) }}</span>
            <div class="receipt-mobile-row-actions">
              <button type="button" class="inventory-secondary-button" :aria-label="'Editar ' + (row.nombre || 'producto')" @click="editarDesdeListado(row)">
                <IconoAplicacion name="edit" />
              </button>
              <button type="button" class="inventory-secondary-button" :aria-label="'Quitar ' + (row.nombre || 'producto')" @click="askRemove(row)">
                <IconoAplicacion name="trash" />
              </button>
            </div>
          </div>
          <div v-if="!helpers.filaValida(row)" class="receipt-mobile-pending">
            <strong>Datos pendientes de completar</strong>
            <p>Pulsa el lápiz para completar los datos.</p>
          </div>
          <p v-if="helpers.duplicateMessage(row) || errors[row.id]" role="alert" class="inventory-validation-banner">{{ helpers.duplicateMessage(row) || errors[row.id] }}</p>
        </li>
      </ol>
    </div>
    <!-- Botón «+ Agregar producto». Permite usar esta acción con el ratón o el teclado. -->
    <button v-if="mostrarAgregar" type="button" class="inventory-blue-button receipt-mobile-add" :disabled="!puedeAgregar" @click="add">+ Agregar producto</button>
  </div>
  <!-- Agrupa la parte de la pantalla llamada «Editar producto de la recepción». -->
  <section v-if="active" ref="editor" class="receipt-mobile-editor" aria-label="Editar producto de la recepción">
    <div class="receipt-select-dismiss" aria-hidden="true" @click="cerrarSelector();cerrarSelectorProveedor()" />
    <h4>{{ active.nombre||'Agregar producto' }}</h4>
      <div class="receipt-product-field">
        <span id="receipt-product-label">Nombre del producto *</span>
        <details ref="selector" class="receipt-product-select" @toggle="alCambiarSelector"
          @keydown.escape.stop.prevent="cerrarSelector();selector?.querySelector('summary')?.focus()">
          <summary aria-labelledby="receipt-product-label receipt-product-value">
            <span id="receipt-product-value">{{ active.productId ? active.nombre : 'Seleccionar insumo' }}</span>
            <IconoAplicacion name="chevron" />
          </summary>
          <div class="receipt-product-options">
            <!-- Campo «Buscar insumo». Recibe el dato que se usa en esta sección. -->
            <input v-model="search" type="search" aria-label="Buscar insumo"
              placeholder="Buscar por nombre o código" autocomplete="off" @keydown.enter.prevent />
            <ul class="receipt-mobile-results" aria-label="Opciones de insumos">
              <li>
                <!-- Botón de esta sección. Prepara los datos de producto que usa esta operación. -->
                <button type="button" @click="newProduct"><strong>+ Registrar nuevo insumo</strong></button>
              </li>
              <li v-for="product in matches" :key="product.id">
                <button type="button" @click="choose(product)">
                  <strong>{{ product.nombre }}</strong>
                </button>
              </li>
            </ul>
            <p v-if="!matches.length">No hay insumos compatibles con esta búsqueda y ubicación.</p>
          </div>
        </details>
      </div>
    <fieldset class="receipt-product-fields" :disabled="!active.productId">
      <div v-if="active.productId" class="receipt-quantity-field">
        <span>Inventario actual</span>
        <output class="receipt-quantity-box receipt-current-stock" aria-label="Inventario actual, solo consulta">{{ helpers.currentVisible(active) }} {{ unitText(helpers.quantityUnit(active),helpers.currentVisible(active)) }}</output>
      </div>
      <label><span class="receipt-quantity-label">Cantidad a ingresar *</span>
        <span class="receipt-mobile-input-unit receipt-incoming-quantity">
          <input v-inventory-number data-max-integer-digits="5" v-model="active.cantidad" :inputmode="helpers.wholeReceiptQuantity(active)?'numeric':'decimal'" maxlength="16" placeholder="0" />
          <span>{{ unitText(helpers.incomingUnit(active),active.cantidad) }}</span>
        </span>
      </label>
      <label>Costo unitario (L) *<span class="receipt-mobile-input-unit"><input v-inventory-number data-max-integer-digits="5" v-model="active.costo" inputmode="decimal" maxlength="16" placeholder="0.00" /><span>/ {{ unitText(helpers.priceUnit(active),1,true) }}</span></span></label>
      <div v-if="!sharedSupplier.enabled||!sharedSupplier.name" class="receipt-product-field">
        <span id="receipt-supplier-label">Proveedor *</span>
        <details ref="selectorProveedor" class="receipt-product-select"
          @toggle="event=>{if(!event.target.open)busquedaProveedor=''}"
          @keydown.escape.stop.prevent="cerrarSelectorProveedor();selectorProveedor?.querySelector('summary')?.focus()">
          <summary aria-labelledby="receipt-supplier-label receipt-supplier-value">
            <span id="receipt-supplier-value">{{ active.proveedor || 'Seleccionar proveedor' }}</span>
            <IconoAplicacion name="chevron" />
          </summary>
          <div class="receipt-product-options">
            <!-- Campo «Buscar proveedor». Recibe el dato que se usa en esta sección. -->
            <input v-model="busquedaProveedor" type="search" aria-label="Buscar proveedor"
              placeholder="Buscar por nombre o código" maxlength="120" autocomplete="off" @keydown.enter.prevent />
            <ul class="receipt-mobile-results" aria-label="Resultados de proveedores">
              <li v-for="proveedor in proveedoresFiltrados" :key="proveedor.id||proveedor.codigo||proveedor.nombre">
                <button type="button" @click="elegirProveedor(proveedor.nombre)">
                  <strong>{{ proveedor.nombre }}</strong>
                  <small>{{ proveedor.codigo }}</small>
                </button>
              </li>
              <li v-if="textoProveedor && !proveedoresFiltrados.some(p=>p.nombre.toLocaleLowerCase()===textoProveedor.toLocaleLowerCase())">
                <!-- Botón «Usar «». Permite usar esta acción con el ratón o el teclado. -->
                <button type="button" @click="elegirProveedor(textoProveedor)">Usar «{{ textoProveedor }}»</button>
              </li>
            </ul>
            <p v-if="!proveedoresFiltrados.length&&!textoProveedor">Escribe el nombre del proveedor para continuar.</p>
          </div>
        </details>
      </div>
      <p v-else>Proveedor: <strong>{{ sharedSupplier.name }}</strong></p>
      <!-- Usa el componente CalendarioVencimiento para el funcionamiento de captura recepcion movil. -->
      <CalendarioVencimiento class="receipt-editor-date" v-model="active.vencimiento" :min="minExpiry" :required="active.perecedero" />
      <small v-if="(active.productId)&&!active.perecedero&&!active.vencimiento">Producto no perecedero: se conservará la justificación de vencimiento no declarado.</small>
      <label>Estado del producto *<select v-model="active.condicion"><option value="">Selecciona…</option><option value="integro">Íntegro</option><option value="danado">Dañado</option><option value="inservible">Inservible</option></select></label>
        <small v-if="(active.productId)&&active.condicion!=='integro'">Solo se permite registrar productos íntegros.</small>
      <label>Observaciones<textarea v-model="active.observaciones" maxlength="100" rows="3" /></label>
      <div v-if="active.productId" class="receipt-mobile-stock"><span>Inventario proyectado</span><output class="receipt-stacked-value"><strong>{{ helpers.projected(active) }}</strong><small>{{ helpers.quantityUnit(active) }}</small></output><strong>Subtotal: {{ helpers.money(helpers.lineCents(active)) }}</strong></div>
    </fieldset>
    <p v-if="helpers.duplicateMessage(active) || errors[active.id]" role="alert" class="inventory-validation-banner">{{ helpers.duplicateMessage(active) || errors[active.id] }}</p>
    <!-- Botón «Agregar a la carga». Permite usar esta acción con el ratón o el teclado. -->
    <button type="button" class="inventory-blue-button" :disabled="busy||(!active.productId)" @click="prepare">Agregar a la carga</button>
    <!-- Botón «Cerrar ficha». Prepara los datos de activo que usa esta operación. -->
    <button type="button" class="inventory-secondary-button" @click="activeId=null">Cerrar ficha</button>
    <small>Agregar a la carga solo prepara el borrador; no registra existencias.</small>
  </section>
  <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
  <dialog ref="alertaDuplicado" class="inventory-small-dialog receipt-product-dialog" aria-labelledby="receipt-duplicate-title" aria-describedby="receipt-duplicate-description">
    <h2 id="receipt-duplicate-title">Insumo ya agregado</h2>
    <p id="receipt-duplicate-description"><strong>{{ duplicado?.nombre }}</strong> ya está en esta carga. Edita la ficha existente para actualizar la cantidad y sus datos.</p>
    <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
    <footer class="receipt-mobile-actions">
      <!-- Botón «Cerrar». Permite usar esta acción con el ratón o el teclado. -->
      <button type="button" class="inventory-secondary-button" autofocus @click="alertaDuplicado.close()">Cerrar</button>
      <!-- Botón «Editar insumo». Permite usar esta acción con el ratón o el teclado. -->
      <button type="button" class="inventory-primary-button" @click="editarDuplicado">Editar insumo</button>
    </footer>
  </dialog>
  <!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
  <dialog ref="removal" class="inventory-small-dialog receipt-product-dialog" aria-labelledby="receipt-mobile-remove-title" aria-describedby="receipt-mobile-remove-description">
    <h2 id="receipt-mobile-remove-title">¿Quitar producto?</h2>
    <p id="receipt-mobile-remove-description">Se quitará {{ pendingRemoval?.nombre || 'el producto' }} del borrador. No se modificará inventario registrado.</p>
    <!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
    <footer class="receipt-mobile-actions">
      <!-- Botón «Cancelar». Permite usar esta acción con el ratón o el teclado. -->
      <button type="button" class="inventory-secondary-button" autofocus @click="removal.close()">Cancelar</button>
      <!-- Botón «Quitar». Permite usar esta acción con el ratón o el teclado. -->
      <button type="button" class="inventory-primary-button" @click="remove">Quitar</button>
    </footer>
  </dialog>
</section>
</template>
<style scoped>
/* Ajusta la posición y la distribución, el tamaño y el espacio de «recepción · móvil». */
.receipt-mobile-capture {
  display: grid;
  gap: 16px;
  min-width: 0;
  margin-block: 20px;
}.receipt-mobile-list-panel,.receipt-mobile-editor {
  display: grid;
  gap: 14px;
  min-width: 0;
  padding: 18px;
  border: 1px solid var(--border-color,#465064);
  border-radius: 18px;
  background: var(--surface-color,transparent);
}
h3,h4,p {
  margin: 0;
}h4 {
  font-size: 18px;
  overflow-wrap: anywhere;
}/* Ajusta el tamaño y el espacio de «recepción · móvil». */ .receipt-mobile-heading p,small {
  font-size: 13px;
  line-height: 1.6;
  opacity: .85;
}.receipt-mobile-editor label {
  display: grid;
  gap: 8px;
  min-width: 0;
  font-weight: 600;
}.receipt-mobile-editor input,.receipt-mobile-editor select,.receipt-mobile-editor textarea {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  min-height: 48px;
  padding: 12px;
  border: 1px solid #667085;
  border-radius: 12px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 16px;
}.receipt-mobile-editor select option {
  background: var(--surface-color,Canvas);
  color: inherit;
}.receipt-mobile-editor button {
  min-height: 48px;
  width: 100%;
  white-space: normal;
  overflow-wrap: anywhere;
}.receipt-mobile-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}.receipt-mobile-stock,.receipt-mobile-extra {
  display: grid;
  gap: 10px;
}.receipt-mobile-editor .receipt-mobile-check {
  display: flex;
  align-items: center;
}/* Ajusta el tamaño y el espacio de «recepción · móvil». */ .receipt-mobile-check input {
  width: 22px;
  min-height: 22px;
  flex-shrink: 0;
}.receipt-mobile-editor summary {
  padding: 12px 0;
  cursor: pointer;
}.receipt-mobile-editor small {
  overflow-wrap: anywhere;
}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «recepción · producto · campo». */
.receipt-product-field,.receipt-product-fields {
  display: grid;
  gap: 12px;
  min-width: 0;
}
.receipt-mobile-pending{
  display:grid;
  gap:4px;
  min-width:0;
  padding:10px 12px;
  border-inline-start:3px solid #b77912;
  border-radius:8px;
  background:#fff4d6;
  color:#694609;
  font-size:13px;
  line-height:1.45;
  overflow-wrap:anywhere;
}
html[data-theme="dark"] .receipt-mobile-pending{
  border-inline-start-color:#eab548;
  background:#362c1d;
  color:#ffe1a0;
}
/* Ajusta el tamaño y el espacio de «recepción · producto · campo». */
.receipt-product-field>span {
  font-weight: 600;
}
.receipt-product-fields {
  border: 0;
  padding: 0;
  margin: 0;
}
.receipt-product-fields:disabled {
  opacity: .72;
}
.receipt-product-select{
  position:relative;
  border:1px solid var(--entry-lines,#667085);
  border-radius:12px;
  background:var(--entry-control,transparent);
}
.receipt-product-select>summary{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:10px;
  min-height:48px;
  box-sizing:border-box;
  padding:10px 12px;
  list-style:none;
  overflow-wrap:anywhere;
}
.receipt-product-select>summary::-webkit-details-marker {
  display: none;
}
.receipt-product-select>summary svg {
  width: 16px;
  height: 16px;
  flex: none;
}
.receipt-product-select[open]>summary svg {
  transform: rotate(180deg);
}
/* Ajusta la posición y la distribución de «recepción». */
.receipt-select-dismiss {
  display: none;
  position: absolute;
  inset: 0;
  z-index: 1;
}
.receipt-mobile-editor:has(.receipt-product-select[open]) > .receipt-select-dismiss {
  display: block;
}
.receipt-product-select[open] {
  z-index: 2;
}
.receipt-product-options {
  display: grid;
  gap: 8px;
  padding: 10px;
  position: absolute;
  inset-block-start: calc(100% + 4px);
  inset-inline: 0;
  border: 1px solid var(--entry-lines, #667085);
  border-radius: 12px;
  background: var(--entry-control, Canvas);
  box-shadow: 0 8px 20px #0003;
}
/* Ajusta el tamaño y el espacio de «recepción · móvil». */
.receipt-mobile-results {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: min(220px,32dvh);
  overflow: auto;
}
.receipt-mobile-results li+li {
  border-top: 1px solid var(--entry-lines,#667085);
}
.receipt-mobile-results button{
  display:grid;
  gap:3px;
  text-align:start;
  padding:8px;
  border:0;
  border-radius:8px;
  background:transparent;
  color:inherit;
  font:inherit;
}
.receipt-mobile-results button:is(:hover,:focus-visible) {
  background: var(--entry-cell-alt,#7c8dad26);
}
.receipt-mobile-results small {
  font-size: 12px;
  line-height: 1.3;
}

/* Ajusta la posición y la distribución, el tamaño y el espacio de «recepción · cantidad · campo». */
.receipt-quantity-field {
  display: grid;
  gap: 8px;
  min-width: 0;
  font-weight: 600;
}
.receipt-quantity-box{
  display:flex;
  align-items:center;
  gap:8px;
  min-width:0;
  min-height:48px;
  padding:0 12px;
  box-sizing:border-box;
  border:1px solid #667085;
  border-radius:12px;
  background:var(--entry-control,transparent);
  font-size:16px;
  font-weight:600;
}
.receipt-mobile-editor .receipt-quantity-box input{
  min-height:46px;
  border:0;
  padding:8px 0;
  font-weight:inherit;
}
.receipt-mobile-editor .receipt-quantity-box input:focus-visible {
  outline: none;
}
/* Ajusta los colores y bordes de «recepción · cantidad». */
.receipt-quantity-box:focus-within {
  border-color: #ed142c;
  box-shadow: 0 0 0 2px #ed142c;
}
.receipt-quantity-box.receipt-stacked-value,
.receipt-mobile-input-unit,
.receipt-mobile-stock .receipt-stacked-value {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 3px;
}
.receipt-quantity-box.receipt-stacked-value {
  padding-bottom: 8px;
}
.receipt-quantity-box.receipt-stacked-value:not(:has(input)) {
  padding-top: 8px;
}
/* Ajusta el tamaño y el espacio de «recepción · móvil». */
.receipt-mobile-editor .receipt-quantity-box input,
.receipt-mobile-editor .receipt-mobile-input-unit input {
  width: 100%;
  min-width: 0;
}
.receipt-stacked-value > span, .receipt-mobile-input-unit > span {
  font-size: 13px;
  overflow-wrap: anywhere;
}
.receipt-mobile-editor {
  position: relative;
  scroll-margin-top: 16px;
}

.receipt-mobile-list-panel {
  padding: 14px;
}
.receipt-mobile-list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.receipt-mobile-list li {
  border-top: 1px solid var(--border-color, #465064);
}
.receipt-mobile-row,
.receipt-mobile-columns {
  display: grid;
  grid-template-columns: 1rem minmax(0, 2fr) minmax(3.1rem, 1fr) minmax(4.8rem, 1.4fr) 74px;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  overflow-wrap: anywhere;
}
.receipt-mobile-columns {
  padding-block: 0 6px;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.2;
  white-space: nowrap;
}
/* Ajusta el aspecto de «recepción · móvil · columnas». */
.receipt-mobile-columns > :last-child {
  text-align: center;
}
.receipt-mobile-row {
  min-height: 44px;
  padding-block: 6px;
}
.receipt-mobile-row-actions {
  display: flex;
  gap: 10px;
}
.receipt-mobile-row-actions .inventory-secondary-button {
  width: 32px;
  min-height: 32px;
  height: 32px;
  padding: 0;
}
.receipt-mobile-row-actions svg {
  width: 16px;
  height: 16px;
}
.receipt-mobile-capture .receipt-mobile-add {
  box-sizing: border-box;
  justify-self: center;
  width: min(100%, clamp(150px, 68%, 240px));
  min-height: 48px;
}
/* Ajusta el tamaño y el espacio de «recepción · producto · ventana». */
.receipt-product-dialog {
  box-sizing: border-box;
  width: min(340px, calc(100% - 32px));
  margin: auto;
  padding: 16px 18px;
  text-align: center;
}
.receipt-product-dialog h2 {
  margin: 0 0 8px;
  font-size: 18px;
  line-height: 1.25;
}
.receipt-product-dialog p {
  margin: 0;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.receipt-product-dialog .receipt-mobile-actions {
  justify-content: center;
  gap: 12px;
  margin-top: 14px;
}
.receipt-product-dialog button {
  min-height: 44px;
  padding: 6px 14px;
}
</style>

<style scoped>
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media screen and (min-width:600px) and (min-height:600px) and (pointer:coarse) {
 /* Ajusta el tamaño y el espacio de «recepción · móvil». */
 .receipt-mobile-capture {
    font-size: 16px;
  }
 .receipt-mobile-heading h3 {
    font-size: 19px;
  }
 .receipt-mobile-heading p,
 .receipt-mobile-capture small {
    font-size: 14px;
  }
 .receipt-mobile-capture button {
    font-size: 15px;
  }
 .receipt-mobile-editor :is(input,select,textarea) {
    font-size: 17px;
  }
}
</style>

<style scoped>
/* Ajusta el tamaño y el espacio de «recepción · cantidad · etiqueta». */
.receipt-quantity-label {
  width: max-content;
  max-width: 100%;
}
.receipt-mobile-editor .receipt-product-select,
.receipt-mobile-editor .receipt-quantity-box,
.receipt-mobile-editor label > :is(input,select,textarea),
.receipt-mobile-editor .receipt-editor-date :deep(.calendario-entrada) {
 width:100%;
 box-sizing:border-box;
}
.receipt-mobile-editor .receipt-mobile-input-unit {
 display:flex;
 flex-direction:row;
 align-items:center;
 gap:10px;
 min-width:0;
}
.receipt-mobile-editor .receipt-mobile-input-unit input {
 width:0;
 max-width:none;
 flex:1 1 0;
}
.receipt-mobile-editor .receipt-mobile-input-unit > span {
 flex:0 1 auto;
 max-width:35%;
 min-width:0;
 font-size:14px;
 font-weight:400;
 overflow-wrap:anywhere;
}
.receipt-mobile-editor .receipt-current-stock {
 display:flex;
 align-items:center;
 padding:10px 12px;
 background:color-mix(in srgb,var(--entry-control,Canvas) 78%,#87909f);
 border-color:color-mix(in srgb,var(--entry-lines,#667085) 65%,transparent);
 color:var(--entry-muted,#8792a5);
 font-weight:400;
 cursor:default;
}
</style>
