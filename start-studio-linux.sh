#!/usr/bin/env bash
# 학회 디자인 스튜디오 — 선택형 Linux 실행기 (한글·공백·괄호 경로 지원)
set -u

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR" || {
  echo "[오류] 스튜디오 폴더로 이동하지 못했습니다: $SCRIPT_DIR"
  exit 1
}

if ! command -v python3 >/dev/null 2>&1 || ! python3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 9) else 1)" >/dev/null 2>&1; then
  echo "===================================================================="
  echo "  [Python 3.9 이상 필요] 실행 가능한 python3 를 찾지 못했습니다."
  echo "  배포판 패키지 관리자(예: apt install python3) 또는 기관 전산 담당자에게"
  echo "  공식 Python 3.11 이상 설치를 요청하거나 웹 편집기를 이용해 주세요."
  echo "===================================================================="
  if [ -t 0 ]; then read -r -p "확인 후 Enter 키를 누르세요..."; fi
  exit 1
fi

python3 "$SCRIPT_DIR/scripts/start_studio.py" "$@"
RC=$?
if [ $RC -ne 0 ] && [ -t 0 ]; then
  echo ""
  read -r -p "[실행 중단: 코드 $RC] 위 안내 확인 후 Enter 키를 누르세요..."
fi
exit $RC
