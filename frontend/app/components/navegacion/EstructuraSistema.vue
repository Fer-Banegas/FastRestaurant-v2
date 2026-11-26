<script setup>
const props=defineProps({showSearch:{type:Boolean,default:true},search:{type:String,default:''},searchPlaceholder:{type:String,default:'Buscar pedido, mesa…'},searchLabel:{type:String,default:'Buscar pedido, cliente o mesa'},view:{type:String,default:'todos'},activeCount:{type:Number,default:0}})
const emit=defineEmits(['update:search','select'])
const {session,logout}=useAuth()
const route=useRoute()
const {canPreviewInventory,canReadInventory}=usePermissions()
const menu=ref(null)
const compactNavigation=ref(false)
const sidebarHidden=useState('sidebar-hidden',()=>false)
function toggleSidebar(){sidebarHidden.value=!sidebarHidden.value;try{localStorage.setItem('fastrestaurant.sidebar-hidden',String(sidebarHidden.value))}catch{/* La navegación sigue disponible sin almacenamiento. */}}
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
const initials=computed(()=>(session.value?.usuario.nombre.split(' ').slice(0,2).map(n=>n[0]).join('') || '').toUpperCase())
async function selectView(view){
  menu.value?.close()
  if(view==='activos')return navigateTo('/pedidos/activos')
  if(route.path==='/dashboard')emit('select',view)
  else await navigateTo({path:'/dashboard',query:view==='todos'?{}:{estado:view}})
}
async function signOut(){
  if(leaving.value)return
  leaving.value=true;logoutError.value=''
  try{await logout()}catch{logoutError.value='No se pudo cerrar la sesión. Intenta nuevamente.'}finally{leaving.value=false}
}
</script>
<template>
  <div v-if="session" :class="['dashboard-shell',{'sidebar-hidden':sidebarHidden,'compact-navigation':compactNavigation}]">
    <dialog id="mobile-sidebar" ref="menu" class="mobile-navigation" aria-label="Menú principal" @click="event=>{if(event.target===menu)menu.close()}">
      <button class="icon-button close-menu" aria-label="Cerrar menú" @click="menu.close()"><IconoAplicacion name="close" /></button>
    </dialog>
    <aside :inert="sidebarHidden || compactNavigation" id="desktop-sidebar" class="dashboard-sidebar">
      <Teleport to="#mobile-sidebar" :disabled="!compactNavigation" defer>
        <BarraLateral :session="session" :view="view" :active-count="activeCount" @select="selectView" @navigate="menu?.close()" />
      </Teleport>
    </aside>
    <div class="dashboard-workspace">
      <header class="dashboard-topbar">
        <button type="button" class="icon-button sidebar-toggle" :aria-label="sidebarHidden?'Mostrar barra lateral':'Ocultar barra lateral'" :title="sidebarHidden?'Mostrar barra lateral':'Ocultar barra lateral'" :aria-expanded="!sidebarHidden" aria-controls="desktop-sidebar" @click="toggleSidebar"><IconoAplicacion name="menu" /></button>
        <button class="icon-button mobile-menu-button" aria-label="Abrir menú" aria-haspopup="dialog" aria-controls="mobile-sidebar" @click="menu.showModal()"><IconoAplicacion name="menu" /></button>
        <label v-if="showSearch" class="dashboard-search"><IconoAplicacion name="search" /><span class="sr-only">{{ searchLabel }}</span><input :value="search" type="search" maxlength="100" :placeholder="searchPlaceholder" :aria-label="searchLabel" @input="emit('update:search',$event.target.value)"></label>
        <div class="topbar-actions">
          <NotificacionesCampana v-if="canReadInventory" />
          <BotonModoOscuro />
          <details class="profile-menu">
            <summary :aria-label="`Opciones de ${session.usuario.nombre}`"><span class="avatar">{{ initials }}</span><span class="profile-copy"><strong>{{ session.usuario.nombre }}</strong><small>{{ session.usuario.roles.join(' · ') }}</small></span><IconoAplicacion name="chevron" /></summary>
            <div class="profile-popover"><strong>{{ session.usuario.identificador }}</strong><small>{{ session.empresa }}</small><NuxtLink v-if="canPreviewInventory" to="/configuracion" class="profile-settings-link" @click="event=>event.currentTarget.closest('details')?.removeAttribute('open')"><IconoAplicacion name="settings" />Configuración</NuxtLink><button :disabled="leaving" @click="signOut"><IconoAplicacion name="logout" />{{ leaving ? 'Cerrando…' : 'Cerrar sesión' }}</button><p v-if="logoutError" role="alert">{{ logoutError }}</p></div>
          </details>
        </div>
      </header>
      <slot />
    </div>
  </div>
</template>

<style scoped>
.dashboard-shell.compact-navigation {
  grid-template-columns: minmax(0, 1fr);
}
.compact-navigation > .dashboard-sidebar,
.compact-navigation .sidebar-toggle {
  display: none;
}
.compact-navigation .mobile-menu-button {
  display: grid;
}
</style>
