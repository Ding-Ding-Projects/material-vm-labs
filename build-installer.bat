@echo off
rem Build the unsigned Squirrel.Windows installer. /s, --silent or SILENT=1 suppresses prompts.
setlocal
cd /d "%~dp0" || exit /b 1
set "PSModulePath="
set "MVL_BUILD_ENTRYPOINT=%~f0"
set "MVL_BUILD_SILENT=0"
if "%SILENT%"=="1" set "MVL_BUILD_SILENT=1"
for %%A in (%*) do if /i "%%~A"=="--silent" set "MVL_BUILD_SILENT=1"
for %%A in (%*) do if /i "%%~A"=="/s" set "MVL_BUILD_SILENT=1"
set "MVL_BUILD_RUN=0"
set "MVL_POWERSHELL=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
"%MVL_POWERSHELL%" -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\build-elevation.ps1"
set "RESULT=%ERRORLEVEL%"
if not "%RESULT%"=="-221" exit /b %RESULT%
call "%~dp0download-dependencies.bat" /s
if not "%ERRORLEVEL%"=="0" exit /b %ERRORLEVEL%
"%MVL_POWERSHELL%" -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\build.ps1" -SkipCompanion
if not "%ERRORLEVEL%"=="0" exit /b %ERRORLEVEL%
"%MVL_POWERSHELL%" -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\build-companion.ps1" -Mode installer
exit /b %ERRORLEVEL%
