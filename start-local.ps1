param(
  [ValidateRange(1024, 65535)]
  [int]$Port = 8000
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$pythonCommand = Get-Command python -ErrorAction SilentlyContinue

if (-not $pythonCommand) {
  throw 'Python was not found. Install Python 3, then run this script again.'
}

Push-Location $repoRoot
try {
  & $pythonCommand.Source -c 'import uvicorn' 2>$null
  if ($LASTEXITCODE -ne 0) {
    throw 'Dependencies are missing. Run: python -m pip install -r requirements.txt'
  }

  Write-Host "StudySphere is running at http://localhost:$Port"
  Write-Host 'Press Ctrl+C to stop the server.'
  Start-Process "http://localhost:$Port/"
  & $pythonCommand.Source -m uvicorn main:app --reload --host 127.0.0.1 --port $Port
} finally {
  Pop-Location
}
