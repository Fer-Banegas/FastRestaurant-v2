# Catálogo persistente de pruebas

Autorización del propietario: guardar categorías e insumos reales exclusivamente en `fastrestaurant_v2_test` e importar íntegramente la vista previa existente. La importación anterior no llegó a ejecutarse. El 19/11/2026 se verificó: cero categorías, cero insumos, cero ubicaciones, siete proveedores y cero respaldos de importación en PostgreSQL.

## Persistencia

Migraciones aditivas 016/017, compartidas en estructura con dev. Sin copiar datos ni permisos a dev. `configuracion_categorias_insumos` conserva la configuración por modalidad; la categoría común conserva su identidad. Los insumos mantienen categoría y modalidad. `minimos_catalogo_insumos` conserva el mínimo de la sucursal aunque aún no existan ubicaciones; crear una ubicación aplica esos mínimos a sus políticas. No se crean existencias, recepciones ni movimientos al guardar fichas.

Indicaciones de conservación y observaciones se almacenan por separado. Categorías: alta con `inventario.recibir`, edición/inactivación con `inventario.insumos.editar`; lectura con `inventario.ver`. Identidad de empresa/sucursal desde la sesión, destino test verificado en cada transacción y sin nuevas concesiones de permisos.

## Recuperación de vista previa

Los registros antiguos usaban `sessionStorage`, separado por origen (protocolo, host y puerto) y pestaña. Reiniciar PostgreSQL no elimina registros confirmados; cambiar de puerto, host o pestaña no permite leer automáticamente aquella vista previa.

La pestaña original puede conservar sus datos. Al montar Categorías, la aplicación busca su clave existente y, si hay registros, conserva una copia local y llama a `/api/inventario/catalogo/importar`. El servidor confirma primero un respaldo JSON íntegro en `importaciones_catalogo_preview`; después importa categorías e insumos en una única transacción. La huella SHA-256 y el resultado hacen idempotente el reintento del mismo contenido. Un fallo revierte toda la importación y conserva el respaldo. No se borra la vista previa hasta confirmar la importación y refrescar el catálogo real.

No afirmar recuperación si la tabla de respaldos está vacía y no se ha verificado la pestaña original. No recrear productos desde capturas ni restaurar eliminaciones previamente autorizadas como si fueran datos nuevos.

## Verificación

`cd backend` y `node --test tests/catalog-persistence.test.js`: prueba con PostgreSQL test y ROLLBACK; verifica categorías por modalidad, insumos homónimos entre modalidades, mínimo sin ubicaciones, indicaciones, lectura y edición sin movimientos. Compilación Nuxt con directorio temporal independiente. Migraciones verificadas con el ejecutor oficial.

La recuperación de los datos de la pestaña original requiere confirmación final contra conteos y respaldo de PostgreSQL; no se considera concluida solo por publicar el formulario o por una captura visual.

## Recuperación completada el 19/11/2026

La recarga de la pestaña original importó 19 configuraciones de categorías y 68 insumos. Respaldo íntegro e idempotente en `importaciones_catalogo_preview`, id `56365c3c-5cda-464a-9833-3794d185ddc0`. Se conciliaron nombres, descripciones, indicaciones, modalidad, perecedero y mínimos contra el contenido original sin diferencias.

Por confirmación expresa posterior del propietario se restauraron cinco ubicaciones desde el respaldo del 17/11/2026, conservando sus ids, códigos, modalidades y demás campos. No se corrigieron por deducción nombres o clases históricas. Estado anterior y catálogo importado respaldados en `tmp/respaldos/2026-11-19T23-10-45.098Z/`, con huella SHA-256. Se aplicaron los mínimos importados a sus políticas sin crear existencias ni movimientos; ambos conteos permanecieron en cero.

El frontend permanece en puerto 3001, backend en 3000 y PostgreSQL en 5432. Los proveedores eran persistentes y por eso sobrevivieron al reinicio. Las antiguas categorías e insumos no estaban importados hasta recuperar la pestaña original. La fuente operativa desde esta recuperación es PostgreSQL, no sessionStorage.

## Verificación posterior de persistencia

