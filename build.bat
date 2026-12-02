@echo off
rem Build the core and portable companions. /s, --silent or SILENT=1 suppresses prompts.
setlocal
cd /d "%~dp0" || exit /b 1
set "PSModulePath="
set "MVL_BUILD_ENTRYPOINT=%~f0"
set "MVL_BUILD_SILENT=0"
if "%SILENT%"=="1" set "MVL_BUILD_SILENT=1"
set "MVL_BUILD_RUN=0"
if "%RUN_AFTER_BUILD%"=="1" set "MVL_BUILD_RUN=1"
for %%A in (%*) do if /i "%%~A"=="--silent" set "MVL_BUILD_SILENT=1"
for %%A in (%*) do if /i "%%~A"=="/s" set "MVL_BUILD_SILENT=1"
for %%A in (%*) do if /i "%%~A"=="--run" set "MVL_BUILD_RUN=1"
for %%A in (%*) do if /i "%%~A"=="/run" set "MVL_BUILD_RUN=1"
set "MVL_POWERSHELL=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
"%MVL_POWERSHELL%" -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\build-elevation.ps1"
set "RESULT=%ERRORLEVEL%"
if not "%RESULT%"=="-221" exit /b %RESULT%
call "%~dp0download-dependencies.bat" /s
if not "%ERRORLEVEL%"=="0" exit /b %ERRORLEVEL%
"%MVL_POWERSHELL%" -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\build.ps1"
if not "%ERRORLEVEL%"=="0" exit /b %ERRORLEVEL%
if "%MVL_BUILD_RUN%"=="1" goto launch
if "%MVL_BUILD_SILENT%"=="1" exit /b 0
choice /m "Open the built lab machine manager now"
if "%ERRORLEVEL%"=="2" exit /b 0
if "%ERRORLEVEL%"=="0" exit /b 1223
if not "%ERRORLEVEL%"=="1" exit /b %ERRORLEVEL%
:launch
"%MVL_POWERSHELL%" -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\run-after-build.ps1"
exit /b %ERRORLEVEL%
