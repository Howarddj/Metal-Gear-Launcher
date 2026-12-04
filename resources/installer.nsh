; Custom NSIS hooks for the electron-builder installer (see electron-builder.yml nsis.include).

; Wine ships a stub powershell.exe that ignores its arguments and always exits 0. electron-builder's
; default app-running check takes that as "PowerShell works" and then as "Metal Gear Launcher is
; running", so under Wine the installer (and uninstaller/updater) loops on
; "Metal Gear Launcher cannot be closed" and never installs.
;
; This keeps electron-builder's own check but, when running under Wine, forces its tasklist
; fallback, which Wine implements properly. Wine is detected by ntdll exporting wine_get_version,
; which real Windows never does, so behaviour on Windows is unchanged.
; Defining customCheckAppRunning makes electron-builder skip these declarations, but its
; _CHECK_APP_RUNNING (reused below) still needs them.
!include "getProcessInfo.nsh"
Var pid

!macro customCheckAppRunning
  !insertmacro IS_POWERSHELL_AVAILABLE

  Push $0
  System::Call 'kernel32::GetModuleHandle(t "ntdll.dll") p .r0'
  ${If} $0 != 0
    System::Call 'kernel32::GetProcAddress(p r0, m "wine_get_version") p .r0'
    ${If} $0 != 0
      StrCpy $IsPowerShellAvailable 1
    ${EndIf}
  ${EndIf}
  Pop $0

  !insertmacro _CHECK_APP_RUNNING
!macroend
