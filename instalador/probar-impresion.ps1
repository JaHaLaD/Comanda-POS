# Con una impresora predeterminada que escribe en un archivo: ¿sale el papel sin que nadie confirme?
param([Parameter(Mandatory)][string]$Instalador)
$ErrorActionPreference = 'Stop'
if (Test-Path "$env:ProgramData\Comanda") { throw 'Este PC ya tiene datos de Comanda: no se prueba aquí.' }
$carpeta = 'C:\papel'; New-Item -ItemType Directory $carpeta -Force | Out-Null; icacls $carpeta /grant '*S-1-1-0:(OI)(CI)F' | Out-Null
$papel = "$carpeta\comanda.pdf"
Start-Service Spooler
Get-Printer | Format-Table Name, DriverName, PortName | Out-String | Write-Host
if (-not (Get-PrinterDriver -Name 'Microsoft Print To PDF' -ErrorAction SilentlyContinue)) { Add-PrinterDriver -Name 'Microsoft Print To PDF' }
Add-PrinterPort -Name $papel
Add-Printer -Name 'Impresora de prueba' -DriverName 'Microsoft Print To PDF' -PortName $papel
(New-Object -ComObject WScript.Network).SetDefaultPrinter('Impresora de prueba')
'control' | Out-Printer
foreach ($i in 1..20) { if ((Test-Path $papel) -and (Get-Item $papel).Length) { break }; Start-Sleep -Milliseconds 500 }
if (-not (Test-Path $papel)) { Get-PrintJob -PrinterName 'Impresora de prueba' | Out-String | Write-Host; throw 'FALLA · la impresora de prueba no funciona, ni siquiera sin Edge' }
Write-Host 'ok · la impresora de prueba funciona'
Start-Sleep 1; Remove-Item $papel

$p = Start-Process (Resolve-Path $Instalador).Path -ArgumentList '/S' -Wait -PassThru
if ($p.ExitCode) { throw 'FALLA · instalación' }
$edge = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe').'(default)'
Write-Host (Get-Item $edge).VersionInfo.ProductVersion
& "$env:ProgramFiles\Comanda\node.exe" instalador/probar-impresion.mjs $edge "$env:TEMP\comanda-edge" $papel
if ($LASTEXITCODE) {
  Get-PrintJob -PrinterName 'Impresora de prueba' | Format-List | Out-String | Write-Host
  Get-WinEvent -LogName 'Microsoft-Windows-PrintService/Admin' -MaxEvents 10 -ErrorAction SilentlyContinue | Format-List TimeCreated, Message | Out-String | Write-Host
  throw 'FALLA · impresión'
}
