<script setup>
definePageMeta({ middleware: ['auth', 'inventory-preview'] })
useHead({ title: 'Configuración | FastRestaurant' })
const { session } = useAuth()
</script>

<template>
  <EstructuraSistema v-if="session" view="configuracion" :show-search="false">
    <main class="management-main">
      <header class="management-heading">
        <div>
          <h1><IconoAplicacion name="settings" />Configuración</h1>
        </div>
      </header>
    </main>
  </EstructuraSistema>
</template>
