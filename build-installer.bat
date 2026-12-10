@echo off
rem build-installer.bat: builds the unsigned Squirrel.Windows installer for the lab machine
rem companion manager. /s, --silent or SILENT=1 runs with no prompt. A local run ends by publishing
rem a normal GitHub release through gh (scripts\publish-local-release.mjs); in GitHub Actions the
rem release workflow publishes instead.
setlocal
cd /d "%~dp0"
set "PSModulePath="
set "BUILD_SILENT=0"
if "%SILENT%"=="1" set "BUILD_SILENT=1"
:parse_options
if "%~1"=="" goto consent
if /i "%~1"=="/s" set "BUILD_SILENT=1"
if /i "%~1"=="--silent" set "BUILD_SILENT=1"
shift /1
goto parse_options
:consent
if "%BUILD_SILENT%"=="1" (
  echo Unattended installer build. No elevation prompt will be shown.
  goto build
)
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\build-consent.ps1" -EntryPoint build-installer -CheckOnly
set "CONSENT_CHECK=%ERRORLEVEL%"
if "%CONSENT_CHECK%"=="0" goto build
if not "%CONSENT_CHECK%"=="1" exit /b %CONSENT_CHECK%
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\build-consent.ps1" -EntryPoint build-installer
exit /b %ERRORLEVEL%
:build
set "LOCAL_PUBLISH=1"
if /i "%GITHUB_ACTIONS%"=="true" set "LOCAL_PUBLISH=0"
for /f "usebackq delims=" %%t in (`"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -Command "(Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')"`) do set "BUILD_STARTED=%%t"
if "%LOCAL_PUBLISH%"=="1" (
  where gh >nul 2>nul || ( echo problem: a local installer build ends by publishing a GitHub release, and the GitHub CLI ^(gh^) is not installed. Install it from https://cli.github.com. Nothing was built. & exit /b 4 )
  gh auth status >nul 2>nul || ( echo problem: a local installer build ends by publishing a GitHub release, and the GitHub CLI is not signed in. Run gh auth login. Nothing was built. & exit /b 4 )
)
call "%~dp0download-dependencies.bat" /s || exit /b
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\build.ps1" -SkipCompanion
if %ERRORLEVEL% neq 0 exit /b %ERRORLEVEL%
if not exist "%~dp0companion\package.json" (
  echo problem: companion\package.json is missing, so there is no installer to build yet.
  exit /b 3
)
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\build-companion.ps1" -Mode installer
if %ERRORLEVEL% neq 0 exit /b %ERRORLEVEL%
if "%LOCAL_PUBLISH%"=="0" exit /b 0
node "%~dp0scripts\publish-local-release.mjs" --started "%BUILD_STARTED%"
exit /b %ERRORLEVEL%
