// https://nuxt.com/docs/api/configuration/nuxt-config
/* Este archivo reúne las opciones de arranque y conexión de Nuxt. */
const lanHostname = process.env.FASTRESTAURANT_LAN_HOSTNAME?.trim().toLowerCase()

export default defineNuxtConfig({
  buildDir: process.env.NUXT_BUILD_DIR || '.nuxt',
  compatibilityDate: '2025-07-15',
  devtools: { enabled: false },
  devServer: { port: 3001 },
  vite: { server: { allowedHosts: lanHostname ? [lanHostname] : undefined } },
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
