# Documentación vigente de FastRestaurant v2

Vigencia: decisiones expresas del propietario del 23 de octubre de 2026. Consultar primero `../AGENTS.md`.

- [Flujo de impresión](flujo_impresion_v2.md): destinos, colas, estados y formatos de comandas, precuentas y comprobantes.
- [Inventario de revisión de Flutter](inventario_revision_flutter_v2.md): riesgo, alcance y decisiones por archivo del cliente móvil.
- [Inventario de revisión del backend](inventario_revision_backend_v2.md): clasificación por archivo, alcance y decisiones de mantenimiento.
- [Pruebas funcionales pendientes](pruebas_funcionales_pendientes_v2.md): escenarios de validación integral clasificados por prioridad y módulo.
- [Guía de desarrollo y mantenimiento](guia_desarrollo_v2.md): recorrido por el código, cambios en pantallas y seguimiento de solicitudes.
- [Reglas de negocio v2](reglas_negocio_v2.md): reglas consolidadas y garantías de base de datos frente a responsabilidades del backend futuro.
- [Arquitectura de datos v2](arquitectura_datos_v2.md): stack, ámbito, inventario, transacciones, seguridad y decisiones pendientes.
- [Modelo físico v2](modelo_fisico_v2.md): diccionario generado de la estructura realmente instalada y agrupación de tablas.
- [Relaciones físicas v2](diagrama_entidad_relacion_v2.md): diagramas por módulo generados desde las FK instaladas.
- [Validación PostgreSQL v2](validacion_postgresql_v2.md): ejecución, pruebas realizadas, huellas y límites de verificación.
- [Autenticación y dashboard](autenticacion_dashboard_v2.md): integración real de login, sesiones, permisos iniciales, cuentas de desarrollo y alcance del dashboard.
- [Nuevo pedido y carrito](pantalla_nuevo_pedido_v2.md): catálogo de ejemplo, carrito y pasos de datos/revisión de local, delivery y pickup, sin guardar pedidos.
- [Módulo de Mesas](modulo_mesas_v2.md): plano visual, filtros y estados de ejemplo, con navegación al carrito local sin ocupar mesas reales.
- [Diagrama visual completo de inventario](diagramas/inventario/README.md): 40 tablas con todos sus campos, claves y relaciones; SVG, PNG, archivo editable y siete vistas por área.
- [Diagrama entidad–relación de inventario](diagrama_inventario_v2.md): núcleo de tablas, campos principales y cardinalidades; fuente Mermaid disponible en `.mmd`.
- [Ingreso real de inventario en test](registro_recepciones_inventario_v2.md): captura por filas, presentaciones, lotes/vencimientos, permiso de recepción e ingreso transaccional sin duplicados.
- [Inventario: lectura de PostgreSQL](inventario_lectura_postgresql_v2.md): resumen y detalle reales de la base activa, con permiso solo del administrador de pruebas; flujos de escritura pendientes.
- [Inventario: interfaz y formularios](modulo_inventario_visual_v2.md): resumen, insumos/categorías/proveedores locales, carga, revisión y descargas PDF/XLSX de prueba sin modificar existencias.
- [Gestión de usuarios · Fase 3](gestion_usuarios_fase_3_v2.md): asignaciones, estados, protección del último acceso y ensayo aislado.
- [Reportes y usuarios/roles: interfaces](reportes_usuarios_visual_v2.md): reportes ilustrativos con filtros/CSV y edición local de personal, roles y sucursales sin cambiar accesos reales.
- [Configuración e impresoras/dispositivos](configuracion_dispositivos_visual_v2.md): acceso desde perfil y formularios locales, sin conexiones ni impresión real.
- [Organización de componentes](organizacion_componentes_v2.md): módulos, nombres en español y correspondencia con archivos anteriores.
- [Modo claro y oscuro](modo_oscuro_v2.md): preferencia visual, botón compartido y mantenimiento de la paleta.
- [Datos de inventario de prueba en test](inventario_datos_prueba_test.md): 36 insumos por zona, mínimos, lotes, recepciones y validación; independientes de la maqueta visual.
- [Arquitectura de despliegue](arquitectura_despliegue.md): decisiones comerciales, portabilidad, LAN, persistencia y estrategia futura de instalación y operación.
- [Preparación para producción](checklist_preparacion_produccion.md): criterios de aceptación y trabajo pendiente antes de instalar en clientes reales.
- [Operación de migraciones](../database/postgresql/README.md): comandos y protecciones del ejecutor.

El diagrama `diagrama base de datos/Diagrama PostgreSQL FastRestaurant v2.png` es referencia conceptual; la migración y el diccionario vigente corrigen sus ambigüedades. No debe interpretarse su nota «porciones y sus insumos» como un segundo descuento de materias primas.

Los otros Markdown, Word, presentaciones, diagramas y evidencias de demo se conservan íntegros como antecedentes. Sus stacks React/Vite, MySQL/MongoDB, Sequelize/Umzug, rutas de `fastrestaurant-project`, comandos de npm y bases anteriores no son instrucciones de v2. Los conteos de 100 entidades/71 iniciales/29 posteriores y las 18 tablas de demo son históricos. Los requisitos funcionales compatibles que se conservan están recogidos en las reglas v2; las exclusiones antiguas de recetas y la autoaprobación gerencial quedan sustituidas para v2.

Los lineamientos académicos con otros motores no cambian el stack aprobado. La aceptación académica de PostgreSQL frente a aquella rúbrica no se presume; cualquier gestión académica queda fuera de esta entrega.

- [Adaptación de pantallas a tabletas](responsive_tablets_v2.md): composición fluida compartida y límites de desplazamiento.

- [Operación en LAN sin internet](operacion_red_local.md): arranque, alcance y verificación sin conexiones externas.

- [Gestión real de ubicaciones e indicadores](gestion_ubicaciones_inventario_v2.md): altas e inactivación con traslado completo en test; listados reales por estado.

- [Red estable, soporte y actualizaciones](red_soporte_actualizaciones_v2.md): reserva de IP por instalación, preparación multiplataforma y validación CI; acceso remoto y despliegue todavía sin activar.

- [Reinicio del inventario ficticio de test](reinicio_inventario_test.md): respaldo y verificación del reinicio excepcional autorizado el 01/11/2026.

- [Catálogo de insumos: interfaz](catalogo_insumos_visual_v2.md): categorías ilustradas, listados y formulario local sin registro real.

- [Catálogo de proveedores](proveedores_visual_v2.md): integración real en test con Inventario, códigos automáticos, formulario modal y reportes A4.

- [Inventario móvil Android](inventario_movil_android_v2.md): integración del módulo web adaptable en la app Flutter, sesión compartida del mismo origen, formularios, adjuntos, reportes y límites de validación.

- [Salidas documentadas de materia prima](salidas_materia_prima_v2.md): rebaja del origen en test, destino previsto y comprobante con registro manual de resultados.

- [Borradores privados de recepción entre dispositivos](borradores_recepcion_compartidos_v2.md): recuperación de carga por cuenta, sucursal y ubicación, versiones concurrentes y confirmación única.
- [Borradores privados de pedidos y finalización única](borradores_pedido_compartidos_v2.md): continuidad entre dispositivos, aislamiento por cuenta y protección contra envíos repetidos.

- [Auditoría de persistencia del 22/11/2026](auditoria_persistencia_2026-11-22.md): ingresos verificados, caducidad aislada de borradores, menú persistente, evidencia y límites de producción.
