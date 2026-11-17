$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$projectPython = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $projectPython)) { throw 'Run setup.ps1 to prepare this computer first.' }
if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'dist\index.html'))) { throw 'Frontend not built. Run setup.ps1 first.' }
$serverSettings = (& $projectPython -c "import tomllib,json; print(json.dumps(tomllib.load(open('config.toml','rb'))['server']))") | ConvertFrom-Json
$localUrl = "http://127.0.0.1:$($serverSettings.port)"
try {
    $health = Invoke-RestMethod "$localUrl/api/health" -TimeoutSec 2
} catch { }
Write-Host "Shiju: $localUrl"
if ($health.application -eq 'shiju') {
    Start-Process -FilePath $localUrl
    return
}
Write-Host 'Starting Shiju. Keep this window open while using the app.'
& $projectPython run.py --open-browser
exit $LASTEXITCODE
