<script setup>
/* Este archivo reúne el funcionamiento de notificaciones. */
definePageMeta({middleware:['auth','inventory-read']})
const {session}=useAuth()
const {data,pending,error,refresh}=useInventoryRead('/api/inventario/notificaciones')
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const search=ref('')
const notifications=computed(()=>data.value?.notifications||[])
const filtered=computed(()=>notifications.value.filter(item=>`${item.nombre} ${item.codigo} ${item.ubicacion_nombre}`.toLocaleLowerCase('es').includes(search.value.trim().toLocaleLowerCase('es'))))
const format=value=>new Intl.NumberFormat('es-HN',{maximumFractionDigits:6}).format(Number(value))
const destination=item=>({path:`/inventario/ubicaciones/${item.ubicacion_id}`,query:{modalidad:item.modalidad_stock,insumo:item.codigo,estado:'bajo'},hash:'#zone-products'})
let timer
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(()=>{timer=setInterval(()=>{if(document.visibilityState==='visible')refresh()},60000)})
/* Limpia los recursos de la pantalla antes de salir de ella. */
onBeforeUnmount(()=>clearInterval(timer))
</script>
<template>
 <!-- Usa el componente EstructuraSistema para el funcionamiento de notificaciones. -->
 <EstructuraSistema v-if="session" :show-search="false" view="notificaciones">
  <main class="inventory-main notification-page" :aria-busy="pending">
   <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
   <header class="notification-heading"><div><p class="notification-eyebrow">CENTRO DE ALERTAS</p><h1>Notificaciones</h1><p>Alertas de inventario de {{ session.sucursal.nombre }}.</p></div><button type="button" class="inventory-secondary-button" :disabled="pending" @click="refresh()"><IconoAplicacion name="refresh" />Actualizar</button></header>
   <!-- Agrupa la parte de la pantalla llamada «Alertas actuales». -->
   <section class="notification-summary" aria-label="Alertas actuales"><span class="notification-summary-icon"><IconoAplicacion name="bell" /></span><div><strong>{{ notifications.length }}</strong><span> {{ notifications.length===1?'insumo con stock bajo':'insumos con stock bajo' }}</span><p>Revisa las existencias disponibles en cada ubicación.</p></div></section>
   <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
   <section class="notification-panel" aria-labelledby="notification-list-title">
    <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
    <header><div><h2 id="notification-list-title">Alertas de stock bajo</h2><p>Se actualizan según las existencias y desaparecen cuando el stock se recupera.</p></div><label class="notification-search"><IconoAplicacion name="search" /><input v-model="search" type="search" maxlength="100" aria-label="Buscar notificaciones" placeholder="Buscar insumo o ubicación…"></label></header>
    <p v-if="error" role="alert" class="notification-error">{{ error }}</p>
    <p v-else-if="pending && !data" role="status">Consultando notificaciones…</p>
    <ul v-else-if="filtered.length" class="notification-list">
     <li v-for="item in filtered" :key="`${item.ubicacion_id}:${item.insumo_id}`"><NuxtLink :to="destination(item)" class="notification-item"><span class="notification-warning"><IconoAplicacion name="stock-low" /></span><div class="notification-copy"><span class="notification-tag">Stock bajo</span><h3>{{ item.nombre }} en {{ item.ubicacion_nombre }}</h3><p>{{ item.nombre }} está con stock bajo en {{ item.ubicacion_nombre }}.</p><small>Disponible: <strong>{{ format(item.disponible) }} {{ item.unidad==='PORCION'?'porciones':item.unidad }}</strong><span> · Mínimo: {{ format(item.minimo) }}</span></small></div><span class="notification-open">Ver productos <span aria-hidden="true">→</span></span></NuxtLink></li>
    </ul>
    <div v-else class="notification-empty"><IconoAplicacion name="bell" /><h3>{{ search?'Sin coincidencias':'Sin alertas de stock bajo' }}</h3><p>{{ search?'Prueba con otro insumo o ubicación.':'Las nuevas alertas aparecerán aquí cuando un insumo alcance su mínimo.' }}</p></div>
    <p v-if="data" class="notification-updated">Última consulta: <time :datetime="data.consultadoEn">{{ new Date(data.consultadoEn).toLocaleString('es-HN') }}</time></p>
   </section>
  </main>
 </EstructuraSistema>
