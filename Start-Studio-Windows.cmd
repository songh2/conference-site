@echo off
setlocal EnableExtensions
chcp 65001 >nul 2>&1
set "PYTHONUTF8=1"
set "PYTHONIOENCODING=utf-8"
title 학회 디자인 스튜디오 (내 PC 독립 실행 - Windows)

set "STUDIO_DIR=%~dp0"
echo "%STUDIO_DIR%" | findstr /I /C:".zip\" /C:"\Temp\Temp" /C:"\wz" >nul
if %ERRORLEVEL% EQU 0 (
  echo ====================================================================
  echo   [압축 풀기 필요] ZIP 압축 파일 안에서 바로 실행하셨습니다.
  echo ====================================================================
  echo   1. 다운로드한 ZIP 파일을 마우스 오른쪽 버튼으로 클릭하세요.
  echo   2. [전체 압축 풀기]를 눌러 바탕화면이나 문서 폴더에 먼저 풀어 주세요.
  echo   3. 압축이 풀린 일반 폴더 안의 Start-Studio-Windows.cmd 를 더블클릭하세요.
  echo.
  pause
  exit /b 1
)

cd /d "%STUDIO_DIR%"
if %ERRORLEVEL% NEQ 0 (
  echo [경로 이동 실패] 현재 폴더 경로를 열 수 없습니다: "%STUDIO_DIR%"
  pause
  exit /b 1
)

set "PY_CMD="
py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3,9) else 1)" >nul 2>&1
if %ERRORLEVEL% EQU 0 (
  set "PY_CMD=py -3"
  goto :RUN_STUDIO
)

python -c "import sys; raise SystemExit(0 if sys.version_info >= (3,9) else 1)" >nul 2>&1
if %ERRORLEVEL% EQU 0 (
  set "PY_CMD=python"
  goto :RUN_STUDIO
)

echo ====================================================================
echo   [Python 3.9 이상 필요] 이 PC에서 실행 가능한 Python을 찾지 못했습니다.
echo ====================================================================
echo   1. 직접 설치 가능한 경우:
echo      공식 배포처(python.org/downloads)에서 Windows 64-bit 설치 파일을 받아
echo      사용자 계정으로 설치해 주세요(관리자 권한 해제 불필요, py 런처 포함).
echo.
echo   2. 기관 정책으로 프로그램 설치가 제한된 경우 (전산 담당자 요청 문구):
echo      "학술행사 홈페이지 제작 도구(내부 127.0.0.1 정적 생성기) 실행을 위해
echo       업무용 PC에 공식 Python 3.11 이상 사용자 설치 지원을 요청드립니다."
echo.
echo   3. 지금 당장 설치 없이 홈페이지부터 만들려면:
echo      브라우저에서 공개 웹 편집기를 열어 API 키 없이 사진·활자·ZIP 제작을
echo      바로 진행할 수 있습니다. (README.md 또는 docs\manual-web.md 참고)
echo ====================================================================
echo.
pause
exit /b 1

:RUN_STUDIO
%PY_CMD% "%STUDIO_DIR%scripts\start_studio.py" %*
set "EXIT_CODE=%ERRORLEVEL%"
if %EXIT_CODE% NEQ 0 (
  echo.
  echo [실행 중단] 위 안내 메시지를 확인해 주세요. (종료 코드: %EXIT_CODE%)
  pause
)
exit /b %EXIT_CODE%
