# Operación en red local sin internet

Decisión del propietario: servidor, tabletas y teléfonos trabajan conectados al mismo router; la conexión WAN a internet no es necesaria para las funciones locales implementadas. No se implementa almacenamiento offline de clientes ni sincronización distribuida.

## Inicio de desarrollo

1. Encender PostgreSQL 18 y el backend (`pnpm dev` dentro de `backend/`).
2. Iniciar el frontend (`pnpm dev` dentro de `frontend/`); escucha en las interfaces de red.
3. Abrir `http://<IP-local-del-servidor>:3000/login` desde tabletas/teléfonos en la misma LAN. Usar la dirección Network que muestra Nuxt. La IP puede cambiar: reservarla posteriormente en DHCP del router.
4. Mantener el servidor encendido y sin suspensión. La API y PostgreSQL permanecen locales al servidor; Nuxt reenvía `/api`.

Imágenes, iconos, estilos y tipografías de la aplicación no requieren CDN ni fuentes remotas. La instalación de dependencias y las actualizaciones pueden requerir internet; no son parte de la operación cotidiana. El servidor Nuxt de desarrollo es solo para pruebas en una LAN de confianza; el despliegue comercial sigue la arquitectura documentada.

## Verificación

`node frontend/scripts/check-lan.mjs` comprueba pantalla y acceso a API sin escribir datos. Para verificar la IP local, ejecutar con `LAN_BASE_URL=http://<IP-local>:3000` en el entorno de la terminal. No imprimir ni incorporar contraseñas al comando.

Se probó con navegador limpio, peticiones HTTP externas bloqueadas, login real, sesión y navegación por dashboard, inventario, mesas, reportes y dispositivos. La prueba revoca su sesión al terminar. No inserta productos ni recepciones. Las pantallas de vista previa siguen siendo de vista previa.

Prueba física pendiente: desconectar únicamente el cable WAN del router o su conexión de internet, manteniendo el router y el wifi encendidos; cargar de nuevo el enlace en tablet/teléfono e iniciar sesión. No apagar el wifi del dispositivo ni desconectar el servidor. No se modificó la red del propietario durante la prueba automatizada.

Si se pierde la LAN o se apaga el servidor, no se puede autenticar ni confirmar escrituras. Nunca presentar una operación como guardada sin respuesta del servidor. Impresoras y dispositivos siguen sin integración física operativa.

El botón de login permanece deshabilitado hasta montar la interfaz y el formulario declara POST como protección adicional ante un envío nativo antes de la hidratación. Así se evita enviar campos de acceso en la URL por un arranque lento de JavaScript. La autenticación continúa pasando por la API existente.
