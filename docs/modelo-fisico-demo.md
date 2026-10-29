# Modelo físico de la demostración — 15 de octubre de 2026

Estado ejecutado en fastrestaurant_dev: **18 tablas funcionales en español**, más SequelizeMeta técnico. Las 100 entidades del catálogo completo siguen como referencia conceptual; esta entrega no crea sus demás tablas. Identificadores UUID, TIMESTAMPTZ, FK compuestas de restaurante/sucursal, NUMERIC exacto e historiales protegidos.

## Renombrado controlado

Migración 202610150002-spanish-names: ALTER TABLE/RENAME COLUMN, sin copiar ni eliminar registros; la migración original 001 se conserva.

| Anterior | Actual |
|---|---|
| restaurants | restaurantes |
| branches | sucursales |
| users | usuarios |
| roles | roles |
| permissions | permisos |
| role_permissions | roles_permisos |
| user_branch_roles | usuarios_sucursales_roles |
| audit_events | eventos_auditoria |
| auth_sessions | sesiones_autenticacion |

SequelizeMeta/name es infraestructura del migrador, no nomenclatura funcional. Las columnas compartidas pasan a restaurante_id, sucursal_id, usuario_id, creado_en y actualizado_en; hashes a hash_contrasena/hash_pin/hash_token. El mapa completo está en backend/src/db/spanish-names.js. El contrato REST de identidad usa /api/restaurantes/:restaurantId/sucursales/:branchId; login recibe nombre_usuario y password, sin credenciales incrustadas.

## Correspondencia del inventario mínimo con el diseño conceptual

| Físico | Entidad conceptual | Proyección de esta entrega |
|---|---|---|
| productos | products | Productos/platillos y precio de referencia; sin cuenta fiscal |
| productos_sucursales | branch_products | Disponibilidad manual independiente y umbral |
| existencias_porciones | dish_portion_balances | Saldo por sucursal, porciones enteras, versión |
| movimientos_porciones | dish_portion_movements | Entradas, salidas/desperdicios y ajustes manuales; sin pedidos aún |
| unidades | units | Unidad explícita sin conversiones automáticas |
| ingredientes | supplies | Catálogo manual; sin recetas, proveedor/categoría obligatorios |
| existencias_ingredientes | inventory_balances | Un saldo por ingrediente/sucursal; multiubicación/lotes pendientes |
| movimientos_ingredientes | inventory_movements | Entradas/consumos/desperdicios/ajustes manuales independientes |
| reportes_diferencias_inventario | inventory_adjustment_reports | Evidencia de ajuste verificado por artículo; sin proceso de conteo masivo |

Estas son proyecciones mínimas para la demostración, no sustituciones silenciosas del modelo completo. Referencias a categoría, ubicación, conteo por lote, pedidos y documentos quedan sin crear hasta su etapa. No se introducen referencias huérfanas a destinos ausentes. En la arquitectura completa será necesaria migración de ampliación y revisión del modelo, manteniendo estos movimientos. No existe módulo de recetas aprobado.

## Diccionario físico y relaciones ejecutadas

### eventos_auditoria

| Columna | Tipo | NULL | Default |
|---|---|---|---|
| id | uuid | NO | gen_random_uuid() |
| restaurante_id | uuid | NO | — |
| sucursal_id | uuid | YES | — |
| usuario_actor_id | uuid | YES | — |
| accion | text | NO | — |
| tipo_entidad | text | NO | — |
| entidad_id | uuid | YES | — |
| ocurrido_en | timestamp with time zone | NO | now() |
| solicitud_id | uuid | NO | — |
| metadatos | jsonb | NO | '{}'::jsonb |
| creado_en | timestamp with time zone | NO | now() |

Restricciones:

