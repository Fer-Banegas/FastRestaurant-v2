<script setup>
import { hondurasPhoneError, hondurasPhonePattern, isHondurasPhone, sanitizeHondurasPhone } from "../../../../shared/honduras-phone.mjs"
/* Este archivo reúne el funcionamiento de formulario insumo. */
import { vInventoryNumber } from '~/utils/inventoryNumericInput'
import {inventoryLocations} from '~/data/inventoryPreview'
import {parseInventoryDecimal} from '~/utils/inventoryDecimal'
/* Declara los avisos que este componente puede enviar a quien lo contiene. */
const emit=defineEmits(['save','cancel'])
const {products,categories,suppliers,addCategory,addSupplier}=useInventoryPreview()
const form=ref({name:'',code:`DEMO-${String(products.value.length+1).padStart(3,'0')}`,category:categories.value[0]?.name??'',unit:'lb',location:'fridge',supplier:suppliers.value[0]?.name??'',cost:'',minimum:'',description:'',imageUrl:''})
const errors=ref({})
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const categoryDialog=ref(null),supplierDialog=ref(null),fileInput=ref(null)
const category=ref({name:'',description:''}),supplier=ref({name:'',phone:'',email:'',address:''})
const categoryError=ref(''),supplierErrors=ref({}),imageError=ref(''),busyImage=ref(false)
let transferred=false
const normalize=value=>value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
/* Abre los datos que corresponden a categoría. */
function openCategory(){category.value={name:'',description:''};categoryError.value='';categoryDialog.value.showModal()}
/* Abre los datos que corresponden a proveedor. */
function openSupplier(){supplier.value={name:'',phone:'',email:'',address:''};supplierErrors.value={};supplierDialog.value.showModal()}
/* Guarda los datos que corresponden a categoría. */
function saveCategory(){
 const name=category.value.name.trim()
 if(!name){categoryError.value='Ingresa el nombre de la categoría.';return}
 if(categories.value.some(c=>normalize(c.name)===normalize(name))){categoryError.value='Ya existe una categoría con ese nombre.';return}
 addCategory({...category.value,name});form.value.category=name;categoryDialog.value.close()
}
/* Guarda los datos que corresponden a proveedor. */
function saveSupplier(){
 const data=supplier.value;const next={}
 if(!data.name.trim())next.name='Ingresa el nombre del proveedor.'
 else if(suppliers.value.some(s=>normalize(s.name)===normalize(data.name)))next.name='Ya existe un proveedor con ese nombre.'
 if(data.phone&&!isHondurasPhone(data.phone))next.phone=hondurasPhoneError
 if(data.email.trim()&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim()))next.email='Ingresa un correo válido.'
 supplierErrors.value=next;if(Object.keys(next).length)return
 const name=data.name.trim();addSupplier({...data,name,email:data.email.trim()});form.value.supplier=name;supplierDialog.value.close()
}
/* Selecciona los datos que corresponden a imagen. */
async function chooseImage(event){
 const file=event.target.files?.[0];if(!file)return
 imageError.value='';busyImage.value=true;let url
 try{
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>2*1024*1024)throw Error('Selecciona JPG, PNG o WEBP de máximo 2 MB.')
  const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer())
  const valid=file.type==='image/png'?bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71:file.type==='image/jpeg'?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP'
  if(!valid)throw Error('El contenido del archivo no corresponde a una imagen admitida.')
  url=URL.createObjectURL(file);const image=new Image();image.src=url;await image.decode()
  if(!image.width||!image.height||image.width*image.height>25000000)throw Error('La imagen supera el tamaño de visualización permitido (25 megapíxeles).')
  if(form.value.imageUrl)URL.revokeObjectURL(form.value.imageUrl)
  form.value.imageUrl=url;url=null
 }catch(error){imageError.value=error.message||'No se pudo leer la imagen.'}finally{if(url)URL.revokeObjectURL(url);busyImage.value=false;event.target.value=''}
}
function submit(){
 const f=form.value,next={}
 if(!f.name.trim())next.name='Ingresa el nombre del insumo.'
 if(!/^[A-Za-z0-9_-]{1,40}$/.test(f.code.trim()))next.code='Usa un código de 1 a 40 letras, números, guiones o guion bajo.'
 else if(products.value.some(p=>normalize(p.code)===normalize(f.code)))next.code='Ese código ya existe en el catálogo local.'
 for(const field of ['category','unit','location','supplier'])if(!f[field])next[field]='Selecciona una opción.'
 for(const field of ['cost'])if(parseInventoryDecimal(f[field])===null)next[field]='Ingresa un valor no negativo con punto decimal (máximo 6 decimales).'
 errors.value=next
 if(Object.keys(next).length){nextTick(()=>document.querySelector('.inventory-supply-form [aria-invalid="true"]')?.focus());return}
 transferred=true;emit('save',{...f,name:f.name.trim(),code:f.code.trim()})
}
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(form,()=>{if(Object.keys(errors.value).length)errors.value={}},{deep:true})
/* Limpia los recursos de la pantalla antes de salir de ella. */
onBeforeUnmount(()=>{if(!transferred&&form.value.imageUrl)URL.revokeObjectURL(form.value.imageUrl)})
</script>
<template>
<!-- Formulario de esta sección. Agrupa los campos y ejecuta la acción de guardado o búsqueda al enviarlo. -->
<form class="inventory-supply-form" novalidate @submit.prevent="submit"><section class="supply-information"><header class="supply-panel-heading"><span><IconoAplicacion name="box" /></span><div><h2>Información del insumo</h2><p>Completa los datos del nuevo insumo. Los campos marcados con <b>*</b> son obligatorios.</p></div></header><div class="supply-form-grid">
<label class="flow-field" for="supply-name"><span>Nombre del insumo <b>*</b></span><input id="supply-name" v-model="form.name" maxlength="100" placeholder="Ej. Tomate" :aria-invalid="Boolean(errors.name)"><small v-if="errors.name" class="field-error">{{ errors.name }}</small><small>Ej. Tomate, Pechuga de pollo, Aceite vegetal.</small></label>
<label class="flow-field" for="supply-code"><span>Código interno <b>*</b></span><input id="supply-code" v-model="form.code" maxlength="40" :aria-invalid="Boolean(errors.code)"><small v-if="errors.code" class="field-error">{{ errors.code }}</small><small>Código sugerido para la maqueta. Puedes modificarlo.</small></label>
<div class="flow-field"><div class="supply-label-action"><label for="supply-category">Categoría <b>*</b></label><button type="button" @click="openCategory"><IconoAplicacion name="plus" />Nueva categoría</button></div><select id="supply-category" v-model="form.category" :aria-invalid="Boolean(errors.category)"><option value="" disabled>Selecciona una categoría</option><option v-for="item in categories" :key="item.name">{{ item.name }}</option></select></div>
<label class="flow-field" for="supply-unit"><span>Unidad de medida <b>*</b></span><select id="supply-unit" v-model="form.unit"><option value="lb">lb - Libra</option><option value="L">L - Litro</option><option value="unidad">Unidad</option></select></label>
<label class="flow-field" for="supply-location"><span>Ubicación de almacenamiento <b>*</b></span><select id="supply-location" v-model="form.location"><option v-for="location in inventoryLocations" :key="location.id" :value="location.id">{{ location.name }}</option></select></label>
<div class="flow-field"><div class="supply-label-action"><label for="supply-supplier">Proveedor <b>*</b></label><button type="button" @click="openSupplier"><IconoAplicacion name="plus" />Nuevo proveedor</button></div><select id="supply-supplier" v-model="form.supplier"><option v-for="item in suppliers" :key="item.name">{{ item.name }}</option></select></div>
<label class="flow-field" for="supply-cost"><span>Costo unitario estimado (L) <b>*</b></span><div class="supply-input-affix"><span>L</span><input v-inventory-number id="supply-cost" v-model="form.cost" inputmode="decimal" maxlength="16" placeholder="0.00" :aria-invalid="Boolean(errors.cost)"></div><small v-if="errors.cost" class="field-error">{{ errors.cost }}</small><small>Precio de referencia para futuras cargas de ejemplo.</small></label>
<div class="flow-field"><span>Stock mínimo</span><p>Se administra desde el catálogo de Insumos.</p></div>
<label class="flow-field supply-description" for="supply-description"><span>Descripción</span><textarea id="supply-description" v-model="form.description" maxlength="200" rows="3" placeholder="Describe el insumo…" /><small class="supply-character-count">{{ form.description.length }}/200</small></label></div></section>
<aside class="supply-image-column"><section class="supply-image-panel"><h2>Imagen del insumo</h2><div class="supply-image-preview"><img v-if="form.imageUrl" :src="form.imageUrl" alt="Imagen seleccionada para el insumo"><div v-else><IconoAplicacion name="box" /><span>Agrega una imagen</span></div><button type="button" @click="fileInput.click()" :disabled="busyImage"><IconoAplicacion name="camera" />{{ busyImage?'Leyendo…':form.imageUrl?'Cambiar foto':'Agregar foto' }}</button></div><input ref="fileInput" hidden type="file" accept="image/jpeg,image/png,image/webp" aria-label="Imagen del insumo" @change="chooseImage"><p>Formatos: JPG, PNG, WEBP. Máx. 2 MB.</p><p v-if="imageError" class="field-error" role="alert">{{ imageError }}</p></section><section class="supply-recommendations"><h2><IconoAplicacion name="info" />Recomendaciones</h2><p><IconoAplicacion name="check" />Usa un nombre claro y descriptivo.</p><p><IconoAplicacion name="check" />Selecciona la categoría correcta.</p><p><IconoAplicacion name="check" />Define el stock mínimo según tu consumo.</p><p><IconoAplicacion name="check" />Puedes agregar una imagen para identificarlo fácilmente.</p></section></aside>
<!-- Zona inferior con las acciones que se usan después de revisar esta sección. -->
<footer class="supply-form-footer"><p><span class="preview-badge">Vista previa</span>No crea catálogo, stock mínimo ni existencias en PostgreSQL.</p><button type="button" class="inventory-secondary-button" @click="emit('cancel')">Cancelar</button><button type="submit" class="inventory-primary-button" :disabled="busyImage"><IconoAplicacion name="save" />Agregar insumo a la maqueta</button></footer></form>
<!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
<dialog ref="categoryDialog" class="inventory-master-dialog" aria-labelledby="new-category-title"><header class="inventory-dialog-heading"><div><h2 id="new-category-title">Nueva categoría</h2><p>Crea una categoría local para clasificar tus insumos de ejemplo.</p></div><button class="dialog-close" aria-label="Cerrar nueva categoría" @click="categoryDialog.close()"><IconoAplicacion name="close" /></button></header><form novalidate class="table-action-form" @submit.prevent="saveCategory"><label class="flow-field" for="category-name"><span>Nombre de la categoría <b>*</b></span><input id="category-name" v-model="category.name" maxlength="80" placeholder="Ej. Frutas" :aria-invalid="Boolean(categoryError)"><small v-if="categoryError" class="field-error">{{ categoryError }}</small><small>Ej. Verduras, Carnes, Lácteos, Bebidas, etc.</small></label><label class="flow-field" for="category-description"><span>Descripción (opcional)</span><textarea id="category-description" v-model="category.description" maxlength="100" rows="3" /><small class="supply-character-count">{{ category.description.length }}/100</small></label><footer class="table-action-footer"><button type="button" class="inventory-secondary-button" @click="categoryDialog.close()">Cancelar</button><button type="submit" class="inventory-primary-button"><IconoAplicacion name="plus" />Agregar categoría local</button></footer></form></dialog>
<!-- Ventana que se abre para completar o consultar esta acción sin salir de la pantalla. -->
<dialog ref="supplierDialog" class="inventory-master-dialog" aria-labelledby="new-supplier-title"><header class="inventory-dialog-heading"><div><h2 id="new-supplier-title">Nuevo proveedor</h2><p>Agrega un proveedor al catálogo de esta maqueta.</p></div><button class="dialog-close" aria-label="Cerrar nuevo proveedor" @click="supplierDialog.close()"><IconoAplicacion name="close" /></button></header><form novalidate class="table-action-form" @submit.prevent="saveSupplier"><label class="flow-field" for="supplier-name"><span>Nombre del proveedor <b>*</b></span><input id="supplier-name" v-model="supplier.name" maxlength="100" placeholder="Ej. Mercado Central" :aria-invalid="Boolean(supplierErrors.name)"><small v-if="supplierErrors.name" class="field-error">{{ supplierErrors.name }}</small><small>Ej. Distribuidora La Ceiba, Agroinsumos, Mercado Central, etc.</small></label><div class="table-form-pair"><label class="flow-field" for="supplier-phone"><span>Teléfono (opcional)</span><input id="supplier-phone" :value="supplier.phone" @input="supplier.phone = $event.target.value = sanitizeHondurasPhone($event.target.value)" type="tel" inputmode="numeric" :pattern="hondurasPhonePattern" maxlength="8" placeholder="8 dígitos, sin +504" :aria-invalid="Boolean(supplierErrors.phone)"><small v-if="supplierErrors.phone" class="field-error">{{ supplierErrors.phone }}</small></label><label class="flow-field" for="supplier-email"><span>Correo (opcional)</span><input id="supplier-email" v-model="supplier.email" type="email" maxlength="254" placeholder="Ej. proveedor@email.com" :aria-invalid="Boolean(supplierErrors.email)"><small v-if="supplierErrors.email" class="field-error">{{ supplierErrors.email }}</small></label></div><label class="flow-field" for="supplier-address"><span>Dirección (opcional)</span><textarea id="supplier-address" v-model="supplier.address" maxlength="200" rows="3" /><small class="supply-character-count">{{ supplier.address.length }}/200</small></label><footer class="table-action-footer"><button type="button" class="inventory-secondary-button" @click="supplierDialog.close()">Cancelar</button><button type="submit" class="inventory-primary-button"><IconoAplicacion name="plus" />Agregar proveedor local</button></footer></form></dialog>
</template>
