<script setup>
const props=defineProps({rows:{type:Array,required:true},helpers:{type:Object,required:true},errors:{type:Object,required:true},supplierOptions:{type:Array,default:()=>[]},sharedSupplier:{type:Object,required:true},categories:{type:Array,required:true},units:{type:Array,required:true},minExpiry:{type:String,required:true},busy:Boolean})
const activeId=ref(null),search=ref(''),quantity=ref(null),removal=ref(null),pendingRemoval=ref(null)
const selector=ref(null),buscador=ref(null)
const active=computed(()=>props.rows.find(r=>r.id===activeId.value))
const cards=computed(()=>props.rows.filter(r=>!props.helpers.blankRow(r)))
const matches=computed(()=>active.value?props.helpers.productsForRow(active.value).filter(p=>(p.nombre+' '+p.codigo).toLocaleLowerCase().includes(search.value.toLocaleLowerCase().trim())).slice(0,30):[])
watch(()=>props.errors,errors=>{const row=props.rows.find(r=>errors[r.id]);if(row)activeId.value=row.id})
async function add(){props.helpers.add('existing');await nextTick();const row=props.rows.find(r=>props.helpers.blankRow(r));if(row){activeId.value=row.id;search.value=''}}
function edit(row){activeId.value=row.id;search.value=''}
function cerrarSelector(){
  if(selector.value)selector.value.open=false
  search.value=''
}
function alAbrirSelector(event){
  if(event.target.open)buscador.value?.focus({preventScroll:true})
  else search.value=''
}
watch(activeId,cerrarSelector)
async function choose(product){
  const row=active.value
  row.productId=product.id
  row.lookup=product.nombre
  cerrarSelector()
  await props.helpers.chooseExisting(row)
  await nextTick()
  quantity.value?.focus()
}
async function newProduct(){const row=active.value;if(row.productId||row.nombre){props.helpers.add('new');await nextTick();const next=props.rows.find(r=>r.mode==='new'&&r.expanded&&!r.newRegistered);if(next)activeId.value=next.id}else props.helpers.newFromSearch(row);search.value=''}
async function prepare(){if(await props.helpers.prepare(active.value)){activeId.value=null;search.value=''}}
function askRemove(row){pendingRemoval.value=row;removal.value.showModal()}
function remove(){props.helpers.remove(pendingRemoval.value);if(activeId.value===pendingRemoval.value.id)activeId.value=null;pendingRemoval.value=null;removal.value.close()}
</script>
<template>
<section class="receipt-mobile-capture" aria-label="Productos de la recepción">
  <header class="receipt-mobile-heading"><div><h3>Productos de la carga</h3><p>Agrega y revisa cada producto. Las existencias se registran solo al confirmar la recepción.</p></div><button type="button" class="inventory-primary-button" :disabled="busy||rows.length>=30&&!rows.some(helpers.blankRow)" @click="add">+ Agregar producto</button></header>
  <p v-if="!cards.length&&!active" class="inventory-preview-note">Todavía no agregaste productos a esta carga.</p>
  <article v-for="row in cards.filter(r=>r.id!==activeId)" :key="row.id" class="receipt-mobile-card">
    <h4>{{ row.nombre||'Producto pendiente' }}</h4><small>{{ row.codigo }} · {{ helpers.prepared(row)?'Agregado al borrador':'Pendiente de completar' }}</small>
    <p>{{ row.cantidad||'—' }} {{ helpers.incomingUnit(row) }} · L {{ row.costo||'—' }} / {{ helpers.priceUnit(row) }}</p>
    <strong>Subtotal: {{ helpers.money(helpers.lineCents(row)) }}</strong>
    <p v-if="errors[row.id]" role="alert" class="inventory-validation-banner">{{ errors[row.id] }}</p>
    <footer><button type="button" class="inventory-secondary-button" @click="edit(row)">Editar</button><button type="button" class="inventory-secondary-button" @click="askRemove(row)">Quitar</button></footer>
  </article>
  <section v-if="active" class="receipt-mobile-editor" aria-label="Editar producto de la recepción">
    <h4>{{ active.nombre||'Agregar producto' }}</h4>
    <template v-if="active.mode==='existing'">
      <div class="receipt-product-field">
        <span id="receipt-product-label">Nombre del producto *</span>
        <details ref="selector" class="receipt-product-select" @toggle="alAbrirSelector"
          @keydown.escape.stop.prevent="cerrarSelector();selector?.querySelector('summary')?.focus()">
          <summary aria-labelledby="receipt-product-label receipt-product-value">
            <span id="receipt-product-value">{{ active.productId ? active.nombre : 'Seleccionar insumo' }}</span>
            <IconoAplicacion name="chevron" />
          </summary>
          <div class="receipt-product-options">
            <input ref="buscador" v-model="search" type="search" aria-label="Buscar insumo"
              placeholder="Buscar por nombre o código" autocomplete="off" @keydown.enter.prevent />
            <ul class="receipt-mobile-results" aria-label="Resultados de insumos">
              <li v-for="product in matches" :key="product.id">
                <button type="button" @click="choose(product)">
                  <strong>{{ product.nombre }}</strong>
                  <small>{{ product.codigo }} · {{ product.unidad_base }}</small>
                </button>
              </li>
            </ul>
            <p v-if="!matches.length">No hay insumos compatibles con esta búsqueda y ubicación.</p>
          </div>
        </details>
      </div>
      <button type="button" class="inventory-secondary-button" @click="newProduct">+ Registrar nuevo insumo</button>
    </template>
    <template v-else>
      <label>Nombre del producto *<input v-model="active.nombre" maxlength="120" /></label>
      <label>Categoría *<select v-model="active.categoria"><option value="">Selecciona…</option><option v-for="category in categories" :key="category">{{ category }}</option></select></label>
      <label>Unidad o presentación *<select :value="helpers.measureChoice(active)" @change="helpers.setMeasure(active,$event.target.value)"><option value="">Selecciona…</option><option v-for="[value,label] in helpers.measureOptions(active)" :key="value" :value="value">{{ label }}</option><option v-for="value in ['porcion','caja','bote','saco','arroba']" :key="value" :value="value">{{ value==='porcion'?'Porciones':value==='arroba'?'Arroba (25 lb)':value }}</option></select></label>
      <template v-if="!['granel','unidad',''].includes(active.presentacion)">
        <label>Contenido por {{ active.presentacion }} *<input v-model="active.contenido" inputmode="decimal" maxlength="16" :readonly="active.presentacion==='arroba'" /></label>
        <label>Unidad del contenido *<select v-model="active.unidad" :disabled="active.presentacion==='arroba'"><option value="">Selecciona…</option><option v-for="[value,label] in units" :key="value" :value="value">{{ label }}</option></select></label>
      </template>
      <label class="receipt-mobile-check"><input v-model="active.perecedero" type="checkbox" />Producto perecedero</label>
      <label v-if="active.perecedero">Indicaciones de conservación<textarea v-model="active.conservacion" maxlength="300" rows="2" /></label>
      <small>La ficha se incluirá en la recepción al confirmar; todavía no está registrada.</small>
    </template>
    <fieldset class="receipt-product-fields" :disabled="!active.productId && active.mode==='existing'">
      <div v-if="active.productId||active.mode==='new'" class="receipt-mobile-stock"><span>Inventario actual: <strong>{{ helpers.currentVisible(active) }} {{ helpers.quantityUnit(active) }}</strong></span><span>Stock mínimo: {{ helpers.minimumLabel(active) }}</span><small>El mínimo se administra desde Insumos.</small></div>
      <label>Cantidad a ingresar *<span class="receipt-mobile-input-unit"><input ref="quantity" v-model="active.cantidad" inputmode="decimal" maxlength="16" placeholder="0" /><span>{{ helpers.incomingUnit(active) }}</span></span></label>
      <label>Costo unitario (L) *<span class="receipt-mobile-input-unit"><input v-model="active.costo" inputmode="decimal" maxlength="16" placeholder="0.00" /><span>/ {{ helpers.priceUnit(active) }}</span></span></label>
      <label v-if="!sharedSupplier.enabled||!sharedSupplier.name">Proveedor *<SelectorProveedor v-model="active.proveedor" :options="supplierOptions" label="Proveedor del producto" /></label>
      <p v-else>Proveedor: <strong>{{ sharedSupplier.name }}</strong></p>
      <label>Vencimiento {{ active.perecedero?'*':'' }}<input v-model="active.vencimiento" type="date" :min="minExpiry" @change="helpers.validateExpiryInput(active,$event)" /></label>
      <small v-if="(active.productId||active.mode==='new')&&!active.perecedero&&!active.vencimiento">Producto no perecedero: se conservará la justificación de vencimiento no declarado.</small>
      <label>Estado del producto *<select v-model="active.condicion"><option value="">Selecciona…</option><option value="integro">Íntegro</option><option value="danado">Dañado</option><option value="inservible">Inservible</option></select></label>
        <small v-if="(active.productId||active.mode==='new')&&active.condicion!=='integro'">Solo se permite registrar productos íntegros.</small>
      <details><summary>Más datos del producto</summary><div class="receipt-mobile-extra">
        <label>Lote del proveedor (opcional)<input v-model="active.lote" maxlength="100" /></label>
        <label>Fecha de fabricación<input v-model="active.fabricacion" type="date" /></label>

      </div></details>
      <label>Observaciones<textarea v-model="active.observaciones" maxlength="500" rows="3" /></label>
      <div v-if="active.productId||active.mode==='new'" class="receipt-mobile-stock"><span>Inventario proyectado: {{ helpers.projected(active) }} {{ helpers.quantityUnit(active) }}</span><strong>Subtotal: {{ helpers.money(helpers.lineCents(active)) }}</strong></div>
    </fieldset>
    <p v-if="errors[active.id]" role="alert" class="inventory-validation-banner">{{ errors[active.id] }}</p>
    <button type="button" class="inventory-primary-button" :disabled="busy||(!active.productId&&active.mode==='existing')" @click="prepare">Agregar a la carga</button>
    <button type="button" class="inventory-secondary-button" @click="activeId=null">Cerrar ficha</button>
    <small>Agregar a la carga solo prepara el borrador; no registra existencias.</small>
  </section>
  <dialog ref="removal" class="inventory-small-dialog" aria-labelledby="receipt-mobile-remove-title"><h2 id="receipt-mobile-remove-title">¿Quitar producto?</h2><p>Se quitará {{ pendingRemoval?.nombre||'el producto' }} del borrador. No se modificará inventario registrado.</p><footer class="receipt-mobile-actions"><button type="button" class="inventory-secondary-button" @click="removal.close()">Cancelar</button><button type="button" class="inventory-primary-button" @click="remove">Quitar</button></footer></dialog>
