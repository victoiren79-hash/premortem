@echo off
setlocal EnableExtensions
cd /d "%~dp0"
set "FORGE_DISABLE_ANALYTICS=1"
set "NODE_EXE=%~dp0.tools\node24\node_modules\node\bin\node.exe"
if not exist "%NODE_EXE%" (
  echo.
  echo [Premortem] Node 24 was not found at .tools\node24.
  echo Please tell the assistant: "Node 24 missing".
  echo.
  if "%~1"=="" pause
  exit /b 1
)

set "CLI_JS="
for /f "delims=" %%i in ('npm root -g 2^>nul') do set "GLOBAL_ROOT=%%i"
if exist "%GLOBAL_ROOT%\@forge\cli\out\bin\cli.js" set "CLI_JS=%GLOBAL_ROOT%\@forge\cli\out\bin\cli.js"
if not defined CLI_JS (
  echo [Premortem] Forge CLI not found - installing it now, please wait...
  call npm install -g @forge/cli@16.2.0
  for /f "delims=" %%i in ('npm root -g 2^>nul') do set "GLOBAL_ROOT=%%i"
  if exist "%GLOBAL_ROOT%\@forge\cli\out\bin\cli.js" set "CLI_JS=%GLOBAL_ROOT%\@forge\cli\out\bin\cli.js"
)
if not defined CLI_JS (
  echo.
  echo [Premortem] Could not find the Forge CLI. Please tell the assistant.
  echo.
  if "%~1"=="" pause
  exit /b 1
)

if not "%~1"=="" (
  cd /d "%~dp0app"
  "%NODE_EXE%" "%CLI_JS%" %*
  exit /b %ERRORLEVEL%
)

echo ============================================================
echo  Premortem - Forge login (simple version)
echo ============================================================
echo.
echo  Step 1 of 3: Your Atlassian account email.
echo  Type your email below and press Enter.
echo.
set "FORGE_EMAIL="
set /p "FORGE_EMAIL=Email: "
if not defined FORGE_EMAIL (
  echo No email entered. Please run this file again.
  pause
  exit /b 1
)

echo.
echo  Step 2 of 3: Copy your API token from Notepad.
echo  Open Notepad, select the whole token, press Ctrl+C to copy it.
echo  Then come back to this window and press Enter.
echo.
pause >nul
set "TOKEN_TMP=%TEMP%\premorten-forge-token-%RANDOM%.txt"
powershell -NoProfile -Command "$t = Get-Clipboard -Raw; if ($t) { [IO.File]::WriteAllText($env:TOKEN_TMP, $t.Trim()) }" 2>nul
if not exist "%TOKEN_TMP%" (
  echo.
  echo Could not read anything from the clipboard.
  echo Copy the token in Notepad again, then run this file again.
  echo.
  pause
  exit /b 1
)
set "FORGE_API_TOKEN="
set /p "FORGE_API_TOKEN="<"%TOKEN_TMP%"
del "%TOKEN_TMP%" >nul 2>nul
if not defined FORGE_API_TOKEN (
  echo.
  echo The clipboard was empty. Copy the token in Notepad, then run this file again.
  echo.
  pause
  exit /b 1
)

echo.
echo  Step 3 of 3: Checking the login with Atlassian, please wait...
echo.
cd /d "%~dp0app"
"%NODE_EXE%" "%CLI_JS%" whoami
if errorlevel 1 (
  echo.
  echo ============================================================
  echo  Login did not work.
  echo  Most likely the token is not a Forge scoped token.
  echo.
  echo  Open this page:
  echo    https://id.atlassian.com/manage-profile/security/api-tokens
  echo  Click: Create API token with scopes
  echo  Name: premorten forge
  echo  Select app: Forge - keep the default scopes
  echo  Create -^> Copy and close.
  echo  Then copy the NEW token in Notepad and run FORGE-LOGIN.cmd again.
  echo ============================================================
  echo.
  pause
  exit /b 1
)

powershell -NoProfile -Command "$lines = @(('FORGE_EMAIL=' + $env:FORGE_EMAIL), ('FORGE_API_TOKEN=' + $env:FORGE_API_TOKEN)); $path = Join-Path $env:USERPROFILE '.premorten-forge-env'; Set-Content -Path $path -Value $lines -Encoding ASCII" 2>nul
if errorlevel 1 (
  echo.
  echo Login worked, but saving the login locally failed.
  echo Please tell the assistant: "Login works but save failed".
  echo.
  pause
  exit /b 1
)

echo.
echo ============================================================
echo  SUCCESS! You are logged in. It is saved for this computer.
echo  Close this window and tell the assistant: Logged in.
echo ============================================================
echo.
pause
exit /b 0