</template>
<style scoped>
/* Ajusta los colores y bordes, el tamaño y el espacio de «notificación · página». */
.notification-page{color:var(--text-primary,#17264a);min-width:0}
.notification-heading,.notification-panel>header{display:flex;justify-content:space-between;align-items:center;gap:20px;flex-wrap:wrap}
.notification-heading h1{margin:4px 0 8px;font-size:clamp(28px,4vw,38px)}
.notification-heading p,.notification-panel header p{margin:0;color:var(--text-secondary,#8293af);line-height:1.5}
.notification-heading .notification-eyebrow{color:#e4102b;font-size:11px;font-weight:700;letter-spacing:.12em}
.notification-heading button{display:flex;align-items:center;gap:8px;min-height:44px}
.notification-heading button svg,.notification-search svg{width:19px;height:19px;flex:none}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «notificación». */
.notification-summary{display:flex;align-items:center;gap:16px;margin:24px 0;padding:20px;border:1px solid var(--border-color,#e2e8f2);border-radius:14px;background:var(--bg-card,#fff)}
.notification-summary-icon,.notification-warning{display:grid;place-items:center;flex:none;border-radius:12px;background:#eaa51a1a;color:#d48a00;width:48px;height:48px}
.notification-summary-icon svg,.notification-warning svg{width:26px;height:26px}
.notification-summary strong{font-size:28px}.notification-summary p{margin:5px 0 0;color:var(--text-secondary,#8293af);font-size:13px}
/* Ajusta los colores y bordes, el tamaño y el espacio de «notificación · panel». */
.notification-panel{padding:24px;border:1px solid var(--border-color,#e2e8f2);border-radius:14px;background:var(--bg-card,#fff);min-width:0}
.notification-panel h2{margin:0 0 6px;font-size:21px}.notification-panel header p{font-size:13px;max-width:520px}
/* Ajusta la posición y la distribución, los colores y bordes, el tamaño y el espacio de «notificación · búsqueda». */
.notification-search{display:flex;align-items:center;gap:8px;padding:10px 12px;border:1px solid var(--border-color,#d8e1ef);border-radius:9px;min-width:0;width:min(100%,300px);box-sizing:border-box}
.notification-search input{min-width:0;width:100%;border:0;background:transparent;color:inherit;font:inherit;outline:none}.notification-search:focus-within{outline:2px solid #2864b8;outline-offset:2px}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «notificación · lista». */
.notification-list{list-style:none;margin:20px 0 0;padding:0;display:grid;gap:12px}
.notification-item{display:flex;gap:16px;align-items:center;padding:18px;border:1px solid var(--border-color,#e2e8f2);border-radius:12px;text-decoration:none;color:inherit;transition:border-color .15s,background .15s}
.notification-item:hover{border-color:#d49b37;background:#eaa51a08}.notification-item:focus-visible{outline:2px solid #2864b8;outline-offset:3px}
/* Ajusta la posición y la distribución, el tamaño y el espacio de «notificación». */
.notification-copy{min-width:0;flex:1;overflow-wrap:anywhere}.notification-tag{font-size:11px;font-weight:700;color:#bb7900}.notification-copy h3{font-size:16px;margin:5px 0}.notification-copy p{margin:0 0 8px;font-size:14px;color:var(--text-secondary,#8293af)}.notification-copy small{font-size:12px}
/* Ajusta los colores y bordes, el tamaño y el espacio de «notificación · abierto». */
.notification-open{color:#2864b8;font-weight:600;font-size:13px;white-space:nowrap}.notification-empty{text-align:center;padding:44px 12px;color:var(--text-secondary,#8293af)}.notification-empty svg{width:36px;height:36px}.notification-empty h3{color:var(--text-primary,#17264a);margin-bottom:8px}.notification-empty p{margin:0;line-height:1.5}/* Ajusta los colores y bordes, el tamaño y el espacio de «notificación». */ .notification-updated{font-size:11px;color:var(--text-secondary,#8293af);margin:18px 0 0}.notification-error{color:#d9233b}
/* Aplica estos ajustes solo en las pantallas o preferencias que coinciden con esta condición. */
@media(max-width:650px){/* Ajusta el tamaño y el espacio de «notificación · panel». */ .notification-panel{padding:16px}.notification-search{width:100%}.notification-item{align-items:flex-start;flex-wrap:wrap;padding:14px;gap:12px}/* Ajusta el tamaño y el espacio de «notificación». */ .notification-warning{width:36px;height:36px}.notification-copy{flex-basis:calc(100% - 48px)}.notification-open{margin-left:48px}/* Ajusta el tamaño y el espacio de «notificación». */ .notification-summary{padding:16px}.notification-summary p{line-height:1.5}}
</style>
<style>
/* Ajusta el aspecto de «notificación · página». */
html[data-theme="dark"] .notification-page{--text-primary:#e6edf8;--text-secondary:#b0bbcf;--bg-card:#282b38;--border-color:#3a4255}
html[data-theme="dark"] .notification-page .notification-open{color:#94bbff}
html[data-theme="dark"] .notification-page .notification-tag{color:#f4bf62}
</style>
