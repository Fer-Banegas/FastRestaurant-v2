/* Este archivo reúne el paso de solicitudes de la web hacia la API del servidor. */
export default defineEventHandler(async event => {
  const config=useRuntimeConfig(event)
  const path=event.path
  try {
    return await proxyRequest(event,`${config.apiBase}${path}`,{fetchOptions:{redirect:'manual'}})
  } catch {
    throw createError({statusCode:503,statusMessage:'Backend no disponible',data:{message:'No se pudo conectar con el backend. Comprueba que esté encendido.'}})
  }
})
