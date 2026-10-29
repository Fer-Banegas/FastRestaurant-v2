export default defineNuxtRouteMiddleware(()=>{
 if(import.meta.server)return
 const {canPreviewInventory}=usePermissions()
 if(!canPreviewInventory.value)return navigateTo('/dashboard')
})
