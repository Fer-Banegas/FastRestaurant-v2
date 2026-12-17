<script setup>
/* Este archivo reúne la estructura compartida de las pantallas, con barra superior y menú lateral. */
const props=defineProps({showSearch:{type:Boolean,default:true},search:{type:String,default:''},searchPlaceholder:{type:String,default:'Buscar pedido, mesa…'},searchLabel:{type:String,default:'Buscar pedido, cliente o mesa'},view:{type:String,default:'todos'},beforeLogout:Function})
/* Declara los avisos que este componente puede enviar a quien lo contiene. */
const emit=defineEmits(['update:search','select'])
const {session,logout}=useAuth()
const route=useRoute()
const unreadNotifications=ref(0)
const archiveFailed = ref(false)
let archiveNoticeTimer
function dismissArchiveNotice() {
  clearTimeout(archiveNoticeTimer)
  archiveFailed.value = false
}
function reportArchiveFailure() {
  clearTimeout(archiveNoticeTimer)
  archiveFailed.value = true
  if (androidPhone.value) archiveNoticeTimer = setTimeout(dismissArchiveNotice, 3000)
}
onMounted(() => window.addEventListener('fastrestaurant:pdf-archive-failed', reportArchiveFailure))
onBeforeUnmount(() => {
  clearTimeout(archiveNoticeTimer)
  window.removeEventListener('fastrestaurant:pdf-archive-failed', reportArchiveFailure)
})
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
const nativeApp = ref(false)
const androidPhone = useAndroidPhone()
const compactAppBar = computed(() => nativeApp.value && compactNavigation.value)
const searchExpanded = ref(false)
const searchButton = ref(null)
const searchInput = ref(null)
const profileInitials = computed(() => {
  const name = session.value?.usuario.nombre || session.value?.usuario.identificador || ''
  return name.trim().split(/\s+/u).slice(0, 2).map(part => Array.from(part)[0]).join('').toLocaleUpperCase('es')
})

async function toggleSearch() {
  searchExpanded.value = !searchExpanded.value
  await nextTick()
  if (searchExpanded.value) searchInput.value?.focus({ preventScroll: true })
  else searchButton.value?.focus({ preventScroll: true })
}

