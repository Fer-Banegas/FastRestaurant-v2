/* Este archivo reúne el funcionamiento de inventario read. */
export default defineNuxtRouteMiddleware(()=>{
 if(import.meta.server)return
 const {canReadInventory}=usePermissions()
 if(!canReadInventory.value)return navigateTo('/dashboard')
})
