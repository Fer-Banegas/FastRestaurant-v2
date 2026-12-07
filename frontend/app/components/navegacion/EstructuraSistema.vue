<script setup>
/* Este archivo reúne la estructura compartida de las pantallas, con barra superior y menú lateral. */
const props=defineProps({showSearch:{type:Boolean,default:true},search:{type:String,default:''},searchPlaceholder:{type:String,default:'Buscar pedido, mesa…'},searchLabel:{type:String,default:'Buscar pedido, cliente o mesa'},view:{type:String,default:'todos'},beforeLogout:Function})
/* Declara los avisos que este componente puede enviar a quien lo contiene. */
const emit=defineEmits(['update:search','select'])
const {session,logout}=useAuth()
const route=useRoute()
const unreadNotifications=ref(0)
const archiveFailed = ref(false)
function reportArchiveFailure() { archiveFailed.value = true }
onMounted(() => window.addEventListener('fastrestaurant:pdf-archive-failed', reportArchiveFailure))
onBeforeUnmount(() => window.removeEventListener('fastrestaurant:pdf-archive-failed', reportArchiveFailure))
const {canPreviewInventory,canReadInventory,canViewCashier:showCashier,hasPermission}=usePermissions()
const canCountOrders = computed(() =>
  hasPermission('pedidos.ver_propios') || hasPermission('pedidos.ver_sucursal'))
const { data: activeOrders, refresh: refreshActiveOrders } = useFetch('/api/pedidos/cuentas/activas/contador', {
  server: false,
  immediate: false,
})
const activeCount = computed(() => canCountOrders.value ? activeOrders.value?.count : undefined)
const { data: pendingCashier, refresh: refreshCashierCount } = useFetch('/api/pedidos/caja/pendientes/contador', {
  key: 'cashier-pending-count',
  server: false,
  immediate: false,
})
const cashierCount = computed(() => showCashier.value ? pendingCashier.value?.count : undefined)
function updateActiveCount() {
  if (showCashier.value && document.visibilityState === 'visible') void refreshCashierCount({ dedupe: 'defer' })
  if (canCountOrders.value && document.visibilityState === 'visible') void refreshActiveOrders({ dedupe: 'defer' })
}
watch([canCountOrders, showCashier, () => route.fullPath], () => {
  if (import.meta.client) updateActiveCount()
})
let activeOrdersTimer
onMounted(() => {
  updateActiveCount()
  activeOrdersTimer = window.setInterval(updateActiveCount, 5000)
  document.addEventListener('visibilitychange', updateActiveCount)
})
onBeforeUnmount(() => {
  window.clearInterval(activeOrdersTimer)
  document.removeEventListener('visibilitychange', updateActiveCount)
})
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const menu=ref(null)
const mobileMenuClosing = ref(false)

