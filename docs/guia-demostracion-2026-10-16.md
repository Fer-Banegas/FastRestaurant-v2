# Demostración FastRestaurant — 16 de octubre de 2026

Entrega preparada el 15/10/2026. Alcance autorizado: Login, Dashboard, Mesas, Nueva orden e Inventario. Se conservan el marco, colores y navegación del frontend existente. En el checkout recibido, Mesas, Nueva orden e Inventario eran pantallas de reserva; ahora tienen vistas funcionales o demostrativas dentro de ese marco.

## Qué funciona y qué es demostrativo

| Pantalla | Estado |
|---|---|
| Login | Autenticación real local, sucursal real, cierre de sesión, validación de sesión y rutas protegidas |
| Dashboard | Nombres reales e indicadores calculados desde el inventario de PostgreSQL. No muestra ventas/caja ficticias |
| Mesas | Vista superior, filtros Disponible/Ocupada/Reservada, selección y modal. Distribución y estados de ejemplo, identificados como demo; no persistencia |
| Nueva orden | Mesa demo, catálogo real de productos/platillos, cantidades, observaciones y resumen orientativo. Sólo borrador en memoria, sin confirmación, reserva ni descuento de stock |
| Inventario | Altas/ediciones, existencias independientes, entradas, salidas/consumos, desperdicios, ajustes gerenciales, mínimos, historial y rectificaciones vinculadas, con API/PostgreSQL |

No se crearon productos ni ventas ficticias en desarrollo. Las evidencias guardadas en evidencias-demo/ corresponden a pruebas aisladas en fastrestaurant_test; el esquema y credenciales efímeros se eliminaron al terminar. “Datos reales” en esas capturas significa persistencia PostgreSQL del entorno de prueba, no existencias de su negocio.

## Estado del alta

Se verificó un usuario real creado por el procedimiento interactivo del usuario, configuración presente de AUTH_SESSION_TTL_SECONDS, sucursal visible en Login y los cuatro permisos de inventario concedidos al rol Administrador. No se leyó ni mostró su contraseña ni se insertó una contraseña por defecto. El usuario confirmó que inició sesión y entró al Dashboard real durante esta entrega. El catálogo de desarrollo estaba vacío al verificarlo; se debe cargar explícitamente desde Inventario.

La contraseña se introduce sin eco en la terminal durante bootstrap: no ver letras ni asteriscos es normal. No repita el alta si ya existe restaurante. No comparta .env ni credenciales.

## Cómo iniciar

PostgreSQL debe estar disponible; ya se verificó conexión. En dos terminales:

```sh
cd /Users/fernandobanegas/Proyectos/fastrestaurant-project/backend
npm run dev
```

