# Organización de componentes del frontend

Los componentes de `frontend/app/components/` se agrupan por función, con nombres PascalCase en español y carpetas en minúsculas sin acentos para facilitar portabilidad.

- `comunes/`: íconos, logotipo, botón de tema y selector de personas reutilizable.
- `navegacion/`: estructura compartida y barra lateral.
- `inventario/`: formularios, tabla de carga y comprobante.
- `pedidos/`: fotos, opciones, pasos y revisión del pedido.
- `mesas/`: ilustraciones y diálogos de mesas.
- `reportes/`: gráficos y presentación de reportes.
- `configuracion/`: ilustración de impresora.

Las pantallas completas continúan en `app/pages/`; las rutas no cambian. No se crean carpetas vacías: Usuarios tiene su pantalla en `pages/usuarios.vue` y podrá tener componentes de módulo cuando se extraigan piezas reutilizables. Lógica de composables, datos, utilidades, clases CSS y permisos no se renombra en esta tarea.

## Registro y uso en Nuxt

`nuxt.config.ts` declara `components: [{ path: '~/components', pathPrefix: false }]`. Las subcarpetas organizan los archivos, pero el nombre de uso es el del archivo, por ejemplo `<BarraLateral />` o `<FormularioInsumo />`. Los nombres deben ser únicos en todo el árbol para evitar colisiones. Se conserva la carga automática de Nuxt.

Esta reorganización cambia ubicaciones/nombres y sus referencias, no comportamiento ni estilos. No modifica backend, base de datos, dependencias, autenticación, rutas o reglas de negocio. Documentos históricos se conservan.

## Correspondencia anterior y actual

| Nombre anterior | Ruta dentro de components/ |
|---|---|
| `AppIcon.vue` | `comunes/IconoAplicacion.vue` |
| `BrandLogo.vue` | `comunes/Logotipo.vue` |
| `ThemeToggle.vue` | `comunes/BotonModoOscuro.vue` |
| `TableQuantityStepper.vue` | `comunes/SelectorCantidadPersonas.vue` |
| `AppShell.vue` | `navegacion/EstructuraSistema.vue` |
| `DashboardNav.vue` | `navegacion/BarraLateral.vue` |
| `InventoryLoadTable.vue` | `inventario/TablaCargaInventario.vue` |
| `InventoryProductDialog.vue` | `inventario/DialogoInsumo.vue` |
| `InventoryReceiptPreview.vue` | `inventario/ComprobanteInventario.vue` |
| `InventorySupplyForm.vue` | `inventario/FormularioInsumo.vue` |
| `MenuProductPhoto.vue` | `pedidos/FotoProductoMenu.vue` |
| `OrderChannelDetails.vue` | `pedidos/DatosCanalPedido.vue` |
| `OrderFlowSteps.vue` | `pedidos/PasosPedido.vue` |
| `OrderPaymentPreview.vue` | `pedidos/VistaPreviaPagoPedido.vue` |
| `OrderPreviewReview.vue` | `pedidos/RevisionPedido.vue` |
| `ProductOptionsDialog.vue` | `pedidos/DialogoOpcionesProducto.vue` |
| `DiningTableIcon.vue` | `mesas/IconoMesaComedor.vue` |
| `FloorTableIcon.vue` | `mesas/IconoMesaPlano.vue` |
| `TableActionsDialog.vue` | `mesas/DialogoAccionesMesa.vue` |
| `TableActionSummary.vue` | `mesas/ResumenAccionMesa.vue` |
| `PreviewBarChart.vue` | `reportes/GraficoBarras.vue` |
| `ReportsPreview.vue` | `reportes/VistaPreviaReportes.vue` |
| `PrinterIllustration.vue` | `configuracion/IlustracionImpresora.vue` |

## Verificación de la reorganización

Compilación Nuxt satisfactoria y registro generado de componentes con nombres españoles sin prefijos. Comparación del código antes/después: solo cambian referencias a componentes. Pruebas en navegador de ocho pantallas por cinco tamaños con temas claro/oscuro, formularios de inventario y descargas PDF/XLSX (cinco vistas por nueve tamaños), seis diálogos de Mesas por siete tamaños y cliente/mesa con carrito por diez tamaños. Sin errores JavaScript ni componentes sin resolver. Cinco pruebas de decimales/exportación XLSX satisfactorias. No se hicieron commits ni push.

Formulario posterior por zona: `inventario/FormularioMovimientoZona.vue`, compartido por la carga y la solicitud visual de descuento de una ubicación.
