# Comandas por la red local

La confirmación guarda en PostgreSQL el contenido de la comanda y pone una impresión automática en la cola de **Cocina** de la sucursal configurada. **Imprimir comanda** agrega una copia para Cocina o Recepción. El folio y los ingredientes corresponden al pedido confirmado. La pantalla conserva la vista previa y la descarga PDF.

La PC Windows consulta la misma URL LAN que usan los navegadores, por ejemplo `http://192.168.1.201:3001`, y envía cada comanda a su impresora USB en RAW. La tablet y los demás equipos solo necesitan acceder a FastRestaurant. La estación Windows debe estar encendida, conectada a la LAN y con la impresora disponible. El agente se ejecuta mediante el Programador de tareas.

## Actualizar la estación de pruebas

1. Guarda los dos scripts actualizados de `ops/` en Descargas de la PC Windows, sustituyendo las versiones anteriores.
2. Copia **por un medio privado** el archivo `impresion-lan.json` de esa estación a Descargas. Contiene credenciales de impresión. Una estación de cocina recibe solo `kitchen` y una de recepción solo `reception`. Durante la prueba, una misma PC y cola pueden atender las dos. El servidor conserva los hashes asociados a empresa, sucursal y destino en `backend/.env.print-agents.json` o en `FASTRESTAURANT_PRINT_AGENTS`.
3. Desde PowerShell como administrador en Windows, ejecuta:

   ```powershell
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\Downloads\instalar-agente-wispos.ps1" -Origen "http://192.168.1.201:3001" -ConfiguracionLan "$env:USERPROFILE\Downloads\impresion-lan.json" -ImpresoraRecepcion "Wispos POS-80"
   ```

   Para cocina dedicada, omite `-ImpresoraRecepcion`. Para recepción dedicada, usa su cola en ese parámetro y un archivo de credencial que contenga solo `reception`. Usa `-Impresora` y `-Puerto` si la cola de cocina difiere de Wispos POS-80 y USB001. En un despliegue comercial utiliza el origen HTTPS de la instalación para proteger la credencial durante el transporte.
4. Cierra PowerShell, confirma un pedido corto desde la tablet y verifica que salga una comanda en Cocina. Para Recepción, usa el mismo pedido confirmado y pulsa **Imprimir comanda** desde esa pestaña.

Si la PC está apagada, los trabajos pendientes permanecen en el servidor hasta que se conecte. Una entrega en estado incierto no se reenvía automáticamente, porque la impresora pudo haberla recibido. Comprueba primero el papel o la cola de Windows antes de reimprimir.