- CHECK ((length(accion) > 0))
- NOT NULL accion
- NOT NULL creado_en
- NOT NULL tipo_entidad
- NOT NULL id
- CHECK ((jsonb_typeof(metadatos) = 'object'::text))
- NOT NULL metadatos
- NOT NULL ocurrido_en
- PRIMARY KEY (id)
- NOT NULL solicitud_id
- FOREIGN KEY (restaurante_id, usuario_actor_id) REFERENCES usuarios(restaurante_id, id) ON DELETE RESTRICT
- FOREIGN KEY (restaurante_id, sucursal_id) REFERENCES sucursales(restaurante_id, id) ON DELETE RESTRICT
- FOREIGN KEY (restaurante_id) REFERENCES restaurantes(id) ON DELETE RESTRICT
- UNIQUE (restaurante_id, id)
- NOT NULL restaurante_id

### existencias_ingredientes

| Columna | Tipo | NULL | Default |
|---|---|---|---|
| id | uuid | NO | gen_random_uuid() |
| restaurante_id | uuid | NO | — |
| sucursal_id | uuid | NO | — |
| ingrediente_id | uuid | NO | — |
| cantidad | numeric | NO | 0 |
| umbral | numeric | NO | 0 |
| version | integer | NO | 1 |
| creado_en | timestamp with time zone | NO | now() |
| actualizado_en | timestamp with time zone | NO | now() |
| hash_alta | character | YES | — |

Restricciones:

- NOT NULL actualizado_en
- CHECK ((cantidad >= (0)::numeric))
- NOT NULL cantidad
- NOT NULL creado_en
- NOT NULL id
- NOT NULL ingrediente_id
- PRIMARY KEY (id)
- FOREIGN KEY (restaurante_id) REFERENCES restaurantes(id)
- UNIQUE (restaurante_id, id)
- FOREIGN KEY (restaurante_id, ingrediente_id) REFERENCES ingredientes(restaurante_id, id)
- NOT NULL restaurante_id
- FOREIGN KEY (restaurante_id, sucursal_id) REFERENCES sucursales(restaurante_id, id)
- UNIQUE (restaurante_id, sucursal_id, id)
- UNIQUE (restaurante_id, sucursal_id, ingrediente_id)
- NOT NULL sucursal_id
- CHECK ((umbral >= (0)::numeric))
- NOT NULL umbral
- CHECK ((version > 0))
- NOT NULL version
- TRIGGER DEFERRABLE INITIALLY DEFERRED

### existencias_porciones

| Columna | Tipo | NULL | Default |
|---|---|---|---|
| id | uuid | NO | gen_random_uuid() |
| restaurante_id | uuid | NO | — |
| sucursal_id | uuid | NO | — |
| producto_sucursal_id | uuid | NO | — |
| cantidad | numeric | NO | 0 |
| version | integer | NO | 1 |
| creado_en | timestamp with time zone | NO | now() |
| actualizado_en | timestamp with time zone | NO | now() |
| hash_alta | character | YES | — |

Restricciones:

- NOT NULL actualizado_en
- CHECK (((cantidad >= (0)::numeric) AND (cantidad = trunc(cantidad))))
- NOT NULL cantidad
- NOT NULL creado_en
- NOT NULL id
- PRIMARY KEY (id)
- NOT NULL producto_sucursal_id
- FOREIGN KEY (restaurante_id) REFERENCES restaurantes(id)
- UNIQUE (restaurante_id, id)
- NOT NULL restaurante_id
- UNIQUE (restaurante_id, sucursal_id, id)
- FOREIGN KEY (restaurante_id, sucursal_id, producto_sucursal_id) REFERENCES productos_sucursales(restaurante_id, sucursal_id, id)
- UNIQUE (restaurante_id, sucursal_id, producto_sucursal_id)
- NOT NULL sucursal_id
- CHECK ((version > 0))
- NOT NULL version
- TRIGGER DEFERRABLE INITIALLY DEFERRED

### ingredientes

| Columna | Tipo | NULL | Default |
|---|---|---|---|
| id | uuid | NO | gen_random_uuid() |
| restaurante_id | uuid | NO | — |
| nombre | text | NO | — |
| unidad_id | uuid | NO | — |
| activo | boolean | NO | true |
| creado_en | timestamp with time zone | NO | now() |
| actualizado_en | timestamp with time zone | NO | now() |

Restricciones:

