# Inventario de pruebas cargado en test — 27/10/2026

Destino exclusivo: `fastrestaurant_v2_test`, usuario PostgreSQL `fastrestaurant_v2_app`, empresa Restaurante de pruebas v2 y Sucursal Centro · pruebas. Dev no se modificó y la estructura de las bases no cambió.

Se ejecutó manualmente `database/postgresql/seeds/003_inventario_pruebas_test.mjs`. Identificador de carga: `PRUEBA-INV-20261027`. La semilla exige inventario vacío, comprueba destino/usuario y cuenta administradora, utiliza una transacción con bloqueo, no deshabilita restricciones y rechaza duplicar o sobrescribir una carga existente. No se ejecuta al arrancar.

| Ubicación | Presentación | Normal | Bajo | Total |
|---|---|---:|---:|---:|
| Freezer 1 | Materia prima bruta, kg | 8 | 4 | 12 |
| Refrigerador 1 | Porciones individuales refrigeradas | 8 | 4 | 12 |
| Almacén / Secos | Porciones secas selladas | 8 | 4 | 12 |
| **Total** | Sin sumar cantidades de unidades diferentes | **24** | **12** | **36** |

Las porciones son materias primas recibidas ya fraccionadas por proveedores ficticios; no se han inventado producciones, recetas o traslados desde el freezer. El gramaje está en el nombre y descripción de cada insumo. Su unidad base es PORCION (conteo), no kg; no se habilitan conversiones automáticas entre distintas porciones o insumos. No se generaron preparados cocinados ni descuentos duplicados de materia prima.

Cada insumo tiene proveedor, lote, vencimiento ilustrativo, costo por unidad base, saldo, política de mínimo/objetivo y relación de suministro. Se registraron tres recepciones confirmadas, 36 detalles, 36 lotes y 36 movimientos de recepción. Cada existencia inicia en cero y queda en versión 2 después de su única entrada. Responsables/fechas y auditoría utilizan la cuenta admin.prueba; no se alteraron sus permisos.

Stock bajo: disponible positivo menor o igual al mínimo. Normal: mayor al mínimo. No se añadieron productos agotados en esta carga. Sin reservas, lotes bloqueados o vencidos al crear la semilla. Fechas y costos son ficticios para pruebas, no recomendaciones de conservación ni políticas comerciales.

## Datos cargados

### Freezer 1

Unidad de saldo/mínimo/objetivo: kg. Costo expresado en HNL por unidad base.

| Insumo | Saldo | Mínimo | Objetivo | Costo unitario | Estado |
|---|---:|---:|---:|---:|---|
| Pechuga de pollo bruta | 24.5 | 8 | 40 | 95.00 | Normal |
| Res para bistec bruta | 2.5 | 6 | 25 | 220.00 | Bajo |
| Lomo de cerdo bruto | 18 | 5 | 30 | 125.00 | Normal |
| Filete de tilapia bruto | 15.75 | 5 | 25 | 150.00 | Normal |
| Camarón crudo bruto | 1.5 | 4 | 15 | 280.00 | Bajo |
| Carne molida de res bruta | 20 | 6 | 30 | 175.00 | Normal |
| Alitas de pollo brutas | 22.25 | 8 | 35 | 85.00 | Normal |
| Costilla de cerdo bruta | 3 | 5 | 20 | 145.00 | Bajo |
| Calamar crudo bruto | 12 | 4 | 20 | 190.00 | Normal |
| Brócoli congelado a granel | 16 | 5 | 25 | 70.00 | Normal |
| Pulpa de fresa a granel | 2 | 4 | 15 | 90.00 | Bajo |
| Yuca congelada a granel | 25 | 8 | 40 | 35.00 | Normal |

### Refrigerador 1

Unidad de saldo/mínimo/objetivo: porciones. Costo expresado en HNL por unidad base.

| Insumo | Saldo | Mínimo | Objetivo | Costo unitario | Estado |
|---|---:|---:|---:|---:|---|
| Pollo crudo porcionado 180 g | 60 | 20 | 100 | 18.00 | Normal |
| Res para bistec porcionada 200 g | 8 | 15 | 60 | 45.00 | Bajo |
| Cerdo crudo porcionado 180 g | 45 | 15 | 80 | 24.00 | Normal |
| Tilapia cruda porcionada 180 g | 40 | 12 | 70 | 29.00 | Normal |
| Camarón crudo porcionado 120 g | 6 | 10 | 50 | 36.00 | Bajo |
| Queso cheddar porcionado 30 g | 100 | 30 | 150 | 7.00 | Normal |
| Mozzarella porcionada 40 g | 80 | 25 | 120 | 9.00 | Normal |
| Lechuga porcionada 80 g | 12 | 20 | 80 | 4.00 | Bajo |
| Tomate porcionado 80 g | 70 | 20 | 110 | 5.00 | Normal |
| Cebolla porcionada 50 g | 90 | 25 | 130 | 2.00 | Normal |
| Fresa porcionada 100 g | 10 | 15 | 60 | 12.00 | Bajo |
| Piña porcionada 150 g | 55 | 15 | 90 | 7.00 | Normal |

