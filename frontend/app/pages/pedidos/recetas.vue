<script setup>
/* El editor de recetas usa el mismo catálogo y los mismos permisos que en Nuevo pedido. */
definePageMeta({
  middleware: ['auth', () => {
    if (import.meta.server) return
    const { canManageMenu } = usePermissions()
    if (!canManageMenu.value) return navigateTo('/dashboard')
  }],
})
useHead({ title: 'Ver / Editar recetas | FastRestaurant' })

const { canManageMenu } = usePermissions()
const route = useRoute()
const editor = ref(null)

onMounted(() => {
  if (typeof route.query.nuevo === 'string') void editor.value?.openNewProduct(route.query.nuevo)
  else editor.value?.focusHeading()
})
</script>

<template>
  <EstructuraSistema v-if="canManageMenu" :show-search="false" view="recetas">
    <ConfiguracionMenuPreview ref="editor" @back="navigateTo('/pedidos/nuevo')" />
  </EstructuraSistema>
</template>
