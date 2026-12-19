@echo off
chcp 65001 >nul
title MR2 미래창조홀 예약 서버
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [오류] Node.js가 설치되어 있지 않습니다. https://nodejs.org 에서 LTS 버전을 설치하세요.
  pause
  exit /b 1
)

if not exist node_modules (
  echo 처음 실행이라 필요한 부품을 설치합니다. 1분 정도 걸립니다...
  call npm install
  if errorlevel 1 (
    echo [오류] 설치에 실패했습니다. 이 창을 캡처해서 보내 주세요.
    pause
    exit /b 1
  )
)

rem 3초 뒤 브라우저로 사이트를 연다
start "" cmd /c "timeout /t 3 /nobreak >nul & start http://localhost:3000"

node --disable-warning=ExperimentalWarning server.js

echo.
echo 서버가 종료되었습니다. 위 메시지를 확인하세요.
pause