- NOT NULL activo
- NOT NULL actualizado_en
- NOT NULL creado_en
- NOT NULL id
- CHECK (((length(TRIM(BOTH FROM nombre)) >= 1) AND (length(TRIM(BOTH FROM nombre)) <= 150)))
- NOT NULL nombre
- PRIMARY KEY (id)
- FOREIGN KEY (restaurante_id) REFERENCES restaurantes(id)
- UNIQUE (restaurante_id, id)
- NOT NULL restaurante_id
- FOREIGN KEY (restaurante_id, unidad_id) REFERENCES unidades(restaurante_id, id)
- NOT NULL unidad_id

### movimientos_ingredientes

| Columna | Tipo | NULL | Default |
|---|---|---|---|
| id | uuid | NO | gen_random_uuid() |
| restaurante_id | uuid | NO | — |
| sucursal_id | uuid | NO | — |
| existencia_ingrediente_id | uuid | NO | — |
| tipo | text | NO | — |
| cantidad | numeric | NO | — |
| saldo_anterior | numeric | NO | — |
| saldo_posterior | numeric | NO | — |
| motivo | text | NO | — |
| usuario_actor_id | uuid | NO | — |
| clave_operacion | uuid | NO | — |
| hash_solicitud | character | NO | — |
| reporte_id | uuid | YES | — |
| creado_en | timestamp with time zone | NO | now() |
| corrige_movimiento_id | uuid | YES | — |

Restricciones:

- CHECK ((cantidad <> (0)::numeric))
- NOT NULL cantidad
- CHECK ((saldo_posterior = (saldo_anterior + cantidad)))
- CHECK ((((tipo = 'entrada'::text) AND (cantidad > (0)::numeric)) OR ((tipo = ANY (ARRAY['salida'::text, 'desperdicio'::text])) AND (cantidad < (0)::numeric)) OR (tipo = 'ajuste'::text)))
- CHECK (((tipo = 'ajuste'::text) = (reporte_id IS NOT NULL)))
- NOT NULL clave_operacion
- FOREIGN KEY (restaurante_id, sucursal_id, existencia_ingrediente_id, corrige_movimiento_id) REFERENCES movimientos_ingredientes(restaurante_id, sucursal_id, existencia_ingrediente_id, id)
- NOT NULL creado_en
- NOT NULL existencia_ingrediente_id
- NOT NULL hash_solicitud
- NOT NULL id
- CHECK ((length(TRIM(BOTH FROM motivo)) > 0))
- NOT NULL motivo
- CHECK (((corrige_movimiento_id IS NULL) OR (corrige_movimiento_id <> id)))
- UNIQUE (restaurante_id, sucursal_id, existencia_ingrediente_id, id)
- PRIMARY KEY (id)
- UNIQUE (restaurante_id, clave_operacion)
- FOREIGN KEY (restaurante_id) REFERENCES restaurantes(id)
- UNIQUE (restaurante_id, id)
- NOT NULL restaurante_id
- FOREIGN KEY (restaurante_id, sucursal_id, existencia_ingrediente_id) REFERENCES existencias_ingredientes(restaurante_id, sucursal_id, id)
- FOREIGN KEY (restaurante_id, sucursal_id, reporte_id) REFERENCES reportes_diferencias_inventario(restaurante_id, sucursal_id, id)
- FOREIGN KEY (restaurante_id, usuario_actor_id) REFERENCES usuarios(restaurante_id, id)
- CHECK ((saldo_anterior >= (0)::numeric))
- NOT NULL saldo_anterior
- CHECK ((saldo_posterior >= (0)::numeric))
- NOT NULL saldo_posterior
- NOT NULL sucursal_id
- CHECK ((tipo = ANY (ARRAY['entrada'::text, 'salida'::text, 'desperdicio'::text, 'ajuste'::text])))
- NOT NULL tipo
- NOT NULL usuario_actor_id
- TRIGGER DEFERRABLE INITIALLY DEFERRED

### movimientos_porciones

