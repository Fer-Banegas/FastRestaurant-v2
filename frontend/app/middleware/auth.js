/* Este archivo reúne el funcionamiento de autenticación. */
export default defineNuxtRouteMiddleware(async () => {
  if(import.meta.server)return
  const {refresh}=useAuth()
  try {await refresh()}
  catch(error){
    if(error.statusCode===401)return navigateTo('/login')
    throw createError({statusCode:503,statusMessage:'No se pudo conectar con el backend. Inícialo y vuelve a intentarlo.'})
  }
})