### Almacén / Secos

Unidad de saldo/mínimo/objetivo: porciones. Costo expresado en HNL por unidad base.

| Insumo | Saldo | Mínimo | Objetivo | Costo unitario | Estado |
|---|---:|---:|---:|---:|---|
| Arroz crudo porcionado 100 g | 180 | 50 | 250 | 3.20 | Normal |
| Pasta seca porcionada 100 g | 20 | 40 | 180 | 5.00 | Bajo |
| Frijol seco porcionado 100 g | 160 | 45 | 220 | 4.50 | Normal |
| Café molido porcionado 18 g | 200 | 60 | 300 | 7.50 | Normal |
| Azúcar porcionada 10 g | 30 | 80 | 400 | 0.50 | Bajo |
| Avena porcionada 50 g | 150 | 40 | 220 | 2.00 | Normal |
| Harina de trigo porcionada 100 g | 120 | 35 | 180 | 2.80 | Normal |
| Pan molido porcionado 50 g | 15 | 25 | 120 | 3.00 | Bajo |
| Sal porcionada 5 g | 350 | 100 | 500 | 0.20 | Normal |
| Té negro porcionado 2 g | 220 | 60 | 300 | 1.50 | Normal |
| Cacao en polvo porcionado 20 g | 18 | 30 | 150 | 4.00 | Bajo |
| Orégano seco porcionado 2 g | 130 | 40 | 200 | 0.80 | Normal |

## Verificación y límites

Todas las restricciones diferidas se verificaron antes del commit; cantidades y versiones concilian con el libro de movimientos. `v_stock_bajo` devuelve exactamente cuatro alertas por zona (12 en total). Las recepciones están confirmadas y los eventos de auditoría conservan responsable y motivo. No se hicieron ajustes, aprobaciones, ventas, cambios de esquema, commits o push.

La interfaz de inventario sigue siendo una maqueta con datos locales: esta tarea no implementa endpoints ni lectura de PostgreSQL en el frontend. Por ello las tarjetas y detalles visuales no reflejan automáticamente estos registros. Consultar en pgAdmin las tablas `ubicaciones_inventario`, `insumos`, `unidades_medida`, `existencias`, `politicas_stock`, `lotes_insumos`, `recepciones`, `recepciones_detalle`, `movimientos_inventario` y la vista `v_stock_bajo` de test.

Estos datos no se deben promover a dev por la política de igualdad de estructura: las migraciones se promueven, los datos de pruebas no. Cualquier limpieza posterior requiere alcance y autorización propios, preservando trazabilidad e integridad.

Actualización posterior: resumen y detalle por ubicación ya consultan estos registros mediante una API de solo lectura, autorizada solo al administrador. La limitación anterior sobre visualización correspondía al momento de cargar la semilla. Véase `inventario_lectura_postgresql_v2.md`.

## Códigos por grupo — 28/10/2026

Recodificación manual autorizada de los 36 productos existentes en test mediante `database/postgresql/seeds/005_codigos_inventario_test.mjs`. C: carnes/pescados/mariscos (C0001–C0014); S: granos/condimentos/panificación (S0001–S0010); B: bebidas (B0001–B0002); V: verduras (V0001–V0005); F: frutas (F0001–F0003); L: lácteos (L0001–L0002). Secuencia independiente por grupo, compartida entre ubicaciones, asignada inicialmente por nombre. Los códigos del proveedor y las referencias históricas conservan sus valores originales; el código interno vigente es `insumos.codigo`.

Se validó identidad de base/usuario, conjunto esperado, ausencia de colisiones y conservación exacta de existencias y lotes (incluidos costos). Transacción confirmada con auditoría del administrador de pruebas. Segunda ejecución sin cambios. No se modificó dev ni el esquema. Este script recodifica estos datos existentes; no implementa todavía asignación automática para altas futuras.

## Cocina Principal — 28/10/2026

Autorizada por el propietario y creada únicamente en test mediante `seeds/006_cocina_principal_test.mjs`: código TEST-COCINA-PRINCIPAL, tipo cocina, ubicación hoja en la sucursal PRUEBAS-CENTRO. Sin existencias, políticas, lotes ni movimientos nuevos. Se conserva el catálogo actual de 36 productos. Alta con contexto de auditoría, identidad de destino verificada y segunda ejecución sin duplicar. No se modificó dev ni el esquema.