async function closeMobileMenu() {
  const drawer = menu.value
  if (!drawer?.open || mobileMenuClosing.value) return
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    drawer.close()
    return
  }

  mobileMenuClosing.value = true
  const style = getComputedStyle(drawer)
  try {
    const animation = drawer.animate(
      [{ transform: style.transform, opacity: style.opacity }, { transform: 'translateX(-100%)', opacity: 0 }],
      { duration: 240, easing: 'cubic-bezier(.2,.65,.3,1)', fill: 'forwards' },
    )
    try {
      await animation.finished
    } finally {
      if (drawer.open) drawer.close()
      animation.cancel()
    }
  } finally {
    mobileMenuClosing.value = false
  }
}
const topbar = ref(null)
const topbarHeight = ref(null)
/* Observa los valores indicados y ejecuta esta acción cuando cambian. */
watch(topbar, (element, _, onCleanup) => {
  if (!element) return
  const updateHeight = () => { topbarHeight.value = `${element.getBoundingClientRect().height}px` }
  updateHeight()
  const observer = new ResizeObserver(updateHeight)
  observer.observe(element, { box: 'border-box' })
  onCleanup(() => observer.disconnect())
}, { flush: 'post' })
const compactNavigation=ref(false)
const sidebarHidden=useState('sidebar-hidden',()=>false)
const animateSidebar=ref(false)
const sidebarArrowDismissed=ref(false)
function toggleSidebar(){
 sidebarArrowDismissed.value=true
 animateSidebar.value=true
 sidebarHidden.value=!sidebarHidden.value
 try{localStorage.setItem('fastrestaurant.sidebar-hidden',String(sidebarHidden.value))}catch{/* La navegación sigue disponible sin almacenamiento. */}
}
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(()=>{
 try{sidebarHidden.value=localStorage.getItem('fastrestaurant.sidebar-hidden')==='true'}catch{}
 const compact=matchMedia('(max-width: 780px), (max-width: 1100px) and (max-height: 500px) and (orientation: landscape)')
 const resize=()=>{
   if(!compact.matches)menu.value?.close()
   compactNavigation.value=compact.matches
 }
 resize()
 compact.addEventListener('change',resize)
 onBeforeUnmount(()=>compact.removeEventListener('change',resize))
})
const logoutError=ref('')
const leaving=ref(false)
/* Selecciona los datos que corresponden a vista. */
async function selectView(view){
  menu.value?.close()
  if(view==='activos')return navigateTo('/pedidos/activos')
  if(view==='historial')return navigateTo('/pedidos/historial')
  if(route.path==='/dashboard')emit('select',view)
  else await navigateTo({path:'/dashboard',query:view==='todos'?{}:{estado:view}})
}
async function signOut(){
  if(leaving.value)return
  leaving.value=true;logoutError.value=''
  try{
    if(props.beforeLogout && !await props.beforeLogout()){
      logoutError.value='No se pudo comprobar el guardado del pedido. Revisa el borrador e intenta cerrar sesión otra vez.'
      return
    }
    await logout()
  }catch{logoutError.value='No se pudo cerrar la sesión. Intenta nuevamente.'}
  finally{leaving.value=false}
}
</script>
<template>
  <div v-if="session" :class="['dashboard-shell',{'sidebar-hidden':sidebarHidden,'animate-sidebar':animateSidebar,'compact-navigation':compactNavigation}]">
    <!-- Ventana de «Menú principal». Mantiene el foco mientras está abierta. -->
    <dialog id="mobile-sidebar" ref="menu" class="mobile-navigation" aria-label="Menú principal" :class="{ 'is-closing': mobileMenuClosing }"
      @cancel.prevent="closeMobileMenu" @click.self="closeMobileMenu">
      <!-- Botón «Cerrar menú». Prepara los datos de menú que usa esta operación. -->
      <button class="icon-button close-menu" aria-label="Cerrar menú" @click="closeMobileMenu"><IconoAplicacion name="close" /></button>
    </dialog>
    <aside :inert="sidebarHidden || compactNavigation" id="desktop-sidebar" class="dashboard-sidebar" :style="{ '--topbar-height': topbarHeight }">
      <!-- Coloca visualmente este bloque en otro lugar de la página, manteniendo sus datos y eventos. -->
      <Teleport to="#mobile-sidebar" :disabled="!compactNavigation" defer>
        <!-- Usa el componente BarraLateral para la estructura compartida de las pantallas, con barra superior y menú lateral. -->
        <BarraLateral :session="session" :view="view" :active-count="activeCount" :show-cashier="showCashier" :cashier-count="cashierCount" :unread-notifications="unreadNotifications" @select="selectView" @navigate="menu?.close()" />
      </Teleport>
    </aside>
    <div class="dashboard-workspace">
      <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
      <header ref="topbar" class="dashboard-topbar">
        <button type="button" class="icon-button sidebar-toggle" :class="{'arrow-dismissed':sidebarArrowDismissed}" :aria-label="sidebarHidden?'Mostrar barra lateral':'Ocultar barra lateral'" :title="sidebarHidden?'Mostrar barra lateral':'Ocultar barra lateral'" :aria-expanded="!sidebarHidden" aria-controls="desktop-sidebar" @pointerenter="sidebarArrowDismissed=false" @focus="sidebarArrowDismissed=false" @click="toggleSidebar">
          <svg class="sidebar-toggle-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
            <path class="sidebar-toggle-line sidebar-toggle-line-top" d="M4 6h16" />
            <path class="sidebar-toggle-line sidebar-toggle-line-middle" d="M4 12h16" />
            <path class="sidebar-toggle-line sidebar-toggle-line-bottom" d="M4 18h16" />
          </svg>
        </button>
        <!-- Botón «Abrir menú». Prepara los datos de menú que usa esta operación. -->
        <button class="icon-button mobile-menu-button" aria-label="Abrir menú" aria-haspopup="dialog" aria-controls="mobile-sidebar" @click="menu.showModal()"><IconoAplicacion name="menu" /></button>
        <label v-if="showSearch" class="dashboard-search"><IconoAplicacion name="search" /><span class="sr-only">{{ searchLabel }}</span><input :value="search" type="search" maxlength="100" :placeholder="searchPlaceholder" :aria-label="searchLabel" @input="emit('update:search',$event.target.value)"></label>
        <div class="topbar-actions">
          <!-- Usa el componente NotificacionesCampana para la estructura compartida de las pantallas, con barra superior y menú lateral. -->
          <NotificacionesCampana v-if="canReadInventory" @unread-count="unreadNotifications=$event" />
          <!-- Usa el componente BotonModoOscuro para la estructura compartida de las pantallas, con barra superior y menú lateral. -->
          <BotonModoOscuro />
          <details class="profile-menu">
            <summary :aria-label="`Opciones de ${session.usuario.nombre}`">
              <strong class="profile-name">{{ session.usuario.nombre }}</strong>
              <IconoAplicacion name="chevron" />
            </summary>
            <div class="profile-popover"><strong>{{ session.usuario.identificador }}</strong><small>{{ session.empresa }}</small><NuxtLink v-if="canPreviewInventory" to="/configuracion" class="profile-settings-link" @click="event=>event.currentTarget.closest('details')?.removeAttribute('open')"><IconoAplicacion name="settings" />Configuración</NuxtLink><button :disabled="leaving" @click="signOut"><IconoAplicacion name="logout" />{{ leaving ? 'Cerrando…' : 'Cerrar sesión' }}</button><p v-if="logoutError" role="alert">{{ logoutError }}</p></div>
          </details>
        </div>
      </header>
      <div v-if="archiveFailed" class="pdf-archive-notice" role="alert">
        No se pudo guardar una copia del PDF en el servidor.
        <button type="button" class="text-button" @click="archiveFailed = false">Cerrar aviso</button>
      </div>
      <slot />
    </div>
  </div>