watch(compactAppBar, compact => {
  if (!compact) searchExpanded.value = false
})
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
 nativeApp.value = Boolean(window.FastRestaurantAndroid)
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
  <div v-if="session" :class="['dashboard-shell',{'sidebar-hidden':sidebarHidden,'animate-sidebar':animateSidebar,'compact-navigation':compactNavigation,'compact-android-app':compactAppBar}]">
    <!-- Ventana de «Menú principal». Mantiene el foco mientras está abierta. -->
    <dialog id="mobile-sidebar" ref="menu" class="mobile-navigation" aria-label="Menú principal" :class="{ 'is-closing': mobileMenuClosing, 'android-phone-sidebar': androidPhone }"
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
      <header ref="topbar" class="dashboard-topbar" :class="{ 'app-topbar': compactAppBar }">
        <button type="button" class="icon-button sidebar-toggle" :class="{'arrow-dismissed':sidebarArrowDismissed}" :aria-label="sidebarHidden?'Mostrar barra lateral':'Ocultar barra lateral'" :title="sidebarHidden?'Mostrar barra lateral':'Ocultar barra lateral'" :aria-expanded="!sidebarHidden" aria-controls="desktop-sidebar" @pointerenter="sidebarArrowDismissed=false" @focus="sidebarArrowDismissed=false" @click="toggleSidebar">
          <svg class="sidebar-toggle-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
            <path class="sidebar-toggle-line sidebar-toggle-line-top" d="M4 6h16" />
            <path class="sidebar-toggle-line sidebar-toggle-line-middle" d="M4 12h16" />
            <path class="sidebar-toggle-line sidebar-toggle-line-bottom" d="M4 18h16" />
          </svg>
        </button>
        <!-- Botón «Abrir menú». Prepara los datos de menú que usa esta operación. -->
        <button class="icon-button mobile-menu-button" aria-label="Abrir menú" aria-haspopup="dialog" aria-controls="mobile-sidebar" @click="menu.showModal()"><IconoAplicacion name="menu" /></button>
        <label v-if="showSearch" id="topbar-search" v-show="!compactAppBar || searchExpanded" class="dashboard-search">
          <IconoAplicacion name="search" />
          <span class="sr-only">{{ searchLabel }}</span>
          <input ref="searchInput" :value="search" type="search" maxlength="100" :placeholder="searchPlaceholder" :aria-label="searchLabel" @input="emit('update:search',$event.target.value)" @keydown.esc="compactAppBar && toggleSearch()">
        </label>
        <div class="topbar-actions">
          <button v-if="compactAppBar && showSearch" ref="searchButton" type="button" class="icon-button" :aria-label="searchExpanded ? 'Ocultar búsqueda' : searchLabel" :aria-expanded="searchExpanded" aria-controls="topbar-search" @click="toggleSearch">
            <IconoAplicacion :name="searchExpanded ? 'close' : 'search'" />
            <span v-if="search && !searchExpanded" class="sr-only"> (filtro activo)</span>
          </button>
          <!-- Usa el componente NotificacionesCampana para la estructura compartida de las pantallas, con barra superior y menú lateral. -->
          <NotificacionesCampana v-if="canReadInventory" @unread-count="unreadNotifications=$event" />
          <!-- Usa el componente BotonModoOscuro para la estructura compartida de las pantallas, con barra superior y menú lateral. -->
          <BotonModoOscuro />
          <details class="profile-menu">
            <summary :aria-label="`Opciones de ${session.usuario.nombre}`">
              <span v-if="compactAppBar" class="app-profile-initials" aria-hidden="true">{{ profileInitials }}</span>
              <template v-else>
                <strong class="profile-name">{{ session.usuario.nombre }}</strong>
                <IconoAplicacion name="chevron" />
              </template>
            </summary>
            <div class="profile-popover"><strong>{{ compactAppBar ? session.usuario.nombre : session.usuario.identificador }}</strong><small v-if="compactAppBar">{{ session.usuario.identificador }}</small><small>{{ session.empresa }}</small><NuxtLink v-if="canPreviewInventory" to="/configuracion" class="profile-settings-link" @click="event=>event.currentTarget.closest('details')?.removeAttribute('open')"><IconoAplicacion name="settings" />Configuración</NuxtLink><button :disabled="leaving" @click="signOut"><IconoAplicacion name="logout" />{{ leaving ? 'Cerrando…' : 'Cerrar sesión' }}</button><p v-if="logoutError" role="alert">{{ logoutError }}</p></div>
          </details>
        </div>
      </header>
      <div v-if="archiveFailed" class="pdf-archive-notice" role="alert">
        No se pudo guardar una copia del PDF en el servidor.
        <button type="button" class="text-button" @click="dismissArchiveNotice">Cerrar aviso</button>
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
.dashboard-topbar.app-topbar {
  --topbar-control-size: 44px;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 6px;
  min-height: 52px;
  padding-block: max(3px, env(safe-area-inset-top)) 3px;
  padding-inline: max(10px, env(safe-area-inset-left)) max(10px, env(safe-area-inset-right));
}
.app-topbar .mobile-menu-button { justify-self: start; }
.app-topbar .topbar-actions { gap: 4px; }
.app-topbar :deep(.icon-button) {
  border-color: transparent;
  background: transparent;
  color: inherit;
}
.app-topbar :deep(.notification-badge) {
  top: 8px;
  right: 8px;
  min-width: 9px;
  height: 9px;
  padding: 0;
  border: 0;
  font-size: 0;
}
.app-topbar .dashboard-search {
  grid-column: 1 / -1;
  grid-row: 2;
  min-height: 44px;
  max-width: none;
  margin: 0;
}
.app-topbar .dashboard-search input { font-size: 16px; }
.app-topbar .profile-menu summary {
  display: grid;
  place-items: center;
  width: 44px;
  min-height: 44px;
}
.app-profile-initials {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: #ed17271a;
  color: #b91b2a;
  font-size: 13px;
  font-weight: 750;
}
html[data-theme="dark"] .app-profile-initials { color: #ff9ca6; }
.app-topbar .profile-popover {
  top: calc(100% + 8px);
  max-height: calc(100dvh - 72px);
  overflow-y: auto;
}
.app-topbar .profile-popover :is(button, a) { min-height: 44px; }
.compact-android-app .mobile-navigation :deep(.sidebar-content) {
  padding-block-start: 0;
}
.compact-android-app .mobile-navigation :deep(.sidebar-brand) {
  display: flex;
  align-items: center;
  min-height: 66px;
  padding: env(safe-area-inset-top) 52px 0 16px;
  margin-block-end: 8px;
}
.compact-android-app .mobile-navigation :deep(.dashboard-nav) { gap: 2px; }
.compact-android-app .mobile-navigation :deep(.nav-item),
.compact-android-app .mobile-navigation :deep(.nav-children > a),
.compact-android-app .mobile-navigation :deep(.nav-children > button) {
  min-height: 44px;
  padding-block: 7px;
}
.compact-android-app .mobile-navigation :deep(.branch-status) { margin-block-start: 12px; }
.android-phone-sidebar :deep(.dashboard-nav .nav-item) {
  font-size: 1rem;
  font-weight: 650;
  line-height: 1.25;
}
.android-phone-sidebar :deep(.dashboard-nav .nav-children > :is(a, button)) {
  font-size: .9375rem;
  font-weight: 550;
  line-height: 1.3;
}
.android-phone-sidebar :deep(.dashboard-nav svg) { flex-shrink: 0; }
.android-phone-sidebar :deep(.dashboard-nav .nav-count) { font-size: .75rem; }
.android-phone-sidebar :deep(.branch-status strong) { font-size: .875rem; }
.android-phone-sidebar :deep(.branch-status small) { font-size: .8125rem; }
</style>
