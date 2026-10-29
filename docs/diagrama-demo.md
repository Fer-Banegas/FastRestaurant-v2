# Diagrama físico de la demostración

18 tablas funcionales en español. Generado a partir de las FK ejecutadas en fastrestaurant_dev; el catálogo completo sigue en diagrama-entidad-relacion.md como diseño de referencia. SequelizeMeta es infraestructura y se omite.

```mermaid
erDiagram
    eventos_auditoria {
        uuid id PK
    }
    usuarios ||--o{ eventos_auditoria : "audit_events_restaurant_id_actor_id_fkey"
    sucursales ||--o{ eventos_auditoria : "audit_events_restaurant_id_branch_id_fkey"
    restaurantes ||--o{ eventos_auditoria : "audit_events_restaurant_id_fkey"
    existencias_ingredientes {
        uuid id PK
    }
    restaurantes ||--o{ existencias_ingredientes : "existencias_ingredientes_restaurante_id_fkey"
    ingredientes ||--o{ existencias_ingredientes : "existencias_ingredientes_restaurante_id_ingrediente_id_fkey"
    sucursales ||--o{ existencias_ingredientes : "existencias_ingredientes_restaurante_id_sucursal_id_fkey"
    existencias_porciones {
        uuid id PK
    }
    restaurantes ||--o{ existencias_porciones : "existencias_porciones_restaurante_id_fkey"
    productos_sucursales ||--o{ existencias_porciones : "existencias_porciones_restaurante_id_sucursal_id_producto__fkey"
    ingredientes {
        uuid id PK
    }
    restaurantes ||--o{ ingredientes : "ingredientes_restaurante_id_fkey"
    unidades ||--o{ ingredientes : "ingredientes_restaurante_id_unidad_id_fkey"
    movimientos_ingredientes {
        uuid id PK
    }
    movimientos_ingredientes ||--o{ movimientos_ingredientes : "movimientos_ingredientes_correccion_fk"
    restaurantes ||--o{ movimientos_ingredientes : "movimientos_ingredientes_restaurante_id_fkey"
    existencias_ingredientes ||--o{ movimientos_ingredientes : "movimientos_ingredientes_restaurante_id_sucursal_id_existe_fkey"
    reportes_diferencias_inventario ||--o{ movimientos_ingredientes : "movimientos_ingredientes_restaurante_id_sucursal_id_report_fkey"
    usuarios ||--o{ movimientos_ingredientes : "movimientos_ingredientes_restaurante_id_usuario_actor_id_fkey"
    movimientos_porciones {
        uuid id PK
    }
    movimientos_porciones ||--o{ movimientos_porciones : "movimientos_porciones_correccion_fk"
    restaurantes ||--o{ movimientos_porciones : "movimientos_porciones_restaurante_id_fkey"
    existencias_porciones ||--o{ movimientos_porciones : "movimientos_porciones_restaurante_id_sucursal_id_existenci_fkey"
    reportes_diferencias_inventario ||--o{ movimientos_porciones : "movimientos_porciones_restaurante_id_sucursal_id_reporte_i_fkey"
    usuarios ||--o{ movimientos_porciones : "movimientos_porciones_restaurante_id_usuario_actor_id_fkey"
    permisos {
        uuid id PK
    }
    restaurantes ||--o{ permisos : "permissions_restaurant_id_fkey"
    productos {
        uuid id PK
    }
    restaurantes ||--o{ productos : "productos_restaurante_id_fkey"
    productos_sucursales {
        uuid id PK
    }
    restaurantes ||--o{ productos_sucursales : "productos_sucursales_restaurante_id_fkey"
    productos ||--o{ productos_sucursales : "productos_sucursales_restaurante_id_producto_id_fkey"
    sucursales ||--o{ productos_sucursales : "productos_sucursales_restaurante_id_sucursal_id_fkey"
    reportes_diferencias_inventario {
        uuid id PK
    }
    existencias_ingredientes ||--o{ reportes_diferencias_inventario : "reportes_diferencias_inventa_restaurante_id_sucursal_id_e_fkey1"
    usuarios ||--o{ reportes_diferencias_inventario : "reportes_diferencias_inventar_restaurante_id_responsable_c_fkey"
    existencias_porciones ||--o{ reportes_diferencias_inventario : "reportes_diferencias_inventar_restaurante_id_sucursal_id_e_fkey"
    restaurantes ||--o{ reportes_diferencias_inventario : "reportes_diferencias_inventario_restaurante_id_fkey"
    usuarios ||--o{ reportes_diferencias_inventario : "reportes_diferencias_inventario_restaurante_id_gerente_id_fkey"
    sucursales ||--o{ reportes_diferencias_inventario : "reportes_diferencias_inventario_restaurante_id_sucursal_id_fkey"
    restaurantes {
        uuid id PK
    }
    roles {
        uuid id PK
    }
    restaurantes ||--o{ roles : "roles_restaurant_id_fkey"
    roles_permisos {
        uuid id PK
    }
    restaurantes ||--o{ roles_permisos : "role_permissions_restaurant_id_fkey"
    permisos ||--o{ roles_permisos : "role_permissions_restaurant_id_permission_id_fkey"
    roles ||--o{ roles_permisos : "role_permissions_restaurant_id_role_id_fkey"
    sesiones_autenticacion {
        uuid id PK
    }
    sucursales ||--o{ sesiones_autenticacion : "auth_sessions_restaurant_id_branch_id_fkey"
    restaurantes ||--o{ sesiones_autenticacion : "auth_sessions_restaurant_id_fkey"
    usuarios ||--o{ sesiones_autenticacion : "auth_sessions_restaurant_id_user_id_fkey"
    sucursales {
        uuid id PK
    }
    restaurantes ||--o{ sucursales : "branches_restaurant_id_fkey"
    unidades {
        uuid id PK
    }
    restaurantes ||--o{ unidades : "unidades_restaurante_id_fkey"
    usuarios {
        uuid id PK
    }
    restaurantes ||--o{ usuarios : "users_restaurant_id_fkey"
    usuarios_sucursales_roles {
        uuid id PK
    }
    sucursales ||--o{ usuarios_sucursales_roles : "user_branch_roles_restaurant_id_branch_id_fkey"
    restaurantes ||--o{ usuarios_sucursales_roles : "user_branch_roles_restaurant_id_fkey"
    roles ||--o{ usuarios_sucursales_roles : "user_branch_roles_restaurant_id_role_id_fkey"
    usuarios ||--o{ usuarios_sucursales_roles : "user_branch_roles_restaurant_id_user_id_fkey"
```

Las aristas indican referencias; cardinalidades opcionales y unicidades precisas deben leerse con el diccionario físico. La FK de rectificación se limita al mismo restaurante/sucursal/existencia.