</template>

<style scoped>
.dashboard-topbar {
  --topbar-control-size: 41.8px;
  min-height: 81.4px;
}
.dashboard-topbar :deep(.icon-button) {
  width: var(--topbar-control-size);
  height: var(--topbar-control-size);
}
.dashboard-topbar :deep(.icon-button svg) { width: 20.9px; height: 20.9px; }
.dashboard-topbar :deep(.theme-icons) { inline-size: 28.6px; block-size: 28.6px; }
.dashboard-topbar :deep(.notification-badge) { min-width: 19.8px; height: 19.8px; font-size: 11px; }
.dashboard-topbar .dashboard-search { padding: 12.1px 14.3px; gap: 9.9px; }
.dashboard-topbar .dashboard-search svg { width: 17.6px; height: 17.6px; flex: none; }
.dashboard-topbar .dashboard-search input { font-size: 14.3px; }
@media (min-width: 1101px) {
  .dashboard-topbar > .dashboard-search { max-width: 396px; }
}
@media (max-width: 780px) {
  .dashboard-topbar { --topbar-control-size: 40px; min-height: 72.6px; }
  .dashboard-topbar .dashboard-search { padding: 9px; gap: 6px; }
  .dashboard-topbar .dashboard-search input { font-size: 16px; }
}
/* Ajusta el tamaño y el espacio de «menú». */
.profile-menu summary { min-height: 48.4px; }
.profile-menu summary > svg { flex-shrink: 0; width: 13.2px; height: 13.2px; }
.profile-name {
  max-inline-size: min(33vw, 320px);
  font-size: 1.1em;
  overflow-wrap: anywhere;
  line-height: 1.25;
}
/* Ajusta el tamaño y el espacio de los elementos que coinciden con dashboard-sidebar. */
.dashboard-sidebar :deep(.sidebar-content) { padding-block-start: 0; }
.dashboard-sidebar :deep(.sidebar-brand) {
  display: flex;
  align-items: center;
  min-height: var(--topbar-height, 81.4px);
  padding-block: 0;
  border-bottom-color: var(--border);
}
.dashboard-sidebar :deep(.sidebar-brand .brand-mark) { width: 39.6px; height: 41.8px; flex: none; }
.dashboard-sidebar :deep(.sidebar-brand .brand-mark svg) { width: 30.8px; height: 30.8px; }
.dashboard-sidebar :deep(.sidebar-brand .brand-name) { font-size: 19.8px; }
:global(html:has(.dashboard-shell)) {
  scrollbar-gutter: stable;
}

.dashboard-shell.compact-navigation {
  grid-template-columns: minmax(0, 1fr);
}
/* Ajusta la posición y la distribución de los elementos que coinciden con compact-navigation. */
.compact-navigation > .dashboard-sidebar,
.compact-navigation .sidebar-toggle {
  display: none;
}
.mobile-navigation::backdrop {
  opacity: 1;
  transition: opacity 200ms ease;
}
.mobile-navigation.is-closing::backdrop { opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .mobile-navigation::backdrop { transition: none; }
}
.compact-navigation .mobile-menu-button {
  display: grid;
}
</style>
