# Este archivo reúne el funcionamiento de instalar agente wispos.
#Requires -RunAsAdministrator
param(
    [Parameter(Mandatory = $true)][uri]$Origen,
    [string]$ImpresoraRecepcion,
    [string]$ConfiguracionLan,
    [string]$ImpresoraPrecuenta,
    [string]$Impresora = 'Wispos POS-80',
    [string]$Puerto = 'USB001'
)
$ErrorActionPreference = 'Stop'
if ($Origen.Scheme -notin @('http', 'https') -or $Origen.AbsolutePath -ne '/' -or
    $Origen.Query -or $Origen.Fragment -or $Origen.UserInfo) {
    throw 'Indique el origen de FastRestaurant con su puerto y sin ruta.'
}
if ($ImpresoraRecepcion -and $ImpresoraRecepcion -match '["\r\n]') {
    throw 'El nombre de la cola de recepcion contiene caracteres no admitidos.'
}
$lan = if ($ConfiguracionLan) { Get-Content -Raw -LiteralPath $ConfiguracionLan | ConvertFrom-Json }
if ($ImpresoraPrecuenta) {
    if (-not $ConfiguracionLan -or -not $lan.prebill -or $lan.kitchen -or $lan.reception) {
        throw 'La estacion de precuentas requiere un archivo LAN exclusivo para precuenta.'
    }
    if ($ImpresoraPrecuenta -match '["\r\n]') { throw 'Nombre de cola no admitido.' }
    Get-Printer -Name $ImpresoraPrecuenta | Out-Null
}
if (-not $ConfiguracionLan -or $lan.kitchen) {
    $kitchen = Get-Printer -Name $Impresora
    if ($kitchen.PortName -ne $Puerto -or $kitchen.DriverName -ne 'Generic / Text Only') {
        throw 'Verifique la cola de cocina, su puerto y Generic / Text Only.'
    }
}
if ($ConfiguracionLan -and -not $ImpresoraPrecuenta -and (-not $lan.kitchen -and (-not $lan.reception -or -not $ImpresoraRecepcion))) {
    throw 'Seleccione al menos una cola que tenga credencial en la configuracion LAN.'
}
if ($Impresora -match '["\r\n]' -or $Puerto -notmatch '^[a-zA-Z0-9_.:-]+$') {
    throw 'Nombre de cola o puerto no admitido.'
}
if ($ImpresoraRecepcion) {
    $reception = Get-Printer -Name $ImpresoraRecepcion
    if ($reception.DriverName -ne 'Generic / Text Only') {
        throw 'La cola de recepcion debe usar Generic / Text Only.'
    }
}
$agentSource = Join-Path $PSScriptRoot 'imprimir-cocina-wispos.ps1'
if (-not (Test-Path -LiteralPath $agentSource -PathType Leaf)) {
    throw 'Ponga imprimir-cocina-wispos.ps1 junto a este instalador.'
}
$target = Join-Path $env:ProgramFiles $(if ($ImpresoraPrecuenta) { 'FastRestaurant Precuentas' } else { 'FastRestaurant' })
$agent = Join-Path $target 'imprimir-cocina-wispos.ps1'
$taskName = if ($ImpresoraPrecuenta) { 'FastRestaurant Precuentas' } else { 'FastRestaurant Wispos' }
if (-not $ConfiguracionLan -and (Get-NetTCPConnection -LocalPort 17680 -State Listen -ErrorAction SilentlyContinue) -and
    (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue).State -ne 'Running') {
    throw 'Cierre con Ctrl+C el agente manual que ocupa el puerto 17680 y vuelva a ejecutar el instalador.'
}
New-Item -ItemType Directory -Path $target -Force | Out-Null
Copy-Item -LiteralPath $agentSource -Destination $agent -Force
$authority = $Origen.GetLeftPart([UriPartial]::Authority)
$arguments = "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$agent`" -Origen `"$authority`""
$arguments += " -Impresora `"$Impresora`" -Puerto `"$Puerto`""
if ($ConfiguracionLan) {
    $installedConfig = Join-Path $target 'impresion-lan.json'
    Copy-Item -LiteralPath $ConfiguracionLan -Destination $installedConfig -Force
    & icacls.exe $installedConfig /inheritance:r /grant:r '*S-1-5-18:F' '*S-1-5-32-544:F' | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo proteger la credencial de impresion instalada.' }
    $arguments += " -ConfiguracionLan `"$installedConfig`""
}
if ($ImpresoraPrecuenta) { $arguments += " -ImpresoraPrecuenta `"$ImpresoraPrecuenta`"" }
if ($ImpresoraRecepcion) {
    $arguments += " -ImpresoraRecepcion `"$ImpresoraRecepcion`""
}
$exe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$action = New-ScheduledTaskAction -Execute $exe -Argument $arguments
$trigger = New-ScheduledTaskTrigger -AtStartup
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 10 -RestartInterval (New-TimeSpan -Minutes 1)
$existing = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
if ($existing.State -eq 'Running') { Stop-ScheduledTask -TaskName $taskName }
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -User 'SYSTEM' -RunLevel Highest -Force | Out-Null
Start-ScheduledTask -TaskName $taskName
Write-Host 'Tarea instalada e iniciada. Puede cerrar PowerShell.'
