export default defineNuxtRouteMiddleware(()=>{
 if(import.meta.server)return
 const {canReadInventory}=usePermissions()
 if(!canReadInventory.value)return navigateTo('/dashboard')
})