```sh
cd /Users/fernandobanegas/Proyectos/fastrestaurant-project/frontend
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Abra **http://127.0.0.1:5173/login**. Vite envía /api al backend http://127.0.0.1:3001 sin exponer DATABASE_URL al navegador. No requiere variables privadas en frontend. Si un puerto está ocupado, compruebe si ya es el servidor del proyecto; utilice esa instancia o deténgala con Ctrl+C en su terminal antes de iniciar otra. No acepte silenciosamente otro puerto porque CORS y la URL de presentación están configurados para 5173.

Si cambia .env, reinicie backend. La duración de sesión se toma de AUTH_SESSION_TTL_SECONDS (60..86400); sin configuración válida se rechaza login con 503. La elección definitiva de política de sesión sigue pendiente. El token vive en memoria, nunca localStorage/sessionStorage: recargar, cerrar pestaña o una recarga completa de desarrollo exige volver a iniciar sesión. No recargue innecesariamente durante la presentación.

Si faltara alta en una instalación nueva, después de migrar use `npm run identity:bootstrap` desde backend e introduzca los datos/contraseña localmente. Si se agregó inventario a un restaurante ya existente, `npm run db:seed:access -- RESTAURANT_UUID` prepara permisos de forma idempotente, sin restituir concesiones retiradas.

## Recorrido recomendado

1. Login: seleccionar sucursal, ingresar usuario y contraseña propios. Debe abrir Dashboard con nombres reales.
2. Dashboard: mostrar acceso a las cuatro áreas internas. Indicadores pueden estar en cero porque no hay datos inventados.
3. Inventario: registrar un platillo y un ingrediente con su unidad. Se crean con existencia cero. Registrar una entrada con cantidad y motivo para cada uno. Si usa datos de presentación, incluir “DEMO” en nombre/motivo y explicar que son datos cargados deliberadamente en desarrollo, no existencias operativas reales.
4. Editar nombre, precio de referencia o umbral de un producto. Cambiar disponibilidad manual si quiere mostrar agotado; registrar entrada no quita un agotado manual. Umbral de porciones inicial 3, configurable; ingredientes con mínimo propio. Alertas de ingredientes se presentan a Gerente/Administrador.
5. Registrar una salida y consultar historial. Para ajuste, elegir “Ajuste por conteo físico”: ingresar el saldo físico verificado, no el delta; requiere rol gerencial y permiso. Si hubo movimiento desde que consultó, el servidor rechaza por versión y pide verificar. El reporte conserva autorización informática y espacio para firma manuscrita; no hay firma electrónica ni integración de impresoras.
6. Si necesita corregir un movimiento, usar Rectificar en su historial: crea movimiento nuevo vinculado al anterior. Para ajuste, ingrese el conteo físico correcto y motivo. Nunca se edita/elimina el original. Verifique cantidades antes de presentar.
7. Mesas: mostrar etiqueta de demostración, estados y distribución superior. Seleccionar una mesa y abrir el modal. No se ocupa/reserva una mesa real.
8. Nueva orden: desde el modal, seleccionar productos del catálogo que tengan porciones y disponibilidad, cambiar cantidades y añadir observaciones. Mostrar que “Confirmación no habilitada” está desactivado: no se guardó pedido, no se reservaron porciones y no se ejecuta cocina.
9. Volver a Inventario: comprobar que el borrador no descontó existencias. Volver a Dashboard para indicadores actuales.
10. Cerrar sesión y comprobar que las áreas internas regresan al Login.

## Tablas y migraciones

001 original permanece en historial. 002 hace rename controlado de las nueve tablas de identidad y columnas; 003 incorpora inventario; 004 añade protección de altas repetidas/índices; 005 añade FK de rectificación al mismo objetivo. Todas aplicadas mediante migrador Sequelize/Umzug, sin sync ni renombrado manual. Repetir db:migrate no duplica.

| Anterior | Actual |
|---|---|
| restaurants | restaurantes |
| branches | sucursales |
| users | usuarios |
| roles | roles (columnas traducidas) |
| permissions | permisos |
| role_permissions | roles_permisos |
| user_branch_roles | usuarios_sucursales_roles |
| audit_events | eventos_auditoria |
| auth_sessions | sesiones_autenticacion |

Nueve tablas añadidas: productos, productos_sucursales, existencias_porciones, movimientos_porciones, unidades, ingredientes, existencias_ingredientes, movimientos_ingredientes y reportes_diferencias_inventario. **18 funcionales** más SequelizeMeta técnico. El catálogo completo de 100 es referencia de diseño, no 100 tablas instaladas. [Diccionario físico completo y restricciones](modelo-fisico-demo.md), [ER físico](diagrama-demo.md).

## Verificación ejecutada

- Backend: npm run check; npm test con **30 pruebas aprobadas, cero fallos y cero omitidas**, PostgreSQL real.
- Migración desde vacío, ejecución concurrente, repetición y rollback exclusivamente temporal; renombrado conserva IDs/hashes/relaciones/historial.
- Login/expiración/logout/bloqueo, permisos y aislamiento de restaurante/sucursal; SQL directo contra restricciones; operaciones sensibles y auditoría atómicas.
- Inventario independiente de ingredientes/porciones, decimales exactos, reintentos idempotentes, salidas concurrentes sin saldo negativo, versión obsoleta rechazada, ajuste gerencial, reporte e historiales inmutables, rectificaciones vinculadas.
- Frontend: npm run lint y npm run build correctos.
- Navegador: recorrido aislado Login → Dashboard → Inventario (crear, entrada, editar) → Mesas/modal → Nueva orden (catálogo, cantidades y observación, confirmación bloqueada) → Inventario (saldo intacto) → Logout; acceso directo sin sesión vuelve a Login. Revisión visual móvil y escritorio. No se usaron credenciales reales para esa prueba.
- Arranque Vite y API verificados; GET de sucursales reales respondió 200. Base de prueba sin esquemas fr_test_* remanentes al terminar. No se borró ninguna base ni se modificaron datos de otras bases.

## Archivos de esta entrega

Backend: migraciones 002–005, mapa spanish-names.js, runner de migraciones, repositorio/servicio/rutas de identidad, servicio/rutas de inventario, semillas y bootstrap, app.js, pruebas de integración y README. No se añadieron dependencias.

Frontend: App.jsx/App.css, api.js, auth/session.jsx, Login, Dashboard (Inicio), Mesas, NuevoPedido, Inventario, Header, Sidebar, navigation.js, demo-tables.js, vite.config.js y README. No se implementan las antiguas rutas de módulos fuera de la presentación.

Documentación: este documento, modelo-fisico-demo.md, diagrama-demo.md, evidencias-demo/; notas de estado en modelo-base-datos.md, diagrama-entidad-relacion.md, dependencias-y-conjunto-minimo.md, arquitectura-backend.md, plan-implementacion.md y verificacion-coherencia.md; entradas en historial-diseno.md/trazabilidad-reglas.md. El documento maestro conserva las reglas aprobadas, sin inventar nuevas reglas.

## Límites y riesgos pendientes

Esta es una demostración de desarrollo, no certificación de producción. No hay pedidos/mesas persistidos, pagos/caja/Delivery/Pickup ni impresión de comandas. No se implementan recetas ni conexión automática ingrediente-platillo. Multiubicación, lotes, categorías completas, conversiones, conteos masivos continuos, aprobación por una segunda persona y pedidos transaccionales quedan para ampliación autorizada; el ajuste inicial permite que el gerente autenticado cuente y autorice según K.7.

El dueño PostgreSQL puede alterar DDL: separación de migrador/usuario de ejecución, HTTPS/LAN y respaldo físico/WAL siguen siendo requisitos antes de producción. Continúan los seis avisos moderados transitivos de dependencias ya documentados; no se ejecutó audit fix --force. Ningún cambio en esas políticas se considera aprobado implícitamente.
