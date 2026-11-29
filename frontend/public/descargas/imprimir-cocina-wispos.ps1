# Este archivo reúne el funcionamiento de imprimir cocina wispos.
param(
    [Parameter(Mandatory = $true)][uri]$Origen,
    [string]$ConfiguracionLan,
    [string]$ImpresoraPrecuenta,
    [string]$Impresora = 'Wispos POS-80',
    [string]$Puerto = 'USB001',
    [string]$ImpresoraRecepcion,
    [ValidateRange(1024, 65535)][int]$PuertoAgente = 17680
)

$ErrorActionPreference = 'Stop'
if ($Origen.Scheme -notin @('http', 'https') -or $Origen.AbsolutePath -ne '/' -or
    $Origen.Query -or $Origen.Fragment -or $Origen.UserInfo) {
    throw 'Indique el origen de FastRestaurant con su puerto y sin ruta.'
}
$allowedOrigin = $Origen.GetLeftPart([UriPartial]::Authority)
$lan = if ($ConfiguracionLan) { Get-Content -Raw -LiteralPath $ConfiguracionLan | ConvertFrom-Json }
if ($ImpresoraPrecuenta) {
    if (-not $ConfiguracionLan -or -not $lan.prebill -or $lan.kitchen -or $lan.reception) {
        throw 'La estacion de precuentas requiere un archivo LAN exclusivo para precuenta.'
    }
    if ($ImpresoraPrecuenta -match '["\r\n]') { throw 'Nombre de cola no admitido.' }
    Get-Printer -Name $ImpresoraPrecuenta | Out-Null
}
$stations = @()
if ($ImpresoraPrecuenta) { $stations += @{ Queue = $ImpresoraPrecuenta; Token = $lan.prebill } }
if (-not $ConfiguracionLan -or $lan.kitchen) {
    $queue = Get-Printer -Name $Impresora
    if ($queue.PortName -ne $Puerto -or $queue.DriverName -ne 'Generic / Text Only') {
        throw "La cola $Impresora debe usar $Puerto y Generic / Text Only."
    }
    if ($lan.kitchen) { $stations += @{ Queue = $Impresora; Token = $lan.kitchen } }
}
if ($ImpresoraRecepcion) {
    $recepcion = Get-Printer -Name $ImpresoraRecepcion
    if ($recepcion.DriverName -ne 'Generic / Text Only') {
        throw 'La cola de recepcion debe usar Generic / Text Only.'
    }
    if ($lan.reception) { $stations += @{ Queue = $ImpresoraRecepcion; Token = $lan.reception } }
}

Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;

public static class WisposRaw {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public class DocInfo {
        public string name = "FastRestaurant - Cocina";
        public string output = null;
        public string dataType = "RAW";
    }

    [DllImport("winspool.drv", EntryPoint = "OpenPrinterW", CharSet = CharSet.Unicode, ExactSpelling = true, SetLastError = true)]
    static extern bool OpenPrinter(string name, out IntPtr handle, IntPtr defaults);
    [DllImport("winspool.drv", EntryPoint = "StartDocPrinterW", CharSet = CharSet.Unicode, ExactSpelling = true, SetLastError = true)]
    static extern int StartDocPrinter(IntPtr handle, int level, [In] DocInfo doc);
    [DllImport("winspool.drv", SetLastError = true)]
    static extern bool WritePrinter(IntPtr handle, byte[] data, int count, out int written);
    [DllImport("winspool.drv", SetLastError = true)]
    static extern bool EndDocPrinter(IntPtr handle);
    [DllImport("winspool.drv")]
    static extern bool AbortPrinter(IntPtr handle);
    [DllImport("winspool.drv")]
    static extern bool ClosePrinter(IntPtr handle);

    public static int Print(string queue, byte[] bytes) {
        IntPtr handle;
        if (!OpenPrinter(queue, out handle, IntPtr.Zero)) throw new Win32Exception();
        try {
            int job = StartDocPrinter(handle, 1, new DocInfo());
            if (job == 0) throw new Win32Exception();
            try {
                int written;
                if (!WritePrinter(handle, bytes, bytes.Length, out written)) throw new Win32Exception();
                if (written != bytes.Length) throw new InvalidOperationException("Incomplete spool write.");
                if (!EndDocPrinter(handle)) throw new Win32Exception();
                return job;
            } catch {
                AbortPrinter(handle);
                throw;
            }
        } finally {
            ClosePrinter(handle);
        }
    }
}
'@

