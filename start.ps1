$env:HOST = '0.0.0.0'
$env:PORT = '4173'
Set-Location $PSScriptRoot
& node server.js