| Columna | Tipo | NULL | Default |
|---|---|---|---|
| id | uuid | NO | gen_random_uuid() |
| restaurante_id | uuid | NO | — |
| sucursal_id | uuid | NO | — |
| existencia_porcion_id | uuid | NO | — |
| tipo | text | NO | — |
| cantidad | numeric | NO | — |
| saldo_anterior | numeric | NO | — |
| saldo_posterior | numeric | NO | — |
| motivo | text | NO | — |
| usuario_actor_id | uuid | NO | — |
| clave_operacion | uuid | NO | — |
| hash_solicitud | character | NO | — |
| reporte_id | uuid | YES | — |
| creado_en | timestamp with time zone | NO | now() |
| corrige_movimiento_id | uuid | YES | — |

Restricciones:

- CHECK ((cantidad <> (0)::numeric))
- NOT NULL cantidad
- CHECK ((saldo_posterior = (saldo_anterior + cantidad)))
- CHECK ((((tipo = 'entrada'::text) AND (cantidad > (0)::numeric)) OR ((tipo = ANY (ARRAY['salida'::text, 'desperdicio'::text])) AND (cantidad < (0)::numeric)) OR (tipo = 'ajuste'::text)))
- CHECK (((tipo = 'ajuste'::text) = (reporte_id IS NOT NULL)))
- NOT NULL clave_operacion
- FOREIGN KEY (restaurante_id, sucursal_id, existencia_porcion_id, corrige_movimiento_id) REFERENCES movimientos_porciones(restaurante_id, sucursal_id, existencia_porcion_id, id)
- NOT NULL creado_en
- NOT NULL existencia_porcion_id
- NOT NULL hash_solicitud
- NOT NULL id
- CHECK ((length(TRIM(BOTH FROM motivo)) > 0))
- NOT NULL motivo
- CHECK (((corrige_movimiento_id IS NULL) OR (corrige_movimiento_id <> id)))
- UNIQUE (restaurante_id, sucursal_id, existencia_porcion_id, id)
- PRIMARY KEY (id)
- UNIQUE (restaurante_id, clave_operacion)
- FOREIGN KEY (restaurante_id) REFERENCES restaurantes(id)
- UNIQUE (restaurante_id, id)
- NOT NULL restaurante_id
- FOREIGN KEY (restaurante_id, sucursal_id, existencia_porcion_id) REFERENCES existencias_porciones(restaurante_id, sucursal_id, id)
- FOREIGN KEY (restaurante_id, sucursal_id, reporte_id) REFERENCES reportes_diferencias_inventario(restaurante_id, sucursal_id, id)
- FOREIGN KEY (restaurante_id, usuario_actor_id) REFERENCES usuarios(restaurante_id, id)
- CHECK ((saldo_anterior >= (0)::numeric))
- NOT NULL saldo_anterior
- CHECK ((saldo_posterior >= (0)::numeric))
- NOT NULL saldo_posterior
- NOT NULL sucursal_id
- CHECK ((tipo = ANY (ARRAY['entrada'::text, 'salida'::text, 'desperdicio'::text, 'ajuste'::text])))
- NOT NULL tipo
- NOT NULL usuario_actor_id
- TRIGGER DEFERRABLE INITIALLY DEFERRED

### permisos

| Columna | Tipo | NULL | Default |
|---|---|---|---|
| id | uuid | NO | gen_random_uuid() |
| restaurante_id | uuid | NO | — |
| codigo | text | NO | — |
| descripcion | text | NO | — |
| creado_en | timestamp with time zone | NO | now() |
| actualizado_en | timestamp with time zone | NO | now() |

Restricciones:

- CHECK ((codigo ~ '^[a-z][a-z0-9_.]+$'::text))
- NOT NULL codigo
- NOT NULL creado_en
- NOT NULL descripcion
- NOT NULL id
- PRIMARY KEY (id)
- UNIQUE (restaurante_id, codigo)
- FOREIGN KEY (restaurante_id) REFERENCES restaurantes(id) ON DELETE RESTRICT
- UNIQUE (restaurante_id, id)
- NOT NULL restaurante_id
- NOT NULL actualizado_en

### productos

