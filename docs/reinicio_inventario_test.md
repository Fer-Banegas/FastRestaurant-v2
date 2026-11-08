# Reinicio excepcional del inventario de test

El 01/11/2026 el propietario autorizó expresamente retirar el conjunto ficticio de inventario de `fastrestaurant_v2_test`, con respaldo, para iniciar pruebas desde una ubicación nueva. Es mantenimiento del entorno ficticio, no una baja operativa ni una excepción a la aprobación de ajustes comerciales.

Se retiraron 4 ubicaciones, 36 productos, 36 lotes, 36 existencias, 36 políticas de stock, 3 recepciones y sus 36 detalles/movimientos, 36 relaciones con proveedores, 10 categorías y 3 proveedores ficticios. Se conservaron unidades de medida, usuarios, permisos, sesiones, migraciones y auditoría. No se modificó dev.

El procedimiento manual `database/postgresql/maintenance/reiniciar_inventario_demo_test.mjs` verifica identidad, cantidades y marcadores del conjunto original, bloquea dependencias concurrentes y aborta ante referencias externas con datos o registros diferentes. No se ejecuta al arrancar. No debe reutilizarse para borrar las nuevas pruebas.

Respaldo privado (excluido de Git): `tmp/respaldos/2026-11-02T02-24-40.575Z/inventario-demo-test.json`, junto con `SHA256.txt`. La fecha del directorio es UTC; corresponde al 01/11 en Honduras. SHA-256: `6cd0fea37d8c77fc9b2b676c87762a66981150b0d2da3fc7a17256a4f7359d1c`.

El JSON almacena cada fila como texto JSON original de PostgreSQL para preservar precisión decimal, UUID y fechas. Es un respaldo de los datos retirados, no un respaldo completo de la base ni de credenciales. Para restaurarlo se requiere una tarea explícita: verificar el hash y el destino, comprobar conflictos con nuevas pruebas, insertar padres antes de hijos usando `json_populate_record` por tabla y verificar saldos y relaciones en una transacción. No sobreescribir registros nuevos ni restaurar automáticamente.

Se mantuvieron las FK y auditoría activas; únicamente los disparadores antiborrado de las tablas del conjunto ficticio se suspendieron dentro de la transacción y se restablecieron antes del commit. El catálogo completo se comparó antes/después, incluidos disparadores. Se verificaron tablas vacías, usuarios intactos y huella de datos de dev sin cambios.

La pantalla conserva Actualizar y Gestionar ubicaciones. Se quitaron las acciones globales de ingreso/baja, conservando las acciones dentro de cada ubicación. El estado vacío ofrece Agregar primera ubicación.
