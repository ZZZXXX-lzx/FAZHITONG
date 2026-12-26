# The shared supervisor starts both Vite servers and the Java services.
# Run "python scripts/dev.py run --web" from the project root in a second terminal.
param([ValidateSet('portal', 'admin')][string]$Mode = 'portal')

$ErrorActionPreference = 'Stop'
Write-Host 'Start the local services first with: python scripts/dev.py run --web'
Push-Location $PSScriptRoot
try {
    npm.cmd run "dev:$Mode"
    if ($LASTEXITCODE -ne 0) { throw "Electron exited with code $LASTEXITCODE" }
} finally {
    Pop-Location
}
