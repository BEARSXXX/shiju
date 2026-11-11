$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$runtimeSettingsPath = Join-Path $PSScriptRoot 'runtime.local.json'
$runtimeSettings = if (Test-Path -LiteralPath $runtimeSettingsPath) { Get-Content -LiteralPath $runtimeSettingsPath -Raw | ConvertFrom-Json } else { $null }
$basePython = if ($runtimeSettings -and $runtimeSettings.python) { $runtimeSettings.python } else { (Get-Command python -ErrorAction Stop).Source }
$nodeExecutable = if ($runtimeSettings -and $runtimeSettings.node) { $runtimeSettings.node } else { (Get-Command node -ErrorAction Stop).Source }
$projectPython = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $projectPython)) {
    & $basePython -m venv .venv
    if ($LASTEXITCODE -ne 0) { throw 'Failed to create Python environment.' }
}
& $projectPython -m ensurepip --upgrade
if ($LASTEXITCODE -ne 0) { throw 'Failed to prepare pip.' }
& $projectPython -m pip install -r requirements.txt
if ($LASTEXITCODE -ne 0) { throw 'Failed to install Python dependencies.' }
$npmEntry = Join-Path (Split-Path $nodeExecutable) 'node_modules\npm\bin\npm-cli.js'
& $nodeExecutable $npmEntry ci --ignore-scripts
if ($LASTEXITCODE -ne 0) { throw 'Failed to install frontend dependencies.' }
& $nodeExecutable 'node_modules\vue-tsc\bin\vue-tsc.js' --noEmit
if ($LASTEXITCODE -ne 0) { throw 'Type check failed.' }
& $nodeExecutable 'node_modules\vite\bin\vite.js' build
if ($LASTEXITCODE -ne 0) { throw 'Build failed.' }
& $projectPython validate_cases.py
if ($LASTEXITCODE -ne 0) { throw 'Case validation failed.' }
Write-Host 'Ready. Run start.ps1, then open the address printed by the server.'
