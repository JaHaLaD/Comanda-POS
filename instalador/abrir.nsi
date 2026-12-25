; Comanda.exe: abre la app en su propia ventana. «--kiosk-printing» imprime directo en la impresora predeterminada.
Unicode true
Name "Comanda"
OutFile "${SALIDA}"
Icon "comanda.ico"
RequestExecutionLevel user
SilentInstall silent
Section
  ReadRegStr $0 HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe" ""
  StrCmp $0 "" 0 abrir
  ReadRegStr $0 HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe" ""
  StrCmp $0 "" 0 abrir
  ExecShell "open" "http://localhost:7080/"
  Quit
abrir:
  Exec '"$0" --app=http://localhost:7080/ --user-data-dir="$LOCALAPPDATA\ComandaVentana" --kiosk-printing --no-first-run --no-default-browser-check'
SectionEnd
