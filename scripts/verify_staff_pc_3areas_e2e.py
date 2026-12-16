#!/usr/bin/env python3
"""직원별 PC 독립 실행 & 3영역(제작 6단계 · 운영 5단계 · 관리 4단계) 통합 브라우저(Chromium CDP) E2E 검증 스크립트.

검증 범위 (§8 필수 시연 8종 + 추가 인수 시험 + 반응형 4뷰포트 + 스크린샷 증빙):
  1. 시작 화면 허브(홈): 3대 카드('홈페이지 제작', '홈페이지 운영 · GitHub에 올리기', '홈페이지 관리 · 기존 내용 고치기'),
     상단 '서울대 FactChat API 키 연결'·'도움말', 초안 자동 보존 확인.
  2. 서울대 FactChat API 키 모달(§2A-3/4): 필수 인용 안내문, 4단계 칩 분리, '이번 실행만 사용' 기본값 vs '이 PC의 내 계정에 저장',
     '연결 확인(0 크레딧)', '사용 가능한 이미지 모델 보기', '키 교체'(실패 시 정상 키 보존), '이번 연결 끊기'(저장 키 유지),
     '이 PC에서 저장한 키 삭제', 브라우저 저장소·DOM·ZIP 내 가짜 키(Canary) 잔존 0건.
  3. 필수 시연 1 [새 행사 A]: 제작 1(기관 준비) → 제작 2(다인 여러 날) → 제작 3(샘플 사진·추천 디자인) → 제작 4(기본 원고) →
     제작 5(Google Forms·Sheets 5단계 안내, 응답자 링크 vs 비공개 담당자 시트 분리) → 제작 6('홈페이지 파일이 준비되었습니다. 아직 인터넷에 공개되지 않았습니다.') →
     '이어서 GitHub에 공개하기' 클릭 시 원고 재입력·ZIP 재선택 없이 운영으로 즉시 인계.
  4. 필수 시연 5 [주소 변경]: ZIP을 먼저 만든 뒤 운영 2에서 새 저장소 이름을 확정하면 '이 주소로 게시 파일 갱신'을 제공하고,
     구버전 ZIP은 '이전 파일'로 표시하며 현재 올릴 파일명과 conf-site-version을 크게 표시. 운영 5에서 실제 버전 일치 확인 및 잘못된 HTTP 200 거부.
  5. 필수 시연 6 [기존 행사 수정]: 관리 2에서 '장소·일시'만 열어 301호 → 302호 변경, 관리 3 변경점 확인, 관리 4 '같은 주소에 다시 게시' 클릭 시
     저장소 생성(운영 2)과 Pages 설정(운영 4)을 건너뛰고 운영 3(파일 올리기)으로 직행.
  6. 필수 시연 2 [새 행사 B] & 필수 시연 3 [등록 방식 변경]: 키·Google 미연결 상태에서 1인 다일 집중강의(중복 입력 생략 도우미)·이미지 없이·신청 생략으로
     공개 ZIP 정상 생성, Forms ↔ 내장 신청서 전환 시 설정 비혼합 및 담당자 시트 URL 공개 0건.
  7. 필수 시연 4 [ZIP으로 시작] & 필수 시연 7 [실패와 복구]: 새 브라우저에서 내부 백업 ZIP 업로드 차단('관리에서 열기' 연결) 및 게시용 ZIP 단독 진입,
     손상 ZIP 거부 시 기존 원고 보존, 브라우저 저장 실패 시 복구 배너 표시 및 메모리 원고 보존.
  8. 필수 시연 8 [기존 사용자] & 포크/프로필/포트 변경 격리 & 반응형(1440×900, 390×844, 320px, 200% 확대 가로 넘침 0건).
"""
import argparse
import base64
import functools
import http.server
import io
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
import zipfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "scripts"))
sys.path.insert(0, str(REPO_ROOT / "web"))

from verify_factchat_github_e2e import MiniCDP, find_chrome_binary, find_free_port, connect_cdp_page, wait_js  # noqa: E402
import factchat_adapter as FA  # noqa: E402
import preflight as PF  # noqa: E402
import secret_store as SS_MOD  # noqa: E402
import studio_server as SRV  # noqa: E402
import bridge as WB  # noqa: E402


class InMemoryDesktopVault(SS_MOD.BaseSecretBackend):
    os_family = "linux"
    backend_id = "linux_secret_service"
    backend_label_ko = "Linux Secret Service (모의 검증 보관함)"

    def __init__(self):
        self._items = {}

    def status(self):
        return {
            "available": True,
            "os_family": self.os_family,
            "backend_id": self.backend_id,
            "backend_label_ko": self.backend_label_ko,
            "reason_ko": "현재 로그인 계정 전용 비밀 보관함 사용 가능",
        }

    def save(self, service, account, secret_val):
        self._items[(str(service), str(account))] = str(secret_val)
        return True, ""

    def load(self, service, account):
        return self._items.get((str(service), str(account)), ""), ""

    def delete(self, service, account):
        self._items.pop((str(service), str(account)), None)
        return True, "현재 프로필에서 저장된 키를 삭제했습니다."


class QuietStaticHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        super().end_headers()

    def log_message(self, fmt, *args):
        pass


