# Paquete Windows x64 para ensayo

Usar un checkout de la rama en un Windows x64 de pruebas, con Node.js 24 x64, pnpm 11.5.2 y PowerShell con las bibliotecas ZIP de .NET. Ejecutar desde la raíz bajo una cuenta sin permisos administrativos.

```powershell
pnpm --pm-on-fail=error --dir backend install --frozen-lockfile
node --test backend/tests/health-ready.test.js
node --test 'frontend/tests/*.test.mjs'
powershell -NoProfile -File ops/package-windows-x64.ps1 -Destination "$env:TEMP\FastRestaurant-paquete"
```

El último comando crea un ZIP candidato y su SHA-256 en una carpeta nueva. Exige que pasen las pruebas web y de integridad de PostgreSQL. Compila Nitro en Windows, instala las dependencias de ejecución del backend desde el lockfile y verifica el arranque de Nitro y la carga del backend desde el ZIP extraído. La prueba del proxy usa un backend HTTP sintético. El ZIP incluye únicamente el backend, el frontend compilado, los módulos compartidos y las plantillas WinSW.

Entradas previstas para dos servicios Windows, con directorio de trabajo en la raíz extraída y `node.exe` de Node 24 x64 instalado en el equipo:

| Servicio | Argumentos de Node | Entorno |
| --- | --- | --- |
| Backend | `backend/src/server.js` | `NODE_ENV=production`, `HOST=127.0.0.1`, `PORT=3000`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` |
| Frontend | `frontend/.output/server/index.mjs` | `NODE_ENV=production`, `NITRO_HOST=127.0.0.1`, `NITRO_PORT=3001`, `NUXT_API_BASE=http://127.0.0.1:3000` |

Provisionar el entorno privado fuera del ZIP. Usar únicamente PostgreSQL 18 aislado con datos sintéticos, nombre DEV o TEST permitido y rol `fastrestaurant_v2_app`. El backend conserva su verificación de identidad y durabilidad al arrancar. Una vez iniciado, la prueba de disponibilidad es `GET http://127.0.0.1:3000/api/health/ready`. El servicio frontend puede consultar el mismo endpoint por su proxy. Queda por validar el registro, reinicio y cierre de ambos procesos bajo un gestor de servicios Windows aprobado y comprobar la disponibilidad con un PostgreSQL sintético real.

Para el perfil productivo, las migraciones y el ensayo separado de recuperación, consultar [Candidato de producción Windows x64](../docs/candidato_produccion_windows.md).

## Validación del artefacto de ensayo anterior

- macOS ARM64 con Node.js 24.22.0 y pnpm 11.5.2. Frontend **32/32**, backend aislado **51/51** en 20 archivos, incluida disponibilidad, e integridad PostgreSQL **8/8**. Las suites con conexión a bases existentes quedaron fuera.
- Compilación Nitro `node-server`, instalación aislada de dependencias de producción desde el lockfile y arranque del contenido extraído de un ZIP de ensayo pasaron en macOS. Este ensayo usó las herramientas ZIP locales. El script PowerShell y la instalación y el reinicio de servicios siguen pendientes en Windows x64.
- El empaquetador usa un orden ordinal y fechas fijas para los mismos archivos de entrada. Dos compilaciones Nuxt consecutivas en macOS mostraron diferencias en el identificador de compilación y en las fechas de activos incorporadas por Nitro. El procedimiento fija las dependencias y verifica el SHA-256 del ZIP publicado. La reproducibilidad byte a byte entre recompilaciones queda pendiente.
