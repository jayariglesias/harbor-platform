$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$App = Join-Path $Root 'apps\desktop-harbor'
$Candidates = @(
  (Join-Path $Root 'node_modules\electron\dist\electron.exe'),
  (Join-Path $App 'node_modules\electron\dist\electron.exe')
)
$Electron = $Candidates | Where-Object { Test-Path $_ } | Select-Object -First 1

if (-not $Electron) {
  throw "Electron is not installed. Run pnpm install in $Root"
}

Start-Process $Electron -ArgumentList @('.') -WorkingDirectory $App