| Columna | Tipo | NULL | Default |
|---|---|---|---|
| id | uuid | NO | gen_random_uuid() |
| restaurante_id | uuid | NO | — |
| nombre | text | NO | — |
| tipo | text | NO | — |
| descripcion | text | NO | ''::text |
| precio_referencia | numeric | NO | 0 |
| activo | boolean | NO | true |
| creado_en | timestamp with time zone | NO | now() |
| actualizado_en | timestamp with time zone | NO | now() |

Restricciones:

- NOT NULL activo
- NOT NULL actualizado_en
- NOT NULL creado_en
- NOT NULL descripcion
- NOT NULL id
- CHECK (((length(TRIM(BOTH FROM nombre)) >= 1) AND (length(TRIM(BOTH FROM nombre)) <= 150)))
- NOT NULL nombre
- PRIMARY KEY (id)
- CHECK ((precio_referencia >= (0)::numeric))
- NOT NULL precio_referencia
- FOREIGN KEY (restaurante_id) REFERENCES restaurantes(id) ON DELETE RESTRICT
- UNIQUE (restaurante_id, id)
- NOT NULL restaurante_id
- CHECK ((tipo = ANY (ARRAY['producto'::text, 'platillo'::text])))
- NOT NULL tipo

### productos_sucursales

| Columna | Tipo | NULL | Default |
|---|---|---|---|
| id | uuid | NO | gen_random_uuid() |
| restaurante_id | uuid | NO | — |
| sucursal_id | uuid | NO | — |
| producto_id | uuid | NO | — |
| disponible_manual | boolean | NO | true |
| umbral | integer | NO | 3 |
| creado_en | timestamp with time zone | NO | now() |
| actualizado_en | timestamp with time zone | NO | now() |

Restricciones:

- NOT NULL actualizado_en
- NOT NULL creado_en
- NOT NULL disponible_manual
- NOT NULL id
- PRIMARY KEY (id)
- NOT NULL producto_id
- FOREIGN KEY (restaurante_id) REFERENCES restaurantes(id)
- UNIQUE (restaurante_id, id)
- NOT NULL restaurante_id
- FOREIGN KEY (restaurante_id, producto_id) REFERENCES productos(restaurante_id, id)
- FOREIGN KEY (restaurante_id, sucursal_id) REFERENCES sucursales(restaurante_id, id)
- UNIQUE (restaurante_id, sucursal_id, id)
- UNIQUE (restaurante_id, sucursal_id, producto_id)
- NOT NULL sucursal_id
- CHECK ((umbral >= 0))
- NOT NULL umbral

### reportes_diferencias_inventario

| Columna | Tipo | NULL | Default |
|---|---|---|---|
| id | uuid | NO | gen_random_uuid() |
| restaurante_id | uuid | NO | — |
| sucursal_id | uuid | NO | — |
| existencia_porcion_id | uuid | YES | — |
| existencia_ingrediente_id | uuid | YES | — |
| nombre_objetivo | text | NO | — |
| unidad | text | NO | — |
| existencia_registrada | numeric | NO | — |
| existencia_fisica | numeric | NO | — |
| diferencia | numeric | NO | — |
| motivo | text | NO | — |
| observaciones | text | NO | ''::text |
| responsable_conteo_id | uuid | NO | — |
| gerente_id | uuid | NO | — |
| autorizado_en | timestamp with time zone | NO | now() |
| creado_en | timestamp with time zone | NO | now() |

Restricciones:

