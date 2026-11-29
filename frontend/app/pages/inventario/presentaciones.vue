<script setup>
/* Este archivo reúne el funcionamiento de presentaciones. */
import { vInventoryNumber } from '~/utils/inventoryNumericInput'
import {parseInventoryDecimal,displayInventoryDecimal} from '~/utils/inventoryDecimal'
/* Configura la página y las comprobaciones que se hacen al entrar. */
definePageMeta({middleware:['auth','inventory-read']})
/* Define el título que muestra el navegador. */
useHead({title:'Presentaciones de inventario | FastRestaurant'})
const {session}=useAuth(),route=useRoute()
const {data,pending,error,initialRead}=useInventoryRead('/api/inventario')
const form=reactive({nombre:'',tipo:'caja',contenido:'24',unidad:'unidad',empaques:'1',origen:String(route.query.ubicacion||'')})
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const message=ref(''),review=ref(null)
const kitchens=computed(()=>(data.value?.locations||[]).filter(l=>l.tipo==='cocina'))
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(()=>form.tipo,type=>{review.value=null;form.contenido=type==='saco'?'25':'';form.unidad=type==='saco'?'lb':type==='bote'?'L':'unidad'})
const allowedUnits=computed(()=>form.tipo==='saco'?['lb','kg']:form.tipo==='bote'?['L','ml']:['unidad'])
function prepare(){
 message.value='';review.value=null
 const content=parseInventoryDecimal(form.contenido),packages=parseInventoryDecimal(form.empaques)
 if(!form.nombre.trim()||!form.origen||!kitchens.value.length){message.value='Indica el producto, su origen y una cocina disponible.';return}
 if(content===null||content<=0n||packages===null||packages<=0n||packages%1000000n!==0n||!allowedUnits.value.includes(form.unidad)||(form.tipo==='caja'&&content%1000000n!==0n)){message.value='El contenido debe ser positivo; las cajas contienen unidades enteras y se trasladan empaques completos.';return}
 const origin=data.value.locations.find(l=>l.id===form.origen)
 if(!origin||origin.tipo==='cocina'){message.value='Selecciona una ubicación de origen distinta de cocina.';return}
 review.value={nombre:form.nombre.trim(),tipo:form.tipo,contenido:displayInventoryDecimal(content),unidad:form.unidad,empaques:displayInventoryDecimal(packages),total:displayInventoryDecimal(content*(packages/1000000n)),origen:origin.nombre,destino:kitchens.value[0].nombre}
}
await initialRead
</script>
<template>
 <!-- Usa el componente EstructuraSistema para el funcionamiento de presentaciones. -->
 <EstructuraSistema v-if="session" view="inventario"><main class="inventory-main">
 <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
 <header class="inventory-page-heading"><div><h1>Presentaciones y traslado a cocina</h1><p>Un mismo almacén admite sacos, cajas, botes y productos porcionados.</p></div><BotonRegresarInventario  to="/inventario">Volver al inventario</BotonRegresarInventario></header>
 <p class="inventory-preview-note"><strong>Vista previa:</strong> este formulario define el contenido del empaque para revisar el flujo. No guarda productos, configuraciones ni traslados, y no modifica existencias.</p>
 <p v-if="pending&&!data" role="status">Consultando ubicaciones…</p><p v-if="error" role="alert">{{ error }}</p>
 <!-- Formulario de esta sección. Agrupa los campos y ejecuta la acción de guardado o búsqueda al enviarlo. -->
 <form class="inventory-storage-panel" @submit.prevent="prepare"><h2>Contenido de cada empaque</h2><div class="inventory-pack-grid">
 <label>Nombre del producto<input v-model="form.nombre" required maxlength="100" placeholder="Ej. Arroz, cerveza, ketchup…" /></label>
 <label>Presentación<select v-model="form.tipo"><option value="caja">Caja</option><option value="saco">Saco</option><option value="bote">Bote</option></select></label>
 <label>Contenido por empaque<input v-inventory-number v-model="form.contenido" type="text" :inputmode="form.tipo==='caja'?'numeric':'decimal'" maxlength="16" required /></label>
 <label>Unidad del contenido<select v-model="form.unidad"><option v-for="u in allowedUnits" :key="u" :value="u">{{ {unidad:'Unidades',lb:'Libras',kg:'Kilogramos',L:'Litros',ml:'Mililitros'}[u] }}</option></select></label>
 <label>Empaques completos a trasladar<input v-inventory-number v-model="form.empaques" type="text" inputmode="numeric" maxlength="9" required /></label>
 <label>Ubicación de origen<select v-model="form.origen" required><option value="" disabled>Selecciona una ubicación</option><option v-for="l in (data?.locations||[]).filter(l=>l.tipo!=='cocina')" :key="l.id" :value="l.id">{{ l.nombre }}</option></select></label>
 </div><p class="inventory-preview-note">Arroz: un saco de 25 lb. Cerveza: indica 24, 30 u otra cantidad por caja según la presentación. Ketchup y mayonesa: indica el contenido real del bote en L o ml. Presentaciones distintas deben identificarse por separado; no cambian el contenido de registros históricos.</p>
 <p v-if="message" class="inventory-validation-banner" role="alert">{{ message }}</p><button class="inventory-primary-button" :disabled="pending||Boolean(error)" type="submit">Revisar traslado de prueba</button>
 </form>
 <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
 <section v-if="review" class="inventory-storage-panel" style="margin-top:20px" aria-live="polite"><h2>Revisión — sin registro real</h2><p><strong>{{ review.nombre }}</strong>: {{ review.empaques }} {{ review.tipo }}(s), cada uno con {{ review.contenido }} {{ review.unidad }}.</p><p>Total del contenido: <strong>{{ review.total }} {{ review.unidad }}</strong>.</p><p>{{ review.origen }} → {{ review.destino }}</p><p class="inventory-preview-note">El traslado operativo deberá registrar salida y recepción del mismo producto/lote, conservar su costo y no contarlo como consumo. La revisión no confirma disponibilidad ni permite ejecutar el traslado.</p></section>
 </main></EstructuraSistema>
</template>