Se ampliaron las pruebas reversibles para alta y edición de categorías, insumos y ubicaciones. Pasaron nueve pruebas de catálogo/mínimos y compilación Nuxt. Se eliminaron las escrituras de edición local de insumos pendientes: requieren importación antes de editar. Los errores de categoría se muestran dentro del formulario.

Se cerró el pool y se abrió otro independiente: los conteos y huellas de 19 configuraciones de categorías, 68 insumos y 5 ubicaciones fueron idénticos. `fsync` y `synchronous_commit` están en `on`. No se apagó físicamente el equipo ni se interrumpió PostgreSQL; la comprobación acredita registros confirmados y lectura independiente, sin prometer recuperación de formularios no guardados.

## Ubicaciones solo con ingresos (19/11/2026)

Por instrucción posterior del propietario, configurar mínimos no asigna insumos a ubicaciones. El resumen y detalle parten exclusivamente de posiciones en `existencias`; no incorporan productos solo por políticas. Crear ubicaciones tampoco crea políticas. El mínimo central se consulta al mostrar un producto recibido y en el formulario de recepción. Editar el mínimo no crea nuevas vinculaciones. Las posiciones con saldo agotado siguen visibles como sin stock para conservar el seguimiento.

Se inactivaron con auditoría 340 políticas automáticas sin posiciones, sin eliminarlas. Respaldo en `tmp/respaldos/2026-11-19T23-24-35.465Z/`. Se conservaron 19 categorías, 68 insumos y la huella íntegra de los mínimos; existencias y movimientos siguen en cero. Las cinco ubicaciones muestran cero insumos hasta registrar ingresos reales.

## Flujo de ingreso de inventario

Selección de catálogo por modalidad y conservación de la ubicación. La conservación se exige para productos seleccionados del catálogo también al confirmar en el servidor, independientemente del indicador histórico que permitía omitirla en la maqueta. Los saldos se consultan por insumo y ubicación, sin usar la última recepción como saldo. Proyección con decimales exactos y conversión de empaques a unidades individuales; no duplica el contenido de las porciones. Antes de revisar se refrescan catálogo y ubicaciones. Cero se muestra como sin stock.

Pruebas: `inventory-receipt-state.test.js`, `inventory-receipt-flow.test.js` e `inventory-receipt-storage-mode.test.js`: cuatro pruebas, incluyendo primera recepción, reposición, independencia entre ubicaciones y rechazo de modalidad/conservación incompatible. Las pruebas PostgreSQL terminan en ROLLBACK y no representan una carga del usuario.

## Tres tipos de conservación

Ampliación expresa del propietario: categorías e insumos permiten seleccionar de uno a tres tipos distintos. No se agregan tipos automáticamente. Migración 018 aplicada y verificada en test/dev, sin copiar datos. Se mantiene nullable la columna histórica de insumos para no reinterpretar fichas antiguas; altas y ediciones por API exigen al menos un tipo. La configuración de categorías sigue siendo obligatoria. Pruebas de servicio y PostgreSQL con ROLLBACK: admiten uno, dos y tres; rechazan vacío, duplicados y tipos desconocidos. Huellas de las selecciones existentes de 68 insumos y 19 categorías idénticas antes y después.

## Insumos para recetas (22/11/2026)

El selector de recetas consulta exclusivamente existencias disponibles con unidad base PORCION en ubicaciones activas finales porcionadas o mixtas de la sucursal de sesión. Excluye cantidades reservadas, lotes bloqueados/vencidos y fichas sin existencias. El costo por porción pondera las cantidades disponibles de esos lotes; un costo ausente no se sustituye por cero. No convierte productos en libras en porciones ni registra producción.

Camarones 6unidades, Tostones, Rice and Beans y Ensalada verde pertenecen al catálogo recuperado el 19/11, pero la revisión del 22/11 encontró cero lotes y posiciones para esas fichas. Se conservan en catálogo; dejan de ofrecerse en recetas mientras no tengan porciones disponibles. Los camarones en bruto son una ficha distinta.

Las etiquetas, controles y avisos de cada ingrediente ocupan filas explícitas independientes para mantener alineados el selector, las porciones y quitar en escritorio, tablet y móvil. Pruebas: `recipe-cost.test.js`, `recipe-inventory-catalog.test.js` (lectura transaccional de test sin escrituras) y compilación Nuxt.