- FOREIGN KEY (restaurante_id, sucursal_id, existencia_ingrediente_id) REFERENCES existencias_ingredientes(restaurante_id, sucursal_id, id)
- FOREIGN KEY (restaurante_id, responsable_conteo_id) REFERENCES usuarios(restaurante_id, id)
- FOREIGN KEY (restaurante_id, sucursal_id, existencia_porcion_id) REFERENCES existencias_porciones(restaurante_id, sucursal_id, id)
- UNIQUE (restaurante_id, sucursal_id, id)
- NOT NULL autorizado_en
- CHECK ((num_nonnulls(existencia_porcion_id, existencia_ingrediente_id) = 1))
- CHECK ((diferencia = (existencia_fisica - existencia_registrada)))
- NOT NULL creado_en
- NOT NULL diferencia
- CHECK ((existencia_fisica >= (0)::numeric))
- NOT NULL existencia_fisica
- NOT NULL existencia_registrada
- NOT NULL gerente_id
- NOT NULL id
- CHECK ((length(TRIM(BOTH FROM motivo)) > 0))
- NOT NULL motivo
- NOT NULL nombre_objetivo
- NOT NULL observaciones
- PRIMARY KEY (id)
- NOT NULL responsable_conteo_id
- FOREIGN KEY (restaurante_id) REFERENCES restaurantes(id)
- FOREIGN KEY (restaurante_id, gerente_id) REFERENCES usuarios(restaurante_id, id)
- UNIQUE (restaurante_id, id)
- NOT NULL restaurante_id
- FOREIGN KEY (restaurante_id, sucursal_id) REFERENCES sucursales(restaurante_id, id)
- NOT NULL sucursal_id
- NOT NULL unidad

### restaurantes

| Columna | Tipo | NULL | Default |
|---|---|---|---|
| id | uuid | NO | gen_random_uuid() |
| nombre_comercial | text | NO | — |
| razon_social | text | NO | — |
| rtn | character varying | YES | — |
| direccion | text | YES | — |
| telefono | text | YES | — |
| correo | text | YES | — |
| moneda | character | NO | — |
| zona_horaria | text | NO | — |
| creado_en | timestamp with time zone | NO | now() |
| actualizado_en | timestamp with time zone | NO | now() |

Restricciones:

- CHECK ((length(TRIM(BOTH FROM nombre_comercial)) > 0))
- NOT NULL nombre_comercial
- NOT NULL creado_en
- CHECK ((moneda ~ '^[A-Z]{3}$'::text))
- NOT NULL moneda
- NOT NULL id
- NOT NULL razon_social
- PRIMARY KEY (id)
- CHECK ((length(zona_horaria) > 0))
- NOT NULL zona_horaria
- NOT NULL actualizado_en

### roles

| Columna | Tipo | NULL | Default |
|---|---|---|---|
| id | uuid | NO | gen_random_uuid() |
| restaurante_id | uuid | NO | — |
| nombre | text | NO | — |
| descripcion | text | NO | ''::text |
| activo | boolean | NO | true |
| creado_en | timestamp with time zone | NO | now() |
| actualizado_en | timestamp with time zone | NO | now() |

Restricciones:

- NOT NULL activo
- NOT NULL creado_en
- NOT NULL descripcion
- NOT NULL id
- CHECK ((length(TRIM(BOTH FROM nombre)) > 0))
- NOT NULL nombre
- PRIMARY KEY (id)
- FOREIGN KEY (restaurante_id) REFERENCES restaurantes(id) ON DELETE RESTRICT
- UNIQUE (restaurante_id, id)
- UNIQUE (restaurante_id, nombre)
- NOT NULL restaurante_id
- NOT NULL actualizado_en

### roles_permisos

| Columna | Tipo | NULL | Default |
|---|---|---|---|
| id | uuid | NO | gen_random_uuid() |
| restaurante_id | uuid | NO | — |
| rol_id | uuid | NO | — |
| permiso_id | uuid | NO | — |
| creado_en | timestamp with time zone | NO | now() |

Restricciones:

- NOT NULL creado_en
- NOT NULL id
- NOT NULL permiso_id
- PRIMARY KEY (id)
- FOREIGN KEY (restaurante_id) REFERENCES restaurantes(id) ON DELETE RESTRICT
- UNIQUE (restaurante_id, id)
- NOT NULL restaurante_id
- FOREIGN KEY (restaurante_id, permiso_id) REFERENCES permisos(restaurante_id, id) ON DELETE RESTRICT
- FOREIGN KEY (restaurante_id, rol_id) REFERENCES roles(restaurante_id, id) ON DELETE RESTRICT
- UNIQUE (restaurante_id, rol_id, permiso_id)
- NOT NULL rol_id

