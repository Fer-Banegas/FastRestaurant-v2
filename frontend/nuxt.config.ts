// https://nuxt.com/docs/api/configuration/nuxt-config
/* Este archivo reúne las opciones de arranque y conexión de Nuxt. */
const lanHostname = process.env.FASTRESTAURANT_LAN_HOSTNAME?.trim().toLowerCase()
const inventoryFullReloadFiles = [
  '/app/pages/inventario/index.vue',
  '/app/pages/inventario/descontar.vue',
  '/app/components/inventario/HistorialActividadInventario.vue',
  '/app/components/inventario/IngresoInventarioTabla.vue',
]

export default defineNuxtConfig({
  buildDir: process.env.NUXT_BUILD_DIR || '.nuxt',
  compatibilityDate: '2025-07-15',
  nitro: { preset: 'node-server' },
  devtools: { enabled: false },
  devServer: { port: 3001 },
  vite: {
    server: { allowedHosts: lanHostname ? [lanHostname] : undefined },
    plugins: [{
      name: 'inventory-full-reload',
      apply: 'serve',
      enforce: 'pre',
      handleHotUpdate({ file, modules, timestamp, server }) {
        if (!inventoryFullReloadFiles.some(path => file.endsWith(path))) return
        // Al omitir la actualización de Vite, invalida las versiones anteriores antes de recargar.
        const invalidated = new Set<typeof modules[number]>()
        for (const module of modules) {
          server.moduleGraph.invalidateModule(module, invalidated, timestamp, true)
        }
        server.ws.send({ type: 'full-reload' })
        return []
      },
    }],
  },
  // Los módulos organizan los archivos; los nombres de componentes no llevan prefijo de carpeta.
  components: [{ path: '~/components', pathPrefix: false }],
  css: ['~/assets/css/main.css', '~/assets/css/dashboard.css', '~/assets/css/order.css', '~/assets/css/order-flow.css', '~/assets/css/tables.css', '~/assets/css/inventory.css', '~/assets/css/management.css', '~/assets/css/dark.css', '~/assets/css/responsive.css', '~/assets/css/legibility.css'],
  runtimeConfig: {
    apiBase: 'http://127.0.0.1:3000'
  },
  routeRules: {
    '/api/**': { cache: false },
    '/dashboard': { ssr: false, headers: { 'cache-control': 'no-store' } },
    '/mesas': { ssr: false, headers: { 'cache-control': 'no-store' } },
    '/inventario': { ssr: false, headers: { 'cache-control': 'no-store' } },
    '/inventario/**': { ssr: false, headers: { 'cache-control': 'no-store' } },
    '/reportes/**': { ssr: false, headers: { 'cache-control': 'no-store' } },
    '/configuracion': { ssr: false, headers: { 'cache-control': 'no-store' } },
    '/configuracion/**': { ssr: false, headers: { 'cache-control': 'no-store' } },
    '/usuarios': { ssr: false, headers: { 'cache-control': 'no-store' } },
    '/pedidos/**': { ssr: false, headers: { 'cache-control': 'no-store' } }
  }
})
