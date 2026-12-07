# Candidato de producción Windows x64

El candidato parte de `a866641fa0ddc830bc8669d791df7437e850bf1d`. El código integra los 27 archivos pendientes de la Mac. Los artefactos de migración se obtienen del mismo commit que se use para compilar el ZIP. La instalación del esquema se ejecuta por separado bajo el rol migrador.

## Contrato de ejecución

| Componente | Configuración |
| --- | --- |
| PostgreSQL | 18, `127.0.0.1`, puerto de instalación validado con valor predeterminado 55433, `fastrestaurant_v2_prod`. |
| Backend | Node 24, `NODE_ENV=production`, `FASTRESTAURANT_DB_PROFILE=production`, `HOST=127.0.0.1`, `PORT=3000`, `DB_HOST=127.0.0.1`, `DB_PORT`, `DB_NAME=fastrestaurant_v2_prod`, `DB_USER=fastrestaurant_v2_app`, `DB_PASSWORD` desde el entorno privado. `SESSION_HOURS` acepta 1 a 24, valor predeterminado 8. |
| Capacidades | `FASTRESTAURANT_PRODUCTION_CAPABILITIES` lista separada por comas. Valores `orders,cashier,inventory,menu,printing,pdf-archive,reports`. Vacía permite autenticación y Dashboard según permisos. Caja exige también pedidos. Cada capacidad se habilita después de su aceptación funcional. |
| PDF | `FASTRESTAURANT_DOCUMENT_ARCHIVE_DIR` ruta absoluta privada, persistente, con ACL limitada. El directorio admite enlaces duros usados para publicar archivos completos. Validar en NTFS con la cuenta del servicio y excluir de recursos web. |
| Frontend | Nitro `node-server`, `NODE_ENV=production`, `NITRO_HOST=127.0.0.1`, `NITRO_PORT=3001`, `NUXT_API_BASE=http://127.0.0.1:3000`. El navegador y los agentes usan el mismo origen HTTPS de LAN servido por el proxy hacia Nitro. |
| Proxy | Caddy como candidato. Configurar nombre estable en DNS o reserva DHCP, certificado confiable en Mac, tabletas y Windows, y acceso por HTTPS únicamente desde redes autorizadas. Mantener el backend y PostgreSQL en loopback. Probar cookies `Secure`, `HttpOnly` y `SameSite=Lax`, proxy de API y descarga PDF usando el origen HTTPS final. |

Los ejemplos WinSW incluidos en el ZIP se completan en el equipo destino. Definir `NODE_EXE`, `FASTRESTAURANT_RELEASE`, `FASTRESTAURANT_CONFIG` y `FASTRESTAURANT_LOGS` en un entorno disponible para los servicios. Usar cuenta restringida, con lectura del código y configuración y escritura limitada a sus archivos privados. El administrador instala los servicios con la versión WinSW validada y configura la identidad de ejecución. El binario WinSW se obtiene y valida por separado. Confirmar arranque después de reinicio, parada ordenada, rotación y recuperación. Un estado Running de WinSW no reemplaza la consulta a `/api/health/ready`.

## Seguridad del esquema

La instalación por el migrador registra la línea base 034 en `schema_baseline`. El historial de producción comienza con 035. La migración 036 agrega una referencia de ámbito para reimpresión de comandas históricas y un indicador de disponibilidad que devuelve un booleano. El indicador comprueba PostgreSQL 18, identidad operativa sin membresías administrativas, hash de manifiesto aprobado y registros de seguridad 035/036. Ejecutar además el modo `verify` del migrador antes de promover la versión. Este último valida huellas, estructura y ACL completas. El mecanismo no concede DDL ni acceso directo al historial para el backend.