</section>
</template>
<style scoped>
.receipt-mobile-capture{display:none}
@media(max-width:600px),(max-width:900px) and (max-height:500px){
.receipt-mobile-capture{display:grid;gap:16px;min-width:0;margin-block:20px}.receipt-mobile-heading,.receipt-mobile-editor,.receipt-mobile-card{display:grid;gap:14px;min-width:0;padding:18px;border:1px solid var(--border-color,#465064);border-radius:18px;background:var(--surface-color,transparent)}
h3,h4,p{margin:0}h4{font-size:18px;overflow-wrap:anywhere}.receipt-mobile-heading p,small{font-size:13px;line-height:1.6;opacity:.85}.receipt-mobile-editor label{display:grid;gap:8px;min-width:0;font-weight:600}.receipt-mobile-editor input,.receipt-mobile-editor select,.receipt-mobile-editor textarea{box-sizing:border-box;width:100%;min-width:0;min-height:48px;padding:12px;border:1px solid #667085;border-radius:12px;background:transparent;color:inherit;font:inherit;font-size:16px}.receipt-mobile-editor select option{background:var(--surface-color,Canvas);color:inherit}.receipt-mobile-editor button,.receipt-mobile-card button,.receipt-mobile-heading button{min-height:48px;width:100%;white-space:normal;overflow-wrap:anywhere}.receipt-mobile-card footer,.receipt-mobile-actions{display:flex;flex-wrap:wrap;gap:10px}.receipt-mobile-card footer>*{flex:1}.receipt-mobile-input-unit{display:flex;align-items:center;gap:8px;min-width:0}.receipt-mobile-input-unit input{flex:1;width:0}.receipt-mobile-input-unit>span{flex-shrink:0;max-width:45%;overflow-wrap:anywhere}.receipt-mobile-stock,.receipt-mobile-extra{display:grid;gap:10px}.receipt-mobile-editor .receipt-mobile-check{display:flex;align-items:center}.receipt-mobile-check input{width:22px;min-height:22px;flex-shrink:0}.receipt-mobile-editor summary{padding:12px 0;cursor:pointer}.receipt-mobile-editor small{overflow-wrap:anywhere}
.receipt-product-field,.receipt-product-fields{display:grid;gap:12px;min-width:0}
.receipt-product-field>span{font-weight:600}
.receipt-product-fields{border:0;padding:0;margin:0}
.receipt-product-fields:disabled{opacity:.72}
.receipt-product-select{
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
.receipt-product-select>summary::-webkit-details-marker{display:none}
.receipt-product-select>summary svg{width:16px;height:16px;flex:none}
.receipt-product-select[open]>summary svg{transform:rotate(180deg)}
.receipt-product-options{display:grid;gap:8px;padding:10px;border-top:1px solid var(--entry-lines,#667085)}
.receipt-mobile-results{list-style:none;margin:0;padding:0;max-height:min(220px,32dvh);overflow:auto}
.receipt-mobile-results li+li{border-top:1px solid var(--entry-lines,#667085)}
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
.receipt-mobile-results button:is(:hover,:focus-visible){background:var(--entry-cell-alt,#7c8dad26)}
.receipt-mobile-results small{font-size:12px;line-height:1.3}

}
</style>
