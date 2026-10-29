# Modelo físico vigente de FastRestaurant v2

Generado desde el catálogo PostgreSQL de `fastrestaurant_v2_test` después de las migraciones 001–005. Fecha de actualización: 28/10/2026. Estructura contrastada con desarrollo mediante `migrate.mjs verify`. No representa funcionalidades del backend implementadas.

**92 tablas de negocio + 1 técnica = 93 tablas; 2 vistas; 386 FK; 93 PK; 243 CHECK; 250 restricciones UNIQUE; 752 índices; 22 funciones de integridad; 430 triggers de usuario.** Los índices únicos parciales se cuentan entre índices y no entre restricciones UNIQUE. Las restricciones NOT NULL se describen por columna.

Fuente ejecutable: [migración inicial](../database/postgresql/migrations/001_estructura_inicial.sql), [corrección de validadores](../database/postgresql/migrations/002_correccion_validadores.sql) y [precisión de sanitización](../database/postgresql/migrations/003_precision_sanitizacion_auditoria.sql). Ampliaciones: [presentaciones y recepción](../database/postgresql/migrations/004_presentaciones_recepcion.sql), [integridad de presentación](../database/postgresql/migrations/005_integridad_presentacion.sql). Reglas: [v2](reglas_negocio_v2.md). Arquitectura y responsabilidades pendientes: [datos v2](arquitectura_datos_v2.md). Relaciones: [ER v2](diagrama_entidad_relacion_v2.md).

## Tablas por módulo

| Módulo | Cantidad | Tablas |
|---|---:|---|
| Organización y seguridad | 9 | `empresas`, `sucursales`, `usuarios`, `roles`, `permisos`, `roles_permisos`, `usuarios_sucursales_roles`, `sesiones_usuario`, `configuraciones` |
| Catálogos compras y lotes | 11 | `unidades_medida`, `categorias_insumos`, `insumos`, `equivalencias_unidad`, `proveedores`, `insumos_proveedores`, `compras`, `compras_detalle`, `recepciones`, `recepciones_detalle`, `lotes_insumos` |
| Inventario y traslados | 8 | `ubicaciones_inventario`, `existencias`, `politicas_stock`, `movimientos_inventario`, `traslados`, `traslados_detalle`, `traslados_despachos`, `traslados_recepciones` |
| Conteos y ajustes | 5 | `conteos_inventario`, `conteos_detalle`, `conteos_eventos`, `ajustes_inventario`, `ajustes_inventario_detalle` |
| Menú recetas y producción | 9 | `categorias_menu`, `productos_menu`, `productos_sucursales`, `recetas`, `recetas_ingredientes`, `producciones`, `producciones_detalle`, `porciones_preparadas`, `consumos_pedidos` |
| Mesas y reservas | 6 | `areas_mesas`, `mesas`, `sesiones_mesa`, `sesiones_mesa_mesas`, `reservas`, `reservas_mesas` |
| Pedidos y cocina | 11 | `pedidos`, `pedidos_detalle`, `pedidos_eventos`, `pedidos_revisiones`, `delivery_info`, `pickup_info`, `estaciones_cocina`, `productos_estaciones`, `comandas`, `comandas_detalle`, `cocina_eventos` |
| Catering definido | 2 | `eventos_catering`, `catering_planificacion` |
| Autorizaciones y descuentos | 5 | `autorizaciones_operativas`, `descuentos_solicitudes`, `descuentos_solicitudes_detalle`, `descuentos_aplicados`, `descuentos_asignaciones` |
| Cuentas caja pagos y propinas | 19 | `cuentas`, `cuentas_asignaciones`, `cuentas_eventos`, `metodos_pago`, `cajas`, `cajas_usuarios`, `cajas_metodos_pago`, `turnos_caja`, `intentos_pago`, `intentos_pago_eventos`, `pagos`, `pagos_partes`, `pagos_imputaciones`, `propinas`, `desembolsos_propinas`, `desembolsos_propinas_detalle`, `ajustes_cierre`, `traspasos_efectivo`, `movimientos_caja` |
| Documentos e impresión | 6 | `documentos`, `documentos_detalle`, `impresoras`, `rutas_impresion`, `trabajos_impresion`, `intentos_impresion` |
| Auditoría | 1 | `auditoria_eventos` |
| Control técnico | 1 | `schema_migrations` |

## Convenciones e integridad

Todas las tablas funcionales tienen UUID y fecha de creación. Las dependientes de empresa incluyen claves compuestas; las locales también validan sucursal. `schema_migrations` es infraestructura sin empresa. No hay cascadas de borrado. Los libros/eventos tienen protección append-only; las operaciones y la auditoría comparten transacción. Las reglas no expresadas por las restricciones siguientes siguen bajo responsabilidad del backend según las reglas v2.

## Organización y seguridad

### empresas

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `nombre` | text | No | — |
| `razon_social` | text | Sí | — |
| `identificacion_fiscal` | text | Sí | — |
| `moneda` | character(3) | No | 'HNL'::bpchar |
| `zona_horaria` | text | No | 'America/Tegucigalpa'::text |
| `direccion` | text | Sí | — |
| `telefono` | text | Sí | — |
| `correo` | text | Sí | — |
| `activa` | boolean | No | true |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `empresas_moneda_check`: `CHECK (moneda ~ '^[A-Z]{3}$'::text)`.
- `empresas_nombre_check`: `CHECK (btrim(nombre) <> ''::text)`.
- `empresas_pkey`: `PRIMARY KEY (id)`.

### sucursales

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `codigo` | text | No | — |
| `nombre` | text | No | — |
| `direccion` | text | Sí | — |
| `telefono` | text | Sí | — |
| `zona_horaria` | text | No | 'America/Tegucigalpa'::text |
| `activa` | boolean | No | true |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_001_sucursales`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `sucursales_empresa_id_codigo_key`: `UNIQUE (empresa_id, codigo)`.
- `sucursales_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `sucursales_nombre_check`: `CHECK (btrim(nombre) <> ''::text)`.
- `sucursales_pkey`: `PRIMARY KEY (id)`.

### usuarios

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `nombre_usuario` | text | No | — |
| `nombre_completo` | text | No | — |
| `correo` | text | Sí | — |
| `telefono` | text | Sí | — |
| `hash_contrasena` | text | No | — |
| `activo` | boolean | No | true |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_002_usuarios`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `usuarios_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `usuarios_hash_contrasena_check`: `CHECK (length(hash_contrasena) >= 32)`.
- `usuarios_nombre_completo_check`: `CHECK (btrim(nombre_completo) <> ''::text)`.
- `usuarios_nombre_usuario_check`: `CHECK (btrim(nombre_usuario) = nombre_usuario AND nombre_usuario <> ''::text)`.
- `usuarios_pkey`: `PRIMARY KEY (id)`.

### roles

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `codigo` | text | No | — |
| `nombre` | text | No | — |
| `descripcion` | text | Sí | — |
| `activo` | boolean | No | true |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_003_roles`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `roles_empresa_id_codigo_key`: `UNIQUE (empresa_id, codigo)`.
- `roles_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `roles_pkey`: `PRIMARY KEY (id)`.

### permisos

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `codigo` | text | No | — |
| `descripcion` | text | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_004_permisos`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `permisos_codigo_check`: `CHECK (codigo ~ '^[a-z][a-z0-9_.]+$'::text)`.
- `permisos_empresa_id_codigo_key`: `UNIQUE (empresa_id, codigo)`.
- `permisos_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `permisos_pkey`: `PRIMARY KEY (id)`.

### roles_permisos

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `rol_id` | uuid | No | — |
| `permiso_id` | uuid | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_005_roles_permisos`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_006_roles_permisos`: `FOREIGN KEY (empresa_id, rol_id) REFERENCES roles(empresa_id, id) ON DELETE RESTRICT`.
- `fk_007_roles_permisos`: `FOREIGN KEY (empresa_id, permiso_id) REFERENCES permisos(empresa_id, id) ON DELETE RESTRICT`.
- `roles_permisos_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `roles_permisos_empresa_id_rol_id_permiso_id_key`: `UNIQUE (empresa_id, rol_id, permiso_id)`.
- `roles_permisos_pkey`: `PRIMARY KEY (id)`.

### usuarios_sucursales_roles

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `usuario_id` | uuid | No | — |
| `rol_id` | uuid | No | — |
| `activo` | boolean | No | true |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_008_usuarios_sucursales_roles`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_009_usuarios_sucursales_roles`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_010_usuarios_sucursales_roles`: `FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `fk_011_usuarios_sucursales_roles`: `FOREIGN KEY (empresa_id, rol_id) REFERENCES roles(empresa_id, id) ON DELETE RESTRICT`.
- `usuarios_sucursales_roles_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `usuarios_sucursales_roles_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `usuarios_sucursales_roles_empresa_id_sucursal_id_usuario_id_key`: `UNIQUE (empresa_id, sucursal_id, usuario_id, rol_id)`.
- `usuarios_sucursales_roles_pkey`: `PRIMARY KEY (id)`.

### sesiones_usuario

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `usuario_id` | uuid | No | — |
| `hash_token` | text | No | — |
| `iniciada_en` | timestamp with time zone | No | clock_timestamp() |
| `expira_en` | timestamp with time zone | No | — |
| `revocada_en` | timestamp with time zone | Sí | — |
| `ip` | inet | Sí | — |
| `dispositivo` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_012_sesiones_usuario`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_013_sesiones_usuario`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_014_sesiones_usuario`: `FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `sesiones_usuario_check`: `CHECK (expira_en > iniciada_en)`.
- `sesiones_usuario_check1`: `CHECK (revocada_en IS NULL OR revocada_en >= iniciada_en)`.
- `sesiones_usuario_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `sesiones_usuario_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `sesiones_usuario_hash_token_check`: `CHECK (hash_token ~ '^[0-9a-f]{64}$'::text)`.
- `sesiones_usuario_hash_token_key`: `UNIQUE (hash_token)`.
- `sesiones_usuario_pkey`: `PRIMARY KEY (id)`.

### configuraciones

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | Sí | — |
| `clave` | text | No | — |
| `valor` | jsonb | No | — |
| `modificado_por` | uuid | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `configuraciones_clave_check`: `CHECK (btrim(clave) <> ''::text)`.
- `configuraciones_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `configuraciones_empresa_id_sucursal_id_clave_key`: `UNIQUE NULLS NOT DISTINCT (empresa_id, sucursal_id, clave)`.
- `configuraciones_pkey`: `PRIMARY KEY (id)`.
- `fk_015_configuraciones`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_016_configuraciones`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_017_configuraciones`: `FOREIGN KEY (empresa_id, modificado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.

## Catálogos compras y lotes

### unidades_medida

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `codigo` | text | No | — |
| `nombre` | text | No | — |
| `dimension` | text | No | — |
| `activa` | boolean | No | true |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_018_unidades_medida`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `unidades_medida_dimension_check`: `CHECK (dimension = ANY (ARRAY['masa'::text, 'volumen'::text, 'conteo'::text]))`.
- `unidades_medida_empresa_id_codigo_key`: `UNIQUE (empresa_id, codigo)`.
- `unidades_medida_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `unidades_medida_pkey`: `PRIMARY KEY (id)`.

### categorias_insumos

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `nombre` | text | No | — |
| `descripcion` | text | Sí | — |
| `activa` | boolean | No | true |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `categorias_insumos_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `categorias_insumos_empresa_id_nombre_key`: `UNIQUE (empresa_id, nombre)`.
- `categorias_insumos_pkey`: `PRIMARY KEY (id)`.
- `fk_019_categorias_insumos`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.

### insumos

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `categoria_id` | uuid | No | — |
| `unidad_base_id` | uuid | No | — |
| `codigo` | text | No | — |
| `nombre` | text | No | — |
| `tipo` | text | No | — |
| `descripcion` | text | Sí | — |
| `perecedero` | boolean | No | false |
| `activo` | boolean | No | true |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |
| `presentacion_tipo` | text | Sí | — |
| `contenido_presentacion` | numeric(20,6) | Sí | — |
| `unidad_contenido_id` | uuid | Sí | — |

Restricciones declaradas:

- `fk_020_insumos`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_021_insumos`: `FOREIGN KEY (empresa_id, categoria_id) REFERENCES categorias_insumos(empresa_id, id) ON DELETE RESTRICT`.
- `fk_022_insumos`: `FOREIGN KEY (empresa_id, unidad_base_id) REFERENCES unidades_medida(empresa_id, id) ON DELETE RESTRICT`.
- `fk_insumos_unidad_contenido`: `FOREIGN KEY (empresa_id, unidad_contenido_id) REFERENCES unidades_medida(empresa_id, id) ON DELETE RESTRICT`.
- `insumos_empresa_id_codigo_key`: `UNIQUE (empresa_id, codigo)`.
- `insumos_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `insumos_nombre_check`: `CHECK (btrim(nombre) <> ''::text)`.
- `insumos_pkey`: `PRIMARY KEY (id)`.
- `insumos_presentacion_completa`: `CHECK (presentacion_tipo IS NULL AND contenido_presentacion IS NULL AND unidad_contenido_id IS NULL OR (presentacion_tipo = ANY (ARRAY['granel'::text, 'porcion'::text, 'unidad'::text, 'caja'::text, 'bote'::text, 'saco'::text, 'arroba'::text])) AND contenido_presentacion > 0::numeric AND unidad_contenido_id IS NOT NULL)`.
- `insumos_presentacion_todos_campos`: `CHECK (num_nonnulls(presentacion_tipo, contenido_presentacion, unidad_contenido_id) = ANY (ARRAY[0, 3]))`.
- `insumos_tipo_check`: `CHECK (tipo = ANY (ARRAY['materia_prima'::text, 'preparado'::text, 'reventa'::text]))`.

### equivalencias_unidad

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `insumo_id` | uuid | No | — |
| `unidad_origen_id` | uuid | No | — |
| `factor_a_base` | numeric(24,12) | No | — |
| `vigente_desde` | timestamp with time zone | No | clock_timestamp() |
| `vigente_hasta` | timestamp with time zone | Sí | — |
| `creado_por` | uuid | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `equivalencias_unidad_check`: `CHECK (vigente_hasta IS NULL OR vigente_hasta > vigente_desde)`.
- `equivalencias_unidad_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `equivalencias_unidad_empresa_id_insumo_id_unidad_origen_id__key`: `UNIQUE (empresa_id, insumo_id, unidad_origen_id, vigente_desde)`.
- `equivalencias_unidad_factor_a_base_check`: `CHECK (factor_a_base > 0::numeric)`.
- `equivalencias_unidad_pkey`: `PRIMARY KEY (id)`.
- `fk_023_equivalencias_unidad`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_024_equivalencias_unidad`: `FOREIGN KEY (empresa_id, insumo_id) REFERENCES insumos(empresa_id, id) ON DELETE RESTRICT`.
- `fk_025_equivalencias_unidad`: `FOREIGN KEY (empresa_id, unidad_origen_id) REFERENCES unidades_medida(empresa_id, id) ON DELETE RESTRICT`.
- `fk_026_equivalencias_unidad`: `FOREIGN KEY (empresa_id, creado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.

### proveedores

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `nombre` | text | No | — |
| `identificacion_fiscal` | text | Sí | — |
| `contacto` | text | Sí | — |
| `telefono` | text | Sí | — |
| `correo` | text | Sí | — |
| `direccion` | text | Sí | — |
| `activo` | boolean | No | true |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_027_proveedores`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `proveedores_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `proveedores_pkey`: `PRIMARY KEY (id)`.

### insumos_proveedores

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `insumo_id` | uuid | No | — |
| `proveedor_id` | uuid | No | — |
| `codigo_proveedor` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_028_insumos_proveedores`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_029_insumos_proveedores`: `FOREIGN KEY (empresa_id, insumo_id) REFERENCES insumos(empresa_id, id) ON DELETE RESTRICT`.
- `fk_030_insumos_proveedores`: `FOREIGN KEY (empresa_id, proveedor_id) REFERENCES proveedores(empresa_id, id) ON DELETE RESTRICT`.
- `insumos_proveedores_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `insumos_proveedores_empresa_id_insumo_id_proveedor_id_key`: `UNIQUE (empresa_id, insumo_id, proveedor_id)`.
- `insumos_proveedores_pkey`: `PRIMARY KEY (id)`.

