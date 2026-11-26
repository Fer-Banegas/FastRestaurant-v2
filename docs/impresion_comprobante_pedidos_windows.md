# Impresión del comprobante de pedido en Windows

> Para la cola Wispos POS-80 con Generic / Text Only, usa la [configuración RAW de Windows](impresion_raw_wispos_windows.md).

FastRestaurant solicita imprimir un comprobante después de recibir la confirmación del servidor. La pestaña Cocina y el ticket usan la misma comanda, con cliente, destino, platillos, cantidades, personalizaciones e indicaciones. Desde el resultado de un pedido confirmado también se puede usar **Imprimir comanda** para recuperar la impresión sin volver a enviar el pedido. El comprobante del flujo de prueba lleva la leyenda «ENVÍO DE PRUEBA». El navegador de la PC dirige el trabajo a su cola local. Una respuesta que el servidor identifica como repetida conserva el resultado original sin iniciar otro trabajo.

## Configuración de la PC

1. En **Configuración → Bluetooth y dispositivos → Impresoras y escáneres**, desactiva **Permitir que Windows administre mi impresora predeterminada**. Establece como predeterminada la cola USB de la WIZPOS que ya imprime correctamente. En las preferencias de esa cola, selecciona papel de rollo de 80 mm y una copia. Si el controlador ofrece corte automático, selecciona el corte al final del documento. La plantilla agrega 50 mm en blanco después de la última línea. Si el controlador recorta el blanco con una opción de ahorro de papel, desactívala para esta cola.
2. Usa **Microsoft Edge 144 o posterior**. En una PowerShell abierta como administrador en la PC de impresión, aplica estas políticas de impresión al equipo.

   ```powershell
   $printPolicy = 'HKLM:\SOFTWARE\Policies\Microsoft\Edge'
   New-Item -Path $printPolicy -Force | Out-Null
   New-ItemProperty -Path $printPolicy -Name SilentPrintingEnabled -PropertyType DWord -Value 1 -Force | Out-Null
   New-ItemProperty -Path $printPolicy -Name PrintPreviewUseSystemDefaultPrinter -PropertyType DWord -Value 1 -Force | Out-Null
   ```

3. Abre `edge://policy` y recarga las políticas. Comprueba que ambas estén activas y completa un pedido de prueba desde Edge. Debe salir un solo comprobante en la impresora configurada. Estas políticas de Edge se aplican también a las impresiones iniciadas desde otros sitios en esa PC.

La impresión es posterior a la confirmación. El sitio puede solicitar el trabajo al navegador, pero la salida física se verifica en la impresora. Con la impresión silenciosa desactivada, Edge abre su diálogo habitual.

- [Impresión silenciosa de Edge](https://learn.microsoft.com/en-us/deployedge/microsoft-edge-browser-policies/silentprintingenabled)
- [Impresora predeterminada del sistema en Edge](https://learn.microsoft.com/en-us/deployedge/microsoft-edge-browser-policies/printpreviewusesystemdefaultprinter)
