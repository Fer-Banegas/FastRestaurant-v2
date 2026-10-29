# Lista de preparación para producción

Fecha: 23/10/2026. Aplicar junto con la [arquitectura de despliegue](arquitectura_despliegue.md), [AGENTS.md](../AGENTS.md) y las [reglas v2](reglas_negocio_v2.md).

Una casilla marcada identifica una decisión documentada o evidencia previa citada, no certificación productiva. Las casillas pendientes requieren implementación o prueba posterior autorizada. Registrar por cada aceptación versión, destino, responsable, fecha y evidencia, sin credenciales. No marcar pruebas por inferencia desde macOS.

## Decisiones y punto de partida

- [x] Registrar carácter comercial y despliegue reproducible como requisito permanente en AGENTS.md.
- [x] Conservar stack, decisiones funcionales e historia documental.
- [x] Documentar desarrollo macOS, prueba Windows y estrategia preferida Compose/Linux compatible.
- [x] Documentar alternativas específicas para Windows Server.
- [x] Revisar arranque técnico backend y login visual Nuxt mediante sus archivos y documentación.
- [x] Referenciar estructura de 92 tablas de negocio, control de migraciones y 32 pruebas previas en [validación PostgreSQL](validacion_postgresql_v2.md), sin repetirlas en esta tarea.
- [ ] Completar y aprobar primera versión funcional antes de instalar para operación comercial.

## Portabilidad y artefactos

- [ ] Instalar y arrancar en un Windows limpio distinto del equipo de desarrollo.
- [ ] Probar destino Linux y arquitectura CPU seleccionados.
- [ ] Registrar SO/edición, versiones Node 24/PostgreSQL 18/pnpm y dependencias efectivas.
- [ ] Comprobar instalación reproducible con lockfiles y artefactos identificados por versión.
- [ ] Auditar rutas, mayúsculas/minúsculas, permisos y herramientas dependientes del SO.
- [ ] Comprobar arranque sin VS Code, pgAdmin ni sesión interactiva.
- [ ] Medir recursos y concurrencia; definir capacidad y espacio de recuperación por cliente.

## Configuración y seguridad

- [ ] Validar entorno separado para producción, sin secretos en repositorio, logs, imágenes o frontend público.
- [ ] Configurar API Nuxt con separación pública/privada y dirección accesible para clientes LAN.
- [ ] Autorizar expresamente identidad de base y roles de producción; mantener bloqueo de bases ajenas.
- [ ] Separar rol de migraciones y rol de ejecución con mínimos privilegios.
- [ ] Completar autenticación, autorizaciones, aislamiento por empresa/sucursal y auditoría de acciones críticas.
- [ ] Definir gestión segura del administrador inicial sin credenciales universales.
- [ ] Configurar HTTPS/confianza de clientes, firewall y acceso administrativo restringido.

## Servicios y Compose futuros

- [ ] Autorizar previamente implementación de infraestructura; esta entrega no instala Docker.
- [ ] Validar compatibilidad del host y del motor antes de elegir contenedores Linux.
- [ ] Preparar imágenes versionadas de Nuxt/backend/PostgreSQL y red interna.
- [ ] Exponer solo accesos necesarios; evitar PostgreSQL público o accesible directamente por clientes.
- [ ] Configurar volumen persistente PostgreSQL con permisos y capacidad comprobados.
- [ ] Verificar datos tras reinicio del host y recreación/actualización de servicios.
- [ ] Implementar reinicio automático y probar caída de proceso/arranque del host.
- [ ] Implementar y probar salud, preparación, dependencia de base y recuperación de conexiones.
- [ ] Verificar cierre ordenado con el supervisor real y límite de espera suficiente.
- [ ] Para Windows Server, seleccionar y probar VM Linux, servidor Linux LAN o servicios nativos; no asumir soporte de Docker Desktop.

## Migraciones y actualizaciones

- [ ] Adaptar, mediante tarea autorizada, las listas de destinos del backend y ejecutor para producción.
- [ ] Permitir configuración de instalación externa al `.env` local del ejecutor sin alterar credenciales actuales.
- [ ] Crear estructura desde cero en base nueva aislada autorizada, con orden/hashes/historial verificables.
- [ ] Probar repetición y concurrencia sin duplicar migraciones.
- [ ] Probar actualización desde una versión anterior con datos representativos e integridad conservada.
- [ ] Definir compatibilidad aplicación/esquema y ventana de mantenimiento.
- [ ] Respaldar antes de actualizar y comprobar resultado después.
- [ ] Documentar reversión o restauración y tratamiento de escrituras posteriores al respaldo.
- [ ] Definir procedimiento separado para actualizar el motor PostgreSQL.

## LAN e impresión

- [ ] Configurar dirección estable/resolución local del servidor y puertos por entorno.
- [ ] Probar operaciones principales sin internet, conservando LAN y servidor disponibles.
- [ ] Inventariar integraciones externas y comportamiento cuando no estén disponibles.
- [ ] Preparar distribución de paquetes/imágenes para instalaciones sin internet cuando se requiera.
- [ ] Probar reconexión/resolución de operaciones inciertas sin duplicar inventario o pagos.
- [ ] Mantener fuera de alcance autonomía offline/sincronización hasta diseño aprobado.
- [ ] Definir adaptador para impresoras térmicas y probar equipos reales por SO/transporte.
- [ ] Probar papel, caracteres, corte, desconexión, reintentos y estado físico desconocido.
- [ ] Verificar que fallo o reimpresión no cambie confirmación de pedidos/pagos ni duplique operaciones.
- [ ] Verificar pantallas responsive en dispositivos y orientaciones representativos.

## Respaldos, observabilidad y recuperación

- [ ] Acordar RPO/RTO, responsables, frecuencia, retención y destino separado del servidor.
- [ ] Revisar y aprobar automatización antes de implementarla.
- [ ] Proteger respaldos y claves; incluir configuración y archivos persistentes necesarios.
- [ ] Restaurar una copia en entorno aislado autorizado y medir tiempo de recuperación.
- [ ] Verificar datos, esquema, permisos y arranque tras restaurar.
- [ ] Definir vigilancia de disco, fallos, copias y logs con rotación y sin secretos.
- [ ] Ensayar caída de base, pérdida de LAN, disco lleno, reinicio y fallo de impresión.
- [ ] Entregar procedimientos de operación, actualización y recuperación al responsable.

## Instalación y aceptación comercial

- [ ] Elaborar procedimientos por plataforma con comprobaciones previas y conservación de datos existentes.
- [ ] Parametrizar configuración del restaurante y periféricos conforme a flujos aprobados.
- [ ] Evaluar scripts y después instalador automatizado/gráfico, sin asumir compatibilidad universal.
- [ ] Registrar resultados de Windows y Linux, pendientes conocidos y aprobación del propietario.
- [ ] Obtener aceptación de instalación/recuperación antes de usar datos y operaciones comerciales reales.

## Alcance de esta entrega

Solo se actualizan AGENTS.md, el índice y los dos documentos de despliegue. No se modifican backend/frontend, PostgreSQL o migraciones; no se crean contenedores ni funcionalidades; no se realizan instalaciones, commits o push.