En producción, los catálogos que necesitan bloqueos de fila reciben `UPDATE` sobre una sola columna para cumplir el requisito de PostgreSQL. Un trigger previo rechaza cualquier sentencia UPDATE del backend sobre esos catálogos. La migración añade lectura de detalle delivery y pickup. Los catálogos conservan sus permisos existentes en DEV/TEST. Los apartados se liberan en actividad autenticada con alcance de sucursal. El barrido global de expiraciones de TEST queda fuera de producción hasta diseñar y probar un actor de sistema acotado y auditable. Los apartados vencidos requieren actividad de pedidos en la misma sucursal para liberar el saldo bajo este candidato.

## Impresión

Mantener el agente Cocina en el servidor con la Wispos POS-80 y Precuentas en Caja con su cola existente. Ambos apuntan al origen HTTPS estable de la misma instancia. Provisionar credenciales distintas por destino y sucursal. El backend lee `FASTRESTAURANT_PRINT_AGENTS` como una lista privada de objetos `company`, `branch`, `destination` y `sha256` con el hash de la clave del agente. Las claves permanecen exclusivamente en sus equipos. Durante restauración y aceptación inicial, conservar la capacidad `printing` desactivada y los agentes detenidos o apuntando al ensayo.

El historial autoriza la comanda con sesión, permiso y sucursal. Los registros sin borrador finalizado pueden encolar una copia de Cocina vinculada a la comanda mediante 036. La clave de idempotencia evita duplicar el intento. Los trabajos en envío que exceden el plazo se marcan inciertos y requieren conciliación física antes de reimprimir. Inventariar por estado, sucursal y destino antes del corte y conservar la cola histórica en el plan de datos.

## Importación controlada desde Ventoy

1. Verificar `SHA256SUMS.txt` del USB. Descifrar a una carpeta temporal protegida y mantener allí el respaldo y documentos solo durante la validación. Ejecutar `pg_restore --list fastrestaurant_completo.backup`. Confirmar commit y versión en el manifiesto del respaldo.
2. Restaurar el contenido en un clúster de staging aislado de aplicación y agentes. Dentro de ese clúster, usar una base vacía precreada para el ensayo, con `pg_restore --exit-on-error --no-owner --no-privileges --single-transaction --dbname=<base_de_staging> fastrestaurant_completo.backup`. Comparar recuentos, secuencias, extensiones, claves externas, datos y referencias de archivos con el inventario del paquete.
3. En un ensayo aparte, aprovisionar roles y una base productiva vacía usando los procedimientos de `database/postgresql/production/README.md` y `SECURITY.md`. Instalar 034 desde su artefacto, aplicar 035/036 y ejecutar `verify`. Preparar una lista explícita por tabla y columna a partir del catálogo y TOC. Preservar UUID, relaciones, marcas de tiempo y datos operativos. Importar con el migrador y un procedimiento revisado en transacción, en orden de dependencias. Para ciclos u objetos protegidos con triggers, identificar cada caso y proponer un método autorizado que preserve la auditoría original. Comparar antes y después, incluyendo restauración de valores de secuencia y verificación de restricciones. El programa de copia depende de ese inventario revisado.
4. Separar para decisión explícita las cuentas de prueba, sesiones vigentes, hashes de cuentas, roles y permisos, configuraciones dependientes de la Mac, archivo externo y cola de impresión. Informar cantidades e identificadores no sensibles de trabajos pendientes, enviando e inciertos. Acordar preservación, revocación o conciliación; conservar una copia histórica auditada de los datos aprobados. No sustituir el historial de migraciones productivo con el de TEST. No apuntar los agentes al destino hasta revisar cada estado de cola.
5. Copiar documentos persistentes al almacenamiento privado de la instalación y validar SHA-256 y apertura. Validar de extremo a extremo cada perfil y módulo. Para el corte, suspender escrituras en origen, tomar respaldo final, repetir verificaciones y recién entonces promover servicios. Un fallo previo a la apertura se resuelve descartando el destino aislado. Una base comercial activa requiere un plan manual de recuperación autorizado.

## Generación y aceptación Windows

