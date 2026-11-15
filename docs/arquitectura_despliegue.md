# Arquitectura de despliegue de FastRestaurant v2

Decisión del propietario registrada el 23/10/2026. FastRestaurant v2 será un sistema comercial instalado en servidores de restaurantes y hoteles reales. Todo desarrollo futuro debe considerar portabilidad, instalación, operación y mantenimiento mediante despliegues reproducibles.

Esta entrega establece decisiones y criterios; no instala infraestructura. Conserva [AGENTS.md](../AGENTS.md), las [reglas v2](reglas_negocio_v2.md) y la [arquitectura de datos](arquitectura_datos_v2.md). La preparación documental no acredita que el sistema esté listo para producción. La [lista de verificación](checklist_preparacion_produccion.md) distingue trabajo existente de pendientes.

## Arquitectura actual revisada

| Componente | Estado observado en archivos |
| --- | --- |
| Backend | Node.js 24, Express 5, JavaScript ES Modules, pnpm y `pg` con Pool. `src/app.js` crea Express; `src/server.js` carga entorno, valida destino/identidad/versión PostgreSQL y abre HTTP. Autenticación y consultas/recepciones/ubicaciones de inventario tienen integración dentro del alcance documentado, principalmente en test. |
| Configuración backend | Variables `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`; `HOST` y `PORT` configurables, predeterminados locales 127.0.0.1 y 3000. Carga `.env` relativo al módulo y acepta entorno externo. |
| Ciclo de vida backend | Cierre mediante SIGINT/SIGTERM, servidor HTTP y pool, con límite de 10 segundos. `pnpm dev` observa cambios; `pnpm start` ejecuta sin observador. Ninguno instala un supervisor de producción. |
| Frontend | Nuxt 4/Vue 3 y JavaScript. Login responsive en `/login` con autenticación real y sesiones mediante API. Estilos, SVG e imagen WebP locales. Scripts de desarrollo, compilación y previsualización presentes. |
| Integración frontend/API | Todavía no existe; no hay dirección de API configurada en `runtimeConfig`. No es un defecto del login visual, pero queda pendiente antes de integrar. |
| PostgreSQL | PostgreSQL 18; 92 tablas de negocio y `schema_migrations` en las dos bases autorizadas, según la validación previa. SQL 001–003 y ejecutor versionado. Esta revisión no abrió conexiones ni repitió pruebas de base. |
| Móvil | Flutter/Dart previsto para Android/iOS, mediante la misma API; sin acceso directo a PostgreSQL. |

Referencias operativas actuales: [backend](../backend/README.md), [frontend](../frontend/README.md), [migraciones](../database/postgresql/README.md) y [evidencia PostgreSQL](validacion_postgresql_v2.md). Los informes históricos de una entrega conservan su alcance y fecha; no describen necesariamente el estado posterior del backend o frontend.

## Destinos y requisitos de servidor

El desarrollo continuará inicialmente en macOS. La primera versión funcional se probará en otro equipo Windows; se validará después el destino Linux. No se fija compatibilidad por el solo hecho de usar JavaScript o contenedores.

| Destino | Estrategia |
| --- | --- |
| macOS | Desarrollo actual; las rutas y herramientas particulares del equipo no deben convertirse en requisitos del producto. |
| Windows de escritorio | Primera prueba de portabilidad. Verificar instalación limpia, compilación, señales/cierre, permisos de archivos y recursos locales. Evaluar Docker Desktop únicamente donde edición, virtualización y condiciones de uso lo permitan. |
| Linux compatible | Destino preferido de producción: Docker Engine y Docker Compose, con contenedores Linux. Verificar distribución, arquitectura CPU e imágenes elegidas. |
| Windows Server | Evaluar una máquina virtual Linux soportada con Compose, un servidor Linux separado en la LAN, o instalación nativa como servicios Windows de Node/Nuxt y PostgreSQL 18. Selección y pruebas específicas pendientes; no asumir imágenes Linux ejecutables como contenedores Windows. |

