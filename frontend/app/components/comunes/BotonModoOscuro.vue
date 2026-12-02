<script setup>
/* Este archivo reúne el funcionamiento de boton modo oscuro. */
const {theme,toggle}=useColorTheme()
</script>
<!-- Esta plantilla muestra el funcionamiento de boton modo oscuro. -->
<template>
  <button type="button" class="icon-button theme-toggle" :aria-label="theme==='dark'?'Activar modo claro':'Activar modo oscuro'" :title="theme==='dark'?'Activar modo claro':'Activar modo oscuro'" :aria-pressed="theme==='dark'" @click="toggle">
    <span class="theme-icons" aria-hidden="true">
      <Transition name="theme-icon">
        <IconoAplicacion :key="theme" :name="theme === 'dark' ? 'moon' : 'sun'" />
      </Transition>
    </span>
  </button>
</template>

<style scoped>
.theme-icons {
  display: grid;
  place-items: center;
  inline-size: 24px;
  block-size: 26px;
  overflow: hidden;
}
.theme-icons svg { grid-area: 1 / 1; }
@media (prefers-reduced-motion: no-preference) {
  .theme-icon-leave-active {
    transition: transform 200ms ease-in, opacity 180ms ease-in;
  }
  .theme-icon-enter-active {
    transition: transform 260ms 120ms ease-out, opacity 220ms 170ms ease-out;
  }
  .theme-icon-leave-to { transform: translateX(12px) rotate(55deg); opacity: 0; }
  .theme-icon-enter-from { transform: translateX(-12px); opacity: 0; }
}
</style>