Publicar solo tras aprobación la rama `codex/fastrestaurant-production-candidate`. GitHub Actions ejecuta `ops/package-windows-x64.ps1` en Windows x64 con Node 24 y pnpm 11.5.2, lockfiles congelados, suites aisladas, compilación y smoke test sobre el ZIP extraído. Descargar el ZIP y comparar `commit.txt` y su SHA-256 con la ejecución aprobada. El SHA-256 comprueba integridad. La firma de versiones estables queda como requisito de promoción.

Para verificar PostgreSQL 18.7 en Windows, con dependencias congeladas instaladas y autorización para un clúster desechable en `127.0.0.1:55434`, ejecutar desde el checkout candidato:

```powershell
node database/postgresql/production/security-rehearsal.mjs --approved-disposable-2b "C:\Program Files\PostgreSQL\18\bin" database/postgresql/production/baseline-034 8aa0411a045e673af029fbcd9abf8156bba01644aab9edef12f284476cd33fe4
```

El ensayo arranca su propio clúster y destruye únicamente su carpeta privada. Para aceptar el ZIP, ejecutar además los servicios WinSW con datos sintéticos, probar HTTPS, recepción, bajas, salidas y transferencias, pedidos y reservas, cobros y cierres, impresión con simulador e historial, reinicio y restauración. Validar que los PDF nuevos se guardan en sus carpetas por mes y día. La interfaz de descuentos manuales y sus comentarios es una vista previa y carece de persistencia operativa. Usuarios y roles y opciones administrativas de reportes que todavía son maquetas requieren aceptación independiente.

### Recuperación de la migración 036

Si falla al aplicarse, el ejecutor revierte la transacción y no registra 036. Conservar el error, verificar catálogo e historial con el migrador y corregir la causa antes de reintentar desde el mismo commit. Si ya se aplicó, deshabilitar las capacidades y detener consumidores durante el diagnóstico. Conservar la cola y su estado. Un rollback de código requiere comprobar el binario anterior contra una copia aislada del esquema actualizado. Una reversión de DDL requiere una nueva migración revisada que preserve las referencias de reimpresión. Restaurar un respaldo previo en otra base aislada y comparar los movimientos posteriores antes de decidir un corte. Nunca sobreescribir una base activa como parte de un rollback automático.

### Descarga y verificación del artefacto

En PowerShell, iniciar sesión en GitHub CLI con acceso de lectura al repositorio privado. Sustituir los valores del informe de publicación y descargar a una carpeta nueva:

```powershell
$repo = 'Fer-Banegas/FastRestaurant-v2'
$run = '<ID_EJECUCION>'
$commit = '<SHA_COMPLETO_PUBLICADO>'
$expected = '<SHA256_ZIP_PUBLICADO>'
$dir = Join-Path $env:TEMP ('FastRestaurant-ensayo-' + $commit.Substring(0,12))
if (Test-Path -LiteralPath $dir) { throw 'Usa una carpeta nueva.' }
gh run download $run --repo $repo --name "FastRestaurant-windows-x64-$commit" --dir $dir
if ($LASTEXITCODE -ne 0) { throw 'Falló la descarga.' }
$zip = Join-Path $dir 'FastRestaurant-windows-x64.zip'
if ((Get-Content (Join-Path $dir 'commit.txt') -Raw).Trim() -cne $commit) { throw 'Commit inesperado.' }
$actual = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
if ($actual -cne $expected -or (Get-Content "$zip.sha256" -Raw).Trim() -cne "$actual  FastRestaurant-windows-x64.zip") {
  throw 'SHA-256 inesperado.'
}
Expand-Archive -LiteralPath $zip -DestinationPath (Join-Path $dir 'extraido')
```

Usar un checkout independiente del mismo SHA para el ensayo PostgreSQL documentado arriba. Mantener intactos los servicios instalados y usar puertos y nombres de servicio exclusivos del ensayo. Abrir las capacidades progresivamente con datos sintéticos, y usar destinos de impresión simulados con credenciales efímeras. Al terminar, retirar únicamente el entorno de ensayo.
