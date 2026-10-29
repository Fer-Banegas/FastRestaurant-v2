# Diagrama entidad–relación del inventario

Núcleo del inventario consultado en la tarea actual: catálogos, proveedores, ubicaciones, lotes, existencias, políticas y recepciones/movimientos. Basado en las FK de las migraciones 001–003 y en el modelo físico vigente. No modifica la base de datos.

Se muestran campos principales y relaciones del núcleo, no todos los campos/relaciones del sistema. Se omiten del dibujo `empresa_id`, `sucursal_id`, fechas comunes y aristas de auditoría/responsables para mantener la legibilidad: continúan presentes y protegidos por las claves compuestas de PostgreSQL. Recibido_por, usuario_id y responsables de políticas/equivalencias referencian usuarios. La relación opcional recepción-detalle/movimiento es 0..1 en ambos sentidos por su FK nullable y el índice único parcial, aunque una recepción confirmada exige sus movimientos completos al commit.

Los movimientos también pueden provenir de producción, traslados, pedidos y ajustes, y tener corrección/catering; las recepciones pueden enlazar compras_detalle. Esos módulos externos se describen en [relaciones físicas completas](diagrama_entidad_relacion_v2.md). Auditoría_eventos registra referencias lógicas de entidad/registro: no se dibuja como una FK directa a insumos.

`||` indica exactamente uno; `o|`, cero o uno; `o{`, cero o muchos. Una recepción confirmada requiere detalles y movimientos por reglas transaccionales, además de las cardinalidades permitidas por las FK.

```mermaid
erDiagram
    categorias_insumos ||--o{ insumos : clasifica
    unidades_medida ||--o{ insumos : unidad_base
    insumos ||--o{ equivalencias_unidad : define
    unidades_medida ||--o{ equivalencias_unidad : unidad_origen
    insumos ||--o{ insumos_proveedores : tiene
    proveedores ||--o{ insumos_proveedores : suministra
    insumos ||--o{ lotes_insumos : identifica
    proveedores o|--o{ lotes_insumos : proveedor_opcional
    insumos ||--o{ existencias : mantiene
    ubicaciones_inventario ||--o{ existencias : almacena
    lotes_insumos o|--o{ existencias : lote_opcional
    ubicaciones_inventario o|--o{ ubicaciones_inventario : padre_opcional
    insumos ||--o{ politicas_stock : configura
    ubicaciones_inventario ||--o{ politicas_stock : aplica
    recepciones ||--o{ recepciones_detalle : contiene
    proveedores ||--o{ recepciones_detalle : entrega
    unidades_medida ||--o{ recepciones_detalle : unidad_recibida
    existencias ||--o{ recepciones_detalle : recibe
    existencias ||--o{ movimientos_inventario : registra
    recepciones_detalle o|--o| movimientos_inventario : origen_recepcion_opcional

    insumos {
        uuid id PK
        uuid categoria_id FK
        uuid unidad_base_id FK
        text codigo
        text nombre
        text tipo
        text descripcion
        boolean perecedero
        boolean activo
    }
    categorias_insumos {
        uuid id PK
        text nombre
        text descripcion
        boolean activa
    }
    unidades_medida {
        uuid id PK
        text codigo
        text nombre
        text dimension
    }
    equivalencias_unidad {
        uuid id PK
        uuid insumo_id FK
        uuid unidad_origen_id FK
        numeric factor_a_base
        timestamptz vigente_desde
        timestamptz vigente_hasta
    }
    proveedores {
        uuid id PK
        text nombre
        text identificacion_fiscal
        text contacto
        text telefono
        text correo
    }
    insumos_proveedores {
        uuid id PK
        uuid insumo_id FK
        uuid proveedor_id FK
        text codigo_proveedor
    }
    ubicaciones_inventario {
        uuid id PK
        uuid padre_id FK
        text codigo
        text nombre
        text tipo
        boolean es_hoja
        boolean activa
    }
    lotes_insumos {
        uuid id PK
        uuid insumo_id FK
        uuid proveedor_id FK
        text codigo
        date fecha_produccion
        date fecha_vencimiento
        numeric costo_unitario_base
        boolean bloqueado
    }
    existencias {
        uuid id PK
        uuid insumo_id FK
        uuid ubicacion_id FK
        uuid lote_id FK
        numeric cantidad
        numeric cantidad_reservada
        bigint version
    }
    politicas_stock {
        uuid id PK
        uuid insumo_id FK
        uuid ubicacion_id FK
        numeric stock_minimo
        numeric stock_objetivo
        boolean activa
    }
    recepciones {
        uuid id PK
        text codigo
        uuid recibido_por FK
        timestamptz recibido_en
        text estado
        uuid clave_operacion
    }
    recepciones_detalle {
        uuid id PK
        uuid recepcion_id FK
        uuid proveedor_id FK
        uuid existencia_id FK
        uuid unidad_id FK
        numeric cantidad
        numeric factor_a_base
        numeric cantidad_base
        numeric costo_unitario
    }
    movimientos_inventario {
        uuid id PK
        uuid existencia_id FK
        uuid recepcion_detalle_id FK
        text tipo
        numeric cantidad_delta
        bigint version_saldo
        uuid usuario_id FK
        timestamptz ocurrido_en
        timestamptz fecha_efectiva
        text motivo
    }
```

El archivo `.mmd` contiene el mismo diagrama sin la envoltura Markdown. No se representan capacidad física ni peso individual como columnas: actualmente no existen esos campos separados. La presentación visual de gramos/onzas no cambia las unidades base almacenadas.
