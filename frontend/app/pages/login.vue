<script setup>
/* Este archivo reúne el acceso al sistema con una cuenta de usuario. */
const identifier = ref('')
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const password = ref('')
const remember = ref(false)
const visible = ref(false)
const submitted = ref(false)
/* Conserva los valores de esta parte de la pantalla. Si cambian, también se actualiza lo que se muestra. */
const ready = ref(false)
const notice = ref('')
const storageKey = 'fastrestaurant.remembered-user'
const { login, refresh } = useAuth()
/* Guarda valores que pueden cambiar mientras se usa la pantalla. */
const loading = ref(false)
const branches = ref([])
const branchId = ref('')
const features = [
  { icon: 'orders', tone: 'red', lines: ['Pedidos', 'y mesas'] },
  { icon: 'box', tone: 'amber', lines: ['Inventario', 'y compras'] },
  { icon: 'chart', tone: 'green', lines: ['Reportes', 'en tiempo real'] },
  { icon: 'users', tone: 'blue', lines: ['Multiusuario', 'y permisos'] },
]
/* Mantiene al día los datos de error cuando cambia la información de la que dependen. */
const identifierError = computed(() => submitted.value && !identifier.value.trim())
const passwordError = computed(() => submitted.value && !password.value)
function saveIdentifier() {
  try {
    if (remember.value && identifier.value.trim()) localStorage.setItem(storageKey, identifier.value.trim())
    else localStorage.removeItem(storageKey)
  } catch {
    notice.value = 'No se pudo guardar la preferencia en este navegador.'
  }
}
/* Ejecuta este bloque cuando la pantalla ya está en el navegador. */
onMounted(async () => {
  ready.value = true
  try {
    const saved = localStorage.getItem(storageKey)
    if (saved) { identifier.value = saved; remember.value = true }
  } catch { /* El formulario sigue disponible si el almacenamiento está bloqueado. */ }
  try {
    await refresh()
    await navigateTo('/dashboard')
  } catch (error) {
    if (error.statusCode===401) window.FastRestaurantAndroid?.sesionFinalizada?.()
  }
})
async function submit() {
  if (loading.value) return
  submitted.value = true
  notice.value = ''
  if (identifierError.value || passwordError.value) {
    nextTick(() => document.getElementById(identifierError.value ? 'identifier' : 'password')?.focus())
    return
  }
  loading.value = true
  try {
    await login({ identifier: identifier.value.trim(), password: password.value, ...(branchId.value ? { branchId: branchId.value } : {}) })
    saveIdentifier()
    password.value = ''
    await navigateTo('/dashboard')
  } catch (error) {
    if (error.data?.branches) branches.value = error.data.branches
    else password.value = ''
    notice.value = error.data?.message || error.data?.data?.message || 'No se pudo conectar con el backend. Comprueba que esté encendido.'
  } finally { loading.value = false }
}
/* Define el título que muestra el navegador. */
useHead({ title: 'Iniciar sesión | FastRestaurant', htmlAttrs: { lang: 'es' } })
</script>

<template>
  <main class="login-shell">
    <div class="login-theme-control"><BotonModoOscuro /></div>
    <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
    <section class="presentation" aria-labelledby="presentation-title">
      <!-- Usa el componente Logotipo para el acceso al sistema con una cuenta de usuario. -->
      <Logotipo />
      <div class="presentation-copy">
        <span class="red-rule" aria-hidden="true" />
        <h1 id="presentation-title">Gestiona tu restaurante<br class="desktop-break"> de forma simple y eficiente</h1>
        <p>Pedidos, mesas, inventario, cocina, caja y reportes<br class="desktop-break"> en un solo sistema.</p>
        <ul class="features">
          <li v-for="feature in features" :key="feature.icon">
            <span class="feature-icon" :class="feature.tone"><IconoAplicacion :name="feature.icon" /></span>
            <span>{{ feature.lines[0] }}<br>{{ feature.lines[1] }}</span>
          </li>
        </ul>
      </div>
    </section>
    <!-- Agrupa un bloque de contenido y sus controles dentro de la pantalla. -->
    <section class="form-section" aria-labelledby="login-title">
      <div class="login-card">
        <!-- Encabezado con el título y las acciones que corresponden a esta sección. -->
        <header class="login-header">
          <!-- Usa el componente Logotipo para el acceso al sistema con una cuenta de usuario. -->
          <Logotipo />
          <h2 id="login-title">Bienvenido de nuevo</h2>
          <p>Inicia sesión para continuar</p>
        </header>
        <!-- Formulario de esta sección. Agrupa los campos y ejecuta la acción de guardado o búsqueda al enviarlo. -->
        <form method="post" novalidate @submit.prevent="submit">
          <div class="form-field">
            <label for="identifier">Usuario o correo electrónico</label>
            <div class="input-wrap" :class="{ invalid: identifierError }">
              <IconoAplicacion name="user" />
              <input id="identifier" v-model="identifier" name="username" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="254" @input="branches = []; branchId = ''" placeholder="Ingresa tu usuario o correo" required :aria-invalid="Boolean(identifierError)" :aria-describedby="identifierError ? 'identifier-error' : undefined" @change="saveIdentifier">
            </div>
            <p v-if="identifierError" id="identifier-error" class="field-error">Ingresa tu usuario o correo electrónico.</p>
          </div>
          <div class="form-field">
            <label for="password">Contraseña</label>
            <div class="input-wrap" :class="{ invalid: passwordError }">
              <IconoAplicacion name="lock" />
              <input id="password" v-model="password" name="password" :type="visible ? 'text' : 'password'" autocomplete="current-password" maxlength="256" placeholder="Ingresa tu contraseña" required :aria-invalid="Boolean(passwordError)" :aria-describedby="passwordError ? 'password-error' : undefined">
              <button type="button" class="password-toggle" :aria-label="visible ? 'Ocultar contraseña' : 'Mostrar contraseña'" :aria-pressed="visible" @click="visible = !visible"><IconoAplicacion :name="visible ? 'hidden' : 'eye'" /></button>
            </div>
            <p v-if="passwordError" id="password-error" class="field-error">Ingresa tu contraseña.</p>
          </div>
          <div v-if="branches.length" class="form-field">
            <label for="branch">Sucursal</label>
            <select id="branch" v-model="branchId" class="branch-select"><option value="" disabled>Selecciona una sucursal</option><option v-for="branch in branches" :key="branch.id" :value="branch.id">{{ branch.nombre }}</option></select>
          </div>
          <div class="form-options">
            <label class="remember"><input v-model="remember" type="checkbox" @change="saveIdentifier"> Recordar usuario</label>
            <!-- Botón «Recuperación de contraseña pendiente de implementación». Permite usar esta acción con el ratón o el teclado. -->
            <button class="forgot-password" type="button" disabled title="Recuperación de contraseña pendiente de implementación">¿Olvidaste tu contraseña?</button>
          </div>
          <button class="submit-button" type="submit" :disabled="loading || !ready" :aria-busy="loading">{{ loading ? 'Verificando…' : 'Iniciar sesión' }} <IconoAplicacion name="arrow" /></button>
          <p v-if="notice" class="submit-notice" role="alert">{{ notice }}</p>
        </form>

      </div>
    </section>
  </main>
</template>
