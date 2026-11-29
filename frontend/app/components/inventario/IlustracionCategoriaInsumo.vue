<script setup>
/* Este archivo reúne el funcionamiento de ilustracion categoria insumo. */
defineProps({kind:{type:String,default:'otros'}})
const drawings={
 carnes:'M30 39C21 22 44 14 62 22s28 8 29 24-16 30-39 28S17 62 30 39ZM46 34c-10 6-4 21 8 18s14-19 2-20M71 31l5 8M32 59l9 6',
 mariscos:'M87 28c-10-14-38-8-45 7S31 64 48 71s36-1 41-13L73 54l10-10-18-3 6-12ZM42 43l15 8M39 57l14 5M52 72l-8 10M81 25l12-9M79 27l18-2',
 pescados:'M27 48C44 22 73 23 91 48 73 73 44 74 27 48ZM27 48 13 30v36ZM58 30l8-11 9 15M58 66l10 10 7-14M77 44h1',
 lacteos:'M34 22h38l12 18v43H34ZM34 40h50M50 22v18M44 53h29v18H44ZM43 12h29v10',
 bebidas:'M41 12h27v15l11 16v39H30V43l11-16ZM42 51h25v22H42M42 18h25',
 verduras:'M58 35c-20-22-47 4-34 24s30 25 38 13c13 14 36-3 32-21s-22-22-36-16ZM58 35l-3-18 17-5M41 44l-8 11',
 frutas:'M48 35c-17-17-35 7-24 25s24 22 34 13c12 10 31-4 34-23s-20-26-34-15ZM58 35l-2-17M58 24c3-15 17-16 24-11-1 13-13 17-24 11',
 granos:'M30 31h54l8 47H22ZM32 19h50l-5 12H37ZM47 45l12-7 12 7-12 8ZM59 53v16M39 59l5 4M76 58l-4 6',
 condimentos:'M39 15h34v17H39ZM43 32 32 48v34h53V48L69 32ZM42 54h33v19H42M46 23h20',
 limpieza:'M36 17h35v10H36ZM59 27v13l22 13v30H29V53l18-13V27M71 18l14 7M39 57h32v15H39M90 40v-9M85 35h10',
 enlatados:'M30 25c0-10 54-10 54 0v52c0 10-54 10-54 0ZM30 25c0 10 54 10 54 0M30 38h54M30 68h54M50 22h15',
 otros:'M24 32 58 15l34 17v44L58 93 24 76ZM24 32l34 17 34-17M58 49v44M41 24l35 17',
 panificacion:'M25 50c-9-8-3-25 11-23 3-17 34-18 39-2 18-3 25 18 13 26v29H25ZM45 37l-4 13M65 35l-4 15M79 43l-3 9'
}
</script>
<!-- Esta plantilla muestra el funcionamiento de ilustracion categoria insumo. -->
<template><svg viewBox="0 0 116 104" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path :d="drawings[['refrescos','alcoholicas'].includes(kind)?'bebidas':kind]||drawings.otros" fill="currentColor" fill-opacity=".18" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg></template>
