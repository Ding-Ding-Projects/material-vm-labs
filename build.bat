@echo off
rem build.bat: one-click lab machine build. /s, --silent or SILENT=1 runs with no prompt.
setlocal
cd /d "%~dp0"
set "PSModulePath="
set "BUILD_SILENT=0"
if "%SILENT%"=="1" set "BUILD_SILENT=1"
set "RUN_AFTER=0"
if "%RUN_AFTER_BUILD%"=="1" set "RUN_AFTER=1"
:parse_options
if "%~1"=="" goto consent
if /i "%~1"=="/s" set "BUILD_SILENT=1"
if /i "%~1"=="--silent" set "BUILD_SILENT=1"
if /i "%~1"=="--run" set "RUN_AFTER=1"
if /i "%~1"=="/run" set "RUN_AFTER=1"
shift /1
goto parse_options
:consent
if "%BUILD_SILENT%"=="1" (
  echo Unattended build. No elevation prompt will be shown.
  goto build
)
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\build-consent.ps1" -EntryPoint build -CheckOnly
set "CONSENT_CHECK=%ERRORLEVEL%"
if "%CONSENT_CHECK%"=="0" goto build
if not "%CONSENT_CHECK%"=="1" exit /b %CONSENT_CHECK%
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\build-consent.ps1" -EntryPoint build -RunAfter %RUN_AFTER%
exit /b %ERRORLEVEL%
:build
call "%~dp0download-dependencies.bat" /s || exit /b
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\build.ps1"
set "RESULT=%ERRORLEVEL%"
if not "%RESULT%"=="0" (echo problem: build exited %RESULT%& exit /b %RESULT%)
if not "%RUN_AFTER%"=="1" goto after_run
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\run-after-build.ps1"
exit /b %ERRORLEVEL%
:after_run
if "%BUILD_SILENT%"=="1" exit /b 0
choice /m "Open the lab machine manager now"
set "LAUNCH_CHOICE=%ERRORLEVEL%"
if "%LAUNCH_CHOICE%"=="2" exit /b 0
if "%LAUNCH_CHOICE%"=="0" exit /b 1223
if not "%LAUNCH_CHOICE%"=="1" exit /b %LAUNCH_CHOICE%
call "%~dp0mvl.bat" tui
exit /b %ERRORLEVEL%
