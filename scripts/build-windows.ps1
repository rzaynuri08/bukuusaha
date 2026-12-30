# Gunakan PowerShell di Windows x64, dengan Node.js 24 dan npm.
[CmdletBinding()]
param([switch]$Terpasang)
$ErrorActionPreference = 'Stop'
function Invoke-BukuUsahaNpm {
    param([Parameter(Mandatory = $true)][string[]]$NpmArguments)
    & npm.cmd @NpmArguments
    if ($LASTEXITCODE -ne 0) {
        throw "npm $($NpmArguments -join ' ') gagal (kode $LASTEXITCODE)."
    }
}
Push-Location (Join-Path $PSScriptRoot '..')
try {
    if ((& node.exe -p "process.platform + '-' + process.arch") -ne 'win32-x64') {
        throw 'Gunakan Windows dan Node.js x64.'
    }
    if ([int](& node.exe -p "process.versions.node.split('.')[0]") -lt 24) {
        throw 'Gunakan Node.js 24 atau lebih baru pada komputer pengembang.'
    }
    if (-not $Terpasang) {
        Invoke-BukuUsahaNpm -NpmArguments @('ci', '--no-fund', '--no-audit')
        Invoke-BukuUsahaNpm -NpmArguments @('run', 'fetch:electron')
    }
    Invoke-BukuUsahaNpm -NpmArguments @('test')
    Invoke-BukuUsahaNpm -NpmArguments @('run', 'test:e2e')
    Invoke-BukuUsahaNpm -NpmArguments @('run', 'dist:win')
    Get-ChildItem -Path 'release' -Filter 'BukuUsaha-*-Setup-x64.exe*' |
        Select-Object Name, Length, LastWriteTime
} finally {
    Pop-Location
}