### compras

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `codigo` | text | No | — |
| `proveedor_id` | uuid | No | — |
| `fecha_compra` | date | No | — |
| `estado` | text | No | 'borrador'::text |
| `registrado_por` | uuid | No | — |
| `observaciones` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `compras_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `compras_empresa_id_sucursal_id_codigo_key`: `UNIQUE (empresa_id, sucursal_id, codigo)`.
- `compras_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `compras_estado_check`: `CHECK (estado = ANY (ARRAY['borrador'::text, 'confirmada'::text, 'cancelada'::text]))`.
- `compras_pkey`: `PRIMARY KEY (id)`.
- `fk_048_compras`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_049_compras`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_050_compras`: `FOREIGN KEY (empresa_id, proveedor_id) REFERENCES proveedores(empresa_id, id) ON DELETE RESTRICT`.
- `fk_051_compras`: `FOREIGN KEY (empresa_id, registrado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.

### compras_detalle

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `compra_id` | uuid | No | — |
| `insumo_id` | uuid | No | — |
| `unidad_id` | uuid | No | — |
| `cantidad` | numeric(20,6) | No | — |
| `factor_a_base` | numeric(24,12) | No | — |
| `costo_unitario` | numeric(20,6) | No | — |
| `descuento` | numeric(18,2) | No | 0 |
| `impuesto` | numeric(18,2) | No | 0 |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `compras_detalle_cantidad_check`: `CHECK (cantidad > 0::numeric)`.
- `compras_detalle_costo_unitario_check`: `CHECK (costo_unitario >= 0::numeric)`.
- `compras_detalle_descuento_check`: `CHECK (descuento >= 0::numeric)`.
- `compras_detalle_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `compras_detalle_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `compras_detalle_factor_a_base_check`: `CHECK (factor_a_base > 0::numeric)`.
- `compras_detalle_impuesto_check`: `CHECK (impuesto >= 0::numeric)`.
- `compras_detalle_pkey`: `PRIMARY KEY (id)`.
- `fk_052_compras_detalle`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_053_compras_detalle`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_054_compras_detalle`: `FOREIGN KEY (empresa_id, sucursal_id, compra_id) REFERENCES compras(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_055_compras_detalle`: `FOREIGN KEY (empresa_id, insumo_id) REFERENCES insumos(empresa_id, id) ON DELETE RESTRICT`.
- `fk_056_compras_detalle`: `FOREIGN KEY (empresa_id, unidad_id) REFERENCES unidades_medida(empresa_id, id) ON DELETE RESTRICT`.

### recepciones

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `codigo` | text | No | — |
| `recibido_por` | uuid | No | — |
| `recibido_en` | timestamp with time zone | No | — |
| `estado` | text | No | 'borrador'::text |
| `clave_operacion` | uuid | No | — |
| `observaciones` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |
| `documento_proveedor` | text | Sí | — |
| `fecha_recepcion` | date | Sí | — |
| `hash_solicitud` | text | Sí | — |

Restricciones declaradas:

- `fk_057_recepciones`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_058_recepciones`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_059_recepciones`: `FOREIGN KEY (empresa_id, recibido_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `recepciones_empresa_id_clave_operacion_key`: `UNIQUE (empresa_id, clave_operacion)`.
- `recepciones_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `recepciones_empresa_id_sucursal_id_codigo_key`: `UNIQUE (empresa_id, sucursal_id, codigo)`.
- `recepciones_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `recepciones_estado_check`: `CHECK (estado = ANY (ARRAY['borrador'::text, 'confirmada'::text, 'cancelada'::text]))`.
- `recepciones_hash_solicitud_check`: `CHECK (hash_solicitud IS NULL OR hash_solicitud ~ '^[a-f0-9]{64}$'::text)`.
- `recepciones_pkey`: `PRIMARY KEY (id)`.

### recepciones_detalle

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `recepcion_id` | uuid | No | — |
| `compra_detalle_id` | uuid | Sí | — |
| `proveedor_id` | uuid | No | — |
| `existencia_id` | uuid | No | — |
| `unidad_id` | uuid | No | — |
| `cantidad` | numeric(20,6) | No | — |
| `factor_a_base` | numeric(24,12) | No | — |
| `cantidad_base` | numeric(20,6) | Sí | round((cantidad * factor_a_base), 6) (generada) |
| `costo_unitario` | numeric(20,6) | No | — |
| `observaciones` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |
| `temperatura_recibida` | numeric(5,2) | Sí | — |
| `condicion_empaque` | text | Sí | — |
| `motivo_sin_vencimiento` | text | Sí | — |
| `presentacion_snapshot` | jsonb | Sí | — |

Restricciones declaradas:

- `fk_060_recepciones_detalle`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_061_recepciones_detalle`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_062_recepciones_detalle`: `FOREIGN KEY (empresa_id, sucursal_id, recepcion_id) REFERENCES recepciones(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_063_recepciones_detalle`: `FOREIGN KEY (empresa_id, sucursal_id, compra_detalle_id) REFERENCES compras_detalle(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_064_recepciones_detalle`: `FOREIGN KEY (empresa_id, sucursal_id, existencia_id) REFERENCES existencias(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_065_recepciones_detalle`: `FOREIGN KEY (empresa_id, proveedor_id) REFERENCES proveedores(empresa_id, id) ON DELETE RESTRICT`.
- `fk_066_recepciones_detalle`: `FOREIGN KEY (empresa_id, unidad_id) REFERENCES unidades_medida(empresa_id, id) ON DELETE RESTRICT`.
- `recepciones_detalle_cantidad_check`: `CHECK (cantidad > 0::numeric)`.
- `recepciones_detalle_check`: `CHECK (round(cantidad * factor_a_base, 6) > 0::numeric)`.
- `recepciones_detalle_condicion_empaque_check`: `CHECK (condicion_empaque IS NULL OR condicion_empaque = 'integro'::text)`.
- `recepciones_detalle_costo_unitario_check`: `CHECK (costo_unitario >= 0::numeric)`.
- `recepciones_detalle_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `recepciones_detalle_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `recepciones_detalle_factor_a_base_check`: `CHECK (factor_a_base > 0::numeric)`.
- `recepciones_detalle_pkey`: `PRIMARY KEY (id)`.
- `recepciones_detalle_presentacion_snapshot_check`: `CHECK (presentacion_snapshot IS NULL OR jsonb_typeof(presentacion_snapshot) = 'object'::text)`.

### lotes_insumos

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `insumo_id` | uuid | No | — |
| `codigo` | text | No | — |
| `proveedor_id` | uuid | Sí | — |
| `fecha_produccion` | date | Sí | — |
| `fecha_vencimiento` | date | Sí | — |
| `costo_unitario_base` | numeric(20,6) | Sí | — |
| `bloqueado` | boolean | No | false |
| `observaciones` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_034_lotes_insumos`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_035_lotes_insumos`: `FOREIGN KEY (empresa_id, insumo_id) REFERENCES insumos(empresa_id, id) ON DELETE RESTRICT`.
- `fk_036_lotes_insumos`: `FOREIGN KEY (empresa_id, proveedor_id) REFERENCES proveedores(empresa_id, id) ON DELETE RESTRICT`.
- `lotes_insumos_check`: `CHECK (fecha_produccion IS NULL OR fecha_vencimiento IS NULL OR fecha_vencimiento >= fecha_produccion)`.
- `lotes_insumos_costo_unitario_base_check`: `CHECK (costo_unitario_base >= 0::numeric)`.
- `lotes_insumos_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `lotes_insumos_empresa_id_insumo_id_codigo_key`: `UNIQUE (empresa_id, insumo_id, codigo)`.
- `lotes_insumos_empresa_id_insumo_id_id_key`: `UNIQUE (empresa_id, insumo_id, id)`.
- `lotes_insumos_pkey`: `PRIMARY KEY (id)`.

## Inventario y traslados

### ubicaciones_inventario

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `padre_id` | uuid | Sí | — |
| `codigo` | text | No | — |
| `nombre` | text | No | — |
| `tipo` | text | No | — |
| `direccion_fisica` | text | Sí | — |
| `es_hoja` | boolean | No | true |
| `activa` | boolean | No | true |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_031_ubicaciones_inventario`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_032_ubicaciones_inventario`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_033_ubicaciones_inventario`: `FOREIGN KEY (empresa_id, sucursal_id, padre_id) REFERENCES ubicaciones_inventario(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `ubicaciones_inventario_check`: `CHECK (padre_id IS NULL OR padre_id <> id)`.
- `ubicaciones_inventario_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `ubicaciones_inventario_empresa_id_sucursal_id_codigo_key`: `UNIQUE (empresa_id, sucursal_id, codigo)`.
- `ubicaciones_inventario_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `ubicaciones_inventario_pkey`: `PRIMARY KEY (id)`.
- `ubicaciones_inventario_tipo_check`: `CHECK (tipo = ANY (ARRAY['almacen'::text, 'cocina'::text, 'freezer'::text, 'estante'::text, 'vinera'::text, 'exhibidora'::text, 'externa'::text, 'transito'::text, 'otra'::text]))`.

### existencias

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `insumo_id` | uuid | No | — |
| `ubicacion_id` | uuid | No | — |
| `lote_id` | uuid | Sí | — |
| `cantidad` | numeric(20,6) | No | 0 |
| `cantidad_reservada` | numeric(20,6) | No | 0 |
| `version` | bigint | No | 1 |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `existencias_cantidad_check`: `CHECK (cantidad >= 0::numeric)`.
- `existencias_cantidad_reservada_check`: `CHECK (cantidad_reservada >= 0::numeric)`.
- `existencias_check`: `CHECK (cantidad_reservada <= cantidad)`.
- `existencias_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `existencias_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `existencias_empresa_id_sucursal_id_insumo_id_ubicacion_id_i_key`: `UNIQUE (empresa_id, sucursal_id, insumo_id, ubicacion_id, id)`.
- `existencias_empresa_id_sucursal_id_insumo_id_ubicacion_id_l_key`: `UNIQUE NULLS NOT DISTINCT (empresa_id, sucursal_id, insumo_id, ubicacion_id, lote_id)`.
- `existencias_pkey`: `PRIMARY KEY (id)`.
- `existencias_version_check`: `CHECK (version > 0)`.
- `fk_037_existencias`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_038_existencias`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_039_existencias`: `FOREIGN KEY (empresa_id, insumo_id) REFERENCES insumos(empresa_id, id) ON DELETE RESTRICT`.
- `fk_040_existencias`: `FOREIGN KEY (empresa_id, sucursal_id, ubicacion_id) REFERENCES ubicaciones_inventario(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_041_existencias`: `FOREIGN KEY (empresa_id, insumo_id, lote_id) REFERENCES lotes_insumos(empresa_id, insumo_id, id) ON DELETE RESTRICT`.

### politicas_stock

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `insumo_id` | uuid | No | — |
| `ubicacion_id` | uuid | No | — |
| `stock_minimo` | numeric(20,6) | No | — |
| `stock_objetivo` | numeric(20,6) | No | — |
| `activa` | boolean | No | true |
| `creado_por` | uuid | No | — |
| `modificado_por` | uuid | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_042_politicas_stock`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_043_politicas_stock`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_044_politicas_stock`: `FOREIGN KEY (empresa_id, insumo_id) REFERENCES insumos(empresa_id, id) ON DELETE RESTRICT`.
- `fk_045_politicas_stock`: `FOREIGN KEY (empresa_id, creado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `fk_046_politicas_stock`: `FOREIGN KEY (empresa_id, modificado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `fk_047_politicas_stock`: `FOREIGN KEY (empresa_id, sucursal_id, ubicacion_id) REFERENCES ubicaciones_inventario(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `politicas_stock_check`: `CHECK (stock_objetivo >= stock_minimo)`.
- `politicas_stock_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `politicas_stock_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `politicas_stock_empresa_id_sucursal_id_insumo_id_ubicacion__key`: `UNIQUE (empresa_id, sucursal_id, insumo_id, ubicacion_id)`.
- `politicas_stock_pkey`: `PRIMARY KEY (id)`.
- `politicas_stock_stock_minimo_check`: `CHECK (stock_minimo >= 0::numeric)`.

### movimientos_inventario

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `existencia_id` | uuid | No | — |
| `tipo` | text | No | — |
| `cantidad_delta` | numeric(20,6) | No | — |
| `version_saldo` | bigint | No | — |
| `usuario_id` | uuid | No | — |
| `ocurrido_en` | timestamp with time zone | No | clock_timestamp() |
| `fecha_efectiva` | timestamp with time zone | No | clock_timestamp() |
| `motivo` | text | No | — |
| `recepcion_detalle_id` | uuid | Sí | — |
| `traslado_despacho_id` | uuid | Sí | — |
| `traslado_recepcion_id` | uuid | Sí | — |
| `produccion_detalle_id` | uuid | Sí | — |
| `porcion_preparada_id` | uuid | Sí | — |
| `consumo_pedido_id` | uuid | Sí | — |
| `ajuste_detalle_id` | uuid | Sí | — |
| `corrige_movimiento_id` | uuid | Sí | — |
| `evento_catering_id` | uuid | Sí | — |
| `clave_operacion` | uuid | No | — |
| `indice_operacion` | integer | No | — |
| `hash_solicitud` | text | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_222_movimientos_inventario`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_223_movimientos_inventario`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_224_movimientos_inventario`: `FOREIGN KEY (empresa_id, sucursal_id, existencia_id) REFERENCES existencias(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_225_movimientos_inventario`: `FOREIGN KEY (empresa_id, sucursal_id, recepcion_detalle_id) REFERENCES recepciones_detalle(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_226_movimientos_inventario`: `FOREIGN KEY (empresa_id, sucursal_id, produccion_detalle_id) REFERENCES producciones_detalle(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_227_movimientos_inventario`: `FOREIGN KEY (empresa_id, sucursal_id, porcion_preparada_id) REFERENCES porciones_preparadas(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_228_movimientos_inventario`: `FOREIGN KEY (empresa_id, sucursal_id, consumo_pedido_id) REFERENCES consumos_pedidos(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_229_movimientos_inventario`: `FOREIGN KEY (empresa_id, sucursal_id, ajuste_detalle_id) REFERENCES ajustes_inventario_detalle(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_230_movimientos_inventario`: `FOREIGN KEY (empresa_id, sucursal_id, evento_catering_id) REFERENCES eventos_catering(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_231_movimientos_inventario`: `FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `fk_232_movimientos_inventario`: `FOREIGN KEY (empresa_id, traslado_despacho_id) REFERENCES traslados_despachos(empresa_id, id) ON DELETE RESTRICT`.
- `fk_233_movimientos_inventario`: `FOREIGN KEY (empresa_id, traslado_recepcion_id) REFERENCES traslados_recepciones(empresa_id, id) ON DELETE RESTRICT`.
- `fk_234_movimientos_inventario`: `FOREIGN KEY (empresa_id, sucursal_id, existencia_id, corrige_movimiento_id) REFERENCES movimientos_inventario(empresa_id, sucursal_id, existencia_id, id) ON DELETE RESTRICT`.
- `movimientos_inventario_cantidad_delta_check`: `CHECK (cantidad_delta <> 0::numeric)`.
- `movimientos_inventario_check`: `CHECK (num_nonnulls(recepcion_detalle_id, traslado_despacho_id, traslado_recepcion_id, produccion_detalle_id, porcion_preparada_id, consumo_pedido_id, ajuste_detalle_id) =
CASE
    WHEN tipo = ANY (ARRAY['merma'::text, 'consumo_manual'::text, 'apertura'::text, 'recuperacion'::text]) THEN 0
    ELSE 1
END)`.
- `movimientos_inventario_check1`: `CHECK ((tipo = 'ajuste'::text) = (ajuste_detalle_id IS NOT NULL))`.
- `movimientos_inventario_check10`: `CHECK (corrige_movimiento_id IS NULL OR corrige_movimiento_id <> id)`.
- `movimientos_inventario_check2`: `CHECK ((tipo = 'recepcion'::text) = (recepcion_detalle_id IS NOT NULL))`.
- `movimientos_inventario_check3`: `CHECK ((tipo = ANY (ARRAY['traslado_salida'::text, 'traslado_transito_entrada'::text])) = (traslado_despacho_id IS NOT NULL))`.
- `movimientos_inventario_check4`: `CHECK ((tipo = ANY (ARRAY['traslado_transito_salida'::text, 'traslado_entrada'::text])) = (traslado_recepcion_id IS NOT NULL))`.
- `movimientos_inventario_check5`: `CHECK ((tipo = 'consumo_produccion'::text) = (produccion_detalle_id IS NOT NULL))`.
- `movimientos_inventario_check6`: `CHECK ((tipo = 'entrada_produccion'::text) = (porcion_preparada_id IS NOT NULL))`.
- `movimientos_inventario_check7`: `CHECK ((tipo = 'consumo_pedido'::text) = (consumo_pedido_id IS NOT NULL))`.
- `movimientos_inventario_check8`: `CHECK ((tipo <> ALL (ARRAY['recepcion'::text, 'entrada_produccion'::text, 'traslado_entrada'::text, 'traslado_transito_entrada'::text, 'apertura'::text, 'recuperacion'::text])) OR cantidad_delta > 0::numeric)`.
- `movimientos_inventario_check9`: `CHECK ((tipo <> ALL (ARRAY['consumo_produccion'::text, 'consumo_pedido'::text, 'traslado_salida'::text, 'traslado_transito_salida'::text, 'merma'::text, 'consumo_manual'::text])) OR cantidad_delta < 0::numeric)`.
- `movimientos_inventario_empresa_id_clave_operacion_indice_op_key`: `UNIQUE (empresa_id, clave_operacion, indice_operacion)`.
- `movimientos_inventario_empresa_id_existencia_id_version_sal_key`: `UNIQUE (empresa_id, existencia_id, version_saldo)`.
- `movimientos_inventario_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `movimientos_inventario_empresa_id_sucursal_id_existencia_id_key`: `UNIQUE (empresa_id, sucursal_id, existencia_id, id)`.
- `movimientos_inventario_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `movimientos_inventario_hash_solicitud_check`: `CHECK (hash_solicitud ~ '^[0-9a-f]{64}$'::text)`.
- `movimientos_inventario_indice_operacion_check`: `CHECK (indice_operacion > 0)`.
- `movimientos_inventario_motivo_check`: `CHECK (btrim(motivo) <> ''::text)`.
- `movimientos_inventario_pkey`: `PRIMARY KEY (id)`.
- `movimientos_inventario_tipo_check`: `CHECK (tipo = ANY (ARRAY['recepcion'::text, 'traslado_salida'::text, 'traslado_transito_entrada'::text, 'traslado_transito_salida'::text, 'traslado_entrada'::text, 'consumo_produccion'::text, 'entrada_produccion'::text, 'consumo_pedido'::text, 'ajuste'::text, 'merma'::text, 'consumo_manual'::text, 'apertura'::text, 'recuperacion'::text]))`.
- `movimientos_inventario_version_saldo_check`: `CHECK (version_saldo > 1)`.

### traslados

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `codigo` | text | No | — |
| `solicitado_por` | uuid | No | — |
| `autorizado_por` | uuid | Sí | — |
| `entregado_por` | uuid | Sí | — |
| `recibido_por` | uuid | Sí | — |
| `solicitado_en` | timestamp with time zone | No | clock_timestamp() |
| `despachado_en` | timestamp with time zone | Sí | — |
| `recibido_en` | timestamp with time zone | Sí | — |
| `estado` | text | No | 'solicitado'::text |
| `evento_catering_id` | uuid | Sí | — |
| `clave_operacion` | uuid | No | — |
| `observaciones` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_075_traslados`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_076_traslados`: `FOREIGN KEY (empresa_id, solicitado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `fk_077_traslados`: `FOREIGN KEY (empresa_id, autorizado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `fk_078_traslados`: `FOREIGN KEY (empresa_id, entregado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `fk_079_traslados`: `FOREIGN KEY (empresa_id, recibido_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `fk_080_traslados`: `FOREIGN KEY (empresa_id, evento_catering_id) REFERENCES eventos_catering(empresa_id, id) ON DELETE RESTRICT`.
- `traslados_empresa_id_clave_operacion_key`: `UNIQUE (empresa_id, clave_operacion)`.
- `traslados_empresa_id_codigo_key`: `UNIQUE (empresa_id, codigo)`.
- `traslados_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `traslados_estado_check`: `CHECK (estado = ANY (ARRAY['solicitado'::text, 'autorizado'::text, 'en_transito'::text, 'parcial'::text, 'recibido'::text, 'cancelado'::text]))`.
- `traslados_pkey`: `PRIMARY KEY (id)`.

### traslados_detalle

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `traslado_id` | uuid | No | — |
| `existencia_origen_id` | uuid | No | — |
| `existencia_transito_id` | uuid | No | — |
| `existencia_destino_id` | uuid | No | — |
| `cantidad_solicitada` | numeric(20,6) | No | — |
| `observaciones` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_081_traslados_detalle`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_082_traslados_detalle`: `FOREIGN KEY (empresa_id, traslado_id) REFERENCES traslados(empresa_id, id) ON DELETE RESTRICT`.
- `fk_083_traslados_detalle`: `FOREIGN KEY (empresa_id, existencia_origen_id) REFERENCES existencias(empresa_id, id) ON DELETE RESTRICT`.
- `fk_084_traslados_detalle`: `FOREIGN KEY (empresa_id, existencia_transito_id) REFERENCES existencias(empresa_id, id) ON DELETE RESTRICT`.
- `fk_085_traslados_detalle`: `FOREIGN KEY (empresa_id, existencia_destino_id) REFERENCES existencias(empresa_id, id) ON DELETE RESTRICT`.
- `traslados_detalle_cantidad_solicitada_check`: `CHECK (cantidad_solicitada > 0::numeric)`.
- `traslados_detalle_check`: `CHECK (existencia_origen_id <> existencia_destino_id AND existencia_transito_id <> existencia_origen_id AND existencia_transito_id <> existencia_destino_id)`.
- `traslados_detalle_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `traslados_detalle_pkey`: `PRIMARY KEY (id)`.

### traslados_despachos

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `traslado_detalle_id` | uuid | No | — |
| `cantidad_enviada` | numeric(20,6) | No | — |
| `entregado_por` | uuid | No | — |
| `enviado_en` | timestamp with time zone | No | — |
| `clave_operacion` | uuid | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_086_traslados_despachos`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_087_traslados_despachos`: `FOREIGN KEY (empresa_id, traslado_detalle_id) REFERENCES traslados_detalle(empresa_id, id) ON DELETE RESTRICT`.
- `fk_088_traslados_despachos`: `FOREIGN KEY (empresa_id, entregado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `traslados_despachos_cantidad_enviada_check`: `CHECK (cantidad_enviada > 0::numeric)`.
- `traslados_despachos_empresa_id_clave_operacion_key`: `UNIQUE (empresa_id, clave_operacion)`.
- `traslados_despachos_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `traslados_despachos_pkey`: `PRIMARY KEY (id)`.

### traslados_recepciones

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `despacho_id` | uuid | No | — |
| `cantidad_recibida` | numeric(20,6) | No | — |
| `recibido_por` | uuid | No | — |
| `recibido_en` | timestamp with time zone | No | — |
| `clave_operacion` | uuid | No | — |
| `observaciones` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_089_traslados_recepciones`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_090_traslados_recepciones`: `FOREIGN KEY (empresa_id, despacho_id) REFERENCES traslados_despachos(empresa_id, id) ON DELETE RESTRICT`.
- `fk_091_traslados_recepciones`: `FOREIGN KEY (empresa_id, recibido_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `traslados_recepciones_cantidad_recibida_check`: `CHECK (cantidad_recibida > 0::numeric)`.
- `traslados_recepciones_empresa_id_clave_operacion_key`: `UNIQUE (empresa_id, clave_operacion)`.
- `traslados_recepciones_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `traslados_recepciones_pkey`: `PRIMARY KEY (id)`.

## Conteos y ajustes

### conteos_inventario

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `codigo` | text | No | — |
| `ubicacion_id` | uuid | No | — |
| `responsable_id` | uuid | No | — |
| `supervisor_id` | uuid | No | — |
| `aprobado_por` | uuid | Sí | — |
| `iniciado_en` | timestamp with time zone | No | — |
| `finalizado_en` | timestamp with time zone | Sí | — |
| `aprobado_en` | timestamp with time zone | Sí | — |
| `estado` | text | No | 'abierto'::text |
| `observaciones` | text | Sí | — |
| `motivo_rechazo` | text | Sí | — |
| `clave_operacion` | uuid | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `conteos_inventario_check`: `CHECK (finalizado_en IS NULL OR finalizado_en >= iniciado_en)`.
- `conteos_inventario_check1`: `CHECK (estado <> 'aprobado'::text OR aprobado_por IS NOT NULL AND aprobado_en IS NOT NULL AND finalizado_en IS NOT NULL)`.
- `conteos_inventario_check2`: `CHECK (estado <> 'rechazado'::text OR COALESCE(btrim(motivo_rechazo), ''::text) <> ''::text)`.
- `conteos_inventario_empresa_id_clave_operacion_key`: `UNIQUE (empresa_id, clave_operacion)`.
- `conteos_inventario_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `conteos_inventario_empresa_id_sucursal_id_codigo_key`: `UNIQUE (empresa_id, sucursal_id, codigo)`.
- `conteos_inventario_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `conteos_inventario_estado_check`: `CHECK (estado = ANY (ARRAY['abierto'::text, 'en_revision'::text, 'verificacion_requerida'::text, 'aprobado'::text, 'rechazado'::text]))`.
- `conteos_inventario_pkey`: `PRIMARY KEY (id)`.
- `fk_092_conteos_inventario`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_093_conteos_inventario`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_094_conteos_inventario`: `FOREIGN KEY (empresa_id, sucursal_id, ubicacion_id) REFERENCES ubicaciones_inventario(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_095_conteos_inventario`: `FOREIGN KEY (empresa_id, responsable_id) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `fk_096_conteos_inventario`: `FOREIGN KEY (empresa_id, supervisor_id) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `fk_097_conteos_inventario`: `FOREIGN KEY (empresa_id, aprobado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.

### conteos_detalle

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `conteo_id` | uuid | No | — |
| `existencia_id` | uuid | No | — |
| `cantidad_referencia` | numeric(20,6) | No | — |
| `version_referencia` | bigint | No | — |
| `referencia_en` | timestamp with time zone | No | — |
| `cantidad_fisica` | numeric(20,6) | Sí | — |
| `contado_por` | uuid | Sí | — |
| `conteo_efectivo_en` | timestamp with time zone | Sí | — |
| `registrado_en` | timestamp with time zone | Sí | — |
| `version_corte` | bigint | Sí | — |
| `cantidad_esperada_corte` | numeric(20,6) | Sí | — |
| `diferencia` | numeric(20,6) | Sí | (cantidad_fisica - cantidad_esperada_corte) (generada) |
| `verificacion` | text | No | 'pendiente'::text |
| `observaciones` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `conteos_detalle_cantidad_esperada_corte_check`: `CHECK (cantidad_esperada_corte IS NULL OR cantidad_esperada_corte >= 0::numeric)`.
- `conteos_detalle_cantidad_fisica_check`: `CHECK (cantidad_fisica >= 0::numeric)`.
- `conteos_detalle_cantidad_referencia_check`: `CHECK (cantidad_referencia >= 0::numeric)`.
- `conteos_detalle_check`: `CHECK (verificacion <> 'verificado'::text OR cantidad_fisica IS NOT NULL AND contado_por IS NOT NULL AND conteo_efectivo_en IS NOT NULL AND registrado_en IS NOT NULL AND version_corte >= version_referencia AND cantidad_esperada_corte IS NOT NULL)`.
- `conteos_detalle_empresa_id_conteo_id_existencia_id_key`: `UNIQUE (empresa_id, conteo_id, existencia_id)`.
- `conteos_detalle_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `conteos_detalle_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `conteos_detalle_pkey`: `PRIMARY KEY (id)`.
- `conteos_detalle_verificacion_check`: `CHECK (verificacion = ANY (ARRAY['pendiente'::text, 'verificado'::text, 'requiere_verificacion'::text]))`.
- `conteos_detalle_version_referencia_check`: `CHECK (version_referencia > 0)`.
- `fk_098_conteos_detalle`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_099_conteos_detalle`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_100_conteos_detalle`: `FOREIGN KEY (empresa_id, sucursal_id, conteo_id) REFERENCES conteos_inventario(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_101_conteos_detalle`: `FOREIGN KEY (empresa_id, sucursal_id, existencia_id) REFERENCES existencias(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_102_conteos_detalle`: `FOREIGN KEY (empresa_id, contado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.

### conteos_eventos

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `conteo_id` | uuid | No | — |
| `usuario_id` | uuid | No | — |
| `accion` | text | No | — |
| `ocurrido_en` | timestamp with time zone | No | clock_timestamp() |
| `datos` | jsonb | No | '{}'::jsonb |
| `motivo` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `conteos_eventos_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `conteos_eventos_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `conteos_eventos_pkey`: `PRIMARY KEY (id)`.
- `fk_103_conteos_eventos`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_104_conteos_eventos`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_105_conteos_eventos`: `FOREIGN KEY (empresa_id, sucursal_id, conteo_id) REFERENCES conteos_inventario(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_106_conteos_eventos`: `FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.

### ajustes_inventario

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `codigo` | text | No | — |
| `solicitado_por` | uuid | No | — |
| `revisado_por` | uuid | Sí | — |
| `motivo` | text | No | — |
| `motivo_rechazo` | text | Sí | — |
| `estado` | text | No | 'borrador'::text |
| `solicitado_en` | timestamp with time zone | Sí | — |
| `revisado_en` | timestamp with time zone | Sí | — |
| `aplicado_en` | timestamp with time zone | Sí | — |
| `clave_operacion` | uuid | No | — |
| `corrige_ajuste_id` | uuid | Sí | — |
| `version` | bigint | No | 1 |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `ajustes_inventario_check`: `CHECK (revisado_por IS NULL OR revisado_por <> solicitado_por)`.
- `ajustes_inventario_check1`: `CHECK (estado = 'borrador'::text OR solicitado_en IS NOT NULL)`.
- `ajustes_inventario_check2`: `CHECK ((estado = ANY (ARRAY['aprobado'::text, 'rechazado'::text, 'aplicado'::text])) = (revisado_por IS NOT NULL AND revisado_en IS NOT NULL))`.
- `ajustes_inventario_check3`: `CHECK ((estado = 'aplicado'::text) = (aplicado_en IS NOT NULL))`.
- `ajustes_inventario_check4`: `CHECK (estado <> 'rechazado'::text OR COALESCE(btrim(motivo_rechazo), ''::text) <> ''::text)`.
- `ajustes_inventario_check5`: `CHECK (revisado_en IS NULL OR revisado_en >= solicitado_en)`.
- `ajustes_inventario_check6`: `CHECK (aplicado_en IS NULL OR aplicado_en >= revisado_en)`.
- `ajustes_inventario_check7`: `CHECK (corrige_ajuste_id IS NULL OR corrige_ajuste_id <> id)`.
- `ajustes_inventario_empresa_id_clave_operacion_key`: `UNIQUE (empresa_id, clave_operacion)`.
- `ajustes_inventario_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `ajustes_inventario_empresa_id_sucursal_id_codigo_key`: `UNIQUE (empresa_id, sucursal_id, codigo)`.
- `ajustes_inventario_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `ajustes_inventario_estado_check`: `CHECK (estado = ANY (ARRAY['borrador'::text, 'solicitado'::text, 'aprobado'::text, 'rechazado'::text, 'aplicado'::text]))`.
- `ajustes_inventario_motivo_check`: `CHECK (btrim(motivo) <> ''::text)`.
- `ajustes_inventario_pkey`: `PRIMARY KEY (id)`.
- `ajustes_inventario_version_check`: `CHECK (version > 0)`.
- `fk_107_ajustes_inventario`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_108_ajustes_inventario`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_109_ajustes_inventario`: `FOREIGN KEY (empresa_id, solicitado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `fk_110_ajustes_inventario`: `FOREIGN KEY (empresa_id, revisado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `fk_111_ajustes_inventario`: `FOREIGN KEY (empresa_id, sucursal_id, corrige_ajuste_id) REFERENCES ajustes_inventario(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.

### ajustes_inventario_detalle

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `ajuste_id` | uuid | No | — |
| `existencia_id` | uuid | No | — |
| `conteo_detalle_id` | uuid | Sí | — |
| `cantidad_delta` | numeric(20,6) | No | — |
| `version_esperada` | bigint | No | — |
| `observaciones` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `ajustes_inventario_detalle_cantidad_delta_check`: `CHECK (cantidad_delta <> 0::numeric)`.
- `ajustes_inventario_detalle_empresa_id_ajuste_id_existencia__key`: `UNIQUE (empresa_id, ajuste_id, existencia_id)`.
- `ajustes_inventario_detalle_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `ajustes_inventario_detalle_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `ajustes_inventario_detalle_pkey`: `PRIMARY KEY (id)`.
- `ajustes_inventario_detalle_version_esperada_check`: `CHECK (version_esperada > 0)`.
- `fk_112_ajustes_inventario_detalle`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_113_ajustes_inventario_detalle`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_114_ajustes_inventario_detalle`: `FOREIGN KEY (empresa_id, sucursal_id, ajuste_id) REFERENCES ajustes_inventario(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_115_ajustes_inventario_detalle`: `FOREIGN KEY (empresa_id, sucursal_id, existencia_id) REFERENCES existencias(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_116_ajustes_inventario_detalle`: `FOREIGN KEY (empresa_id, sucursal_id, conteo_detalle_id) REFERENCES conteos_detalle(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.

## Menú recetas y producción

### categorias_menu

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `nombre` | text | No | — |
| `orden` | integer | No | 0 |
| `activa` | boolean | No | true |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `categorias_menu_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `categorias_menu_empresa_id_nombre_key`: `UNIQUE (empresa_id, nombre)`.
- `categorias_menu_pkey`: `PRIMARY KEY (id)`.
- `fk_117_categorias_menu`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.

### productos_menu

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `categoria_id` | uuid | No | — |
| `codigo` | text | No | — |
| `nombre` | text | No | — |
| `descripcion` | text | Sí | — |
| `activo` | boolean | No | true |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_118_productos_menu`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_119_productos_menu`: `FOREIGN KEY (empresa_id, categoria_id) REFERENCES categorias_menu(empresa_id, id) ON DELETE RESTRICT`.
- `productos_menu_empresa_id_codigo_key`: `UNIQUE (empresa_id, codigo)`.
- `productos_menu_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `productos_menu_pkey`: `PRIMARY KEY (id)`.

### productos_sucursales

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `producto_id` | uuid | No | — |
| `precio` | numeric(18,2) | No | — |
| `impuesto_incluido` | boolean | No | false |
| `configuracion_impuestos` | jsonb | No | '[]'::jsonb |
| `modalidad` | text | No | — |
| `receta_id` | uuid | Sí | — |
| `insumo_preparado_id` | uuid | Sí | — |
| `disponible_manual` | boolean | No | true |
| `activo` | boolean | No | true |
| `version` | bigint | No | 1 |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_129_productos_sucursales`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_130_productos_sucursales`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_131_productos_sucursales`: `FOREIGN KEY (empresa_id, producto_id) REFERENCES productos_menu(empresa_id, id) ON DELETE RESTRICT`.
- `fk_132_productos_sucursales`: `FOREIGN KEY (empresa_id, receta_id) REFERENCES recetas(empresa_id, id) ON DELETE RESTRICT`.
- `fk_133_productos_sucursales`: `FOREIGN KEY (empresa_id, insumo_preparado_id) REFERENCES insumos(empresa_id, id) ON DELETE RESTRICT`.
- `productos_sucursales_check`: `CHECK (modalidad = 'directa'::text AND receta_id IS NOT NULL AND insumo_preparado_id IS NULL OR modalidad = 'preparado'::text AND insumo_preparado_id IS NOT NULL AND receta_id IS NULL OR modalidad = 'sin_control'::text AND receta_id IS NULL AND insumo_preparado_id IS NULL)`.
- `productos_sucursales_configuracion_impuestos_check`: `CHECK (jsonb_typeof(configuracion_impuestos) = 'array'::text)`.
- `productos_sucursales_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `productos_sucursales_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `productos_sucursales_empresa_id_sucursal_id_producto_id_key`: `UNIQUE (empresa_id, sucursal_id, producto_id)`.
- `productos_sucursales_modalidad_check`: `CHECK (modalidad = ANY (ARRAY['directa'::text, 'preparado'::text, 'sin_control'::text]))`.
- `productos_sucursales_pkey`: `PRIMARY KEY (id)`.
- `productos_sucursales_precio_check`: `CHECK (precio >= 0::numeric)`.
- `productos_sucursales_version_check`: `CHECK (version > 0)`.

### recetas

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `producto_id` | uuid | Sí | — |
| `insumo_resultado_id` | uuid | Sí | — |
| `nombre` | text | No | — |
| `version` | integer | No | — |
| `rendimiento` | numeric(20,6) | No | — |
| `unidad_rendimiento_id` | uuid | No | — |
| `instrucciones` | text | Sí | — |
| `activa` | boolean | No | true |
| `creado_por` | uuid | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_120_recetas`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_121_recetas`: `FOREIGN KEY (empresa_id, producto_id) REFERENCES productos_menu(empresa_id, id) ON DELETE RESTRICT`.
- `fk_122_recetas`: `FOREIGN KEY (empresa_id, insumo_resultado_id) REFERENCES insumos(empresa_id, id) ON DELETE RESTRICT`.
- `fk_123_recetas`: `FOREIGN KEY (empresa_id, unidad_rendimiento_id) REFERENCES unidades_medida(empresa_id, id) ON DELETE RESTRICT`.
- `fk_124_recetas`: `FOREIGN KEY (empresa_id, creado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `recetas_check`: `CHECK (num_nonnulls(producto_id, insumo_resultado_id) >= 1)`.
- `recetas_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `recetas_empresa_id_nombre_version_key`: `UNIQUE (empresa_id, nombre, version)`.
- `recetas_pkey`: `PRIMARY KEY (id)`.
- `recetas_rendimiento_check`: `CHECK (rendimiento > 0::numeric)`.
- `recetas_version_check`: `CHECK (version > 0)`.

### recetas_ingredientes

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `receta_id` | uuid | No | — |
| `insumo_id` | uuid | No | — |
| `unidad_id` | uuid | No | — |
| `cantidad` | numeric(20,6) | No | — |
| `factor_a_base` | numeric(24,12) | No | — |
| `merma_teorica_porcentaje` | numeric(7,4) | No | 0 |
| `observaciones` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_125_recetas_ingredientes`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_126_recetas_ingredientes`: `FOREIGN KEY (empresa_id, receta_id) REFERENCES recetas(empresa_id, id) ON DELETE RESTRICT`.
- `fk_127_recetas_ingredientes`: `FOREIGN KEY (empresa_id, insumo_id) REFERENCES insumos(empresa_id, id) ON DELETE RESTRICT`.
- `fk_128_recetas_ingredientes`: `FOREIGN KEY (empresa_id, unidad_id) REFERENCES unidades_medida(empresa_id, id) ON DELETE RESTRICT`.
- `recetas_ingredientes_cantidad_check`: `CHECK (cantidad > 0::numeric)`.
- `recetas_ingredientes_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `recetas_ingredientes_factor_a_base_check`: `CHECK (factor_a_base > 0::numeric)`.
- `recetas_ingredientes_merma_teorica_porcentaje_check`: `CHECK (merma_teorica_porcentaje >= 0::numeric AND merma_teorica_porcentaje < 100::numeric)`.
- `recetas_ingredientes_pkey`: `PRIMARY KEY (id)`.

### producciones

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `codigo` | text | No | — |
| `receta_id` | uuid | No | — |
| `modalidad` | text | No | — |
| `pedido_detalle_id` | uuid | Sí | — |
| `evento_catering_id` | uuid | Sí | — |
| `cantidad_elaborada` | numeric(20,6) | No | — |
| `unidad_id` | uuid | No | — |
| `receta_snapshot` | jsonb | No | — |
| `estado` | text | No | 'borrador'::text |
| `producido_por` | uuid | No | — |
| `iniciado_en` | timestamp with time zone | No | — |
| `finalizado_en` | timestamp with time zone | Sí | — |
| `clave_operacion` | uuid | No | — |
| `observaciones` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_201_producciones`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_202_producciones`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_203_producciones`: `FOREIGN KEY (empresa_id, receta_id) REFERENCES recetas(empresa_id, id) ON DELETE RESTRICT`.
- `fk_204_producciones`: `FOREIGN KEY (empresa_id, unidad_id) REFERENCES unidades_medida(empresa_id, id) ON DELETE RESTRICT`.
- `fk_205_producciones`: `FOREIGN KEY (empresa_id, producido_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `fk_206_producciones`: `FOREIGN KEY (empresa_id, sucursal_id, pedido_detalle_id) REFERENCES pedidos_detalle(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_207_producciones`: `FOREIGN KEY (empresa_id, sucursal_id, evento_catering_id) REFERENCES eventos_catering(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `producciones_cantidad_elaborada_check`: `CHECK (cantidad_elaborada > 0::numeric)`.
- `producciones_check`: `CHECK ((modalidad = 'directa'::text) = (pedido_detalle_id IS NOT NULL))`.
- `producciones_check1`: `CHECK (finalizado_en IS NULL OR finalizado_en >= iniciado_en)`.
- `producciones_empresa_id_clave_operacion_key`: `UNIQUE (empresa_id, clave_operacion)`.
- `producciones_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `producciones_empresa_id_sucursal_id_codigo_key`: `UNIQUE (empresa_id, sucursal_id, codigo)`.
- `producciones_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `producciones_estado_check`: `CHECK (estado = ANY (ARRAY['borrador'::text, 'confirmada'::text, 'cancelada'::text]))`.
- `producciones_modalidad_check`: `CHECK (modalidad = ANY (ARRAY['directa'::text, 'anticipada'::text]))`.
- `producciones_pkey`: `PRIMARY KEY (id)`.
- `producciones_receta_snapshot_check`: `CHECK (jsonb_typeof(receta_snapshot) = 'object'::text)`.

### producciones_detalle

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `produccion_id` | uuid | No | — |
| `existencia_id` | uuid | No | — |
| `cantidad_consumida_base` | numeric(20,6) | No | — |
| `cantidad_merma_base` | numeric(20,6) | No | 0 |
| `costo_unitario_base` | numeric(20,6) | Sí | — |
| `observaciones` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_208_producciones_detalle`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_209_producciones_detalle`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_210_producciones_detalle`: `FOREIGN KEY (empresa_id, sucursal_id, produccion_id) REFERENCES producciones(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_211_producciones_detalle`: `FOREIGN KEY (empresa_id, sucursal_id, existencia_id) REFERENCES existencias(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `producciones_detalle_cantidad_consumida_base_check`: `CHECK (cantidad_consumida_base > 0::numeric)`.
- `producciones_detalle_check`: `CHECK (cantidad_merma_base >= 0::numeric AND cantidad_merma_base <= cantidad_consumida_base)`.
- `producciones_detalle_costo_unitario_base_check`: `CHECK (costo_unitario_base >= 0::numeric)`.
- `producciones_detalle_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `producciones_detalle_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `producciones_detalle_pkey`: `PRIMARY KEY (id)`.

### porciones_preparadas

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `produccion_id` | uuid | No | — |
| `existencia_id` | uuid | No | — |
| `cantidad_producida_base` | numeric(20,6) | No | — |
| `numero_porciones` | integer | Sí | — |
| `peso_neto` | numeric(20,6) | Sí | — |
| `unidad_peso_id` | uuid | Sí | — |
| `producido_en` | timestamp with time zone | No | — |
| `observaciones` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_212_porciones_preparadas`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_213_porciones_preparadas`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_214_porciones_preparadas`: `FOREIGN KEY (empresa_id, sucursal_id, produccion_id) REFERENCES producciones(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_215_porciones_preparadas`: `FOREIGN KEY (empresa_id, sucursal_id, existencia_id) REFERENCES existencias(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_216_porciones_preparadas`: `FOREIGN KEY (empresa_id, unidad_peso_id) REFERENCES unidades_medida(empresa_id, id) ON DELETE RESTRICT`.
- `porciones_preparadas_cantidad_producida_base_check`: `CHECK (cantidad_producida_base > 0::numeric)`.
- `porciones_preparadas_check`: `CHECK ((peso_neto IS NULL) = (unidad_peso_id IS NULL))`.
- `porciones_preparadas_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `porciones_preparadas_empresa_id_produccion_id_existencia_id_key`: `UNIQUE (empresa_id, produccion_id, existencia_id)`.
- `porciones_preparadas_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `porciones_preparadas_numero_porciones_check`: `CHECK (numero_porciones > 0)`.
- `porciones_preparadas_peso_neto_check`: `CHECK (peso_neto > 0::numeric)`.
- `porciones_preparadas_pkey`: `PRIMARY KEY (id)`.

### consumos_pedidos

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `pedido_detalle_id` | uuid | No | — |
| `existencia_id` | uuid | No | — |
| `cantidad_base` | numeric(20,6) | No | — |
| `registrado_por` | uuid | No | — |
| `ocurrido_en` | timestamp with time zone | No | — |
| `clave_operacion` | uuid | No | — |
| `indice_operacion` | integer | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `consumos_pedidos_cantidad_base_check`: `CHECK (cantidad_base > 0::numeric)`.
- `consumos_pedidos_empresa_id_clave_operacion_indice_operacio_key`: `UNIQUE (empresa_id, clave_operacion, indice_operacion)`.
- `consumos_pedidos_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `consumos_pedidos_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `consumos_pedidos_indice_operacion_check`: `CHECK (indice_operacion > 0)`.
- `consumos_pedidos_pkey`: `PRIMARY KEY (id)`.
- `fk_217_consumos_pedidos`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_218_consumos_pedidos`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_219_consumos_pedidos`: `FOREIGN KEY (empresa_id, sucursal_id, pedido_detalle_id) REFERENCES pedidos_detalle(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_220_consumos_pedidos`: `FOREIGN KEY (empresa_id, sucursal_id, existencia_id) REFERENCES existencias(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_221_consumos_pedidos`: `FOREIGN KEY (empresa_id, registrado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.

## Mesas y reservas

### areas_mesas

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `nombre` | text | No | — |
| `descripcion` | text | Sí | — |
| `activa` | boolean | No | true |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `areas_mesas_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `areas_mesas_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `areas_mesas_empresa_id_sucursal_id_nombre_key`: `UNIQUE (empresa_id, sucursal_id, nombre)`.
- `areas_mesas_pkey`: `PRIMARY KEY (id)`.
- `fk_134_areas_mesas`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_135_areas_mesas`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.

### mesas

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `area_id` | uuid | No | — |
| `numero` | text | No | — |
| `capacidad` | integer | No | — |
| `temporal` | boolean | No | false |
| `activa` | boolean | No | true |
| `version` | bigint | No | 1 |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_136_mesas`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_137_mesas`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_138_mesas`: `FOREIGN KEY (empresa_id, sucursal_id, area_id) REFERENCES areas_mesas(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `mesas_capacidad_check`: `CHECK (capacidad > 0)`.
- `mesas_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `mesas_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `mesas_empresa_id_sucursal_id_numero_key`: `UNIQUE (empresa_id, sucursal_id, numero)`.
- `mesas_pkey`: `PRIMARY KEY (id)`.
- `mesas_version_check`: `CHECK (version > 0)`.

### sesiones_mesa

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `abierta_por` | uuid | No | — |
| `abierta_en` | timestamp with time zone | No | clock_timestamp() |
| `cerrada_por` | uuid | Sí | — |
| `cerrada_en` | timestamp with time zone | Sí | — |
| `personas` | integer | No | — |
| `version` | bigint | No | 1 |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_139_sesiones_mesa`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_140_sesiones_mesa`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_141_sesiones_mesa`: `FOREIGN KEY (empresa_id, abierta_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `fk_142_sesiones_mesa`: `FOREIGN KEY (empresa_id, cerrada_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `sesiones_mesa_check`: `CHECK ((cerrada_por IS NULL) = (cerrada_en IS NULL))`.
- `sesiones_mesa_check1`: `CHECK (cerrada_en IS NULL OR cerrada_en >= abierta_en)`.
- `sesiones_mesa_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `sesiones_mesa_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `sesiones_mesa_personas_check`: `CHECK (personas > 0)`.
- `sesiones_mesa_pkey`: `PRIMARY KEY (id)`.
- `sesiones_mesa_version_check`: `CHECK (version > 0)`.

### sesiones_mesa_mesas

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `sesion_mesa_id` | uuid | No | — |
| `mesa_id` | uuid | No | — |
| `desde` | timestamp with time zone | No | clock_timestamp() |
| `hasta` | timestamp with time zone | Sí | — |
| `usuario_id` | uuid | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_143_sesiones_mesa_mesas`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_144_sesiones_mesa_mesas`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_145_sesiones_mesa_mesas`: `FOREIGN KEY (empresa_id, sucursal_id, sesion_mesa_id) REFERENCES sesiones_mesa(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_146_sesiones_mesa_mesas`: `FOREIGN KEY (empresa_id, sucursal_id, mesa_id) REFERENCES mesas(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_147_sesiones_mesa_mesas`: `FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `sesiones_mesa_mesas_check`: `CHECK (hasta IS NULL OR hasta > desde)`.
- `sesiones_mesa_mesas_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `sesiones_mesa_mesas_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `sesiones_mesa_mesas_pkey`: `PRIMARY KEY (id)`.

### reservas

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `nombre_cliente` | text | No | — |
| `telefono` | text | Sí | — |
| `inicio` | timestamp with time zone | No | — |
| `fin` | timestamp with time zone | No | — |
| `personas` | integer | No | — |
| `estado` | text | No | 'pendiente'::text |
| `creado_por` | uuid | No | — |
| `observaciones` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_148_reservas`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_149_reservas`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_150_reservas`: `FOREIGN KEY (empresa_id, creado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `reservas_check`: `CHECK (fin > inicio)`.
- `reservas_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `reservas_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `reservas_estado_check`: `CHECK (estado = ANY (ARRAY['pendiente'::text, 'confirmada'::text, 'atendida'::text, 'cancelada'::text, 'no_asistio'::text]))`.
- `reservas_personas_check`: `CHECK (personas > 0)`.
- `reservas_pkey`: `PRIMARY KEY (id)`.

### reservas_mesas

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `reserva_id` | uuid | No | — |
| `mesa_id` | uuid | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_151_reservas_mesas`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_152_reservas_mesas`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_153_reservas_mesas`: `FOREIGN KEY (empresa_id, sucursal_id, reserva_id) REFERENCES reservas(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_154_reservas_mesas`: `FOREIGN KEY (empresa_id, sucursal_id, mesa_id) REFERENCES mesas(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `reservas_mesas_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `reservas_mesas_empresa_id_reserva_id_mesa_id_key`: `UNIQUE (empresa_id, reserva_id, mesa_id)`.
- `reservas_mesas_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `reservas_mesas_pkey`: `PRIMARY KEY (id)`.

## Pedidos y cocina

### pedidos

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `codigo` | text | No | — |
| `tipo` | text | No | — |
| `sesion_mesa_id` | uuid | Sí | — |
| `creado_por` | uuid | No | — |
| `tomado_por` | uuid | No | — |
| `modificado_por` | uuid | No | — |
| `confirmado_por` | uuid | Sí | — |
| `confirmado_en` | timestamp with time zone | Sí | — |
| `cancelado_por` | uuid | Sí | — |
| `cancelado_en` | timestamp with time zone | Sí | — |
| `motivo_cancelacion` | text | Sí | — |
| `cliente_nombre` | text | Sí | — |
| `estado` | text | No | 'borrador'::text |
| `observaciones` | text | Sí | — |
| `clave_operacion` | uuid | No | — |
| `version` | bigint | No | 1 |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_155_pedidos`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_156_pedidos`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_157_pedidos`: `FOREIGN KEY (empresa_id, sucursal_id, sesion_mesa_id) REFERENCES sesiones_mesa(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_158_pedidos`: `FOREIGN KEY (empresa_id, creado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `fk_159_pedidos`: `FOREIGN KEY (empresa_id, tomado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `fk_160_pedidos`: `FOREIGN KEY (empresa_id, modificado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `fk_161_pedidos`: `FOREIGN KEY (empresa_id, confirmado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `fk_162_pedidos`: `FOREIGN KEY (empresa_id, cancelado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `pedidos_check`: `CHECK ((tipo = 'local'::text) = (sesion_mesa_id IS NOT NULL))`.
- `pedidos_check1`: `CHECK (estado <> 'cancelado'::text OR cancelado_por IS NOT NULL AND cancelado_en IS NOT NULL AND COALESCE(btrim(motivo_cancelacion), ''::text) <> ''::text)`.
- `pedidos_check2`: `CHECK ((confirmado_por IS NULL) = (confirmado_en IS NULL))`.
- `pedidos_empresa_id_clave_operacion_key`: `UNIQUE (empresa_id, clave_operacion)`.
- `pedidos_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `pedidos_empresa_id_sucursal_id_codigo_key`: `UNIQUE (empresa_id, sucursal_id, codigo)`.
- `pedidos_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `pedidos_estado_check`: `CHECK (estado = ANY (ARRAY['borrador'::text, 'confirmado'::text, 'en_preparacion'::text, 'listo'::text, 'servido'::text, 'finalizado'::text, 'cancelado'::text]))`.
- `pedidos_pkey`: `PRIMARY KEY (id)`.
- `pedidos_tipo_check`: `CHECK (tipo = ANY (ARRAY['local'::text, 'delivery'::text, 'pickup'::text]))`.
- `pedidos_version_check`: `CHECK (version > 0)`.

### pedidos_detalle

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `pedido_id` | uuid | No | — |
| `producto_sucursal_id` | uuid | No | — |
| `nombre_producto` | text | No | — |
| `cantidad` | numeric(20,6) | No | — |
| `precio_unitario` | numeric(18,2) | No | — |
| `modalidad` | text | No | — |
| `receta_id` | uuid | Sí | — |
| `insumo_preparado_id` | uuid | Sí | — |
| `impuestos_snapshot` | jsonb | No | '[]'::jsonb |
| `importe_impuesto` | numeric(18,2) | No | 0 |
| `importe_original` | numeric(18,2) | No | — |
| `secuencia` | bigint | No | — |
| `estado` | text | No | 'pendiente'::text |
| `observaciones` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_163_pedidos_detalle`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_164_pedidos_detalle`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_165_pedidos_detalle`: `FOREIGN KEY (empresa_id, sucursal_id, pedido_id) REFERENCES pedidos(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_166_pedidos_detalle`: `FOREIGN KEY (empresa_id, sucursal_id, producto_sucursal_id) REFERENCES productos_sucursales(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_167_pedidos_detalle`: `FOREIGN KEY (empresa_id, receta_id) REFERENCES recetas(empresa_id, id) ON DELETE RESTRICT`.
- `fk_168_pedidos_detalle`: `FOREIGN KEY (empresa_id, insumo_preparado_id) REFERENCES insumos(empresa_id, id) ON DELETE RESTRICT`.
- `pedidos_detalle_cantidad_check`: `CHECK (cantidad > 0::numeric)`.
- `pedidos_detalle_check`: `CHECK (modalidad = 'directa'::text AND receta_id IS NOT NULL AND insumo_preparado_id IS NULL OR modalidad = 'preparado'::text AND insumo_preparado_id IS NOT NULL AND receta_id IS NULL OR modalidad = 'sin_control'::text AND receta_id IS NULL AND insumo_preparado_id IS NULL)`.
- `pedidos_detalle_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `pedidos_detalle_empresa_id_pedido_id_secuencia_key`: `UNIQUE (empresa_id, pedido_id, secuencia)`.
- `pedidos_detalle_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `pedidos_detalle_empresa_id_sucursal_id_pedido_id_id_key`: `UNIQUE (empresa_id, sucursal_id, pedido_id, id)`.
- `pedidos_detalle_estado_check`: `CHECK (estado = ANY (ARRAY['pendiente'::text, 'en_preparacion'::text, 'listo'::text, 'servido'::text, 'cancelado'::text]))`.
- `pedidos_detalle_importe_impuesto_check`: `CHECK (importe_impuesto >= 0::numeric)`.
- `pedidos_detalle_importe_original_check`: `CHECK (importe_original >= 0::numeric)`.
- `pedidos_detalle_modalidad_check`: `CHECK (modalidad = ANY (ARRAY['directa'::text, 'preparado'::text, 'sin_control'::text]))`.
- `pedidos_detalle_pkey`: `PRIMARY KEY (id)`.
- `pedidos_detalle_precio_unitario_check`: `CHECK (precio_unitario >= 0::numeric)`.
- `pedidos_detalle_secuencia_check`: `CHECK (secuencia > 0)`.

### pedidos_eventos

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `pedido_id` | uuid | No | — |
| `pedido_detalle_id` | uuid | Sí | — |
| `usuario_id` | uuid | Sí | — |
| `actor_tipo` | text | No | 'usuario'::text |
| `accion` | text | No | — |
| `estado_anterior` | text | Sí | — |
| `estado_nuevo` | text | Sí | — |
| `motivo` | text | Sí | — |
| `datos` | jsonb | No | '{}'::jsonb |
| `ocurrido_en` | timestamp with time zone | No | clock_timestamp() |
| `clave_evento` | uuid | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_169_pedidos_eventos`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_170_pedidos_eventos`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_171_pedidos_eventos`: `FOREIGN KEY (empresa_id, sucursal_id, pedido_id) REFERENCES pedidos(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_172_pedidos_eventos`: `FOREIGN KEY (empresa_id, sucursal_id, pedido_id, pedido_detalle_id) REFERENCES pedidos_detalle(empresa_id, sucursal_id, pedido_id, id) ON DELETE RESTRICT`.
- `fk_173_pedidos_eventos`: `FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `pedidos_eventos_actor_tipo_check`: `CHECK (actor_tipo = ANY (ARRAY['usuario'::text, 'sistema'::text]))`.
- `pedidos_eventos_check`: `CHECK (actor_tipo <> 'usuario'::text OR usuario_id IS NOT NULL)`.
- `pedidos_eventos_empresa_id_clave_evento_key`: `UNIQUE (empresa_id, clave_evento)`.
- `pedidos_eventos_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `pedidos_eventos_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `pedidos_eventos_pkey`: `PRIMARY KEY (id)`.

### pedidos_revisiones

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `pedido_detalle_id` | uuid | No | — |
| `autorizacion_id` | uuid | Sí | — |
| `usuario_id` | uuid | No | — |
| `version` | integer | No | — |
| `anterior` | jsonb | No | — |
| `nuevo` | jsonb | No | — |
| `motivo` | text | No | — |
| `clave_operacion` | uuid | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_239_pedidos_revisiones`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_240_pedidos_revisiones`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_241_pedidos_revisiones`: `FOREIGN KEY (empresa_id, sucursal_id, pedido_detalle_id) REFERENCES pedidos_detalle(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_242_pedidos_revisiones`: `FOREIGN KEY (empresa_id, sucursal_id, autorizacion_id) REFERENCES autorizaciones_operativas(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_243_pedidos_revisiones`: `FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `pedidos_revisiones_empresa_id_clave_operacion_key`: `UNIQUE (empresa_id, clave_operacion)`.
- `pedidos_revisiones_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `pedidos_revisiones_empresa_id_pedido_detalle_id_version_key`: `UNIQUE (empresa_id, pedido_detalle_id, version)`.
- `pedidos_revisiones_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `pedidos_revisiones_motivo_check`: `CHECK (btrim(motivo) <> ''::text)`.
- `pedidos_revisiones_pkey`: `PRIMARY KEY (id)`.
- `pedidos_revisiones_version_check`: `CHECK (version > 0)`.

### delivery_info

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `pedido_id` | uuid | No | — |
| `empresa_entrega` | text | Sí | — |
| `conductor` | text | Sí | — |
| `telefono_conductor` | text | Sí | — |
| `receptor` | text | No | — |
| `telefono_receptor` | text | No | — |
| `direccion` | text | No | — |
| `referencia` | text | Sí | — |
| `programado_en` | timestamp with time zone | Sí | — |
| `entregado_en` | timestamp with time zone | Sí | — |
| `entregado_por` | uuid | Sí | — |
| `observaciones` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `delivery_info_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `delivery_info_empresa_id_pedido_id_key`: `UNIQUE (empresa_id, pedido_id)`.
- `delivery_info_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `delivery_info_pkey`: `PRIMARY KEY (id)`.
- `fk_174_delivery_info`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_175_delivery_info`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_176_delivery_info`: `FOREIGN KEY (empresa_id, sucursal_id, pedido_id) REFERENCES pedidos(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_177_delivery_info`: `FOREIGN KEY (empresa_id, entregado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.

### pickup_info

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `pedido_id` | uuid | No | — |
| `solicitante` | text | No | — |
| `telefono_solicitante` | text | Sí | — |
| `persona_retira` | text | No | — |
| `telefono_retira` | text | Sí | — |
| `programado_en` | timestamp with time zone | Sí | — |
| `retirado_en` | timestamp with time zone | Sí | — |
| `entregado_por` | uuid | Sí | — |
| `observaciones` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_178_pickup_info`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_179_pickup_info`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_180_pickup_info`: `FOREIGN KEY (empresa_id, sucursal_id, pedido_id) REFERENCES pedidos(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_181_pickup_info`: `FOREIGN KEY (empresa_id, entregado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `pickup_info_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `pickup_info_empresa_id_pedido_id_key`: `UNIQUE (empresa_id, pedido_id)`.
- `pickup_info_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `pickup_info_pkey`: `PRIMARY KEY (id)`.

### estaciones_cocina

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `nombre` | text | No | — |
| `activa` | boolean | No | true |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `estaciones_cocina_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `estaciones_cocina_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `estaciones_cocina_empresa_id_sucursal_id_nombre_key`: `UNIQUE (empresa_id, sucursal_id, nombre)`.
- `estaciones_cocina_pkey`: `PRIMARY KEY (id)`.
- `fk_182_estaciones_cocina`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_183_estaciones_cocina`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.

### productos_estaciones

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `producto_sucursal_id` | uuid | No | — |
| `estacion_id` | uuid | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_184_productos_estaciones`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_185_productos_estaciones`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_186_productos_estaciones`: `FOREIGN KEY (empresa_id, sucursal_id, producto_sucursal_id) REFERENCES productos_sucursales(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_187_productos_estaciones`: `FOREIGN KEY (empresa_id, sucursal_id, estacion_id) REFERENCES estaciones_cocina(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `productos_estaciones_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `productos_estaciones_empresa_id_producto_sucursal_id_estaci_key`: `UNIQUE (empresa_id, producto_sucursal_id, estacion_id)`.
- `productos_estaciones_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `productos_estaciones_pkey`: `PRIMARY KEY (id)`.

### comandas

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `pedido_id` | uuid | No | — |
| `estacion_id` | uuid | No | — |
| `enviado_por` | uuid | No | — |
| `enviado_en` | timestamp with time zone | No | — |
| `revision` | integer | No | — |
| `clave_operacion` | uuid | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `comandas_empresa_id_clave_operacion_key`: `UNIQUE (empresa_id, clave_operacion)`.
- `comandas_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `comandas_empresa_id_pedido_id_estacion_id_revision_key`: `UNIQUE (empresa_id, pedido_id, estacion_id, revision)`.
- `comandas_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `comandas_pkey`: `PRIMARY KEY (id)`.
- `comandas_revision_check`: `CHECK (revision > 0)`.
- `fk_188_comandas`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_189_comandas`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_190_comandas`: `FOREIGN KEY (empresa_id, sucursal_id, pedido_id) REFERENCES pedidos(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_191_comandas`: `FOREIGN KEY (empresa_id, sucursal_id, estacion_id) REFERENCES estaciones_cocina(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_192_comandas`: `FOREIGN KEY (empresa_id, enviado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.

### comandas_detalle

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `comanda_id` | uuid | No | — |
| `pedido_detalle_id` | uuid | No | — |
| `cantidad` | numeric(20,6) | No | — |
| `cantidad_iniciada` | numeric(20,6) | No | 0 |
| `estado` | text | No | 'pendiente'::text |
| `version` | bigint | No | 1 |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `comandas_detalle_cantidad_check`: `CHECK (cantidad > 0::numeric)`.
- `comandas_detalle_check`: `CHECK (cantidad_iniciada >= 0::numeric AND cantidad_iniciada <= cantidad)`.
- `comandas_detalle_empresa_id_comanda_id_pedido_detalle_id_key`: `UNIQUE (empresa_id, comanda_id, pedido_detalle_id)`.
- `comandas_detalle_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `comandas_detalle_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `comandas_detalle_estado_check`: `CHECK (estado = ANY (ARRAY['pendiente'::text, 'en_preparacion'::text, 'listo'::text, 'servido'::text, 'cancelado'::text]))`.
- `comandas_detalle_pkey`: `PRIMARY KEY (id)`.
- `comandas_detalle_version_check`: `CHECK (version > 0)`.
- `fk_193_comandas_detalle`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_194_comandas_detalle`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_195_comandas_detalle`: `FOREIGN KEY (empresa_id, sucursal_id, comanda_id) REFERENCES comandas(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_196_comandas_detalle`: `FOREIGN KEY (empresa_id, sucursal_id, pedido_detalle_id) REFERENCES pedidos_detalle(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.

### cocina_eventos

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `comanda_detalle_id` | uuid | No | — |
| `usuario_id` | uuid | Sí | — |
| `actor_tipo` | text | No | — |
| `estado_anterior` | text | Sí | — |
| `estado_nuevo` | text | No | — |
| `ocurrido_en` | timestamp with time zone | No | clock_timestamp() |
| `motivo` | text | Sí | — |
| `clave_evento` | uuid | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `cocina_eventos_actor_tipo_check`: `CHECK (actor_tipo = ANY (ARRAY['usuario'::text, 'sistema'::text]))`.
- `cocina_eventos_check`: `CHECK (actor_tipo <> 'usuario'::text OR usuario_id IS NOT NULL)`.
- `cocina_eventos_empresa_id_clave_evento_key`: `UNIQUE (empresa_id, clave_evento)`.
- `cocina_eventos_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `cocina_eventos_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `cocina_eventos_pkey`: `PRIMARY KEY (id)`.
- `fk_197_cocina_eventos`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_198_cocina_eventos`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_199_cocina_eventos`: `FOREIGN KEY (empresa_id, sucursal_id, comanda_detalle_id) REFERENCES comandas_detalle(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_200_cocina_eventos`: `FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.

## Catering definido

### eventos_catering

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `codigo` | text | No | — |
| `nombre` | text | No | — |
| `inicio_previsto` | timestamp with time zone | Sí | — |
| `fin_previsto` | timestamp with time zone | Sí | — |
| `personas_previstas` | integer | Sí | — |
| `lugar` | text | Sí | — |
| `creado_por` | uuid | No | — |
| `observaciones` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `eventos_catering_check`: `CHECK (fin_previsto IS NULL OR inicio_previsto IS NULL OR fin_previsto > inicio_previsto)`.
- `eventos_catering_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `eventos_catering_empresa_id_sucursal_id_codigo_key`: `UNIQUE (empresa_id, sucursal_id, codigo)`.
- `eventos_catering_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `eventos_catering_personas_previstas_check`: `CHECK (personas_previstas > 0)`.
- `eventos_catering_pkey`: `PRIMARY KEY (id)`.
- `fk_067_eventos_catering`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_068_eventos_catering`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_069_eventos_catering`: `FOREIGN KEY (empresa_id, creado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.

### catering_planificacion

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `evento_id` | uuid | No | — |
| `insumo_id` | uuid | No | — |
| `unidad_id` | uuid | No | — |
| `cantidad_estimada` | numeric(20,6) | No | — |
| `observaciones` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `catering_planificacion_cantidad_estimada_check`: `CHECK (cantidad_estimada > 0::numeric)`.
- `catering_planificacion_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `catering_planificacion_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `catering_planificacion_pkey`: `PRIMARY KEY (id)`.
- `fk_070_catering_planificacion`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_071_catering_planificacion`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_072_catering_planificacion`: `FOREIGN KEY (empresa_id, sucursal_id, evento_id) REFERENCES eventos_catering(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_073_catering_planificacion`: `FOREIGN KEY (empresa_id, insumo_id) REFERENCES insumos(empresa_id, id) ON DELETE RESTRICT`.
- `fk_074_catering_planificacion`: `FOREIGN KEY (empresa_id, unidad_id) REFERENCES unidades_medida(empresa_id, id) ON DELETE RESTRICT`.

## Autorizaciones y descuentos

### autorizaciones_operativas

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `accion` | text | No | — |
| `solicitado_por` | uuid | No | — |
| `revisado_por` | uuid | Sí | — |
| `estado` | text | No | 'pendiente'::text |
| `motivo` | text | No | — |
| `payload` | jsonb | No | — |
| `hash_payload` | text | No | — |
| `version_objetivo` | bigint | No | — |
| `revisado_en` | timestamp with time zone | Sí | — |
| `clave_operacion` | uuid | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `autorizaciones_operativas_accion_check`: `CHECK (accion = ANY (ARRAY['cancelar_enviado'::text, 'modificar_enviado'::text, 'retiro_efectivo'::text, 'cierre_diferencia'::text, 'corregir_cierre'::text, 'traspaso_efectivo'::text, 'recuperar_inventario'::text]))`.
- `autorizaciones_operativas_check`: `CHECK ((estado = 'pendiente'::text) = (revisado_por IS NULL AND revisado_en IS NULL))`.
- `autorizaciones_operativas_empresa_id_clave_operacion_key`: `UNIQUE (empresa_id, clave_operacion)`.
- `autorizaciones_operativas_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `autorizaciones_operativas_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `autorizaciones_operativas_estado_check`: `CHECK (estado = ANY (ARRAY['pendiente'::text, 'aprobada'::text, 'rechazada'::text]))`.
- `autorizaciones_operativas_hash_payload_check`: `CHECK (hash_payload ~ '^[0-9a-f]{64}$'::text)`.
- `autorizaciones_operativas_motivo_check`: `CHECK (btrim(motivo) <> ''::text)`.
- `autorizaciones_operativas_payload_check`: `CHECK (jsonb_typeof(payload) = 'object'::text)`.
- `autorizaciones_operativas_pkey`: `PRIMARY KEY (id)`.
- `autorizaciones_operativas_version_objetivo_check`: `CHECK (version_objetivo > 0)`.
- `fk_235_autorizaciones_operativas`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_236_autorizaciones_operativas`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_237_autorizaciones_operativas`: `FOREIGN KEY (empresa_id, solicitado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `fk_238_autorizaciones_operativas`: `FOREIGN KEY (empresa_id, revisado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.

### descuentos_solicitudes

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `pedido_id` | uuid | No | — |
| `cuenta_id` | uuid | Sí | — |
| `tipo` | text | No | — |
| `valor_solicitado` | numeric(18,4) | No | — |
| `valor_aprobado` | numeric(18,4) | Sí | — |
| `solicitado_por` | uuid | No | — |
| `revisado_por` | uuid | Sí | — |
| `revisado_en` | timestamp with time zone | Sí | — |
| `estado` | text | No | 'pendiente'::text |
| `motivo` | text | No | — |
| `version_pedido` | bigint | No | — |
| `base_elegible` | numeric(18,2) | No | — |
| `excepcion_acumulacion` | boolean | No | false |
| `calculo` | jsonb | No | — |
| `clave_operacion` | uuid | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `descuentos_solicitudes_base_elegible_check`: `CHECK (base_elegible > 0::numeric)`.
- `descuentos_solicitudes_check`: `CHECK (tipo <> 'porcentaje'::text OR valor_solicitado <= 100::numeric AND (valor_aprobado IS NULL OR valor_aprobado <= 100::numeric))`.
- `descuentos_solicitudes_check1`: `CHECK (estado <> 'aprobado'::text OR valor_aprobado IS NOT NULL AND revisado_por IS NOT NULL AND revisado_en IS NOT NULL)`.
- `descuentos_solicitudes_empresa_id_clave_operacion_key`: `UNIQUE (empresa_id, clave_operacion)`.
- `descuentos_solicitudes_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `descuentos_solicitudes_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `descuentos_solicitudes_estado_check`: `CHECK (estado = ANY (ARRAY['pendiente'::text, 'aprobado'::text, 'rechazado'::text]))`.
- `descuentos_solicitudes_motivo_check`: `CHECK (btrim(motivo) <> ''::text)`.
- `descuentos_solicitudes_pkey`: `PRIMARY KEY (id)`.
- `descuentos_solicitudes_tipo_check`: `CHECK (tipo = ANY (ARRAY['porcentaje'::text, 'importe'::text]))`.
- `descuentos_solicitudes_valor_aprobado_check`: `CHECK (valor_aprobado > 0::numeric)`.
- `descuentos_solicitudes_valor_solicitado_check`: `CHECK (valor_solicitado > 0::numeric)`.
- `descuentos_solicitudes_version_pedido_check`: `CHECK (version_pedido > 0)`.
- `fk_335_descuentos_solicitudes`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_336_descuentos_solicitudes`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_337_descuentos_solicitudes`: `FOREIGN KEY (empresa_id, sucursal_id, pedido_id) REFERENCES pedidos(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_338_descuentos_solicitudes`: `FOREIGN KEY (empresa_id, sucursal_id, cuenta_id) REFERENCES cuentas(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_339_descuentos_solicitudes`: `FOREIGN KEY (empresa_id, solicitado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `fk_340_descuentos_solicitudes`: `FOREIGN KEY (empresa_id, revisado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.

### descuentos_solicitudes_detalle

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `solicitud_id` | uuid | No | — |
| `asignacion_id` | uuid | No | — |
| `base_elegible` | numeric(18,2) | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `descuentos_solicitudes_detall_empresa_id_solicitud_id_asign_key`: `UNIQUE (empresa_id, solicitud_id, asignacion_id)`.
- `descuentos_solicitudes_detalle_base_elegible_check`: `CHECK (base_elegible > 0::numeric)`.
- `descuentos_solicitudes_detalle_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `descuentos_solicitudes_detalle_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `descuentos_solicitudes_detalle_pkey`: `PRIMARY KEY (id)`.
- `fk_341_descuentos_solicitudes_detalle`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_342_descuentos_solicitudes_detalle`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_343_descuentos_solicitudes_detalle`: `FOREIGN KEY (empresa_id, sucursal_id, solicitud_id) REFERENCES descuentos_solicitudes(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_344_descuentos_solicitudes_detalle`: `FOREIGN KEY (empresa_id, sucursal_id, asignacion_id) REFERENCES cuentas_asignaciones(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.

### descuentos_aplicados

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `solicitud_id` | uuid | No | — |
| `aplicado_por` | uuid | No | — |
| `importe` | numeric(18,2) | No | — |
| `calculo_snapshot` | jsonb | No | — |
| `clave_operacion` | uuid | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `descuentos_aplicados_empresa_id_clave_operacion_key`: `UNIQUE (empresa_id, clave_operacion)`.
- `descuentos_aplicados_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `descuentos_aplicados_empresa_id_solicitud_id_key`: `UNIQUE (empresa_id, solicitud_id)`.
- `descuentos_aplicados_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `descuentos_aplicados_importe_check`: `CHECK (importe > 0::numeric)`.
- `descuentos_aplicados_pkey`: `PRIMARY KEY (id)`.
- `fk_345_descuentos_aplicados`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_346_descuentos_aplicados`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_347_descuentos_aplicados`: `FOREIGN KEY (empresa_id, sucursal_id, solicitud_id) REFERENCES descuentos_solicitudes(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_348_descuentos_aplicados`: `FOREIGN KEY (empresa_id, aplicado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.

### descuentos_asignaciones

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `descuento_id` | uuid | No | — |
| `asignacion_id` | uuid | No | — |
| `evento_cuenta_id` | uuid | No | — |
| `importe` | numeric(18,2) | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `descuentos_asignaciones_empresa_id_descuento_id_asignacion__key`: `UNIQUE (empresa_id, descuento_id, asignacion_id)`.
- `descuentos_asignaciones_empresa_id_evento_cuenta_id_key`: `UNIQUE (empresa_id, evento_cuenta_id)`.
- `descuentos_asignaciones_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `descuentos_asignaciones_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `descuentos_asignaciones_importe_check`: `CHECK (importe > 0::numeric)`.
- `descuentos_asignaciones_pkey`: `PRIMARY KEY (id)`.
- `fk_349_descuentos_asignaciones`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_350_descuentos_asignaciones`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_351_descuentos_asignaciones`: `FOREIGN KEY (empresa_id, sucursal_id, descuento_id) REFERENCES descuentos_aplicados(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_352_descuentos_asignaciones`: `FOREIGN KEY (empresa_id, sucursal_id, asignacion_id) REFERENCES cuentas_asignaciones(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_353_descuentos_asignaciones`: `FOREIGN KEY (empresa_id, sucursal_id, evento_cuenta_id) REFERENCES cuentas_eventos(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.

## Cuentas caja pagos y propinas

### cuentas

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `pedido_id` | uuid | No | — |
| `nombre` | text | No | — |
| `modalidad_division` | text | No | 'sin_dividir'::text |
| `version` | bigint | No | 1 |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `cuentas_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `cuentas_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `cuentas_empresa_id_sucursal_id_pedido_id_id_key`: `UNIQUE (empresa_id, sucursal_id, pedido_id, id)`.
- `cuentas_modalidad_division_check`: `CHECK (modalidad_division = ANY (ARRAY['sin_dividir'::text, 'productos'::text, 'personas'::text, 'importes'::text]))`.
- `cuentas_pkey`: `PRIMARY KEY (id)`.
- `cuentas_version_check`: `CHECK (version > 0)`.
- `fk_244_cuentas`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_245_cuentas`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_246_cuentas`: `FOREIGN KEY (empresa_id, sucursal_id, pedido_id) REFERENCES pedidos(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.

### cuentas_asignaciones

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `pedido_id` | uuid | No | — |
| `cuenta_id` | uuid | No | — |
| `pedido_detalle_id` | uuid | No | — |
| `cantidad` | numeric(20,6) | Sí | — |
| `importe_original` | numeric(18,2) | No | — |
| `secuencia` | bigint | No | — |
| `creado_por` | uuid | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `cuentas_asignaciones_cantidad_check`: `CHECK (cantidad > 0::numeric)`.
- `cuentas_asignaciones_empresa_id_cuenta_id_secuencia_key`: `UNIQUE (empresa_id, cuenta_id, secuencia)`.
- `cuentas_asignaciones_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `cuentas_asignaciones_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `cuentas_asignaciones_importe_original_check`: `CHECK (importe_original >= 0::numeric)`.
- `cuentas_asignaciones_pkey`: `PRIMARY KEY (id)`.
- `cuentas_asignaciones_secuencia_check`: `CHECK (secuencia > 0)`.
- `fk_247_cuentas_asignaciones`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_248_cuentas_asignaciones`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_249_cuentas_asignaciones`: `FOREIGN KEY (empresa_id, sucursal_id, pedido_id, cuenta_id) REFERENCES cuentas(empresa_id, sucursal_id, pedido_id, id) ON DELETE RESTRICT`.
- `fk_250_cuentas_asignaciones`: `FOREIGN KEY (empresa_id, sucursal_id, pedido_id, pedido_detalle_id) REFERENCES pedidos_detalle(empresa_id, sucursal_id, pedido_id, id) ON DELETE RESTRICT`.
- `fk_251_cuentas_asignaciones`: `FOREIGN KEY (empresa_id, creado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.

### cuentas_eventos

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `asignacion_id` | uuid | No | — |
| `asignacion_pareja_id` | uuid | Sí | — |
| `autorizacion_id` | uuid | Sí | — |
| `revision_id` | uuid | Sí | — |
| `tipo` | text | No | — |
| `importe_delta` | numeric(18,2) | No | — |
| `usuario_id` | uuid | No | — |
| `motivo` | text | No | — |
| `clave_operacion` | uuid | No | — |
| `indice_operacion` | integer | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `cuentas_eventos_empresa_id_clave_operacion_indice_operacion_key`: `UNIQUE (empresa_id, clave_operacion, indice_operacion)`.
- `cuentas_eventos_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `cuentas_eventos_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `cuentas_eventos_importe_delta_check`: `CHECK (importe_delta <> 0::numeric)`.
- `cuentas_eventos_indice_operacion_check`: `CHECK (indice_operacion > 0)`.
- `cuentas_eventos_pkey`: `PRIMARY KEY (id)`.
- `cuentas_eventos_tipo_check`: `CHECK (tipo = ANY (ARRAY['redistribucion'::text, 'descuento'::text, 'correccion_autorizada'::text]))`.
- `fk_252_cuentas_eventos`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_253_cuentas_eventos`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_254_cuentas_eventos`: `FOREIGN KEY (empresa_id, sucursal_id, asignacion_id) REFERENCES cuentas_asignaciones(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_255_cuentas_eventos`: `FOREIGN KEY (empresa_id, sucursal_id, asignacion_pareja_id) REFERENCES cuentas_asignaciones(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_256_cuentas_eventos`: `FOREIGN KEY (empresa_id, sucursal_id, autorizacion_id) REFERENCES autorizaciones_operativas(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_257_cuentas_eventos`: `FOREIGN KEY (empresa_id, sucursal_id, revision_id) REFERENCES pedidos_revisiones(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_258_cuentas_eventos`: `FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.

### metodos_pago

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `codigo` | text | No | — |
| `nombre` | text | No | — |
| `es_efectivo` | boolean | No | false |
| `activo` | boolean | No | true |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_259_metodos_pago`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `metodos_pago_codigo_check`: `CHECK (codigo <> 'mixto'::text)`.
- `metodos_pago_empresa_id_codigo_key`: `UNIQUE (empresa_id, codigo)`.
- `metodos_pago_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `metodos_pago_pkey`: `PRIMARY KEY (id)`.

### cajas

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `codigo` | text | No | — |
| `nombre` | text | No | — |
| `activa` | boolean | No | true |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `cajas_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `cajas_empresa_id_sucursal_id_codigo_key`: `UNIQUE (empresa_id, sucursal_id, codigo)`.
- `cajas_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `cajas_pkey`: `PRIMARY KEY (id)`.
- `fk_260_cajas`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_261_cajas`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.

### cajas_usuarios

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `caja_id` | uuid | No | — |
| `usuario_id` | uuid | No | — |
| `activo` | boolean | No | true |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `cajas_usuarios_empresa_id_caja_id_usuario_id_key`: `UNIQUE (empresa_id, caja_id, usuario_id)`.
- `cajas_usuarios_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `cajas_usuarios_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `cajas_usuarios_pkey`: `PRIMARY KEY (id)`.
- `fk_262_cajas_usuarios`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_263_cajas_usuarios`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_264_cajas_usuarios`: `FOREIGN KEY (empresa_id, sucursal_id, caja_id) REFERENCES cajas(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_265_cajas_usuarios`: `FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.

### cajas_metodos_pago

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `caja_id` | uuid | No | — |
| `metodo_pago_id` | uuid | No | — |
| `activo` | boolean | No | true |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `cajas_metodos_pago_empresa_id_caja_id_metodo_pago_id_key`: `UNIQUE (empresa_id, caja_id, metodo_pago_id)`.
- `cajas_metodos_pago_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `cajas_metodos_pago_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `cajas_metodos_pago_pkey`: `PRIMARY KEY (id)`.
- `fk_266_cajas_metodos_pago`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_267_cajas_metodos_pago`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_268_cajas_metodos_pago`: `FOREIGN KEY (empresa_id, sucursal_id, caja_id) REFERENCES cajas(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_269_cajas_metodos_pago`: `FOREIGN KEY (empresa_id, metodo_pago_id) REFERENCES metodos_pago(empresa_id, id) ON DELETE RESTRICT`.

### turnos_caja

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `caja_id` | uuid | No | — |
| `cajero_id` | uuid | No | — |
| `estado` | text | No | 'abierto'::text |
| `abierto_en` | timestamp with time zone | No | — |
| `inicio_cierre_en` | timestamp with time zone | Sí | — |
| `cerrado_en` | timestamp with time zone | Sí | — |
| `cerrado_por` | uuid | Sí | — |
| `fondo_inicial` | numeric(18,2) | No | — |
| `efectivo_esperado` | numeric(18,2) | Sí | — |
| `efectivo_contado` | numeric(18,2) | Sí | — |
| `diferencia` | numeric(18,2) | Sí | (efectivo_contado - efectivo_esperado) (generada) |
| `autorizacion_cierre_id` | uuid | Sí | — |
| `version` | bigint | No | 1 |
| `observaciones` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_270_turnos_caja`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_271_turnos_caja`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_272_turnos_caja`: `FOREIGN KEY (empresa_id, sucursal_id, caja_id) REFERENCES cajas(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_273_turnos_caja`: `FOREIGN KEY (empresa_id, sucursal_id, autorizacion_cierre_id) REFERENCES autorizaciones_operativas(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_274_turnos_caja`: `FOREIGN KEY (empresa_id, cajero_id) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `fk_275_turnos_caja`: `FOREIGN KEY (empresa_id, cerrado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `turnos_caja_check`: `CHECK (estado <> 'cerrado'::text OR cerrado_en IS NOT NULL AND cerrado_por IS NOT NULL AND inicio_cierre_en IS NOT NULL AND efectivo_esperado IS NOT NULL AND efectivo_contado IS NOT NULL)`.
- `turnos_caja_check1`: `CHECK (estado = 'abierto'::text OR inicio_cierre_en IS NOT NULL)`.
- `turnos_caja_check2`: `CHECK (cerrado_en IS NULL OR cerrado_en >= abierto_en)`.
- `turnos_caja_check3`: `CHECK (efectivo_contado IS NULL OR efectivo_esperado IS NULL OR efectivo_contado = efectivo_esperado OR autorizacion_cierre_id IS NOT NULL)`.
- `turnos_caja_efectivo_contado_check`: `CHECK (efectivo_contado >= 0::numeric)`.
- `turnos_caja_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `turnos_caja_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `turnos_caja_estado_check`: `CHECK (estado = ANY (ARRAY['abierto'::text, 'cerrando'::text, 'cerrado'::text]))`.
- `turnos_caja_fondo_inicial_check`: `CHECK (fondo_inicial >= 0::numeric)`.
- `turnos_caja_pkey`: `PRIMARY KEY (id)`.
- `turnos_caja_version_check`: `CHECK (version > 0)`.

### intentos_pago

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `cuenta_id` | uuid | No | — |
| `turno_id` | uuid | No | — |
| `cajero_id` | uuid | No | — |
| `estado` | text | No | 'admitido'::text |
| `efectivo_declarado` | numeric(18,2) | Sí | — |
| `clave_operacion` | uuid | No | — |
| `hash_solicitud` | text | No | — |
| `resuelto_en` | timestamp with time zone | Sí | — |
| `resolucion` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_276_intentos_pago`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_277_intentos_pago`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_278_intentos_pago`: `FOREIGN KEY (empresa_id, sucursal_id, cuenta_id) REFERENCES cuentas(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_279_intentos_pago`: `FOREIGN KEY (empresa_id, sucursal_id, turno_id) REFERENCES turnos_caja(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_280_intentos_pago`: `FOREIGN KEY (empresa_id, cajero_id) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `intentos_pago_efectivo_declarado_check`: `CHECK (efectivo_declarado >= 0::numeric)`.
- `intentos_pago_empresa_id_clave_operacion_key`: `UNIQUE (empresa_id, clave_operacion)`.
- `intentos_pago_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `intentos_pago_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `intentos_pago_estado_check`: `CHECK (estado = ANY (ARRAY['admitido'::text, 'confirmado'::text, 'rechazado'::text, 'requiere_revision'::text]))`.
- `intentos_pago_hash_solicitud_check`: `CHECK (hash_solicitud ~ '^[0-9a-f]{64}$'::text)`.
- `intentos_pago_pkey`: `PRIMARY KEY (id)`.

### intentos_pago_eventos

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `intento_id` | uuid | No | — |
| `usuario_id` | uuid | Sí | — |
| `estado` | text | No | — |
| `datos` | jsonb | No | '{}'::jsonb |
| `clave_evento` | uuid | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_281_intentos_pago_eventos`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_282_intentos_pago_eventos`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_283_intentos_pago_eventos`: `FOREIGN KEY (empresa_id, sucursal_id, intento_id) REFERENCES intentos_pago(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_284_intentos_pago_eventos`: `FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `intentos_pago_eventos_empresa_id_clave_evento_key`: `UNIQUE (empresa_id, clave_evento)`.
- `intentos_pago_eventos_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `intentos_pago_eventos_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `intentos_pago_eventos_pkey`: `PRIMARY KEY (id)`.

### pagos

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `cuenta_id` | uuid | No | — |
| `turno_id` | uuid | No | — |
| `intento_id` | uuid | No | — |
| `registrado_por` | uuid | No | — |
| `pagado_en` | timestamp with time zone | No | — |
| `importe_total` | numeric(18,2) | No | — |
| `clave_operacion` | uuid | No | — |
| `hash_solicitud` | text | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_285_pagos`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_286_pagos`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_287_pagos`: `FOREIGN KEY (empresa_id, sucursal_id, cuenta_id) REFERENCES cuentas(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_288_pagos`: `FOREIGN KEY (empresa_id, sucursal_id, turno_id) REFERENCES turnos_caja(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_289_pagos`: `FOREIGN KEY (empresa_id, sucursal_id, intento_id) REFERENCES intentos_pago(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_290_pagos`: `FOREIGN KEY (empresa_id, registrado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `pagos_empresa_id_clave_operacion_key`: `UNIQUE (empresa_id, clave_operacion)`.
- `pagos_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `pagos_empresa_id_intento_id_key`: `UNIQUE (empresa_id, intento_id)`.
- `pagos_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `pagos_hash_solicitud_check`: `CHECK (hash_solicitud ~ '^[0-9a-f]{64}$'::text)`.
- `pagos_importe_total_check`: `CHECK (importe_total > 0::numeric)`.
- `pagos_pkey`: `PRIMARY KEY (id)`.

### pagos_partes

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `pago_id` | uuid | No | — |
| `metodo_id` | uuid | No | — |
| `principal` | numeric(18,2) | No | — |
| `propina` | numeric(18,2) | No | 0 |
| `recibido` | numeric(18,2) | Sí | — |
| `cambio` | numeric(18,2) | No | 0 |
| `referencia` | text | Sí | — |
| `tarjeta_ultimos_cuatro` | character(4) | Sí | — |
| `referencia_autorizacion` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_291_pagos_partes`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_292_pagos_partes`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_293_pagos_partes`: `FOREIGN KEY (empresa_id, sucursal_id, pago_id) REFERENCES pagos(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_294_pagos_partes`: `FOREIGN KEY (empresa_id, metodo_id) REFERENCES metodos_pago(empresa_id, id) ON DELETE RESTRICT`.
- `pagos_partes_cambio_check`: `CHECK (cambio >= 0::numeric)`.
- `pagos_partes_check`: `CHECK ((principal + propina) > 0::numeric)`.
- `pagos_partes_check1`: `CHECK (recibido IS NULL OR recibido >= (principal + propina))`.
- `pagos_partes_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `pagos_partes_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `pagos_partes_pkey`: `PRIMARY KEY (id)`.
- `pagos_partes_principal_check`: `CHECK (principal >= 0::numeric)`.
- `pagos_partes_propina_check`: `CHECK (propina >= 0::numeric)`.
- `pagos_partes_tarjeta_ultimos_cuatro_check`: `CHECK (tarjeta_ultimos_cuatro ~ '^[0-9]{4}$'::text)`.

### pagos_imputaciones

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `pago_parte_id` | uuid | No | — |
| `asignacion_id` | uuid | No | — |
| `importe` | numeric(18,2) | No | — |
| `cantidad` | numeric(20,6) | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_295_pagos_imputaciones`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_296_pagos_imputaciones`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_297_pagos_imputaciones`: `FOREIGN KEY (empresa_id, sucursal_id, pago_parte_id) REFERENCES pagos_partes(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_298_pagos_imputaciones`: `FOREIGN KEY (empresa_id, sucursal_id, asignacion_id) REFERENCES cuentas_asignaciones(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `pagos_imputaciones_cantidad_check`: `CHECK (cantidad > 0::numeric)`.
- `pagos_imputaciones_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `pagos_imputaciones_empresa_id_pago_parte_id_asignacion_id_key`: `UNIQUE (empresa_id, pago_parte_id, asignacion_id)`.
- `pagos_imputaciones_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `pagos_imputaciones_importe_check`: `CHECK (importe > 0::numeric)`.
- `pagos_imputaciones_pkey`: `PRIMARY KEY (id)`.

### propinas

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `pago_parte_id` | uuid | No | — |
| `beneficiario_id` | uuid | No | — |
| `importe` | numeric(18,2) | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_299_propinas`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_300_propinas`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_301_propinas`: `FOREIGN KEY (empresa_id, sucursal_id, pago_parte_id) REFERENCES pagos_partes(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_302_propinas`: `FOREIGN KEY (empresa_id, beneficiario_id) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `propinas_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `propinas_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `propinas_importe_check`: `CHECK (importe > 0::numeric)`.
- `propinas_pkey`: `PRIMARY KEY (id)`.

### desembolsos_propinas

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `turno_id` | uuid | No | — |
| `beneficiario_id` | uuid | No | — |
| `entregado_por` | uuid | No | — |
| `autorizacion_id` | uuid | No | — |
| `importe` | numeric(18,2) | No | — |
| `entregado_en` | timestamp with time zone | No | — |
| `clave_operacion` | uuid | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `desembolsos_propinas_empresa_id_clave_operacion_key`: `UNIQUE (empresa_id, clave_operacion)`.
- `desembolsos_propinas_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `desembolsos_propinas_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `desembolsos_propinas_importe_check`: `CHECK (importe > 0::numeric)`.
- `desembolsos_propinas_pkey`: `PRIMARY KEY (id)`.
- `fk_303_desembolsos_propinas`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_304_desembolsos_propinas`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_305_desembolsos_propinas`: `FOREIGN KEY (empresa_id, sucursal_id, turno_id) REFERENCES turnos_caja(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_306_desembolsos_propinas`: `FOREIGN KEY (empresa_id, sucursal_id, autorizacion_id) REFERENCES autorizaciones_operativas(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_307_desembolsos_propinas`: `FOREIGN KEY (empresa_id, beneficiario_id) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `fk_308_desembolsos_propinas`: `FOREIGN KEY (empresa_id, entregado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.

### desembolsos_propinas_detalle

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `desembolso_id` | uuid | No | — |
| `propina_id` | uuid | No | — |
| `importe` | numeric(18,2) | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `desembolsos_propinas_detalle_empresa_id_desembolso_id_propi_key`: `UNIQUE (empresa_id, desembolso_id, propina_id)`.
- `desembolsos_propinas_detalle_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `desembolsos_propinas_detalle_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `desembolsos_propinas_detalle_importe_check`: `CHECK (importe > 0::numeric)`.
- `desembolsos_propinas_detalle_pkey`: `PRIMARY KEY (id)`.
- `fk_309_desembolsos_propinas_detalle`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_310_desembolsos_propinas_detalle`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_311_desembolsos_propinas_detalle`: `FOREIGN KEY (empresa_id, sucursal_id, desembolso_id) REFERENCES desembolsos_propinas(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_312_desembolsos_propinas_detalle`: `FOREIGN KEY (empresa_id, sucursal_id, propina_id) REFERENCES propinas(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.

### ajustes_cierre

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `turno_original_id` | uuid | No | — |
| `turno_real_id` | uuid | Sí | — |
| `autorizacion_id` | uuid | No | — |
| `importe` | numeric(18,2) | No | — |
| `motivo` | text | No | — |
| `usuario_id` | uuid | No | — |
| `clave_operacion` | uuid | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `ajustes_cierre_empresa_id_clave_operacion_key`: `UNIQUE (empresa_id, clave_operacion)`.
- `ajustes_cierre_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `ajustes_cierre_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `ajustes_cierre_motivo_check`: `CHECK (btrim(motivo) <> ''::text)`.
- `ajustes_cierre_pkey`: `PRIMARY KEY (id)`.
- `fk_313_ajustes_cierre`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_314_ajustes_cierre`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_315_ajustes_cierre`: `FOREIGN KEY (empresa_id, sucursal_id, turno_original_id) REFERENCES turnos_caja(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_316_ajustes_cierre`: `FOREIGN KEY (empresa_id, sucursal_id, turno_real_id) REFERENCES turnos_caja(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_317_ajustes_cierre`: `FOREIGN KEY (empresa_id, sucursal_id, autorizacion_id) REFERENCES autorizaciones_operativas(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_318_ajustes_cierre`: `FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.

### traspasos_efectivo

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `turno_origen_id` | uuid | No | — |
| `turno_destino_id` | uuid | Sí | — |
| `modo` | text | No | — |
| `importe` | numeric(18,2) | No | — |
| `entregado_por` | uuid | No | — |
| `recibido_por` | uuid | Sí | — |
| `entregado_en` | timestamp with time zone | No | — |
| `recibido_en` | timestamp with time zone | Sí | — |
| `autorizacion_id` | uuid | Sí | — |
| `clave_operacion` | uuid | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_319_traspasos_efectivo`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_320_traspasos_efectivo`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_321_traspasos_efectivo`: `FOREIGN KEY (empresa_id, sucursal_id, turno_origen_id) REFERENCES turnos_caja(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_322_traspasos_efectivo`: `FOREIGN KEY (empresa_id, sucursal_id, turno_destino_id) REFERENCES turnos_caja(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_323_traspasos_efectivo`: `FOREIGN KEY (empresa_id, sucursal_id, autorizacion_id) REFERENCES autorizaciones_operativas(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_324_traspasos_efectivo`: `FOREIGN KEY (empresa_id, entregado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `fk_325_traspasos_efectivo`: `FOREIGN KEY (empresa_id, recibido_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `traspasos_efectivo_check`: `CHECK (turno_destino_id IS NULL OR turno_origen_id <> turno_destino_id)`.
- `traspasos_efectivo_check1`: `CHECK ((recibido_por IS NULL) = (recibido_en IS NULL))`.
- `traspasos_efectivo_empresa_id_clave_operacion_key`: `UNIQUE (empresa_id, clave_operacion)`.
- `traspasos_efectivo_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `traspasos_efectivo_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `traspasos_efectivo_importe_check`: `CHECK (importe > 0::numeric)`.
- `traspasos_efectivo_modo_check`: `CHECK (modo = ANY (ARRAY['custodia_apertura'::text, 'movimientos_activos'::text]))`.
- `traspasos_efectivo_pkey`: `PRIMARY KEY (id)`.

### movimientos_caja

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `turno_id` | uuid | No | — |
| `tipo` | text | No | — |
| `importe_delta` | numeric(18,2) | No | — |
| `pago_parte_id` | uuid | Sí | — |
| `desembolso_id` | uuid | Sí | — |
| `ajuste_cierre_id` | uuid | Sí | — |
| `traspaso_id` | uuid | Sí | — |
| `autorizacion_id` | uuid | Sí | — |
| `usuario_id` | uuid | No | — |
| `motivo` | text | No | — |
| `ocurrido_en` | timestamp with time zone | No | — |
| `clave_operacion` | uuid | No | — |
| `indice_operacion` | integer | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_326_movimientos_caja`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_327_movimientos_caja`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_328_movimientos_caja`: `FOREIGN KEY (empresa_id, sucursal_id, turno_id) REFERENCES turnos_caja(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_329_movimientos_caja`: `FOREIGN KEY (empresa_id, sucursal_id, pago_parte_id) REFERENCES pagos_partes(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_330_movimientos_caja`: `FOREIGN KEY (empresa_id, sucursal_id, desembolso_id) REFERENCES desembolsos_propinas(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_331_movimientos_caja`: `FOREIGN KEY (empresa_id, sucursal_id, ajuste_cierre_id) REFERENCES ajustes_cierre(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_332_movimientos_caja`: `FOREIGN KEY (empresa_id, sucursal_id, traspaso_id) REFERENCES traspasos_efectivo(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_333_movimientos_caja`: `FOREIGN KEY (empresa_id, sucursal_id, autorizacion_id) REFERENCES autorizaciones_operativas(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_334_movimientos_caja`: `FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `movimientos_caja_check`: `CHECK ((tipo <> ALL (ARRAY['retiro'::text, 'propina_entregada'::text, 'traspaso_salida'::text])) OR importe_delta < 0::numeric)`.
- `movimientos_caja_check1`: `CHECK ((tipo <> ALL (ARRAY['cobro'::text, 'ingreso'::text, 'traspaso_entrada'::text])) OR importe_delta > 0::numeric)`.
- `movimientos_caja_check2`: `CHECK (tipo <> 'retiro'::text OR autorizacion_id IS NOT NULL)`.
- `movimientos_caja_check3`: `CHECK ((tipo = 'cobro'::text) = (pago_parte_id IS NOT NULL))`.
- `movimientos_caja_check4`: `CHECK ((tipo = 'propina_entregada'::text) = (desembolso_id IS NOT NULL))`.
- `movimientos_caja_check5`: `CHECK ((tipo = 'ajuste_cierre'::text) = (ajuste_cierre_id IS NOT NULL))`.
- `movimientos_caja_check6`: `CHECK ((tipo = ANY (ARRAY['traspaso_salida'::text, 'traspaso_entrada'::text])) = (traspaso_id IS NOT NULL))`.
- `movimientos_caja_empresa_id_clave_operacion_indice_operacio_key`: `UNIQUE (empresa_id, clave_operacion, indice_operacion)`.
- `movimientos_caja_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `movimientos_caja_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `movimientos_caja_importe_delta_check`: `CHECK (importe_delta <> 0::numeric)`.
- `movimientos_caja_indice_operacion_check`: `CHECK (indice_operacion > 0)`.
- `movimientos_caja_motivo_check`: `CHECK (btrim(motivo) <> ''::text)`.
- `movimientos_caja_pkey`: `PRIMARY KEY (id)`.
- `movimientos_caja_tipo_check`: `CHECK (tipo = ANY (ARRAY['cobro'::text, 'ingreso'::text, 'retiro'::text, 'propina_entregada'::text, 'ajuste_cierre'::text, 'traspaso_salida'::text, 'traspaso_entrada'::text]))`.

## Documentos e impresión

### documentos

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `tipo` | text | No | — |
| `codigo` | text | No | — |
| `cuenta_id` | uuid | Sí | — |
| `pago_id` | uuid | Sí | — |
| `ajuste_id` | uuid | Sí | — |
| `recepcion_id` | uuid | Sí | — |
| `turno_id` | uuid | Sí | — |
| `emitido_por` | uuid | No | — |
| `emitido_en` | timestamp with time zone | No | — |
| `snapshot` | jsonb | No | — |
| `clave_operacion` | uuid | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `documentos_check`: `CHECK (tipo = 'precuenta'::text AND cuenta_id IS NOT NULL AND num_nonnulls(pago_id, ajuste_id, recepcion_id, turno_id) = 0 OR tipo = 'comprobante_pago'::text AND pago_id IS NOT NULL AND num_nonnulls(ajuste_id, recepcion_id, turno_id) = 0 OR tipo = 'diferencia_inventario'::text AND ajuste_id IS NOT NULL AND num_nonnulls(cuenta_id, pago_id, recepcion_id, turno_id) = 0 OR tipo = 'recepcion'::text AND recepcion_id IS NOT NULL AND num_nonnulls(cuenta_id, pago_id, ajuste_id, turno_id) = 0 OR tipo = 'cierre_caja'::text AND turno_id IS NOT NULL AND num_nonnulls(cuenta_id, pago_id, ajuste_id, recepcion_id) = 0)`.
- `documentos_empresa_id_clave_operacion_key`: `UNIQUE (empresa_id, clave_operacion)`.
- `documentos_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `documentos_empresa_id_sucursal_id_codigo_key`: `UNIQUE (empresa_id, sucursal_id, codigo)`.
- `documentos_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `documentos_pkey`: `PRIMARY KEY (id)`.
- `documentos_snapshot_check`: `CHECK (jsonb_typeof(snapshot) = 'object'::text)`.
- `documentos_tipo_check`: `CHECK (tipo = ANY (ARRAY['precuenta'::text, 'comprobante_pago'::text, 'diferencia_inventario'::text, 'recepcion'::text, 'cierre_caja'::text]))`.
- `fk_354_documentos`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_355_documentos`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_356_documentos`: `FOREIGN KEY (empresa_id, sucursal_id, cuenta_id) REFERENCES cuentas(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_357_documentos`: `FOREIGN KEY (empresa_id, sucursal_id, pago_id) REFERENCES pagos(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_358_documentos`: `FOREIGN KEY (empresa_id, sucursal_id, ajuste_id) REFERENCES ajustes_inventario(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_359_documentos`: `FOREIGN KEY (empresa_id, sucursal_id, recepcion_id) REFERENCES recepciones(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_360_documentos`: `FOREIGN KEY (empresa_id, sucursal_id, turno_id) REFERENCES turnos_caja(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_361_documentos`: `FOREIGN KEY (empresa_id, emitido_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.

### documentos_detalle

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `documento_id` | uuid | No | — |
| `descripcion` | text | No | — |
| `cantidad` | numeric(20,6) | No | — |
| `precio_unitario` | numeric(18,2) | No | — |
| `importe` | numeric(18,2) | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `documentos_detalle_cantidad_check`: `CHECK (cantidad > 0::numeric)`.
- `documentos_detalle_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `documentos_detalle_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `documentos_detalle_importe_check`: `CHECK (importe >= 0::numeric)`.
- `documentos_detalle_pkey`: `PRIMARY KEY (id)`.
- `documentos_detalle_precio_unitario_check`: `CHECK (precio_unitario >= 0::numeric)`.
- `fk_362_documentos_detalle`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_363_documentos_detalle`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_364_documentos_detalle`: `FOREIGN KEY (empresa_id, sucursal_id, documento_id) REFERENCES documentos(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.

### impresoras

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `nombre` | text | No | — |
| `conexion` | text | No | — |
| `direccion` | text | Sí | — |
| `puerto` | integer | Sí | — |
| `ancho_papel_mm` | integer | Sí | — |
| `activa` | boolean | No | true |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_365_impresoras`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_366_impresoras`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `impresoras_ancho_papel_mm_check`: `CHECK (ancho_papel_mm > 0)`.
- `impresoras_conexion_check`: `CHECK (conexion = ANY (ARRAY['red'::text, 'usb'::text, 'sistema'::text]))`.
- `impresoras_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `impresoras_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `impresoras_empresa_id_sucursal_id_nombre_key`: `UNIQUE (empresa_id, sucursal_id, nombre)`.
- `impresoras_pkey`: `PRIMARY KEY (id)`.
- `impresoras_puerto_check`: `CHECK (puerto >= 1 AND puerto <= 65535)`.

### rutas_impresion

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `impresora_id` | uuid | No | — |
| `caja_id` | uuid | Sí | — |
| `estacion_id` | uuid | Sí | — |
| `proposito` | text | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_367_rutas_impresion`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_368_rutas_impresion`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_369_rutas_impresion`: `FOREIGN KEY (empresa_id, sucursal_id, impresora_id) REFERENCES impresoras(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_370_rutas_impresion`: `FOREIGN KEY (empresa_id, sucursal_id, caja_id) REFERENCES cajas(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_371_rutas_impresion`: `FOREIGN KEY (empresa_id, sucursal_id, estacion_id) REFERENCES estaciones_cocina(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `rutas_impresion_check`: `CHECK (num_nonnulls(caja_id, estacion_id) = 1)`.
- `rutas_impresion_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `rutas_impresion_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `rutas_impresion_pkey`: `PRIMARY KEY (id)`.

### trabajos_impresion

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `impresora_id` | uuid | No | — |
| `documento_id` | uuid | Sí | — |
| `comanda_id` | uuid | Sí | — |
| `reimpresion_de_id` | uuid | Sí | — |
| `solicitado_por` | uuid | No | — |
| `estado` | text | No | 'pendiente'::text |
| `clave_operacion` | uuid | No | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |
| `actualizado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_372_trabajos_impresion`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_373_trabajos_impresion`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_374_trabajos_impresion`: `FOREIGN KEY (empresa_id, sucursal_id, impresora_id) REFERENCES impresoras(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_375_trabajos_impresion`: `FOREIGN KEY (empresa_id, sucursal_id, documento_id) REFERENCES documentos(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_376_trabajos_impresion`: `FOREIGN KEY (empresa_id, sucursal_id, comanda_id) REFERENCES comandas(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_377_trabajos_impresion`: `FOREIGN KEY (empresa_id, sucursal_id, reimpresion_de_id) REFERENCES trabajos_impresion(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `fk_378_trabajos_impresion`: `FOREIGN KEY (empresa_id, solicitado_por) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `trabajos_impresion_check`: `CHECK (num_nonnulls(documento_id, comanda_id) = 1)`.
- `trabajos_impresion_check1`: `CHECK (reimpresion_de_id IS NULL OR reimpresion_de_id <> id)`.
- `trabajos_impresion_empresa_id_clave_operacion_key`: `UNIQUE (empresa_id, clave_operacion)`.
- `trabajos_impresion_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `trabajos_impresion_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `trabajos_impresion_estado_check`: `CHECK (estado = ANY (ARRAY['pendiente'::text, 'enviando'::text, 'enviado'::text, 'fallido'::text, 'incierto'::text]))`.
- `trabajos_impresion_pkey`: `PRIMARY KEY (id)`.

### intentos_impresion

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | No | — |
| `trabajo_id` | uuid | No | — |
| `numero` | integer | No | — |
| `iniciado_en` | timestamp with time zone | No | — |
| `finalizado_en` | timestamp with time zone | Sí | — |
| `estado_transporte` | text | No | — |
| `estado_fisico` | text | No | 'desconocido'::text |
| `evidencia` | text | Sí | — |
| `error_codigo` | text | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `fk_379_intentos_impresion`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_380_intentos_impresion`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_381_intentos_impresion`: `FOREIGN KEY (empresa_id, sucursal_id, trabajo_id) REFERENCES trabajos_impresion(empresa_id, sucursal_id, id) ON DELETE RESTRICT`.
- `intentos_impresion_check`: `CHECK (finalizado_en IS NULL OR finalizado_en >= iniciado_en)`.
- `intentos_impresion_check1`: `CHECK (estado_fisico <> 'verificado'::text OR COALESCE(btrim(evidencia), ''::text) <> ''::text)`.
- `intentos_impresion_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `intentos_impresion_empresa_id_sucursal_id_id_key`: `UNIQUE (empresa_id, sucursal_id, id)`.
- `intentos_impresion_empresa_id_trabajo_id_numero_key`: `UNIQUE (empresa_id, trabajo_id, numero)`.
- `intentos_impresion_estado_fisico_check`: `CHECK (estado_fisico = ANY (ARRAY['desconocido'::text, 'verificado'::text]))`.
- `intentos_impresion_estado_transporte_check`: `CHECK (estado_transporte = ANY (ARRAY['pendiente'::text, 'enviado'::text, 'fallido'::text, 'incierto'::text]))`.
- `intentos_impresion_numero_check`: `CHECK (numero > 0)`.
- `intentos_impresion_pkey`: `PRIMARY KEY (id)`.

## Auditoría

### auditoria_eventos

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `id` | uuid | No | gen_random_uuid() |
| `empresa_id` | uuid | No | — |
| `sucursal_id` | uuid | Sí | — |
| `usuario_id` | uuid | Sí | — |
| `sesion_id` | uuid | Sí | — |
| `actor_tipo` | text | No | — |
| `modulo` | text | No | — |
| `entidad` | text | No | — |
| `registro_id` | uuid | Sí | — |
| `accion` | text | No | — |
| `datos_anteriores` | jsonb | Sí | — |
| `datos_nuevos` | jsonb | Sí | — |
| `motivo` | text | Sí | — |
| `ocurrido_en` | timestamp with time zone | No | clock_timestamp() |
| `ip` | inet | Sí | — |
| `clave_operacion` | uuid | Sí | — |
| `creado_en` | timestamp with time zone | No | clock_timestamp() |

Restricciones declaradas:

- `auditoria_eventos_accion_check`: `CHECK (btrim(accion) <> ''::text)`.
- `auditoria_eventos_actor_tipo_check`: `CHECK (actor_tipo = ANY (ARRAY['usuario'::text, 'sistema'::text]))`.
- `auditoria_eventos_check`: `CHECK (actor_tipo <> 'usuario'::text OR usuario_id IS NOT NULL)`.
- `auditoria_eventos_empresa_id_id_key`: `UNIQUE (empresa_id, id)`.
- `auditoria_eventos_pkey`: `PRIMARY KEY (id)`.
- `fk_382_auditoria_eventos`: `FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT`.
- `fk_383_auditoria_eventos`: `FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales(empresa_id, id) ON DELETE RESTRICT`.
- `fk_384_auditoria_eventos`: `FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios(empresa_id, id) ON DELETE RESTRICT`.
- `fk_385_auditoria_eventos`: `FOREIGN KEY (empresa_id, sesion_id) REFERENCES sesiones_usuario(empresa_id, id) ON DELETE RESTRICT`.

## Control técnico

### schema_migrations

| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |
|---|---|---|---|
| `version` | text | No | — |
| `archivo` | text | No | — |
| `sha256` | text | No | — |
| `estructura_sha256` | text | No | — |
| `aplicada_en` | timestamp with time zone | No | clock_timestamp() |
| `duracion_ms` | bigint | No | — |
| `ejecutada_por` | text | No | CURRENT_USER |

Restricciones declaradas:

- `schema_migrations_archivo_key`: `UNIQUE (archivo)`.
- `schema_migrations_duracion_ms_check`: `CHECK (duracion_ms >= 0)`.
- `schema_migrations_estructura_sha256_check`: `CHECK (estructura_sha256 ~ '^[0-9a-f]{64}$'::text)`.
- `schema_migrations_pkey`: `PRIMARY KEY (version)`.
- `schema_migrations_sha256_check`: `CHECK (sha256 ~ '^[0-9a-f]{64}$'::text)`.

## Vistas

- `v_stock_bajo`: disponible por ubicación y política, excluye vencidos/bloqueados; alerta al nivel mínimo o por debajo.
- `v_saldos_cuentas`: exigible, pagado y pendiente derivados sin duplicar propinas ni descuentos.

## Protecciones adicionales

Los índices parciales protegen ocupación activa, turno abierto/cerrando, nombre de usuario normalizado, claves de operación y unicidad de movimientos por origen. Los triggers validan versiones, conciliación de saldos, aprobación y aplicación de ajustes, parejas de traslado, origen de producción, sumas financieras, superposición de reservas, integridad de auditoría y conservación histórica. Consultar la migración para sus definiciones completas y el informe de validación para los casos realmente probados.