### sesiones_autenticacion

| Columna | Tipo | NULL | Default |
|---|---|---|---|
| id | uuid | NO | gen_random_uuid() |
| restaurante_id | uuid | NO | — |
| sucursal_id | uuid | NO | — |
| usuario_id | uuid | NO | — |
| hash_token | text | NO | — |
| emitida_en | timestamp with time zone | NO | now() |
| expira_en | timestamp with time zone | NO | — |
| revocada_en | timestamp with time zone | YES | — |
| version_permisos | integer | NO | 1 |
| creado_en | timestamp with time zone | NO | now() |

Restricciones:

- NOT NULL sucursal_id
- CHECK ((expira_en > emitida_en))
- CHECK (((revocada_en IS NULL) OR (revocada_en >= emitida_en)))
- NOT NULL creado_en
- NOT NULL expira_en
- NOT NULL id
- NOT NULL emitida_en
- CHECK ((version_permisos > 0))
- NOT NULL version_permisos
- PRIMARY KEY (id)
- FOREIGN KEY (restaurante_id, sucursal_id) REFERENCES sucursales(restaurante_id, id) ON DELETE RESTRICT
- FOREIGN KEY (restaurante_id) REFERENCES restaurantes(id) ON DELETE RESTRICT
- UNIQUE (restaurante_id, id)
- NOT NULL restaurante_id
- FOREIGN KEY (restaurante_id, usuario_id) REFERENCES usuarios(restaurante_id, id) ON DELETE RESTRICT
- CHECK ((hash_token ~ '^[0-9a-f]{64}$'::text))
- UNIQUE (hash_token)
- NOT NULL hash_token
- NOT NULL usuario_id

### sucursales

| Columna | Tipo | NULL | Default |
|---|---|---|---|
| id | uuid | NO | gen_random_uuid() |
| restaurante_id | uuid | NO | — |
| nombre | text | NO | — |
| codigo | text | NO | — |
| direccion | text | YES | — |
| telefono | text | YES | — |
| zona_horaria | text | NO | — |
| activo | boolean | NO | true |
| creado_en | timestamp with time zone | NO | now() |
| actualizado_en | timestamp with time zone | NO | now() |

Restricciones:

- NOT NULL activo
- CHECK ((length(TRIM(BOTH FROM codigo)) > 0))
- NOT NULL codigo
- NOT NULL creado_en
- NOT NULL id
- CHECK ((length(TRIM(BOTH FROM nombre)) > 0))
- NOT NULL nombre
- PRIMARY KEY (id)
- UNIQUE (restaurante_id, codigo)
- FOREIGN KEY (restaurante_id) REFERENCES restaurantes(id) ON DELETE RESTRICT
- UNIQUE (restaurante_id, id)
- NOT NULL restaurante_id
- NOT NULL zona_horaria
- NOT NULL actualizado_en

### unidades

| Columna | Tipo | NULL | Default |
|---|---|---|---|
| id | uuid | NO | gen_random_uuid() |
| restaurante_id | uuid | NO | — |
| codigo | text | NO | — |
| nombre | text | NO | — |
| creado_en | timestamp with time zone | NO | now() |

Restricciones:

- CHECK (((length(codigo) >= 1) AND (length(codigo) <= 20)))
- NOT NULL codigo
- NOT NULL creado_en
- NOT NULL id
- NOT NULL nombre
- PRIMARY KEY (id)
- UNIQUE (restaurante_id, codigo)
- FOREIGN KEY (restaurante_id) REFERENCES restaurantes(id)
- UNIQUE (restaurante_id, id)
- NOT NULL restaurante_id

### usuarios

| Columna | Tipo | NULL | Default |
|---|---|---|---|
| id | uuid | NO | gen_random_uuid() |
| restaurante_id | uuid | NO | — |
| nombre_usuario | text | NO | — |
| nombre_completo | text | NO | — |
| correo | text | YES | — |
| telefono | text | YES | — |
| hash_contrasena | text | NO | — |
| hash_pin | text | YES | — |
| activo | boolean | NO | true |
| creado_en | timestamp with time zone | NO | now() |
| actualizado_en | timestamp with time zone | NO | now() |

