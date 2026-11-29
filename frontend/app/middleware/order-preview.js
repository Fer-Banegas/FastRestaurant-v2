/* Este archivo reúne el funcionamiento de pedido vista previa. */
export default defineNuxtRouteMiddleware(() => {
  if(import.meta.server)return
  const {canPreviewOrder}=usePermissions()
  if(!canPreviewOrder.value)return navigateTo('/dashboard')
})
