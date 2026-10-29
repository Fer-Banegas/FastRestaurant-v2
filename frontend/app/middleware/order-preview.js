export default defineNuxtRouteMiddleware(() => {
  if(import.meta.server)return
  const {canPreviewOrder}=usePermissions()
  if(!canPreviewOrder.value)return navigateTo('/dashboard')
})
