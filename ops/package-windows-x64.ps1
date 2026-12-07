param(
    [Parameter(Mandatory = $true)]
    [string]$Destination
)

$ErrorActionPreference = 'Stop'
$runtime = & node -p "process.platform + '/' + process.arch + '/' + process.versions.node"
if ($LASTEXITCODE -ne 0 -or $runtime -notmatch '^win32/x64/24\.') {
    throw 'El empaquetado requiere Windows x64 y Node.js 24 x64.'
}

$pnpmVersion = & pnpm --version
if ($LASTEXITCODE -ne 0 -or $pnpmVersion -ne '11.5.2') {
    throw 'El empaquetado requiere pnpm 11.5.2.'
}

function Invoke-Checked([string]$Command, [string[]]$Arguments) {
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Falló $Command (código $LASTEXITCODE)." }
}

function New-RuntimeZip([string]$Source, [string]$Archive, [string[]]$Files) {
    [Array]::Sort($Files, [StringComparer]::Ordinal)
    $zip = [IO.Compression.ZipFile]::Open($Archive, [IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($file in $Files) {
            $name = $file.Substring($Source.Length + 1).Replace('\', '/')
            $entry = $zip.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
            $entry.LastWriteTime = [DateTimeOffset]::new(2000, 1, 1, 0, 0, 0, [TimeSpan]::Zero)
            $inputFile = [IO.File]::OpenRead($file)
            try {
                $entryStream = $entry.Open()
                try { $inputFile.CopyTo($entryStream) } finally { $entryStream.Dispose() }
            } finally {
                $inputFile.Dispose()
            }
        }
    } finally {
        $zip.Dispose()
    }
}

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$root = Split-Path -Parent $PSScriptRoot
$output = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Destination)
if (Test-Path -LiteralPath $output) { throw 'La carpeta de salida debe ser nueva.' }
$stage = Join-Path ([IO.Path]::GetTempPath()) ('fastrestaurant-package-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path "$stage/backend", "$stage/frontend" | Out-Null
Push-Location $root
try {
    if (Get-ChildItem -LiteralPath frontend -Force -File -Filter '.env*') {
        throw 'Usa un checkout de compilación sin archivos .env del frontend.'
    }
    Invoke-Checked pnpm @('--pm-on-fail=error','--dir','backend','install','--frozen-lockfile')
    Invoke-Checked pnpm @('--dir','frontend','install','--frozen-lockfile')
    Invoke-Checked node @('ops/test-backend-isolated.mjs')
    Invoke-Checked node @('--test','frontend/tests/*.test.mjs')
    Invoke-Checked node @('--test','database/postgresql/production/integrity.test.mjs')
    Invoke-Checked pnpm @('--dir','frontend','build')
    Copy-Item backend/package.json,backend/pnpm-lock.yaml "$stage/backend"
    Copy-Item backend/src "$stage/backend" -Recurse
    Copy-Item shared "$stage/shared" -Recurse
    Copy-Item ops/winsw "$stage/winsw" -Recurse
    $nitro = Get-Content -LiteralPath 'frontend/.output/nitro.json' -Raw | ConvertFrom-Json
    if ($nitro.preset -ne 'node-server') { throw 'Se requiere la salida Nitro node-server.' }
    Copy-Item frontend/.output "$stage/frontend" -Recurse
    Invoke-Checked pnpm @('--pm-on-fail=error','--config.node-linker=hoisted','--dir',"$stage/backend",'install','--prod','--frozen-lockfile')
    # Estos metadatos de compilación e instalación no forman parte del runtime.
    foreach ($file in 'frontend/.output/nitro.json','backend/node_modules/.modules.yaml','backend/node_modules/.pnpm-workspace-state-v1.json') {
        $path = Join-Path $stage $file
        if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path }
    }
    $entries = Get-ChildItem -LiteralPath $stage -Force -Recurse
    if ($entries | Where-Object { $_.Name -like '.env*' -or $_.Name -eq '.npmrc' -or $_.Name -match '\.(pem|key|pfx|p12)$' -or ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) }) {
        throw 'El paquete contiene configuración privada o enlaces de archivos.'
    }
    $appFiles = $entries | Where-Object {
        -not $_.PSIsContainer -and $_.FullName -notmatch '[\\/]node_modules[\\/]' -and
        $_.Extension -match '^\.(js|mjs|cjs|json|html|map|txt|ps1|css|yaml|yml)$'
    }
    $sensitivePattern = '-----BEGIN [A-Z ]*PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{30,}|(?:AKIA|ASIA)[A-Z0-9]{16}|postgres(?:ql)?://[^:/ @]+:[^/@ ]+@|Restaurante Hotel Playa Caribe|ARPSERVER'
    foreach ($file in $appFiles) {
        if (Select-String -LiteralPath $file.FullName -Pattern $sensitivePattern -Quiet) {
            throw "Contenido reservado detectado en $($file.Name)."
        }
    }
    Write-Output 'Contenido revisado: sin archivos de entorno, enlaces ni patrones privados en el código distribuido.'
    $candidate = Join-Path $stage 'FastRestaurant-windows-x64.zip'
    $files = @($entries | Where-Object { -not $_.PSIsContainer } | ForEach-Object { $_.FullName })
    New-RuntimeZip $stage $candidate $files
    $extracted = New-Item -ItemType Directory -Path "$stage/extracted"
    [IO.Compression.ZipFile]::ExtractToDirectory($candidate, $extracted.FullName)
    Invoke-Checked node @('ops/smoke-nitro.mjs',"$($extracted.FullName)/frontend/.output/server/index.mjs")
    Push-Location $extracted.FullName
    try {
        Invoke-Checked node @('--input-type=module','-e',"await import('./backend/src/app.js')")
    } finally {
        Pop-Location
    }
    New-Item -ItemType Directory -Path $output | Out-Null
    $zip = Join-Path $output 'FastRestaurant-windows-x64.zip'
    Copy-Item -LiteralPath $candidate -Destination $zip
    $hash = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
    Set-Content -LiteralPath "$zip.sha256" -Encoding ascii -Value "$hash  FastRestaurant-windows-x64.zip"
    Write-Output $zip
} finally {
    Pop-Location
    Remove-Item -LiteralPath $stage -Recurse -Force
}