if ($ConfiguracionLan) {
    if (-not $stations.Count -or @($stations | Where-Object { $_.Token -cnotmatch '^[a-f0-9]{64}$' }).Count) {
        throw 'La configuracion LAN no contiene credenciales validas para las colas seleccionadas.'
    }
    $agentApi = "$allowedOrigin/api/impresion/agente"
    while ($true) {
        foreach ($station in $stations) {
            $headers = @{ Authorization = "Bearer $($station.Token)" }
            try {
                $job = Invoke-RestMethod -Uri "$agentApi/siguiente" -Method Post -Headers $headers -UseBasicParsing -MaximumRedirection 0 -TimeoutSec 10
                if (-not $job -or -not $job.id) { continue }
                try {
                    $bytes = [Convert]::FromBase64String($job.payload)
                    $spoolJob = [WisposRaw]::Print($station.Queue, $bytes)
                    $result = @{ status = 'enviado'; spoolJob = $spoolJob }
                } catch {
                    $result = @{ status = 'incierto' }
                }
                Invoke-RestMethod -Uri "$agentApi/$($job.id)/resultado" -Method Post -Headers $headers `
                    -ContentType 'application/json' -Body ($result | ConvertTo-Json -Compress) -UseBasicParsing -MaximumRedirection 0 -TimeoutSec 10 | Out-Null
            } catch {
                Write-Warning 'No se pudo consultar o actualizar la cola LAN.'
            }
        }
        Start-Sleep -Seconds 2
    }
}

$listener = [Net.HttpListener]::new()
$listener.Prefixes.Add("http://127.0.0.1:${PuertoAgente}/")
$listener.Start()
Write-Host "FastRestaurant RAW listo para $allowedOrigin -> $Impresora ($Puerto)"
try {
    while ($listener.IsListening) {
        $context = $listener.GetContext()
        $request = $context.Request
        $response = $context.Response
        try {
            if ($request.Url.AbsolutePath -cnotin @('/kitchen', '/reception') -or $request.Headers['Origin'] -cne $allowedOrigin) {
                $response.StatusCode = 403
                continue
            }
            $response.Headers['Access-Control-Allow-Origin'] = $allowedOrigin
            $response.Headers['Vary'] = 'Origin'
            if ($request.HttpMethod -eq 'OPTIONS') {
                $response.Headers['Access-Control-Allow-Methods'] = 'POST'
                $response.Headers['Access-Control-Allow-Headers'] = 'Content-Type'
                $response.Headers['Access-Control-Allow-Private-Network'] = 'true'
                $response.StatusCode = 204
                continue
            }
            if ($request.HttpMethod -ne 'POST' -or $request.ContentType -ne 'application/octet-stream' -or
                $request.ContentLength64 -lt 15 -or $request.ContentLength64 -gt 65536) {
                $response.StatusCode = 400
                continue
            }

            $destinationQueue = $Impresora
            if ($request.Url.AbsolutePath -ceq '/reception') {
                if (-not $ImpresoraRecepcion) {
                    $response.StatusCode = 409
                    continue
                }
                $destinationQueue = $ImpresoraRecepcion
            }

            $bytes = [byte[]]::new([int]$request.ContentLength64)
            $offset = 0
            while ($offset -lt $bytes.Length) {
                $read = $request.InputStream.Read($bytes, $offset, $bytes.Length - $offset)
                if ($read -eq 0) { break }
                $offset += $read
            }

            $bodyEnd = $bytes.Length - 7
            if ($offset -ne $bytes.Length -or
                [BitConverter]::ToString($bytes, 0, 7) -ne '1B-40-1B-74-02-1B-32' -or
                [BitConverter]::ToString($bytes, $bodyEnd, 7) -ne '1B-64-03-1D-56-42-00') {
                $response.StatusCode = 400
                continue
            }
            $valid = $true
            for ($i = 7; $i -lt $bodyEnd; $i++) {
                if ($bytes[$i] -lt 32 -and $bytes[$i] -ne 10) {
                    $valid = $false
                    break
                }
            }
            if (-not $valid) {
                $response.StatusCode = 400
                continue
            }

            $job = [WisposRaw]::Print($destinationQueue, $bytes)
            Write-Host "Trabajo RAW $job aceptado ($($bytes.Length) bytes). Final: 1B 64 03 1D 56 42 00"
            $response.StatusCode = 204
        } catch {
            Write-Warning $_.Exception.Message
            $response.StatusCode = 503
        } finally {
            $response.Close()
        }
    }
} finally {
    $listener.Close()
}
