# Red estable, soporte y actualizaciones por instalación

Decisión del propietario, 30/10/2026: preparar instalaciones configurables sin asumir macOS, Windows Server o Linux. Este documento no afirma compatibilidad productiva ya probada.

## Dirección estable en la LAN

Nuxt no asigna la IP: la obtiene el servidor de la red. Configurar una **reserva DHCP en el router** asociada a la interfaz del servidor. Elegir la dirección con el administrador de esa red; no copiar la IP del equipo de desarrollo a otros restaurantes. Alternativamente, un administrador puede configurar dirección fija fuera del rango dinámico, con máscara, puerta de enlace y DNS correctos. Evitar conflictos.

Un nombre DNS local estable es conveniente si el router lo admite. Registrar URL e IP en una copia privada de `ops/instalacion.example.json` llamada `ops/instalacion.local.json`, excluida de Git. Ese archivo es un registro de instalación, no cambia la configuración del router ni sustituye las variables de entorno de los servicios. Validarlo desde la raíz:

```sh
node ops/preflight.mjs ops/instalacion.local.json
```

El validador solo comprueba el registro; no comprueba conectividad física. Validar desde dos dispositivos, reiniciar el servidor/router y comprobar que la URL sigue funcionando, también sin internet conservando la LAN. Mantener frontend/API en el mismo origen; nunca configurar `localhost` del servidor como dirección pública para las tabletas. No introducir secretos en variables públicas de Nuxt.

## Soporte remoto futuro

Preferir VPN privada con identidad individual, MFA y permisos mínimos. Una opción a evaluar es [Tailscale](https://tailscale.com/docs/how-to/quickstart), sin dependencia obligatoria para operar dentro del restaurante. La elección, instalación y prueba quedan pendientes. El soporte desde casa necesita internet en ambos extremos; la operación LAN debe seguir funcionando cuando falle internet.

No publicar los puertos de desarrollo 3000, backend ni PostgreSQL en el router. El acceso remoto requiere HTTPS y autenticación normal del sistema, sin cuentas universales ni puertas traseras. Separar acceso funcional, consulta de registros saneados y administración del servidor. No incluir contraseñas, cookies, tokens ni datos personales innecesarios en registros o GitHub.

## Validación y despliegue

`.github/workflows/validacion.yml` prepara validación en macOS, Windows y Linux con Node 24: instalación reproducible del frontend, pruebas unitarias, sintaxis backend y compilación. Se ejecutará cuando el propietario publique estos archivos en GitHub. No requiere secretos ni conecta con las bases del restaurante. Las ejecuciones remotas todavía no se han verificado.

**No hay despliegue automático activado.** El registro conserva `remote.enabled` y `updates.enabled` desactivados; el preflight rechaza activarlos porque todavía no existe instalador ni supervisor configurado. No basta cambiar esos indicadores.

Para automatizar actualizaciones debe definirse el destino, responsable, supervisor de servicios y ventana de mantenimiento. Usar versiones identificadas por commit, pruebas antes de promover, respaldo y restauración verificados, migraciones versionadas y comprobaciones posteriores. Probar primero en test y promover la misma estructura a dev según la política vigente. Un retroceso del código no revierte automáticamente una migración de datos.

Configurar controles por instalación y evitar reinicios durante operaciones activas. Consultar [controles de despliegue de GitHub](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/control-deployments) y [seguridad de Actions](https://docs.github.com/en/actions/reference/security/secure-use), especialmente antes de conectar runners propios a redes de clientes.

Linux puede usar systemd; macOS, launchd; Windows Server requiere un supervisor de servicios compatible y validado. Compose con Linux sigue siendo la estrategia preferida cuando el destino sea compatible. No asumir Docker Desktop en Windows Server. Nada de esto instala servicios en esta entrega.

## Pendientes de instalación

- Sistema operativo/versiones y recursos del servidor.
- Administración del router, interfaz y reserva DHCP/nombre local.
- HTTPS y certificados, VPN, identidades y permisos de soporte.
- Gestión de servicios, almacenamiento persistente, respaldos y restauración.
- Canal de versiones, controles de actualización, pruebas y recuperación por destino.
