$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$Python = Join-Path $PSScriptRoot '.venv/Scripts/python.exe'

if (-not (Test-Path $Python)) { throw 'Create the Python virtual environment and install worker/requirements.txt first.' }
if (-not (Test-Path '.env.local')) { throw 'Copy worker/.env.example to worker/.env.local and configure the worker.' }
Get-Command node, ffmpeg, ffprobe | Out-Null
$env:VERBALE_PYTHON = $Python
node --env-file=.env.local run.mjs
exit $LASTEXITCODE
