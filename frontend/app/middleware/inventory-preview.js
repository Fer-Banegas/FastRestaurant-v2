/* Este archivo reúne el funcionamiento de inventario vista previa. */
export default defineNuxtRouteMiddleware(()=>{
 if(import.meta.server)return
 const {canPreviewInventory}=usePermissions()
 if(!canPreviewInventory.value)return navigateTo('/dashboard')
})