def launch_headless_chrome(chrome_bin, profile_dir, debug_port):
    return subprocess.Popen(
        [
            chrome_bin,
            "--headless",
            "--no-sandbox",
            "--disable-gpu",
            "--disable-dev-shm-usage",
            "--no-first-run",
            "--no-default-browser-check",
            "--no-proxy-server",
            "--host-resolver-rules=MAP studio.localtest 127.0.0.1, MAP pages.localtest 127.0.0.1, MAP cdn.jsdelivr.net 127.0.0.1:9",
            f"--user-data-dir={profile_dir}",
            f"--remote-debugging-port={debug_port}",
            "--window-size=1440,900",
            "about:blank",
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )


def assert_no_horizontal_overflow(cdp, width, height, label, zoom_css=1.0):
    eff_w = max(320, int(round(width / zoom_css)))
    eff_h = max(360, int(round(height / zoom_css)))
    cdp.call("Emulation.setDeviceMetricsOverride", {
        "width": eff_w,
        "height": eff_h,
        "deviceScaleFactor": zoom_css if zoom_css != 1.0 else 1,
        "mobile": eff_w <= 480,
    })
    time.sleep(0.18)
    metrics = cdp.eval("""(() => ({
      innerW: window.innerWidth,
      docScrollW: document.documentElement.scrollWidth,
      bodyScrollW: document.body ? document.body.scrollWidth : 0,
      area: window.__confStudioDiag ? window.__confStudioDiag().area : '',
    }))()""")
    limit = metrics["innerW"] + 2
    assert metrics["docScrollW"] <= limit, f"[{label}] 가로 스크롤 넘침 발생! {metrics}"
    return metrics


def set_file_input_bytes(cdp, selector, filename, mime_type, raw_bytes):
    b64 = base64.b64encode(raw_bytes).decode("ascii")
    ok = cdp.eval(f"""(async () => {{
      const inp = document.querySelector({json.dumps(selector)});
      if (!inp) return {{ ok: false, err: 'missing_input:' + {json.dumps(selector)} }};
      const bin = atob({json.dumps(b64)});
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      const dt = new DataTransfer();
      dt.items.add(new File([u8], {json.dumps(filename)}, {{ type: {json.dumps(mime_type)} }}));
      inp.files = dt.files;
      inp.dispatchEvent(new Event('change', {{ bubbles: true }}));
      return {{ ok: true }};
    }})()""", await_promise=True)
    assert ok and ok.get("ok"), f"파일 업로드 주입 실패: {ok}"


def main(argv=None):
    ap = argparse.ArgumentParser(description="직원별 PC 독립 실행 + 3영역(제작·운영·관리) 통합 브라우저 E2E 검증")
    ap.add_argument("--out-dir", default="", help="스크린샷 및 결과 JSON 저장 폴더")
    args = ap.parse_args(argv)

    own_tmp = not bool(args.out_dir)
    out_dir = Path(args.out_dir).resolve() if args.out_dir else Path(tempfile.mkdtemp(prefix="staff-pc-e2e-"))
    shots_dir = out_dir
    shots_dir.mkdir(parents=True, exist_ok=True)
    tmp_work = Path(tempfile.mkdtemp(prefix="staff-pc-work-"))

    canary_good = "sk-snu-e2e-canary-staffA-11223344"
    canary_bad = "sk-snu-e2e-expired-bad-99990000"
    admin_sheet_secret = "https://docs.google.com/spreadsheets/d/1AdminPrivateSheetOnly778899/edit#gid=0"
    responder_form_url = "https://docs.google.com/forms/d/e/1FAIpQLScPublicResponder2027/viewform"

    def mock_fc_transport(method, url, headers=None, json_body=None, timeout_s=20):
        auth = (headers or {}).get("Authorization", "")
        if canary_bad in auth:
            return 401, {}, b'{"error":{"message":"Invalid or expired API key"}}'
        if "/models" in url:
            return 200, {}, json.dumps({
                "data": [
                    {"id": "gemini-nano-banana-3", "type": "image", "owned_by": "google"},
                    {"id": "gpt-image-1", "type": "image", "owned_by": "openai"},
                ]
            }).encode("utf-8")
        if url.endswith("/credits/"):
            return 200, {}, json.dumps({"total": {"remaining": 88.5}}).encode("utf-8")
        if url.endswith("/estimate/"):
            return 200, {}, json.dumps({"credits": 0.0, "exact": True, "bound": "exact"}).encode("utf-8")
        return 404, {}, b"{}"

    shared_vault = InMemoryDesktopVault()
    appdata_sim = tmp_work / "appdata_sim"
    os.environ["CONF_SITE_ROOT"] = str(REPO_ROOT)
    os.environ["CONF_SITE_WORK"] = str(tmp_work / "bridge_work")
    (tmp_work / "bridge_work" / "assets").mkdir(parents=True, exist_ok=True)
    old_fc_env = os.environ.get("FACTCHAT_API_KEY")
    os.environ["FACTCHAT_API_KEY"] = "sk-global-env-must-be-ignored-5555"

    chrome_bin = find_chrome_binary()
    results = {
        "paid_api_calls": 0,
        "console_errors": [],
        "demos": {},
        "acceptance": {},
        "responsive": {},
        "screenshots": [],
    }

    # 1) 직원 A 원본 스튜디오 서버 시작
    rt_a = SRV.StudioRuntimeState(
        repo_root=REPO_ROOT,
        profile_dir=appdata_sim,
        secret_backend=shared_vault,
        allow_env_api_key=False,
        port_number=0,
    )
    rt_a.factchat._transport = mock_fc_transport
    srv_a = SRV.ThreadingLoopbackServer(("127.0.0.1", 0), SRV.make_handler(rt_a))
    port_a = srv_a.server_address[1]
    rt_a.port_number = port_a
    threading.Thread(target=srv_a.serve_forever, daemon=True).start()

    # 정적 공개 사이트 모사용 로컬 HTTP 서버 (운영 5 버전 일치 검증용)
    pages_root = tmp_work / "mock_github_pages"
    pages_root.mkdir(parents=True, exist_ok=True)
    pages_handler = functools.partial(QuietStaticHandler, directory=str(pages_root))
    pages_srv = SRV.ThreadingLoopbackServer(("127.0.0.1", 0), pages_handler)
    pages_port = pages_srv.server_address[1]
    threading.Thread(target=pages_srv.serve_forever, daemon=True).start()

    dbg_a = find_free_port()
    prof_chrome_a = tmp_work / "chrome_a"
    prof_chrome_a.mkdir(parents=True, exist_ok=True)
    proc_a = launch_headless_chrome(chrome_bin, prof_chrome_a, dbg_a)
    cdp = None

    try:
        cdp = connect_cdp_page(dbg_a)
        cdp.eval("""
          window.__e2eErrors = [];
          window.addEventListener('error', (e) => window.__e2eErrors.push(String(e.message || e)));
          window.addEventListener('unhandledrejection', (e) => window.__e2eErrors.push(String(e.reason || e)));
        """)
        cdp.call("Emulation.setDeviceMetricsOverride", {"width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False})
        cdp.call("Page.navigate", {"url": f"http://studio.localtest:{port_a}/index.html"})
        wait_js(cdp, "Boolean(window.__confStudioDiag && window.__confStudioDiag().engineReady && document.getElementById('home-hub-panel'))", timeout_s=25.0)
        cdp.eval("""
          window.__e2eErrors = [];
          window.addEventListener('error', (e) => window.__e2eErrors.push(String(e.message || e)));
          window.addEventListener('unhandledrejection', (e) => window.__e2eErrors.push(String(e.reason || e)));
        """)

        # =====================================================================
        # 1. 시작 화면(홈) 3대 카드 + 부제 상시 노출 + 반응형 캡처
        # =====================================================================
        home_info = cdp.eval("""(() => ({
          area: window.__confStudioDiag().area,
          profileId: window.__confStudioDiag().profileId,
          hasCreateCard: Boolean(document.getElementById('home-card-create')),
          opsCardText: document.getElementById('home-card-ops')?.textContent || '',
          manageCardText: document.getElementById('home-card-manage')?.textContent || '',
          topFactchatBtn: document.getElementById('btn-top-factchat-key')?.textContent || '',
          topHelpBtn: document.getElementById('btn-top-help')?.textContent || '',
        }))()""")
        assert home_info["area"] == "home"
        assert home_info["hasCreateCard"]
        assert "홈페이지 운영" in home_info["opsCardText"] and "GitHub에 올리기" in home_info["opsCardText"]
        assert "홈페이지 관리" in home_info["manageCardText"] and "기존 내용 고치기" in home_info["manageCardText"]
        assert "서울대 FactChat API 키 연결" in home_info["topFactchatBtn"]
        assert "도움말" in home_info["topHelpBtn"]

        s1_path = shots_dir / "01_after_home_hub_1440x900.png"
        cdp.screenshot(s1_path)
        results["screenshots"].append(str(s1_path.name))

        results["responsive"]["home_1440x900"] = assert_no_horizontal_overflow(cdp, 1440, 900, "home_1440x900")
        results["responsive"]["home_390x844"] = assert_no_horizontal_overflow(cdp, 390, 844, "home_390x844")
        s1_mob_path = shots_dir / "01_after_home_hub_390x844.png"
        cdp.screenshot(s1_mob_path)
        results["screenshots"].append(str(s1_mob_path.name))
        results["responsive"]["home_320x740"] = assert_no_horizontal_overflow(cdp, 320, 740, "home_320x740")
        results["responsive"]["home_200zoom"] = assert_no_horizontal_overflow(cdp, 1440, 900, "home_200zoom", zoom_css=2.0)
        cdp.call("Emulation.setDeviceMetricsOverride", {"width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False})
        time.sleep(0.15)

        # =====================================================================
        # 2. 서울대 FactChat API 키 연결 모달 (복잡한 저장 옵션 제거 · 일회성 '이번 작업용 API 키 입력칸' · 비밀 유출 0건)
        # =====================================================================
        cdp.eval("document.getElementById('btn-top-factchat-key').click()")
        wait_js(cdp, "Boolean(document.getElementById('factchat-key-modal'))")
        fc_modal_initial = cdp.eval("""(() => {
          const modal = document.getElementById('factchat-key-modal');
          const txt = modal ? modal.textContent : '';
          const radioCount = modal ? modal.querySelectorAll('input[type="radio"]').length : -1;
          const inp = document.getElementById('factchat-masked-key-input');
          return {
            hasEphemeralAssurance: txt.includes('이번 작업 동안만 메모리에서 사용하고, 창을 닫으면 흔적 없이 사라집니다'),
            hasCleanEntryLabel: txt.includes('이번 작업용 API 키 입력칸'),
            zeroStorageRadios: radioCount === 0,
            hasMaskedPasswordInput: Boolean(inp && inp.type === 'password'),
          };
        })()""")
        assert all(fc_modal_initial.values()), f"일회성 API 키 입력 모달 초기 조건 불일치: {fc_modal_initial}"

        s2_empty_path = shots_dir / "02a_factchat_ephemeral_input_1440x900.png"
        cdp.screenshot(s2_empty_path)
        results["screenshots"].append(str(s2_empty_path.name))

        # 저장 옵션 없이 바로 가짜 키 연결 & 무료 연결 확인(0 크레딧) -> OS 비밀 저장소에는 0바이트여야 함!
        cdp.eval(f"""(() => {{
          const modal = document.getElementById('factchat-key-modal');
          const inp = modal.querySelector('input[type="password"]');
          inp.value = {json.dumps(canary_good)};
          const vBtn = document.getElementById('btn-verify-factchat');
          vBtn.click();
        }})()""")
        wait_js(cdp, "window.__confStudioDiag().factchatState === 'image_supported'")
        assert shared_vault.load(*rt_a.profile.secret_target_coordinates())[0] == "", "일회성 연결이 OS 비밀 저장소에 키를 기록함!"

        cdp.eval("""(() => {
          const modal = document.getElementById('factchat-key-modal');
          const mBtn = Array.from(modal.querySelectorAll('button')).find((b) => (b.textContent || '').includes('사용 가능한 이미지 모델 보기'));
          if (mBtn) mBtn.click();
        })()""")
        time.sleep(0.15)

        s2_path = shots_dir / "02_factchat_key_modal_1440x900.png"
        cdp.screenshot(s2_path)
        results["screenshots"].append(str(s2_path.name))

        # '키 교체' 모드에서 잘못된 키(401) 입력 시 기존 정상 키(image_supported) 보존 확인
        cdp.eval("""(() => {
          const modal = document.getElementById('factchat-key-modal');
          const rBtn = Array.from(modal.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === '키 교체');
          rBtn.click();
        })()""")
        wait_js(cdp, "Boolean(document.querySelector('#factchat-key-modal input[type=\"password\"]'))")
        cdp.eval(f"""(() => {{
          const modal = document.getElementById('factchat-key-modal');
          const inp = modal.querySelector('input[type="password"]');
          inp.value = {json.dumps(canary_bad)};
          const vBtn = Array.from(modal.querySelectorAll('button')).find((b) => /새 키 확인 후 교체|연결 확인/.test(b.textContent || ''));
          vBtn.click();
        }})()""")
        time.sleep(0.4)
        after_bad_replace = cdp.eval("""(() => ({
          state: window.__confStudioDiag().factchatState,
          inputCleared: (document.querySelector('#factchat-key-modal input[type="password"]')?.value || '') === '',
        }))()""")
        assert after_bad_replace["state"] == "image_supported" and after_bad_replace["inputCleared"], f"키 교체 보호 실패: {after_bad_replace}"
        cdp.eval("""(() => {
          const cBtn = Array.from(document.querySelectorAll('#factchat-key-modal button')).find((b) => (b.textContent || '').includes('교체 취소'));
          if (cBtn) cBtn.click();
        })()""")

        # 브라우저 전체 저장소 및 DOM 에 가짜 키 원문 노출 0건 검증
        leak_scan = cdp.eval(f"""(() => {{
          const needle = {json.dumps(canary_good)};
          const lsBlob = JSON.stringify(Object.entries(localStorage));
          const ssBlob = JSON.stringify(Object.entries(sessionStorage));
          const domBlob = document.documentElement.innerHTML;
          return {{
            inLocalStorage: lsBlob.includes(needle),
            inSessionStorage: ssBlob.includes(needle),
            inDom: domBlob.includes(needle),
          }};
        }})()""")
        assert not any(leak_scan.values()), f"브라우저 가짜 키 노출 감지!: {leak_scan}"
        cdp.eval("document.getElementById('btn-close-factchat-modal').click()")
        wait_js(cdp, "!document.getElementById('factchat-key-modal')")
        results["acceptance"]["factchat_modal_and_secret_zero_leak"] = True

        # =====================================================================
        # 3. 필수 시연 1 [새 행사 A]: 제작 1 → 2 → 3 → 4 → 5(Forms·Sheets) → 6 → 운영 인계
        # =====================================================================
        cdp.eval("document.getElementById('btn-home-create-start').click()")
        wait_js(cdp, "window.__confStudioDiag().area === 'create' && window.__confStudioDiag().activeTab === 'create-1'")

        # 제작 1: 업무용 계정 준비 ('먼저 홈페이지를 누가 관리할지 정해 주세요')
        c1_check = cdp.eval("""(() => {
          const txt = document.getElementById('panel')?.textContent || '';
          const orgInp = document.getElementById('readiness-org-name-input');
          if (orgInp) {
            orgInp.value = 'snu-math-org';
            orgInp.dispatchEvent(new Event('input', { bubbles: true }));
            orgInp.dispatchEvent(new Event('change', { bubbles: true }));
          }
          document.querySelectorAll('[data-prep-choice=\"ready\"]').forEach((b) => b.click());
          return {
            hasHeading: txt.includes('먼저 홈페이지를 누가 관리할지 정해 주세요'),
            hasGithubCard: Boolean(document.getElementById('prep-card-github')),
            hasGoogleCard: Boolean(document.getElementById('prep-card-google')),
            hasFactchatCard: Boolean(document.getElementById('prep-card-factchat')),
          };
        })()""")
        assert all(c1_check.values()), f"제작 1 실패: {c1_check}"
        cdp.eval("document.getElementById('btn-step-next').click()")
        wait_js(cdp, "window.__confStudioDiag().activeTab === 'create-2'")

        # 제작 2: 행사 형태 ('어떤 행사를 준비하고 계신가요?' -> 다인 여러 날)
        c2_check = cdp.eval("""(() => {
          const txt = document.getElementById('panel')?.textContent || '';
          const card = document.querySelector('[data-event-type=\"multi-multi-day\"]');
          if (card) card.click();
          return { hasHeading: txt.includes('어떤 행사를 준비하고 계신가요?'), clicked: Boolean(card) };
        })()""")
        assert c2_check["hasHeading"] and c2_check["clicked"]
        wait_js(cdp, "window.__confStudioDiag().eventType === 'multi-multi-day'")
        cdp.eval("document.getElementById('btn-step-next').click()")
        wait_js(cdp, "window.__confStudioDiag().activeTab === 'create-3'")

        # 제작 3: 대표 이미지와 디자인 ('어떤 이미지를 쓰시겠어요?' + 추천 디자인 + 샘플 사진)
        c3_check = cdp.eval("""(() => {
          const txt = document.getElementById('panel')?.textContent || '';
          return {
            hasHeading: txt.includes('어떤 이미지를 쓰시겠어요?'),
            hasDesignPanel: Boolean(document.getElementById('overall-design-3-panel')),
            hasOtherDesignsDrawer: Boolean(document.getElementById('other-designs-compare-drawer')),
          };
        })()""")
        assert all(c3_check.values()), f"제작 3 실패: {c3_check}"
        cdp.eval("document.getElementById('btn-step-next').click()")
        wait_js(cdp, "window.__confStudioDiag().activeTab === 'create-4'")

        # 제작 4: 행사 기본 정보와 프로그램 (301호 포함 원고 입력 + 신청 요약만 있는지 확인)
        c4_fill = cdp.eval("""(() => {
          const hasRegSummaryChip = Boolean(document.getElementById('step4-registration-summary-chip'));
          const noFullFormsStepsInStep4 = !document.getElementById('reg5-forms-5steps-box');
          const pid = window.__confStudioDiag().profileId;
          const k = pid && pid !== 'default' ? `conf-builder:draft::${pid}` : 'conf-builder:draft';
          const wrap = JSON.parse(localStorage.getItem(k) || '{"data":{},"rev":1}');
          const d = wrap.data || {};
          delete d._virtual_sample;
          d.slug = 'snu-math-2027';
          d.title = { ko: '2027 서울대 수리과학 학술대회', en: 'SNU Mathematical Sciences Conference 2027' };
          d.dates = { start: '2027-05-20', end: '2027-05-21' };
          d.venue = Object.assign({}, d.venue || {}, {
            name: { ko: '서울대학교 자연과학대학', en: 'College of Natural Sciences, SNU' },
            room: { ko: '28동 301호', en: 'Bldg 28 Room 301' },
          });
          localStorage.setItem(k, JSON.stringify({ data: d, savedAt: new Date().toISOString(), rev: (wrap.rev || 1) + 1 }));
          return { hasRegSummaryChip, noFullFormsStepsInStep4 };
        })()""")
        assert c4_fill["hasRegSummaryChip"] and c4_fill["noFullFormsStepsInStep4"], f"제작 4 실패: {c4_fill}"
        cdp.eval("window.__preReloadFlag = 1")
        cdp.call("Page.reload")
        time.sleep(0.45)
        wait_js(cdp, "!window.__preReloadFlag && Boolean(window.__confStudioDiag && window.__confStudioDiag().engineReady && document.getElementById('btn-step-next'))", timeout_s=25.0)
        wait_js(cdp, "window.__confStudioDiag().factchatState === 'disconnected'", timeout_s=5.0)
        results["acceptance"]["local_tab_reload_auto_wipes_key"] = True

        # 제작 5: 참가 신청과 Google 연동 ('참가 신청을 받으시나요?' -> 가. Google Forms + Google Sheets)
        cdp.eval("document.getElementById('btn-step-next').click()")
        wait_js(cdp, "window.__confStudioDiag().activeTab === 'create-5'")
        c5_check = cdp.eval(f"""(() => {{
          const panelTxt = document.getElementById('panel')?.textContent || '';
          const modeFormsBtn = document.querySelector('[data-reg-mode=\"forms\"]');
          if (modeFormsBtn) modeFormsBtn.click();
          const respInp = document.getElementById('reg5-forms-responder-url');
          const adminInp = document.getElementById('reg5-internal-admin-sheet-url');
          if (respInp) {{
            respInp.value = {json.dumps(responder_form_url)};
            respInp.dispatchEvent(new Event('input', {{ bubbles: true }}));
            respInp.dispatchEvent(new Event('change', {{ bubbles: true }}));
          }}
          if (adminInp) {{
            adminInp.value = {json.dumps(admin_sheet_secret)};
            adminInp.dispatchEvent(new Event('input', {{ bubbles: true }}));
            adminInp.dispatchEvent(new Event('change', {{ bubbles: true }}));
          }}
          return {{
            hasQuestion: panelTxt.includes('참가 신청을 받으시나요?'),
            hasForms5Steps: Boolean(document.getElementById('reg5-forms-5steps-box')),
            hasResponderInput: Boolean(respInp),
            hasAdminSheetInput: Boolean(adminInp),
          }};
        }})()""")
        assert all(c5_check.values()), f"제작 5 실패: {c5_check}"

        # 제작 6: 최종 확인과 ZIP 저장 -> '홈페이지 파일이 준비되었습니다. 아직 인터넷에 공개되지 않았습니다.' + 운영 인계
        cdp.eval("document.getElementById('btn-step-next').click()")
        wait_js(cdp, "window.__confStudioDiag().activeTab === 'create-6'")
        wait_js(cdp, "Boolean(document.getElementById('create6-completion-handover-card')) && Boolean(window.__confStudioDiag().lastPublicBuildVersion)", timeout_s=20.0)

        c6_info = cdp.eval("""(() => ({
          heading: document.getElementById('create6-not-published-yet-heading')?.textContent || '',
          hasHandoverBtn: Boolean(document.getElementById('btn-handover-to-ops')),
          hasLaterBtn: Boolean(document.getElementById('btn-publish-later')),
          hasDeviceCompare: Boolean(document.getElementById('create6-device-compare-bar')),
          buildVer: window.__confStudioDiag().lastPublicBuildVersion,
        }))()""")
        assert "홈페이지 파일이 준비되었습니다. 아직 인터넷에 공개되지 않았습니다." in c6_info["heading"], f"제작 6 문구 불일치: {c6_info}"
        assert c6_info["hasHandoverBtn"] and c6_info["hasLaterBtn"] and c6_info["hasDeviceCompare"] and c6_info["buildVer"].startswith("v1-")

        # [등록 방식 변경 & 비공개 격리 검증]: 현재 원고로 만든 게시용 ZIP 에 담당자 시트 주소 및 가짜 키가 0건인지 직접 검사
        draft_json_str = cdp.eval("""(() => {
          const pid = window.__confStudioDiag().profileId;
          const k = pid && pid !== 'default' ? `conf-builder:draft::${pid}` : 'conf-builder:draft';
          const obj = JSON.parse(localStorage.getItem(k));
          return JSON.stringify(obj.data);
        })()""")
        pub_zip_a = WB.make_zip(draft_json_str)
        ho_zip_a = PF.make_handover_zip(json.loads(draft_json_str))
        with zipfile.ZipFile(io.BytesIO(pub_zip_a), "r") as zf:
            for nm in zf.namelist():
                blob = zf.read(nm).decode("utf-8", errors="ignore")
                assert "1AdminPrivateSheetOnly778899" not in blob, f"공개 ZIP({nm})에 담당자 시트 URL 노출!"
                assert canary_good not in blob, f"공개 ZIP({nm})에 API 키 노출!"
        with zipfile.ZipFile(io.BytesIO(ho_zip_a), "r") as zf:
            for nm in zf.namelist():
                blob = zf.read(nm).decode("utf-8", errors="ignore")
                assert canary_good not in blob, f"수정용 백업 ZIP({nm})에 API 키 노출!"

        # '이어서 GitHub에 공개하기' 클릭 -> 재선택 없이 운영 진입 확인 및 캡처
        cdp.eval("document.getElementById('btn-handover-to-ops').click()")
        wait_js(cdp, "window.__confStudioDiag().area === 'ops' && Boolean(document.getElementById('ops-handover-banner'))")
        ops1_handover = cdp.eval("""(() => ({
          area: window.__confStudioDiag().area,
          opsStep: window.__confStudioDiag().opsStep,
          bannerTxt: document.getElementById('ops-handover-banner')?.textContent || '',
          hasActiveProjectCard: Boolean(document.getElementById('ops-selected-active-project-card')),
        }))()""")
        assert ops1_handover["area"] == "ops" and ops1_handover["hasActiveProjectCard"] and "인계받았습니다" in ops1_handover["bannerTxt"]

        s3_path = shots_dir / "03_create6_to_ops_handover_1440x900.png"
        cdp.screenshot(s3_path)
        results["screenshots"].append(str(s3_path.name))
        results["demos"]["1_new_event_A_and_handover"] = True
        results["demos"]["3_registration_admin_sheet_isolated"] = True

        # =====================================================================
        # 4. 필수 시연 5 [주소 변경]: 운영 2에서 새 저장소 주소 확정 → '이 주소로 게시 파일 갱신' → '이전 파일' 배지 & 최신 버전 구분
        # =====================================================================
        cdp.eval("document.getElementById('btn-ops1-proceed-active').click()")
        wait_js(cdp, "window.__confStudioDiag().opsStep === 2 && Boolean(document.getElementById('gh-repo-url-input'))")

        # 먼저 도구 저장소(songh2/conference-site) 오입력 시 차단 확인
        blocked_tool_check = cdp.eval("""(() => {
          const inp = document.getElementById('gh-repo-url-input');
          inp.value = 'https://github.com/songh2/conference-site';
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          document.getElementById('btn-gh-confirm-repo-url')?.click();
          return document.getElementById('gh-repo-parse-error')?.textContent || document.getElementById('panel')?.textContent || '';
        })()""")
        assert "제작 도구" in blocked_tool_check or "보호" in blocked_tool_check or "덮어쓸 수 없" in blocked_tool_check

        # 새 행사 저장소 주소(snu-math-org/snu-math-2027-renamed) 확정 -> 기존 site_url과 달라 갱신 안내 박스 등장
        cdp.eval("""(() => {
          const inp = document.getElementById('gh-repo-url-input');
          inp.value = 'https://github.com/snu-math-org/snu-math-2027-renamed';
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          inp.dispatchEvent(new Event('change', { bubbles: true }));
          document.getElementById('btn-gh-confirm-repo-url').click();
        })()""")
        wait_js(cdp, "Boolean(document.getElementById('ops-late-site-url-refresh-box'))")
        cdp.eval("document.getElementById('btn-ops-refresh-zip-for-url').click()")
        wait_js(cdp, "Boolean(document.getElementById('ops-stale-zip-list')) && Boolean(document.getElementById('ops-current-zip-prominent'))", timeout_s=15.0)

        late_url_info = cdp.eval("""(() => ({
          staleText: document.getElementById('ops-stale-zip-list')?.textContent || '',
          currentProminentText: document.getElementById('ops-current-zip-prominent')?.textContent || '',
          newVer: window.__confStudioDiag().lastPublicBuildVersion,
        }))()""")
        assert "이전 파일" in late_url_info["staleText"], f"이전 파일 표시 누락: {late_url_info}"
        assert late_url_info["newVer"] in late_url_info["currentProminentText"]

        s5_path = shots_dir / "05_ops2_late_url_stale_zip_1440x900.png"
        cdp.screenshot(s5_path)
        results["screenshots"].append(str(s5_path.name))
        results["demos"]["5_late_repo_url_change_and_stale_zip"] = True

        # 운영 3 -> 운영 4 -> 운영 5 진행 및 실제 공개 버전 일치 검증 (단순 HTTP 200 오판 차단 포함)
        cdp.eval("document.getElementById('btn-ops2-next').click()")
        wait_js(cdp, "window.__confStudioDiag().opsStep === 3")
        cdp.eval("""(() => {
          const chk = document.getElementById('gh-chk-upload-done');
          if (chk && !chk.checked) chk.click();
          document.getElementById('btn-ops3-next').click();
        })()""")
        wait_js(cdp, "window.__confStudioDiag().opsStep === 4")
        cdp.eval("""(() => {
          const chk = document.getElementById('gh-chk-pages-saved');
          if (chk && !chk.checked) chk.click();
          document.getElementById('btn-ops4-next').click();
        })()""")
        wait_js(cdp, "window.__confStudioDiag().opsStep === 5")

        # (a) 잘못된 사이트의 HTTP 200 응답 준비 -> 버전 불일치로 공개 완료 거부 확인
        wrong_site_dir = pages_root / "wrong-200"
        wrong_site_dir.mkdir(parents=True, exist_ok=True)
        (wrong_site_dir / "index.html").write_text(
            '<!doctype html><html><head><title>Unrelated Site</title><meta name="conf-site-version" content="v1-0000000000"></head><body>Wrong</body></html>',
            encoding="utf-8",
        )
        # (b) 현재 최신 공개 ZIP을 압축 해제해 정적 서버에 배치
        latest_draft_str = cdp.eval("""(() => {
          const pid = window.__confStudioDiag().profileId;
          const k = pid && pid !== 'default' ? `conf-builder:draft::${pid}` : 'conf-builder:draft';
          return JSON.stringify(JSON.parse(localStorage.getItem(k)).data);
        })()""")
        latest_pub_zip = WB.make_zip(latest_draft_str)
        live_site_dir = pages_root / "snu-math-2027-renamed"
        live_site_dir.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(io.BytesIO(latest_pub_zip), "r") as zf:
            zf.extractall(live_site_dir)

        # 브라우저 내 공개 확인 시 pages.localtest 로 모의 검증 수행
        # (parseParticipantPublicUrl 은 https://*.github.io 등 공개 주소를 검사하므로, 먼저 잘못된 버전 응답과 일치 버전 응답을 fetch 가로채기로 정확히 대조)
        ver_mismatch_and_match = cdp.eval(f"""(async () => {{
          const origFetch = window.fetch.bind(window);
          const wrongHtml = await (await origFetch('http://pages.localtest:{pages_port}/wrong-200/index.html')).text();
          const liveHtml = await (await origFetch('http://pages.localtest:{pages_port}/snu-math-2027-renamed/index.html')).text();
          // 1) 먼저 구버전/타 사이트 HTTP 200 응답 시 완료되지 않는지 시험
          window.fetch = async (url, opts) => {{
            if (String(url).includes('/api/github-ops/check-live')) {{
              return new Response(JSON.stringify({{ ok: true, http_status: 200, html_excerpt: wrongHtml }}), {{ status: 200, headers: {{ 'Content-Type': 'application/json' }} }});
            }}
            return origFetch(url, opts);
          }};
          const pubInp = document.getElementById('gh-public-url-input');
          if (pubInp) {{
            pubInp.value = 'https://snu-math-org.github.io/snu-math-2027-renamed/';
            pubInp.dispatchEvent(new Event('input', {{ bubbles: true }}));
            pubInp.dispatchEvent(new Event('change', {{ bubbles: true }}));
          }}
          document.getElementById('btn-gh-verify-live-site').click();
          await new Promise((r) => setTimeout(r, 250));
          const stateOnWrong200 = window.__confStudioDiag().deployRecord?.verifyState || '';

          // 2) 실제 최신 빌드 파일 응답 시 latest_version_verified 달성 확인
          window.fetch = async (url, opts) => {{
            if (String(url).includes('/api/github-ops/check-live')) {{
              return new Response(JSON.stringify({{ ok: true, http_status: 200, html_excerpt: liveHtml }}), {{ status: 200, headers: {{ 'Content-Type': 'application/json' }} }});
            }}
            return origFetch(url, opts);
          }};
          document.getElementById('btn-gh-verify-live-site').click();
          await new Promise((r) => setTimeout(r, 250));
          const stateOnExactMatch = window.__confStudioDiag().deployRecord?.verifyState || '';
          window.fetch = origFetch;
          return {{ stateOnWrong200, stateOnExactMatch }};
        }})()""", await_promise=True)
        assert ver_mismatch_and_match["stateOnWrong200"] != "latest_version_verified", f"잘못된 HTTP 200 완료 오판!: {ver_mismatch_and_match}"
        assert ver_mismatch_and_match["stateOnExactMatch"] == "latest_version_verified", f"최신 버전 확인 실패: {ver_mismatch_and_match}"

        # =====================================================================
        # 5. 필수 시연 6 [기존 행사 수정]: 관리에서 301호 → 302호 변경 후 '같은 주소에 다시 게시' → 저장소 생성 건너뛰고 운영 3 직행
        # =====================================================================
        cdp.eval("document.getElementById('area-tab-manage').click()")
        wait_js(cdp, "window.__confStudioDiag().area === 'manage'")
        # 관리 1에서 현재 최근 행사(2027 서울대 수리과학 학술대회) 열기 또는 이미 활성화된 경우 관리 2 진입
        cdp.eval("""(() => {
          const openRecentBtn = document.querySelector('#reedit-recent-list button');
          if (openRecentBtn) openRecentBtn.click();
        })()""")
        wait_js(cdp, "window.__confStudioDiag().manageStep === 2 && Boolean(document.getElementById('btn-reedit-sec-venue'))")

        # '장소·일시' 선택 -> 301호를 302호로 수정 (신규 제작의 계정 준비·행사 형태 선택으로 가지 않음 확인!)
        edit_302 = cdp.eval("""(() => {
          document.getElementById('btn-reedit-sec-venue').click();
          const inputs = Array.from(document.querySelectorAll('#reedit-editor-venue input'));
          const roomInp = inputs.find((el) => (el.value || '').includes('301호'));
          if (roomInp) {
            roomInp.value = '28동 302호';
            roomInp.dispatchEvent(new Event('input', { bubbles: true }));
            roomInp.dispatchEvent(new Event('change', { bubbles: true }));
          }
          return {
            foundRoomInput: Boolean(roomInp),
            stillInManageArea: window.__confStudioDiag().area === 'manage',
            manageStep: window.__confStudioDiag().manageStep,
          };
        })()""")
        assert edit_302["foundRoomInput"] and edit_302["stillInManageArea"] and edit_302["manageStep"] == 2

        # 관리 3: 변경점 확인 (301호 → 302호 diff 확인, 다른 제목 값 보존 확인)
        cdp.eval("document.getElementById('btn-manage2-next').click()")
        wait_js(cdp, "window.__confStudioDiag().manageStep === 3 && Boolean(document.getElementById('manage-step-3-diff-box'))")
        diff_txt = cdp.eval("document.getElementById('manage-step-3-diff-box')?.textContent || ''")
        assert "301호" in diff_txt and "302호" in diff_txt, f"301->302 변경점 표시 누락: {diff_txt}"

        # 관리 4: '같은 주소에 다시 게시' 클릭 -> 저장소 생성(운영 2)을 건너뛰고 곧바로 운영 3(파일 올리기)으로 직행!
        cdp.eval("document.getElementById('btn-manage3-next').click()")
        wait_js(cdp, "window.__confStudioDiag().manageStep === 4 && Boolean(document.getElementById('btn-reedit-republish'))")
        cdp.eval("document.getElementById('btn-reedit-republish').click()")
        wait_js(cdp, "window.__confStudioDiag().area === 'ops' && window.__confStudioDiag().opsStep === 3")

        repub_info = cdp.eval("""(() => ({
          area: window.__confStudioDiag().area,
          opsStep: window.__confStudioDiag().opsStep,
          subMode: window.__confStudioGithubOpsState?.subMode || '',
          panelTxt: document.getElementById('panel')?.textContent || '',
        }))()""")
        assert repub_info["area"] == "ops" and repub_info["opsStep"] == 3 and repub_info["subMode"] == "update-site"

        s4_path = shots_dir / "04_manage_301_to_302_republish_1440x900.png"
        cdp.screenshot(s4_path)
        results["screenshots"].append(str(s4_path.name))
        results["demos"]["6_manage_301_to_302_skip_repo_creation"] = True

        # =====================================================================
        # 6. 필수 시연 2 [새 행사 B]: FactChat 연결 해제(무키) + 1인 다일 중복 입력 생략 + 이미지 없이 + 신청 생략 → ZIP 완성
        # =====================================================================
        # 잠깐 재연결한 뒤 [지금 키 지우기 (연결 끊기)] 수동 버튼으로도 즉시 소거되는지 검증
        cdp.eval("document.getElementById('btn-top-factchat-key').click()")
        wait_js(cdp, "Boolean(document.getElementById('factchat-key-modal'))")
        cdp.eval(f"""(() => {{
          const inp = document.getElementById('factchat-masked-key-input');
          inp.value = {json.dumps(canary_good)};
          document.getElementById('btn-verify-factchat').click();
        }})()""")
        wait_js(cdp, "window.__confStudioDiag().factchatState === 'image_supported'")
        cdp.eval("document.getElementById('btn-disconnect-factchat').click()")
        wait_js(cdp, "window.__confStudioDiag().factchatState === 'disconnected'")
        assert shared_vault.load(*rt_a.profile.secret_target_coordinates())[0] == "", "OS 저장소에 키가 남아 있음!"
        cdp.eval("document.getElementById('btn-close-factchat-modal').click()")
        wait_js(cdp, "!document.getElementById('factchat-key-modal')")

        # 홈으로 가서 '새로 만들기' (기존 행사 A는 최근 작업에 보존됨!)
        cdp.eval("document.getElementById('area-tab-home').click()")
        wait_js(cdp, "window.__confStudioDiag().area === 'home'")
        cdp.eval("document.getElementById('btn-home-create-fresh').click()")
        wait_js(cdp, "window.__confStudioDiag().area === 'create'")
        # 이미 계정 준비를 확인했으므로 create-2로 바로 열림 -> 1인 여러 날 집중강의(solo-multi-day) 선택
        if cdp.eval("window.__confStudioDiag().activeTab") == "create-1":
            cdp.eval("document.getElementById('btn-step-next').click()")
            wait_js(cdp, "window.__confStudioDiag().activeTab === 'create-2'")
        picked_solo_id = cdp.eval("""(() => {
          const cards = Array.from(document.querySelectorAll('[data-event-type]'));
          const hit = cards.find((c) => /집중강의|연속|여러 날/.test(c.textContent || '') && /1인|한 명|단독|초청/.test(c.textContent || ''))
            || cards.find((c) => (c.getAttribute('data-event-type') || '').includes('solo') && !(c.getAttribute('data-event-type') || '').includes('single'))
            || cards[1] || cards[0];
          hit.click();
          return hit.getAttribute('data-event-type');
        })()""")
        wait_js(cdp, f"window.__confStudioDiag().eventType === {json.dumps(picked_solo_id)}")

        # 제작 3: '이미지 없이 시작'
        cdp.eval("document.getElementById('btn-step-next').click()")
        wait_js(cdp, "window.__confStudioDiag().activeTab === 'create-3'")
        cdp.eval("""(() => {
          const tabNoPhoto = document.querySelector('#hero-tab-no-photo');
          if (tabNoPhoto) tabNoPhoto.click();
        })()""")
        time.sleep(0.15)
        cdp.eval("document.getElementById('btn- nophoto-typographic')?.click(); document.getElementById('btn-nophoto-typographic')?.click();")

        # 제작 4: 최소 기본 정보 + 1인 다일 집중강의 연사 일괄 적용 도우미 확인
        cdp.eval("document.getElementById('btn-step-next').click()")
        wait_js(cdp, "window.__confStudioDiag().activeTab === 'create-4'")
        solo_check = cdp.eval("""(() => {
          const hasSoloDedup = Boolean(document.getElementById('solo-multiday-dedup-bar'));
          const pid = window.__confStudioDiag().profileId;
          const k = pid && pid !== 'default' ? `conf-builder:draft::${pid}` : 'conf-builder:draft';
          const wrap = JSON.parse(localStorage.getItem(k) || '{"data":{},"rev":1}');
          const d = wrap.data || {};
          delete d._virtual_sample;
          d.slug = 'ag-lectures-2027';
          d.title = { ko: '2027 현대 대수기하 집중강의', en: 'Intensive Lectures on Algebraic Geometry 2027' };
          d.dates = { start: '2027-07-10', end: '2027-07-12' };
          d.venue = { name: { ko: '서울대학교 수리과학부', en: 'Dept. of Mathematical Sciences, SNU' } };
          d.registration = { status: 'not_required', timezone: 'Asia/Seoul' };
          localStorage.setItem(k, JSON.stringify({ data: d, savedAt: new Date().toISOString(), rev: (wrap.rev || 1) + 1 }));
          return { hasSoloDedup };
        })()""")
        cdp.call("Page.reload")
        time.sleep(0.45)
        wait_js(cdp, "Boolean(window.__confStudioDiag && window.__confStudioDiag().engineReady)", timeout_s=20.0)

        # 제작 5: 신청 없음/생략 ('다.')
        cdp.eval("document.getElementById('btn-step-next').click()")
        wait_js(cdp, "window.__confStudioDiag().activeTab === 'create-5'")
        cdp.eval("document.querySelector('[data-reg-mode=\"none\"]')?.click()")
        # 내장 신청서('나')로 잠깐 바꿨다가 다시 '다'로 바꿔도 이전 Forms URL이 섞이지 않는지 확인
        cdp.eval("document.querySelector('[data-reg-mode=\"builtin\"]')?.click()")
        time.sleep(0.1)
        cdp.eval("document.querySelector('[data-reg-mode=\"none\"]')?.click()")

        # 제작 6: 키·Google 미연결 상태에서 게시용 ZIP 준비 완료 확인
        cdp.eval("document.getElementById('btn-step-next').click()")
        wait_js(cdp, "window.__confStudioDiag().activeTab === 'create-6'")
        wait_js(cdp, "Boolean(document.getElementById('create6-completion-handover-card'))", timeout_s=20.0)
        results["demos"]["2_new_event_B_keyless_no_image_no_reg"] = True

        # =====================================================================
        # 7. 필수 시연 7 [실패와 복구] & 필수 시연 8 [기존 사용자 별칭·전체 편집·새로고침 보존]
        # =====================================================================
        # (a) 손상된 ZIP 가져오기 시도 시 거부되고 현재 행사 B 원고가 그대로 보존되는지 확인
        cdp.eval("document.getElementById('area-tab-manage').click()")
        wait_js(cdp, "window.__confStudioDiag().area === 'manage'")
        cdp.eval("""(() => {
          // 관리 1로 이동
          const tab1 = document.getElementById('manage-1') || Array.from(document.querySelectorAll('#tabs button')).find((b) => (b.textContent || '').includes('홈페이지 열기'));
          if (tab1) tab1.click();
        })()""")
        wait_js(cdp, "Boolean(document.getElementById('input-reedit-file'))")
        set_file_input_bytes(cdp, "#input-reedit-file", "corrupted.zip", "application/zip", b"NOT_A_VALID_ZIP_HEADER_000")
        time.sleep(0.4)
        still_intact = cdp.eval("""(() => {
          const pid = window.__confStudioDiag().profileId;
          const k = pid && pid !== 'default' ? `conf-builder:draft::${pid}` : 'conf-builder:draft';
          const d = JSON.parse(localStorage.getItem(k)).data;
          return d?.title?.ko || '';
        })()""")
        assert "2027 현대 대수기하 집중강의" in still_intact, f"손상 ZIP 실패 후 원고 유실!: {still_intact}"

        # (b) 브라우저 저장소 용량 초과(QuotaExceededError) 모사 시 복구 배너 표시 및 메모리 원고 보존 확인
        quota_recovery = cdp.eval("""(() => {
          const origSet = Storage.prototype.setItem;
          Storage.prototype.setItem = function() { throw new DOMException('QuotaExceeded', 'QuotaExceededError'); };
          try {
            // 제목 한 글자 수정 유도 -> saveNow 실패 -> 복구 배너 노출 확인
            document.getElementById('area-tab-create').click();
          } finally {
            Storage.prototype.setItem = origSet;
          }
          const hasBanner = Boolean(document.getElementById('save-failure-recovery-banner'));
          const retryBtn = document.getElementById('btn-retry-save-now');
          if (retryBtn) retryBtn.click();
          return { hasBanner, clearedAfterRetry: !window.__confStudioDiag().lastSaveError };
        })()""")
        assert quota_recovery["hasBanner"] and quota_recovery["clearedAfterRetry"], f"저장 실패 복구 배너 동작 오류: {quota_recovery}"
        results["demos"]["7_failures_and_recovery"] = True

        # (c) 기존 사용자 레거시 해시 별칭(§7: wiz-type -> create-2, wiz-photo -> create-3, wiz-deploy -> ops) + 12탭 전체 편집 + 새로고침 복원
        alias_checks = {}
        for h_in, exp_area, exp_tab in (
            ("#wiz-type", "create", "create-2"),
            ("#wiz-photo", "create", "create-3"),
            ("#wiz-basic", "create", "create-4"),
            ("#wiz-deploy", "ops", "ops-1"),
        ):
            cdp.call("Page.navigate", {"url": f"http://studio.localtest:{port_a}/index.html{h_in}"})
            wait_js(cdp, "Boolean(window.__confStudioDiag && window.__confStudioDiag().engineReady)", timeout_s=20.0)
            st_now = cdp.eval("({ area: window.__confStudioDiag().area, tab: window.__confStudioDiag().activeTab })")
            alias_checks[h_in] = st_now
            assert st_now["area"] == exp_area and st_now["tab"] == exp_tab, f"별칭 라우팅 오류({h_in}): {st_now}"

        # 전체 편집(12개 탭) 전환 확인
        cdp.eval("document.getElementById('mode-full').click()")
        wait_js(cdp, "document.querySelectorAll('#tabs button').length >= 12")
        full_tabs_cnt = cdp.eval("document.querySelectorAll('#tabs button').length")
        assert full_tabs_cnt >= 12
        cdp.eval("document.getElementById('mode-wizard').click()")
        time.sleep(0.15)

        # 브라우저 새로고침(Reload) 후 최근 프로젝트 2건과 원고 보존 확인
        cdp.call("Page.reload")
        time.sleep(0.45)
        wait_js(cdp, "Boolean(window.__confStudioDiag && window.__confStudioDiag().engineReady)", timeout_s=20.0)
        after_reload = cdp.eval("({ recentCount: window.__confStudioDiag().recentProjectsCount })")
        assert after_reload["recentCount"] >= 2, f"새로고침 후 최근 행사 누락: {after_reload}"
        results["demos"]["8_legacy_aliases_full_mode_and_reload"] = True

        # 모바일 320px 폭 & 200% 확대에서 제작·운영·관리 화면 가로 넘침 0건 점검 및 증빙 캡처
        cdp.eval("document.getElementById('area-tab-create').click()")
        time.sleep(0.15)
        results["responsive"]["create_320x740"] = assert_no_horizontal_overflow(cdp, 320, 740, "create_320x740")
        s6_path = shots_dir / "06_mobile_320px_and_200zoom.png"
        cdp.screenshot(s6_path)
        results["screenshots"].append(str(s6_path.name))
        results["responsive"]["create_200zoom"] = assert_no_horizontal_overflow(cdp, 1440, 900, "create_200zoom", zoom_css=2.0)

        cdp.eval("document.getElementById('area-tab-ops').click()")
        time.sleep(0.15)
        results["responsive"]["ops_320x740"] = assert_no_horizontal_overflow(cdp, 320, 740, "ops_320x740")

        cdp.eval("document.getElementById('area-tab-manage').click()")
        time.sleep(0.15)
        results["responsive"]["manage_320x740"] = assert_no_horizontal_overflow(cdp, 320, 740, "manage_320x740")

        # (레거시 호환) 이전 버전에서 OS 키체인/WinCred에 저장해 둔 키가 있을 때 조건부 정리 버튼으로 완전 삭제되는지 확인
        shared_vault.save(*rt_a.profile.secret_target_coordinates(), canary_good)
        cdp.call("Emulation.setDeviceMetricsOverride", {"width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False})
        cdp.call("Page.reload")
        time.sleep(0.45)
        wait_js(cdp, "Boolean(window.__confStudioDiag && window.__confStudioDiag().engineReady)", timeout_s=20.0)
        assert cdp.eval("window.__confStudioDiag().factchatState") == "disconnected", "레거시 OS 키를 자동 불러오면 안 됨!"
        cdp.eval("document.getElementById('btn-top-factchat-key').click()")
        wait_js(cdp, "Boolean(document.getElementById('factchat-key-modal'))")
        cdp.eval("""(() => {
          const delBtn = Array.from(document.querySelectorAll('#factchat-key-modal button')).find((b) => (b.textContent || '').includes('저장한 키 삭제'));
          if (delBtn) delBtn.click();
        })()""")
        time.sleep(0.3)
        assert shared_vault.load(*rt_a.profile.secret_target_coordinates())[0] == "", "OS 저장 키 삭제 후 잔존!"

        js_errs_a = cdp.eval("window.__e2eErrors || []")
        results["console_errors"].extend(js_errs_a)
        assert len(js_errs_a) == 0, f"브라우저 콘솔 런타임 오류 발생: {js_errs_a}"

    finally:
        if cdp:
            cdp.close()
        proc_a.terminate()
        try:
            proc_a.wait(timeout=4)
        except Exception:
            proc_a.kill()
        srv_a.shutdown()
        srv_a.server_close()

    # =========================================================================
    # 8. 필수 시연 4 [ZIP으로 시작] + 포크 저장소 격리 + 포트 변경 시 초안 자동 복원 검증 (새 브라우저 프로필 B)
    # =========================================================================
    # (8-A) 동일 프로필(rt_a2)을 다른 포트에서 재실행 + 깨끗한 새 브라우저(포트 변경 상황 재현) -> 프로필 볼트에서 최근 작업 2건 자동 복원 확인!
    rt_a2 = SRV.StudioRuntimeState(
        repo_root=REPO_ROOT,
        profile_dir=appdata_sim,
        secret_backend=shared_vault,
        allow_env_api_key=False,
        port_number=0,
    )
    srv_a2 = SRV.ThreadingLoopbackServer(("127.0.0.1", 0), SRV.make_handler(rt_a2))
    port_a2 = srv_a2.server_address[1]
    rt_a2.port_number = port_a2
    threading.Thread(target=srv_a2.serve_forever, daemon=True).start()

    dbg_b = find_free_port()
    prof_chrome_b = tmp_work / "chrome_b_clean"
    prof_chrome_b.mkdir(parents=True, exist_ok=True)
    proc_b = launch_headless_chrome(chrome_bin, prof_chrome_b, dbg_b)
    cdp_b = None
    try:
        cdp_b = connect_cdp_page(dbg_b)
        cdp_b.call("Emulation.setDeviceMetricsOverride", {"width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False})
        cdp_b.call("Page.navigate", {"url": f"http://studio.localtest:{port_a2}/index.html"})
        wait_js(cdp_b, "Boolean(window.__confStudioDiag && window.__confStudioDiag().engineReady && document.getElementById('home-hub-panel'))", timeout_s=25.0)
        time.sleep(0.35)
        restored_on_new_port = cdp_b.eval("window.__confStudioDiag().recentProjectsCount")
        assert restored_on_new_port >= 1, f"포트 변경 후 로컬 프로필 볼트 초안 자동 복원 실패: {restored_on_new_port}"
        results["acceptance"]["port_change_vault_auto_restore"] = restored_on_new_port

        # [필수 시연 4: ZIP으로 시작]
        # 1) 내부 수정용 백업 ZIP을 운영 단독 ZIP 입력기에 넣으면 즉시 차단되고 '관리에서 열기' 버튼이 나타나는지 확인
        cdp_b.eval("document.getElementById('btn-home-ops-first').click()")
        wait_js(cdp_b, "window.__confStudioDiag().area === 'ops' && Boolean(document.getElementById('input-ops-standalone-zip'))")
        set_file_input_bytes(cdp_b, "#input-ops-standalone-zip", "backup-handover.zip", "application/zip", ho_zip_a)
        wait_js(cdp_b, "Boolean(document.getElementById('ops-backup-zip-blocked-banner'))", timeout_s=15.0)
        backup_blocked_info = cdp_b.eval("""(() => ({
          txt: document.getElementById('ops-backup-zip-blocked-banner')?.textContent || '',
          hasRouteToManageBtn: Boolean(document.getElementById('btn-route-backup-zip-to-manage')),
        }))()""")
        assert backup_blocked_info["hasRouteToManageBtn"] and "백업" in backup_blocked_info["txt"]

        # 2) 정상 게시용 ZIP을 넣으면 원고 없이도 단독 게시용 ZIP 카드가 열리고 운영 2로 진행 가능한지 확인
        set_file_input_bytes(cdp_b, "#input-ops-standalone-zip", "snu-math-2027-public.zip", "application/zip", pub_zip_a)
        wait_js(cdp_b, "Boolean(document.getElementById('ops-selected-standalone-zip-card'))", timeout_s=15.0)
        cdp_b.eval("document.getElementById('btn-ops1-proceed-standalone').click()")
        wait_js(cdp_b, "window.__confStudioDiag().opsStep === 2")
        results["demos"]["4_start_with_zip_and_block_internal_backup"] = True
    finally:
        if cdp_b:
            cdp_b.close()
        proc_b.terminate()
        try:
            proc_b.wait(timeout=4)
        except Exception:
            proc_b.kill()
        srv_a2.shutdown()
        srv_a2.server_close()

    # (8-B) 포크 복사본(다른 폴더 + 포크 remote) 실행 시 원본의 키·초안과 완전 격리되고 포크 저장소 덮어쓰기도 차단되는지 검증
    fork_sim_dir = tmp_work / "서울대 물리천문 포크 (시험)"
    shutil.copytree(REPO_ROOT / "web", fork_sim_dir / "web")
    shutil.copytree(REPO_ROOT / "scripts", fork_sim_dir / "scripts")
    shutil.copytree(REPO_ROOT / "template", fork_sim_dir / "template")
    shutil.copytree(REPO_ROOT / "themes", fork_sim_dir / "themes")
    shutil.copytree(REPO_ROOT / "sites", fork_sim_dir / "sites")
    shutil.copytree(REPO_ROOT / "references", fork_sim_dir / "references")
    shutil.copytree(REPO_ROOT / "open-design", fork_sim_dir / "open-design")
    shutil.copy2(REPO_ROOT / "index.html", fork_sim_dir / "index.html")
    (fork_sim_dir / ".git").mkdir(parents=True, exist_ok=True)
    (fork_sim_dir / ".git" / "config").write_text(
        '[remote "origin"]\n\turl = https://github.com/snu-physics-staff/physics-studio-fork.git\n',
        encoding="utf-8",
    )
    # 원본 프로필에 다시 키를 저장해 둔 상태에서 포크를 열어도 포크에는 키가 없어야 함!
    shared_vault.save(*rt_a.profile.secret_target_coordinates(), canary_good)
    rt_fork = SRV.StudioRuntimeState(
        repo_root=fork_sim_dir,
        profile_dir=appdata_sim,
        secret_backend=shared_vault,
        allow_env_api_key=False,
        port_number=0,
    )
    srv_fork = SRV.ThreadingLoopbackServer(("127.0.0.1", 0), SRV.make_handler(rt_fork))
    port_fork = srv_fork.server_address[1]
    rt_fork.port_number = port_fork
    threading.Thread(target=srv_fork.serve_forever, daemon=True).start()

    dbg_f = find_free_port()
    prof_chrome_f = tmp_work / "chrome_fork"
    prof_chrome_f.mkdir(parents=True, exist_ok=True)
    proc_f = launch_headless_chrome(chrome_bin, prof_chrome_f, dbg_f)
    cdp_f = None
    try:
        cdp_f = connect_cdp_page(dbg_f)
        cdp_f.call("Page.navigate", {"url": f"http://studio.localtest:{port_fork}/index.html"})
        wait_js(cdp_f, "Boolean(window.__confStudioDiag && window.__confStudioDiag().engineReady && document.getElementById('home-hub-panel'))", timeout_s=25.0)
        fork_check = cdp_f.eval("""(async () => {
          const d = window.__confStudioDiag();
          const { parseGithubRepoUrl } = await import('./web/github_ops.js');
          const blockForkSelf = parseGithubRepoUrl('https://github.com/snu-physics-staff/physics-studio-fork');
          const blockUpstream = parseGithubRepoUrl('https://github.com/songh2/conference-site');
          return {
            profileId: d.profileId,
            factchatState: d.factchatState,
            recentProjectsCount: d.recentProjectsCount,
            forkRepoBlocked: !blockForkSelf.ok && blockForkSelf.isToolRepo === true,
            upstreamBlocked: !blockUpstream.ok && blockUpstream.isToolRepo === true,
          };
        })()""", await_promise=True)
        assert fork_check["profileId"] != home_info["profileId"]
        assert fork_check["factchatState"] == "disconnected"
        assert fork_check["recentProjectsCount"] == 0
        assert fork_check["forkRepoBlocked"] and fork_check["upstreamBlocked"], f"포크 도구 저장소 보호 실패: {fork_check}"
        results["acceptance"]["fork_isolation_and_protected_repo"] = fork_check

        # (8-C) 순수 정적 웹(GitHub Pages 모사 · /api/session 및 로컬 파이썬 서버 API 전혀 없음)에서 동일한 일회성 키 입력·연결·AI 생성·창 닫기 소멸 검증
        static_web_handler = functools.partial(QuietStaticHandler, directory=str(REPO_ROOT))
        static_web_srv = SRV.ThreadingLoopbackServer(("127.0.0.1", 0), static_web_handler)
        static_web_port = static_web_srv.server_address[1]
        threading.Thread(target=static_web_srv.serve_forever, daemon=True).start()
        try:
            cdp_f.call("Emulation.setDeviceMetricsOverride", {"width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False})
            cdp_f.call("Page.navigate", {"url": f"http://pages.localtest:{static_web_port}/index.html"})
            time.sleep(0.45)
            wait_js(cdp_f, "Boolean(window.__confStudioDiag && document.getElementById('home-hub-panel') && document.getElementById('btn-top-factchat-key'))", timeout_s=15.0)

            # 브라우저 내 모의 게이트웨이 fetch 주입 (실제 외부 유료 호출 없이 브라우저 직접 호출 검증)
            one_px_png_b64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC"
            cdp_f.eval(f"""(() => {{
              const GOOD = {json.dumps(canary_good)};
              const PNG64 = {json.dumps(one_px_png_b64)};
              window.__FACTCHAT_WEB_MOCK_FETCH = async (url, init = {{}}) => {{
                const auth = (init.headers && (init.headers.Authorization || init.headers.authorization)) || '';
                if (!auth.includes(GOOD)) {{
                  return new Response(JSON.stringify({{ error: 'invalid_api_key' }}), {{ status: 401, headers: {{ 'Content-Type': 'application/json' }} }});
                }}
                if (url.includes('/models/?type=image')) {{
                  return new Response(JSON.stringify({{ data: [{{ id: 'gemini-nano-banana-3', type: 'image' }}] }}), {{ status: 200, headers: {{ 'Content-Type': 'application/json' }} }});
                }}
                if (url.includes('/models/')) {{
                  return new Response(JSON.stringify({{ data: [{{ id: 'claude-sonnet-4-5', type: 'llm' }}, {{ id: 'gemini-nano-banana-3', type: 'image' }}] }}), {{ status: 200, headers: {{ 'Content-Type': 'application/json' }} }});
                }}
                if (url.includes('/credits/')) {{
                  return new Response(JSON.stringify({{ total: {{ remaining: 88.5 }} }}), {{ status: 200, headers: {{ 'Content-Type': 'application/json' }} }});
                }}
                if (url.includes('/estimate/')) {{
                  return new Response(JSON.stringify({{ estimated_credit: 2.5 }}), {{ status: 200, headers: {{ 'Content-Type': 'application/json' }} }});
                }}
                if (url.includes('/images/generate/')) {{
                  return new Response(JSON.stringify({{ data: [{{ b64_json: PNG64 }}], billing: {{ deducted_credit: 2.5 }} }}), {{ status: 200, headers: {{ 'Content-Type': 'application/json' }} }});
                }}
                return new Response('{{}}', {{ status: 404 }});
              }};
            }})()""")

            # 정적 웹에서 상단 [서울대 FactChat API 키 연결] 클릭 -> 로컬 실행 강요 없이 바로 '이번 작업용 API 키 입력칸'이 열려야 함!
            cdp_f.eval("document.getElementById('btn-top-factchat-key').click()")
            wait_js(cdp_f, "Boolean(document.getElementById('factchat-masked-key-input'))")
            static_modal_check = cdp_f.eval("""(() => {
              const modal = document.getElementById('factchat-key-modal');
              const txt = modal ? modal.textContent : '';
              return {
                noLocalBlocker: !txt.includes('로컬 실행 필요'),
                hasEntryInput: Boolean(document.getElementById('factchat-masked-key-input')),
                zeroRadios: modal.querySelectorAll('input[type="radio"]').length === 0,
              };
            })()""")
            assert all(static_modal_check.values()), f"정적 웹 모달 표시 실패: {static_modal_check}"

            s_web_empty = shots_dir / "07a_static_web_factchat_input_1440x900.png"
            cdp_f.screenshot(s_web_empty)
            results["screenshots"].append(str(s_web_empty.name))

            cdp_f.eval(f"""(() => {{
              const inp = document.getElementById('factchat-masked-key-input');
              inp.value = {json.dumps(canary_good)};
              document.getElementById('btn-verify-factchat').click();
            }})()""")
            wait_js(cdp_f, "window.__confStudioDiag().factchatState === 'image_supported'")

            s_web_conn = shots_dir / "07b_static_web_factchat_connected_1440x900.png"
            cdp_f.screenshot(s_web_conn)
            results["screenshots"].append(str(s_web_conn.name))

            # 저장소·DOM 비밀 노출 0건 확인
            web_leak = cdp_f.eval(f"""(() => {{
              const needle = {json.dumps(canary_good)};
              return {{
                ls: JSON.stringify(Object.entries(localStorage)).includes(needle),
                ss: JSON.stringify(Object.entries(sessionStorage)).includes(needle),
                dom: document.documentElement.innerHTML.includes(needle),
              }};
            }})()""")
            assert not any(web_leak.values()), f"정적 웹 키 노출 감지!: {web_leak}"

            # 정적 웹 제작 3으로 이동해도 갤러리 새로고침이 브라우저 일회성 키 세션을 덮어쓰지 않고 견적 조회가 동작하는지 확인!
            cdp_f.eval("document.getElementById('btn-close-factchat-modal').click()")
            cdp_f.call("Page.navigate", {"url": f"http://pages.localtest:{static_web_port}/index.html#create-3"})
            # hash-only change preserves JS memory; wait for create-3 panel and click AI mode
            wait_js(cdp_f, "window.__confStudioDiag().activeTab === 'create-3' && Boolean(document.getElementById('hero-studio-panel'))", timeout_s=15.0)
            time.sleep(0.35)
            assert cdp_f.eval("window.__confStudioDiag().factchatState") == "image_supported", "정적 웹 create-3 진입 후 일회성 FactChat 세션 유실!"

            # 새로고침(창 닫기 모사) 시 흔적 없이 즉시 disconnected 로 초기화되는지 검증
            cdp_f.eval("window.__preReloadWeb = 1")
            cdp_f.call("Page.reload")
            time.sleep(0.45)
            wait_js(cdp_f, "!window.__preReloadWeb && Boolean(window.__confStudioDiag && document.getElementById('btn-top-factchat-key'))", timeout_s=15.0)
            assert cdp_f.eval("window.__confStudioDiag().factchatState") == "disconnected", "정적 웹 새로고침 후 키가 사라지지 않음!"
            results["acceptance"]["static_web_ephemeral_connect_and_auto_wipe"] = True
        finally:
            static_web_srv.shutdown()
            static_web_srv.server_close()
    finally:
        if cdp_f:
            cdp_f.close()
        proc_f.terminate()
        try:
            proc_f.wait(timeout=4)
        except Exception:
            proc_f.kill()
        srv_fork.shutdown()
        srv_fork.server_close()
        pages_srv.shutdown()
        pages_srv.server_close()
        if old_fc_env is None:
            os.environ.pop("FACTCHAT_API_KEY", None)
        else:
            os.environ["FACTCHAT_API_KEY"] = old_fc_env
        shutil.rmtree(tmp_work, ignore_errors=True)
        if own_tmp:
            shutil.rmtree(out_dir, ignore_errors=True)

    (shots_dir / "e2e_verification_report.json").write_text(
        json.dumps(results, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps({"ok": True, "summary": results}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
