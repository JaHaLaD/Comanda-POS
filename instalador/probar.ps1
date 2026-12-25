# Recorrido completo en un Windows limpio. No usar en un PC con datos reales: al final borra todo.
param([Parameter(Mandatory)][string]$Instalador)
$ErrorActionPreference = 'Stop'
$Programa = "$env:ProgramFiles\Comanda"; $Datos = "$env:ProgramData\Comanda"; $Memoria = "$env:TEMP\comanda-prueba.json"
if (Test-Path $Datos) { throw 'Este PC ya tiene datos de Comanda: no se prueba aquí.' }
function Ok($v, $que) { if (-not $v) { throw "FALLA · $que" }; Write-Host "ok · $que" }
function Node { & "$Programa\node.exe" @args; if ($LASTEXITCODE) { throw "FALLA · $args" } }
function Diagnostico {
  $ErrorActionPreference = 'Continue'
  Write-Host '--- registro'; Get-Content "$Datos\servidor.log" -Tail 30 | Write-Host
  Write-Host '--- archivos'; Get-ChildItem $Datos, $Programa | Out-String | Write-Host
  icacls $Datos | Write-Host; icacls $Programa | Write-Host
  Write-Host '--- procesos'; Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Format-List ProcessId, CreationDate, CommandLine, UserModeTime | Out-String | Write-Host
  Get-NetTCPConnection -State Listen | Where-Object LocalPort -in 7080, 7443 | Out-String | Write-Host
  schtasks /Query /TN 'Comanda Servidor' /FO LIST /V | Select-String 'Status|Last' | Write-Host
  Write-Host '--- a mano, con la misma cuenta'
  $pista = "$env:PUBLIC\comanda-pista"; New-Item -ItemType Directory $pista -Force | Out-Null; icacls $pista /grant '*S-1-5-19:(OI)(CI)M' | Out-Null
  $orden = "/c cd /d `"$Programa`" & set > $pista\entorno.txt & node.exe servidor.mjs --puerto 7081 --puerto-cifrado 7444 > $pista\salida.txt 2>&1 < NUL"
  Register-ScheduledTask -TaskName 'Comanda pista' -Action (New-ScheduledTaskAction -Execute cmd.exe -Argument $orden) -Principal (New-ScheduledTaskPrincipal -UserId 'S-1-5-19' -LogonType ServiceAccount) | Out-Null
  Start-ScheduledTask 'Comanda pista'; Start-Sleep 15
  Get-Content "$pista\salida.txt" | Write-Host
  Get-Content "$pista\entorno.txt" | Select-String 'ProgramData|USERNAME|TEMP|USERPROFILE' | Write-Host
}
function Responde($segundos) {
  $t = [Diagnostics.Stopwatch]::StartNew()
  while ($t.Elapsed.TotalSeconds -lt $segundos) { try { Invoke-RestMethod http://localhost:7080/api/estado -TimeoutSec 2 | Out-Null; return [int]$t.Elapsed.TotalSeconds } catch { Start-Sleep -Milliseconds 500 } }
  Diagnostico
  throw "FALLA · el servidor no respondió en $segundos s"
}
function Correr($exe, $con) { $p = Start-Process $exe -ArgumentList $con -Wait -PassThru; Ok ($p.ExitCode -eq 0) "$(Split-Path $exe -Leaf) $con termina bien" }

New-Item -ItemType Directory D:\ComandaRespaldos -Force | Out-Null
$Instalador = (Resolve-Path $Instalador).Path
Correr $Instalador '/S'
Ok $true "servidor funcionando a los $(Responde 30) s"
$ms = (Measure-Command { foreach ($i in 1..3) { Invoke-RestMethod http://localhost:7080/api/estado | Out-Null } }).TotalMilliseconds
Ok ($ms -lt 1500) "responde rápido en localhost ($([int]$ms) ms en 3 veces)"
$p = Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object ExecutablePath -eq "$Programa\node.exe"
$sid = (Invoke-CimMethod $p -MethodName GetOwnerSid).Sid
Ok ($sid -eq 'S-1-5-19') "corre sin privilegios ($sid)"
$acl = (Get-Acl $Datos).Access | ForEach-Object { $_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value } | Sort-Object -Unique
Ok (-not (Compare-Object $acl @('S-1-5-18', 'S-1-5-19', 'S-1-5-32-544'))) 'los datos no los abre un usuario común'
$regla = Get-NetFirewallRule -DisplayName 'Comanda Servidor'
Ok (($regla | Get-NetFirewallAddressFilter).RemoteAddress -eq 'LocalSubnet') 'el cortafuegos solo deja pasar a la red local'
Ok (Test-Path "$env:ProgramData\Microsoft\Windows\Start Menu\Programs\StartUp\Comanda.lnk") 'la ventana se abre con Windows'

Node instalador/probar.mjs crear $Memoria
Ok (Get-ChildItem D:\ComandaRespaldos\*.respaldo) 'el respaldo llegó al otro disco'

Stop-Process -Id $p.ProcessId -Force
Ok $true "tras cerrarlo a la fuerza volvió solo en $(Responde 80) s"
Node instalador/probar.mjs caída $Memoria

$codigo = & "$Programa\node.exe" --disable-warning=ExperimentalWarning "$Programa\servidor.mjs" --codigo | Out-String
Ok ($codigo -match '[A-Z0-9]{4}-[A-Z0-9]{4}') 'el código de emergencia funciona con el servidor andando'

Remove-Item "$Datos\respaldos\*"
Correr $Instalador '/S'
Responde 30 | Out-Null
Ok (Get-ChildItem "$Datos\respaldos\*.respaldo") 'al actualizar respalda antes'
Node instalador/probar.mjs actualización $Memoria

$papel = "$env:TEMP\comanda-papel.pdf"
try {
  Start-Service Spooler
  Add-PrinterPort -Name $papel
  Add-Printer -Name 'Impresora de prueba' -DriverName 'Microsoft Print To PDF' -PortName $papel
  (New-Object -ComObject WScript.Network).SetDefaultPrinter('Impresora de prueba')
  $hay = $true
} catch { $hay = $false; Write-Host "::warning::No se pudo crear la impresora de prueba: $_" }
if ($hay) {
  $edge = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe').'(default)'
  Node instalador/probar-impresion.mjs $edge "$env:TEMP\comanda-edge" $papel
}

Correr "$Programa\Desinstalar.exe" "/S _?=$Programa"
Ok (-not (Get-ScheduledTask 'Comanda Servidor' -ErrorAction SilentlyContinue)) 'al desinstalar no queda corriendo'
Ok (-not (Get-NetFirewallRule -DisplayName 'Comanda Servidor' -ErrorAction SilentlyContinue)) 'ni deja abierto el cortafuegos'
Ok (-not (Test-Path "$Programa\node.exe")) 'ni deja programas'
Ok (Test-Path "$Datos\comanda.db") 'y conserva los datos'
