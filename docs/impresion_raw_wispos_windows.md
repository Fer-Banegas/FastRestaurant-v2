# Comandas RAW en Wispos POS-80

FastRestaurant conserva la confirmación de cocina y la cola USB de Windows. En la PC Windows, la confirmación muestra una vista previa PDF. Al pulsar **Imprimir comanda**, la pestaña seleccionada dirige el ticket ESC/POS al agente local. El agente valida el ticket y usa Winspool con tipo `RAW`, un trabajo y una escritura. Cada trabajo termina en `1B 64 03 1D 56 42 00` (avance de tres líneas y corte parcial). La impresión sigue siendo posterior a la confirmación del pedido.

## Arranque en la PC Windows

1. Actualiza FastRestaurant en la Mac con estos cambios y copia `ops/imprimir-cocina-wispos.ps1` en la PC Windows. La cola debe llamarse **Wispos POS-80**, con **USB001** y **Generic / Text Only**.
2. En Windows PowerShell, ejecuta el script. Sustituye la dirección de ejemplo por el origen exacto que figura en la barra de Edge, con esquema y puerto. Mantén abierta esa ventana mientras imprimes.

   ```powershell
   powershell.exe -NoProfile -File .\imprimir-cocina-wispos.ps1 -Origen 'http://192.168.1.20:3001'
   ```

   Si Windows deniega el registro del listener HTTP, un administrador puede reservar la URL una vez para la cuenta que ejecutará el agente. Sustituye `EQUIPO\usuario` por esa cuenta.

   ```powershell
   netsh http add urlacl url=http://127.0.0.1:17680/ user="EQUIPO\usuario"
   ```

   El agente escucha exclusivamente en loopback y acepta el origen indicado. Si el puerto está ocupado, usa `-PuertoAgente` y ajusta `NUXT_PUBLIC_KITCHEN_PRINT_PORT` en el servidor al mismo valor. No hace falta abrir un puerto de firewall.
3. Abre FastRestaurant desde Edge en la PC. Si Edge solicita acceso al dispositivo local, permítelo para FastRestaurant. Si una política del equipo bloquea el acceso, un administrador puede usar `LoopbackNetworkAllowedForUrls` (Edge 146 o posterior) con el origen exacto de FastRestaurant. La política de impresión silenciosa no interviene en el envío RAW. [Política de loopback de Microsoft](https://learn.microsoft.com/en-us/deployedge/microsoft-edge-browser-policies/loopbacknetworkallowedforurls)

## Prueba desde FastRestaurant

Confirma un pedido corto con un platillo y pulsa **Imprimir comanda**. Debe salir un trabajo y un corte parcial, con una longitud cercana a 76–102 mm. Confirma e imprime un pedido largo con varios platillos y notas. El ticket debe crecer y mostrar la última nota y **FIN DE LA ORDEN** antes del corte. La consola del agente muestra un identificador de trabajo y el sufijo hexadecimal por cada trabajo aceptado por el spooler. Comprueba el papel para verificar el resultado físico. Si aparece un error de comunicación, revisa la cola antes de pulsar **Imprimir comanda** para evitar un duplicado cuando el spooler sí alcanzó a aceptar el primer trabajo.


## Agente en segundo plano al iniciar Windows

Copia `instalar-agente-wispos.ps1` e `imprimir-cocina-wispos.ps1` a la misma carpeta de la PC. Si el agente anterior está abierto, detenlo con **Ctrl+C**. Desde PowerShell como administrador, ejecuta el instalador con el origen que usas en Chrome. Si los archivos están en Descargas, el comando es:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\Downloads\instalar-agente-wispos.ps1" -Origen "http://192.168.1.201:3001"
```

La tarea **FastRestaurant Wispos** se inicia de inmediato y vuelve a iniciarse al arrancar Windows. Puedes cerrar PowerShell. Para habilitar **Recepción**, añade `-ImpresoraRecepcion "Nombre exacto de la cola"` al comando de instalación. Puedes indicar la cola de recepción o asignar explícitamente `Wispos POS-80` si ambos destinos comparten el mismo equipo. La cola debe estar instalada para todo el equipo, ya que la tarea se ejecuta como SYSTEM. Comprueba el estado con `Get-ScheduledTask -TaskName "FastRestaurant Wispos"`.
