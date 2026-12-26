Unicode true
!include "MUI2.nsh"
!include "x64.nsh"
!include "WinVer.nsh"
!define CLAVE "Software\Microsoft\Windows\CurrentVersion\Uninstall\Comanda"
!define TAREA "Comanda Servidor"
!define REGLA "Comanda Servidor"

Name "Comanda"
OutFile "${SALIDA}"
RequestExecutionLevel admin
; Carpeta fija: solo un administrador puede cambiar los programas que corren solos.
InstallDir "$PROGRAMFILES64\Comanda"
SetCompressor /SOLID lzma
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=0 "ProductName" "Comanda"
VIAddVersionKey /LANG=0 "FileDescription" "Instalador de Comanda"
VIAddVersionKey /LANG=0 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=0 "LegalCopyright" "Comanda"
!define MUI_ICON "comanda.ico"
!define MUI_UNICON "comanda.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Instalar Comanda en este PC"
!define MUI_WELCOMEPAGE_TEXT "Este PC guardará las ventas y atenderá a los celulares y tablets del local, sin internet.$\r$\n$\r$\nSi ya tienes Comanda, se actualiza y tus datos se conservan.$\r$\n$\r$\nToca Siguiente para continuar."
!define MUI_COMPONENTSPAGE_NODESC
!define MUI_FINISHPAGE_TITLE "Comanda quedó instalada"
!define MUI_FINISHPAGE_TEXT "El servidor ya está funcionando y se iniciará solo con el PC."
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Abrir Comanda"
!define MUI_FINISHPAGE_RUN_FUNCTION Abrir
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Spanish"

; El instalador corre como administrador; la ventana se abre como la persona que usa el PC.
Function Abrir
  Exec '"$WINDIR\explorer.exe" "$INSTDIR\Comanda.exe"'
FunctionEnd

!macro Detener
  nsExec::ExecToLog 'schtasks /Change /TN "${TAREA}" /DISABLE'
  Pop $0
  nsExec::ExecToLog 'schtasks /End /TN "${TAREA}"'
  Pop $0
  Sleep 1500
!macroend

!macro Preparar un
Function ${un}.onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "Comanda necesita Windows de 64 bits." /SD IDOK
    Abort
  ${EndIf}
  ${DisableX64FSRedirection}
  SetRegView 64
  SetShellVarContext all
FunctionEnd
!macroend
!insertmacro Preparar ""
!insertmacro Preparar "un"

