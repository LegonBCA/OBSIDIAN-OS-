; The profile and WebView cache are independent of the installation directory.
; Work only with the two application-specific directories, never their parents.
Var ObProfile
Var ObCache
Var ObSuffix
Var ObResult
Var ObMoved
Var ObLength
Var ObPrefix

!macro ObsidianArchive
  StrCpy $ObResult "failed"
  StrCpy $ObMoved 0
  StrCpy $ObSuffix 0

  ; A custom installation destination must not get moved with the old data.
  StrLen $ObLength "$ObProfile"
  StrCpy $ObPrefix "$INSTDIR" $ObLength
  StrCmp $ObPrefix $ObProfile ob_archive_done
  StrLen $ObLength "$ObCache"
  StrCpy $ObPrefix "$INSTDIR" $ObLength
  StrCmp $ObPrefix $ObCache ob_archive_done

  ob_next_suffix:
    IntOp $ObSuffix $ObSuffix + 1
    IntCmp $ObSuffix 10000 ob_archive_done 0 ob_archive_done
    IfFileExists "$ObProfile.respaldo-$ObSuffix" ob_next_suffix
    IfFileExists "$ObCache.respaldo-$ObSuffix" ob_next_suffix

  IfFileExists "$ObProfile\*.*" 0 ob_archive_cache
  ClearErrors
  Rename "$ObProfile" "$ObProfile.respaldo-$ObSuffix"
  IfErrors ob_archive_done
  StrCpy $ObMoved 1

  ob_archive_cache:
    StrCmp $ObProfile $ObCache ob_archive_ok
    IfFileExists "$ObCache\*.*" 0 ob_archive_ok
    ClearErrors
    Rename "$ObCache" "$ObCache.respaldo-$ObSuffix"
    IfErrors ob_archive_rollback ob_archive_ok

  ob_archive_rollback:
    StrCmp $ObMoved 1 0 ob_archive_done
    ClearErrors
    Rename "$ObProfile.respaldo-$ObSuffix" "$ObProfile"
    IfErrors 0 ob_archive_done
    StrCpy $ObResult "partial"
    Goto ob_archive_done

  ob_archive_ok:
    StrCpy $ObResult "ok"
  ob_archive_done:
    ClearErrors
!macroend

!macro NSIS_HOOK_POSTINSTALL
  IfSilent ob_keep_data
  StrCmp $PassiveMode "1" ob_keep_data
  StrCmp $UpdateMode "1" ob_keep_data
  StrCmp "$APPDATA" "" ob_keep_data
  StrCmp "$LOCALAPPDATA" "" ob_keep_data
  StrCpy $ObProfile "$APPDATA\${BUNDLEID}"
  StrCpy $ObCache "$LOCALAPPDATA\${BUNDLEID}"
  IfFileExists "$ObProfile\*.*" ob_ask
  IfFileExists "$ObCache\*.*" 0 ob_keep_data

  ob_ask:
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "¿Quieres empezar desde cero?$\r$\n$\r$\nSí — Guardar los perfiles, ajustes, historial y caché anteriores en carpetas de respaldo y abrir OBSIDIAN OS como nuevo.$\r$\n$\r$\nNo — Seguir usando los datos anteriores.$\r$\n$\r$\nTus juegos y partidas guardadas se conservan en ambos casos." /SD IDNO IDYES ob_archive
    Goto ob_keep_data

  ob_archive:
    !insertmacro ObsidianArchive
    StrCmp $ObResult "ok" ob_fresh
    StrCmp $ObResult "partial" ob_partial
    MessageBox MB_OK|MB_ICONEXCLAMATION "Windows no pudo apartar los datos anteriores. Se conservaron en su ubicación original. Cierra OBSIDIAN OS y vuelve a ejecutar el instalador." /SD IDOK
    Goto ob_keep_data
  ob_partial:
    MessageBox MB_OK|MB_ICONEXCLAMATION "No se pudo completar el cambio. El perfil se conserva en $ObProfile.respaldo-$ObSuffix. Cierra OBSIDIAN OS antes de recuperar la carpeta." /SD IDOK
    Goto ob_keep_data
  ob_fresh:
    MessageBox MB_OK|MB_ICONINFORMATION "OBSIDIAN OS empezará desde cero. Los datos anteriores se conservan en las carpetas de origen con el sufijo .respaldo-$ObSuffix.$\r$\n$\r$\nPerfil en $APPDATA$\r$\nCaché en $LOCALAPPDATA" /SD IDOK
  ob_keep_data:
!macroend
