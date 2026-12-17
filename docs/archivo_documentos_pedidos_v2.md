# Archivo de PDF de FastRestaurant

El sistema conserva los mismos bytes del PDF generado en pantalla, sin cambiar su formato ni tamaño de papel. Cuando el navegador genera un PDF, envía una copia al backend. Se archivan comandas de pedidos confirmados, precuentas, comprobantes internos de cobro, cierres de caja y PDF de inventario de ingresos, bajas, transferencias, salidas, proveedores, existencias y reportes.

La carpeta predeterminada es `documentos-operativos/` en la raíz del proyecto o paquete. Cada apartado se organiza como `AAAA-MM/DD/empresa/sucursal` según la fecha de generación en la zona horaria de la sucursal. Por ejemplo, `inventario-transferencias/2026-12/07/`. El nombre es el SHA-256 del archivo y evita duplicados idénticos del mismo día y sucursal. Las vistas de prueba sin registro, los adjuntos externos y la impresión que no genera un PDF permanecen fuera de este archivo. Los documentos históricos se copian al volver a generar su PDF.

En Windows, configurar `FASTRESTAURANT_DOCUMENT_ARCHIVE_DIR` en el entorno privado del servicio, por ejemplo `C:\FastRestaurant\DocumentosOperativos`, en un volumen NTFS. Conceder acceso al servicio y a responsables autorizados. Mantener la carpeta fuera del repositorio sincronizado y del directorio de versiones. Git distribuye el código y las copias quedan en el servidor. El endpoint se conserva limitado a TEST y aplica los permisos de cada apartado.

Para comprobar la escritura con PDF sintéticos en Windows desde la raíz del proyecto:

```powershell
node --test backend/tests/order-document-archive.test.js
```

La prueba usa la carpeta temporal de Windows, verifica los bytes de los PDF, el cambio de día según la zona de Honduras, las rutas de cada apartado y la ausencia de duplicados. No abre conexiones a PostgreSQL. El ensayo de extremo a extremo necesita una instalación TEST aislada, una carpeta de archivo temporal y registros sintéticos. El resultado se verifica abriendo un PDF de cada apartado y cotejando su SHA-256 con la copia descargada.
