@echo off
setlocal
cd /d "%~dp0"
echo Sherex Pearl - publish the prepared signed update on GitHub
echo Public release includes the full app, source and shared VPN password.
gh auth status --hostname github.com >nul 2>&1
if errorlevel 1 (
  gh auth login --hostname github.com --web --git-protocol https
  if errorlevel 1 goto failed
)
node utils\publish.cjs
if errorlevel 1 goto failed
echo Release published.
pause
exit /b 0
:failed
echo Publishing failed. Check your connection and the active GitHub account.
pause
exit /b 1

