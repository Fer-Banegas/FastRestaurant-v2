/* Este archivo reúne el funcionamiento de cajero. */
export default defineNuxtRouteMiddleware(() => {
  if (import.meta.server) return
  const { canViewCashier } = usePermissions()
  if (!canViewCashier.value) return navigateTo('/dashboard')
})