Restricciones:

- NOT NULL activo
- NOT NULL creado_en
- CHECK ((length(TRIM(BOTH FROM nombre_completo)) > 0))
- NOT NULL nombre_completo
- NOT NULL id
- CHECK ((hash_contrasena ~ '^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$'::text))
- NOT NULL hash_contrasena
- CHECK ((hash_pin ~ '^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$'::text))
- PRIMARY KEY (id)
- FOREIGN KEY (restaurante_id) REFERENCES restaurantes(id) ON DELETE RESTRICT
- UNIQUE (restaurante_id, id)
- NOT NULL restaurante_id
- NOT NULL actualizado_en
- CHECK ((((length(TRIM(BOTH FROM nombre_usuario)) >= 1) AND (length(TRIM(BOTH FROM nombre_usuario)) <= 100)) AND (nombre_usuario = TRIM(BOTH FROM nombre_usuario))))
- NOT NULL nombre_usuario

### usuarios_sucursales_roles

| Columna | Tipo | NULL | Default |
|---|---|---|---|
| id | uuid | NO | gen_random_uuid() |
| restaurante_id | uuid | NO | — |
| sucursal_id | uuid | NO | — |
| usuario_id | uuid | NO | — |
| rol_id | uuid | NO | — |
| activo | boolean | NO | true |
| creado_en | timestamp with time zone | NO | now() |
| actualizado_en | timestamp with time zone | NO | now() |

Restricciones:

- NOT NULL activo
- NOT NULL sucursal_id
- NOT NULL creado_en
- NOT NULL id
- PRIMARY KEY (id)
- FOREIGN KEY (restaurante_id, sucursal_id) REFERENCES sucursales(restaurante_id, id) ON DELETE RESTRICT
- UNIQUE (restaurante_id, sucursal_id, usuario_id, rol_id)
- FOREIGN KEY (restaurante_id) REFERENCES restaurantes(id) ON DELETE RESTRICT
- UNIQUE (restaurante_id, id)
- NOT NULL restaurante_id
- FOREIGN KEY (restaurante_id, rol_id) REFERENCES roles(restaurante_id, id) ON DELETE RESTRICT
- FOREIGN KEY (restaurante_id, usuario_id) REFERENCES usuarios(restaurante_id, id) ON DELETE RESTRICT
- NOT NULL rol_id
- NOT NULL actualizado_en
- NOT NULL usuario_id

## Integridad del inventario

Movimientos e historial son append-only; saldos no negativos, signo coherente, saldo posterior=anterior+delta, porciones enteras. Triggers diferibles concilian en el commit el saldo contra la suma del libro, evitando UPDATE directo de saldo sin movimiento. Movimiento y auditoría van juntos. Clave única de movimiento y hash rechazan reutilización incompatible. Altas de catálogo usan UUID estable y hash_alta para reintentos seguros. Ediciones usan versión; conflictos requieren actualizar, sin reescritura automática.

Ajuste recibe existencia física verificada contra la versión consultada: si hubo movimientos, se rechaza para verificar otra vez, no sustituye un saldo nuevo con conteo viejo. Requiere permiso y rol activo Gerente/Administrador, genera reporte inmutable con cantidades/motivo/observaciones/responsables/sucursal/fecha y autorización digital previa. La firma es manuscrita en papel. La vista de reporte admite impresión normal del navegador; no se implementa módulo de impresoras/comandas. Rectificaciones se registran mediante nuevo ajuste/movimiento con corrige_movimiento_id y FK compuesta al mismo objetivo. El original permanece inmutable. Conteos continuos masivos y multiubicación requieren ampliación antes de declararlos completos.

## Límites

Sin pagos/caja/delivery/pickup/impresión de comandas ni persistencia de mesas/pedidos. Los precios son sólo referencia del catálogo, no cálculo fiscal. El servidor HTTP no ejecuta sync ni migraciones automáticamente. Monolito local Node/Express/PostgreSQL; no dependencia de nube.
