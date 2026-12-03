param([string]$Repo = 'https://github.com/notind/donut-manager.git')
$ErrorActionPreference = 'Stop'
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { throw 'Windows Package Manager (winget) is required to install Git.' }
    & winget install --id Git.Git --exact --accept-package-agreements --accept-source-agreements
    if ($LASTEXITCODE -ne 0) { throw 'Git installation failed.' }
    $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User') + ';' + $env:Path
}
$dir = Join-Path $HOME 'donut-manager'
if (Test-Path (Join-Path $dir '.git')) { & git -C $dir pull --ff-only }
else { & git clone $Repo $dir }
if ($LASTEXITCODE -ne 0) { throw 'Git clone/update failed. Check the repository and destination.' }
& (Join-Path $dir 'start.ps1')
exit $LASTEXITCODE