Docker Desktop no está soportado en Windows Server, según la [documentación oficial de Docker](https://docs.docker.com/desktop/setup/install/windows-install/). Una VM requiere revisar compatibilidad del hipervisor, recursos, licencias y responsabilidades de mantenimiento; la alternativa nativa requiere procedimientos de servicio, actualizaciones y respaldo propios.

Antes de dimensionar, medir concurrencia, volumen de datos, reportes e impresión. CPU, RAM, espacio de disco y retención deben establecerse con esas pruebas; no se promete un mínimo arbitrario. El servidor necesita almacenamiento fiable, LAN estable, control horario, permisos administrativos de instalación y espacio para datos y recuperación. Evaluar protección eléctrica y capacidad de arrancar sin una sesión interactiva.

## Arquitectura futura preferida

Un servidor compatible alojará servicios separados para Nuxt compilado, backend Node y PostgreSQL 18, coordinados mediante Docker Compose. Se contemplará un proxy inverso para HTTPS y una dirección de acceso estable en la LAN. No se crea ningún Dockerfile, Compose o contenedor en esta entrega.

Los clientes acceden al frontend/API mediante el servidor. PostgreSQL queda en una red interna y no se expone directamente a teléfonos, tabletas ni navegadores. Los nombres internos de servicios se resuelven dentro de esa red; no se publican como dirección de API del navegador. El futuro proxy puede ofrecer un mismo origen para web/API; la decisión concreta de rutas y seguridad queda pendiente de integración.

Preparar imágenes versionadas, versiones de herramientas controladas, instalación conforme a lockfiles y manifiesto de versión/configuración. No utilizar `pnpm dev` ni servidores de previsualización como servicio productivo. No montar el código del equipo del desarrollador como requisito de ejecución.

La política de reinicio automático debe cubrir fallos de proceso y arranque del host; probarla con cierres y reinicios reales. Añadir posteriormente comprobaciones de disponibilidad y preparación, espera limitada de dependencias y recuperación de conexiones. Un estado de salud fallido no equivale por sí solo a un reinicio automático; son mecanismos que deben diseñarse y probarse por separado. Docker distingue las [políticas de reinicio de servicios](https://docs.docker.com/engine/containers/start-containers-automatically/) de otras comprobaciones.

## Configuración y portabilidad

Toda configuración de instalación debe venir del entorno y validarse al arrancar. Mantener separados desarrollo, pruebas y producción. Las credenciales actuales no se cambian ni se copian como valores de producción.

- Backend: conservar parámetros PostgreSQL y host/puerto configurables; separar secretos del paquete y del repositorio.
- Frontend: preparar posteriormente configuración pública de la dirección de API y privada para operaciones de servidor si las necesita. Solo valores aptos para el navegador podrán ser públicos; ninguna contraseña PostgreSQL o token privado.
- Archivos: rutas relativas o resueltas desde módulos, directorios de datos configurables y permisos explícitos; no rutas absolutas de macOS, letras de unidad ni herramientas de shell exclusivas como requisito del producto.
- Dependencias: conservar Node 24, PostgreSQL 18 y el stack aprobado; evitar nuevas dependencias del SO sin necesidad. Probar mayúsculas/minúsculas, separadores, finales de línea y arquitectura CPU.

Los predeterminados locales del backend son configurables y adecuados al desarrollo. En contenedores se deberá configurar la escucha en una interfaz accesible desde su red; no modificar ahora el código ni abrir puertos del equipo.

## Operación LAN e internet

La operación principal deberá continuar cuando falle la conexión a internet y la LAN/servidor sigan disponibles. Usar dirección estable del servidor, resolución de nombres local, puertos configurables y reglas de firewall limitadas. Planificar HTTPS, distribución de confianza/certificados y renovación sin imponer conectividad externa permanente.

No confundir falta de internet con falta de acceso al servidor: no se autoriza almacenar operaciones autónomas en clientes ni implementar sincronización offline. Ante respuesta perdida, la futura API deberá resolver la operación por su identidad estable antes de repetirla, conforme a las reglas de inventario y pagos.

El login actual utiliza recursos locales y no integra servicios externos. Descarga inicial de herramientas, paquetes, imágenes y actualizaciones puede necesitar internet o un paquete previamente preparado. Futuras integraciones externas deberán declarar dependencia, degradación y recuperación; no se presuponen procesadores de pago, mensajería ni servicios en la nube disponibles sin conexión.

## Impresoras térmicas locales

Preparar un límite de integración entre los trabajos/intentos de impresión ya modelados y el transporte físico. Posteriormente evaluar impresoras de red, USB y puentes de impresión locales según equipo, protocolo, codificación, papel y corte. USB o drivers del host pueden requerir una alternativa fuera del contenedor y pruebas específicas por SO.

La aplicación no debe asumir acceso del navegador a una impresora térmica ni que enviar bytes demuestra impresión física. Conservar estado desconocido, control de reintentos y advertencia de duplicados. Un fallo de impresión no revierte ni determina confirmación de pedidos o pagos. No se elige biblioteca, driver o hardware en esta tarea.

## Persistencia y migraciones

PostgreSQL tendrá un volumen o directorio persistente independiente de los contenedores y de los artefactos de aplicación. Reiniciar, actualizar o recrear frontend/backend no debe perder datos. Definir ubicación real, propietario, capacidad, vigilancia de espacio y procedimiento para reutilizar el almacenamiento. Un volumen no sustituye un respaldo.

Las migraciones deberán poder crear la estructura en una base de producción vacía y actualizar una existente, preservando datos e historial. Mantener orden, hashes, exclusión concurrente y validación explícita de identidad; no editar SQL aplicado ni reconstruir para actualizar. Ejecutar migraciones como paso controlado de instalación/actualización antes de declarar el servicio preparado, no desde cada réplica indiscriminadamente.

**Límite actual:** backend y utilidades de base permiten solo `fastrestaurant_v2_dev` y `fastrestaurant_v2_test`, con el rol actual. El ejecutor requiere además `backend/.env`. Antes de producción se deberá autorizar expresamente el nuevo destino, adaptar esas validaciones y la configuración externa del ejecutor, probar instalación vacía/actualización con datos y separar rol migrador de ejecución. Este documento no habilita una base nueva ni debilita esas protecciones.

## Respaldos y restauración

Definir responsables, frecuencia, retención y objetivos de pérdida máxima de datos (RPO) y tiempo de recuperación (RTO) con el cliente. Planificar copias automáticas, cifradas, control de acceso y al menos una copia fuera del equipo/volumen principal. Vigilar ejecuciones fallidas y disponibilidad de claves de recuperación.

Evaluar respaldos lógicos con herramientas PostgreSQL 18 y recuperación física/WAL si los objetivos lo requieren. Conservar también los elementos necesarios para reconstruir roles/permisos autorizados, configuración y archivos persistentes del sistema. No copiar sin coordinación un directorio de datos activo como supuesto respaldo consistente. PostgreSQL documenta las alternativas y sus condiciones en [Backup and Restore, versión 18](https://www.postgresql.org/docs/18/backup.html).

Un respaldo se acepta tras restaurarlo en un destino aislado autorizado, comprobar versión/esquema, integridad, datos y arranque, y medir tiempos. No ejecutar ensayos sobre las bases actuales sin autorización. La automatización de respaldos y el procedimiento detallado requieren revisión posterior; no se implementan aquí.

## Actualizaciones y recuperación

Cada versión debe incluir artefactos identificables, requisitos, migraciones y compatibilidad entre aplicación/esquema. Probar primero la actualización sobre copia restaurada con datos representativos, respaldar, definir ventana de mantenimiento y aplicar comprobaciones posteriores. Preservar configuración y datos al reemplazar binarios o imágenes.

No actualizar automáticamente la versión mayor de PostgreSQL. Una actualización de motor necesita procedimiento y pruebas propios. Volver a una imagen anterior no revierte una migración: evaluar compatibilidad y, si hace falta restaurar, detener escrituras y gestionar los datos posteriores al respaldo. No prometer reversión sin pérdida ni usar migraciones destructivas como mecanismo general.

Preparar procedimientos para caída de proceso, reinicio de servidor, base no disponible, disco lleno, fallo de LAN, impresora inaccesible y restauración completa. Conservar logs con rotación, diagnósticos sin secretos y auditoría funcional; probar que los servicios se recuperen sin VS Code, pgAdmin ni intervención permanente del usuario.

## Instalación e hitos posteriores

1. Completar y aprobar una primera versión funcional antes de ofrecerla como producto operativo; la autenticación ya existe, pero varios módulos siguen como vista previa.
2. Probar portabilidad en otro Windows y después el entorno Linux seleccionado, registrando versiones, hardware y resultados.
3. Implementar y probar Compose cuando se autorice: redes, persistencia, configuración, reinicios, salud, migraciones controladas y recuperación.
4. Preparar procedimientos o scripts de instalación por destino que validen requisitos y no sobrescriban datos existentes.
5. Evaluar un instalador automatizado o gráfico que coordine esos procedimientos; no sustituirá las pruebas específicas de Windows Server/Linux.

La instalación deberá parametrizar restaurante/sucursales, red, puertos, identidad de base, primer administrador autorizado, impresoras y ubicaciones cuando sus flujos existan. No precargar credenciales universales ni usuarios ficticios. El diseño del instalador no autoriza implementar ahora esos flujos.

## Pendientes detectados en la revisión

- No se han probado instalación/compilación ni señales de cierre en Windows/Linux; el uso de señales deberá validarse con el supervisor elegido en cada destino.
- Backend y migrador rechazan producción deliberadamente; rol actual propietario y configuración local del ejecutor deben adaptarse mediante otra tarea autorizada.
- API Nuxt y autenticación ya integradas; falta completar y validar la operación productiva y las comprobaciones de salud por instalación.
- No existen infraestructura Compose, supervisión productiva, proxy/HTTPS, políticas de respaldo ni procedimiento de restauración implementados.
- Falta dimensionamiento, paquete reproducible de instalación y pruebas con impresoras reales.

No se detectó una ruta absoluta del equipo de desarrollo en los archivos de arranque revisados; las rutas locales de informes históricos no son requisitos de ejecución. Esta revisión es documental y no certifica todo el árbol ni la portabilidad de dependencias transitivas.

Preparación de dirección estable, soporte y CI vigente: [red y actualizaciones](red_soporte_actualizaciones_v2.md). El registro de instalación no configura la red; no hay despliegue automático ni soporte remoto activos.
