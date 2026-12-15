; Version 1.0.0 was installed by a hand-made installer (no automatic updates). Remove it first, so that only
; this copy stays, with one set of shortcuts.
!macro customInit
  ReadRegStr $R0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\gr.nomothesia.desktop" "InstallLocation"
  StrCmp $R0 "" old_done
  IfFileExists "$R0\Uninstall.exe" 0 old_done
    ExecWait '"$R0\Uninstall.exe" /S _?=$R0'
    Delete "$R0\Uninstall.exe"
    RMDir "$R0"
  old_done:
!macroend
