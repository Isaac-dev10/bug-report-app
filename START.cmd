@echo off
cd /d "%~dp0"
if not exist public\style.css (
  echo Building the CSS file...
  call npm run build:css
)
echo Starting Tender Bug Report App...
node server.js
pause
