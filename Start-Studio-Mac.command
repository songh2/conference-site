#!/bin/bash
# 학회 디자인 스튜디오 — macOS 더블클릭 실행기 (한글·공백·괄호 경로 지원)
set -u

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR" || {
  echo "[오류] 스튜디오 폴더로 이동하지 못했습니다: $SCRIPT_DIR"
  if [ -t 0 ]; then read -r -p "창을 닫으려면 Enter 키를 누르세요..."; fi
  exit 1
}

case "$SCRIPT_DIR" in
  *.zip/*|/private/var/folders/*/AppTranslocation/*)
    if [ ! -w "$SCRIPT_DIR" ]; then
      echo "===================================================================="
      echo "  [폴더 위치 확인 안내] 읽기 전용 임시 경로에서 실행되었습니다."
      echo "  다운로드한 ZIP의 압축을 완전히 푼 뒤 문서(Documents)나 바탕화면으로"
      echo "  폴더를 옮겨 Start-Studio-Mac.command 를 다시 열어 주세요."
      echo "===================================================================="
    fi
    ;;
esac

PY_BIN=""
for cand in python3 /opt/homebrew/bin/python3 /usr/local/bin/python3 /usr/bin/python3; do
  if command -v "$cand" >/dev/null 2>&1; then
    if "$cand" -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 9) else 1)" >/dev/null 2>&1; then
      PY_BIN="$cand"
      break
    fi
  fi
done

if [ -z "$PY_BIN" ]; then
  echo "===================================================================="
  echo "  [Python 3.9 이상 필요] 이 Mac에서 실행 가능한 Python 3를 찾지 못했습니다."
  echo "===================================================================="
  echo "  1. 공식 설치 안내: python.org/downloads/macos 에서 macOS Universal2"
  echo "     설치 패키지(.pkg)를 내려받아 설치하세요(보안 설정 임의 해제 불필요)."
  echo "  2. 기관 관리형 Mac인 경우 전산 담당자에게 다음 문구로 요청하세요:"
  echo "     '학술행사 홈페이지 제작 도구(127.0.0.1 로컬 스튜디오) 실행을 위해"
  echo "      공식 Python 3.11 이상 설치 지원을 요청드립니다.'"
  echo "  3. 설치 없이 바로 제작하려면 README.md 의 웹 편집기 안내를 참고해"
  echo "     키 없이 사진·활자 홈페이지와 게시용 ZIP을 먼저 만들 수 있습니다."
  echo "===================================================================="
  if [ -t 0 ]; then read -r -p "확인 후 Enter 키를 누르면 종료됩니다..."; fi
  exit 1
fi

"$PY_BIN" "$SCRIPT_DIR/scripts/start_studio.py" "$@"
RC=$?
if [ $RC -ne 0 ]; then
  echo ""
  echo "[실행 중단] 위 복구 안내를 확인해 주세요. (종료 코드: $RC)"
  if [ -t 0 ]; then read -r -p "확인 후 Enter 키를 누르면 창이 닫힙니다..."; fi
fi
exit $RC
