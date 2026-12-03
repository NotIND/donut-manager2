$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
function Refresh-Path {
    $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User') + ';' + $env:Path
}
function Install-Package($id) {
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { throw "Install $id manually; Windows Package Manager (winget) is unavailable." }
    & winget install --id $id --exact --accept-package-agreements --accept-source-agreements
    if ($LASTEXITCODE -ne 0) { throw "Installation of $id failed (exit $LASTEXITCODE)." }
    Refresh-Path
}
$needNode = $true
if (Get-Command node -ErrorAction SilentlyContinue) {
    & node -e 'process.exit(+process.versions.node.split(String.fromCharCode(46))[0] >= 22 ? 0 : 1)'
    $needNode = $LASTEXITCODE -ne 0
}
if ($needNode) { Install-Package 'OpenJS.NodeJS.LTS' }
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Install-Package 'Git.Git' }
& node -e 'process.exit(+process.versions.node.split(String.fromCharCode(46))[0] >= 22 ? 0 : 1)'
if ($LASTEXITCODE -ne 0) { throw 'Node.js 22+ required. Close and reopen the terminal if Node was just installed.' }
$env:GIT_CONFIG_COUNT = '2'
$env:GIT_CONFIG_KEY_0 = 'url.https://github.com/.insteadOf'
$env:GIT_CONFIG_VALUE_0 = 'ssh://git@github.com/'
$env:GIT_CONFIG_KEY_1 = 'url.https://github.com/.insteadOf'
$env:GIT_CONFIG_VALUE_1 = 'git@github.com:'
& npm.cmd ci --allow-git=all --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { throw 'npm dependency installation failed.' }
& npm.cmd start
exit $LASTEXITCODE