Section "Comanda (necesario)"
  SectionIn RO
  ${IfNot} ${AtLeastWin10}
    MessageBox MB_ICONSTOP "Comanda necesita Windows 10 u 11." /SD IDOK
    Abort
  ${EndIf}
  ; Antes de actualizar, una copia de los datos con la versión que ya funcionaba.
  ${If} ${FileExists} "$INSTDIR\servidor.mjs"
  ${AndIf} ${FileExists} "$APPDATA\Comanda\comanda.db"
    DetailPrint "Respaldando los datos actuales…"
    nsExec::ExecToLog '"$INSTDIR\node.exe" --disable-warning=ExperimentalWarning "$INSTDIR\servidor.mjs" --respaldar'
    Pop $0
    ${If} $0 != 0
      MessageBox MB_YESNO|MB_ICONEXCLAMATION "No se pudo respaldar antes de actualizar. ¿Continuar de todos modos?" /SD IDYES IDYES +2
      Abort
    ${EndIf}
  ${EndIf}
  !insertmacro Detener
  SetOverwrite on
  SetOutPath "$INSTDIR"
  RMDir /r "$INSTDIR\app"
  RMDir /r "$INSTDIR\lector"
  File "${ARCHIVOS}\node.exe"
  File "${ARCHIVOS}\LICENCIA-node.txt"
  File "${ARCHIVOS}\servidor.mjs"
  File "${ARCHIVOS}\Comanda.exe"
  File "${ARCHIVOS}\comanda-android.apk"
  File "${ARCHIVOS}\tarea.xml"
  File /r "${ARCHIVOS}\app"
  File /r "${ARCHIVOS}\lector"
  WriteUninstaller "$INSTDIR\Desinstalar.exe"

  ; Los datos solo los abren Windows, un administrador y el servidor (cuenta sin privilegios LOCAL SERVICE).
  CreateDirectory "$APPDATA\Comanda"
  nsExec::ExecToLog 'icacls "$APPDATA\Comanda" /inheritance:r /grant:r *S-1-5-18:(OI)(CI)F *S-1-5-32-544:(OI)(CI)F *S-1-5-19:(OI)(CI)M'
  Pop $0
  ${If} $0 != 0
    MessageBox MB_ICONSTOP "No se pudo proteger la carpeta de datos. La instalación se detuvo." /SD IDOK
    Abort
  ${EndIf}

  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="${REGLA}"'
  Pop $0
  nsExec::ExecToLog 'netsh advfirewall firewall add rule name="${REGLA}" dir=in action=allow protocol=TCP localport=7080,7443 remoteip=localsubnet program="$INSTDIR\node.exe" profile=any'
  Pop $0
  ${If} $0 != 0
    DetailPrint "No se pudo abrir el cortafuegos: los celulares no podrán conectarse."
  ${EndIf}

  nsExec::ExecToLog 'schtasks /Create /F /TN "${TAREA}" /XML "$INSTDIR\tarea.xml"'
  Pop $0
  ${If} $0 != 0
    MessageBox MB_ICONSTOP "No se pudo programar el inicio automático. La instalación se detuvo." /SD IDOK
    Abort
  ${EndIf}
  nsExec::ExecToLog 'schtasks /Run /TN "${TAREA}"'
  Pop $0

  CreateDirectory "$SMPROGRAMS\Comanda"
  CreateShortcut "$SMPROGRAMS\Comanda\Comanda.lnk" "$INSTDIR\Comanda.exe"
  CreateShortcut "$DESKTOP\Comanda.lnk" "$INSTDIR\Comanda.exe"
  ; Por si se borran los datos del navegador y ningún equipo puede entrar.
  CreateShortcut "$SMPROGRAMS\Comanda\Código de emergencia.lnk" "powershell.exe" "-NoProfile -Command Start-Process -Verb RunAs cmd.exe -ArgumentList '/k chcp 65001 >nul & cd /d $\"$INSTDIR$\" & node.exe --disable-warning=ExperimentalWarning servidor.mjs --codigo'" "$INSTDIR\Comanda.exe"
  WriteRegStr HKLM "${CLAVE}" "DisplayName" "Comanda"
  WriteRegStr HKLM "${CLAVE}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKLM "${CLAVE}" "DisplayIcon" "$INSTDIR\Comanda.exe"
  WriteRegStr HKLM "${CLAVE}" "UninstallString" '"$INSTDIR\Desinstalar.exe"'
  WriteRegDWORD HKLM "${CLAVE}" "NoModify" 1
  WriteRegDWORD HKLM "${CLAVE}" "NoRepair" 1
SectionEnd

Section "Abrir Comanda al iniciar Windows"
  CreateShortcut "$SMSTARTUP\Comanda.lnk" "$INSTDIR\Comanda.exe"
SectionEnd

Section "Evitar que el PC se suspenda solo"
  nsExec::ExecToLog 'powercfg /change standby-timeout-ac 0'
  Pop $0
  nsExec::ExecToLog 'powercfg /change hibernate-timeout-ac 0'
  Pop $0
SectionEnd

Section "Uninstall"
  !insertmacro Detener
  nsExec::ExecToLog 'schtasks /Delete /F /TN "${TAREA}"'
  Pop $0
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="${REGLA}"'
  Pop $0
  Delete "$DESKTOP\Comanda.lnk"
  Delete "$SMSTARTUP\Comanda.lnk"
  RMDir /r "$SMPROGRAMS\Comanda"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKLM "${CLAVE}"
  MessageBox MB_ICONINFORMATION "Tus datos y respaldos siguen en $APPDATA\Comanda." /SD IDOK
SectionEnd
