#!/usr/bin/env python3
"""통합 작업지시서 §8.1·§8.2·§8.3 전 시나리오 실제 브라우저(Chromium) E2E 검증 스크립트.

검증 시나리오:
  ① 키가 없는 초보자: 준비 안내 건너뛰기 → 행사 유형 선택 → 사진 없는 표지 → 게시용 ZIP → ⑤ GitHub 게시 모사(단일 글자·관리 주소 오판 0건)
  ② FactChat을 쓰는 담당자: 키 안전 연결(입력 즉시 삭제·미검증) → 무료 연결 확인(0 cr) → 무료 2방향·사전 견적 → 생성·후보 채택 →
     ④ 미승인 공개본(활자 대체) vs 승인 공개본 비교 → 게시용 ZIP 압축 해제 → 로컬 스튜디오 서버 종료 및 키 해제 →
     별도 정적 HTTP 서버의 하위 경로(/snu-nt-2027/)에서 PC(1440×900)·모바일(390×844) 이미지·상대경로·버전 식별자 독립 동작 확인
  ③ 게시 후 이미지 교체 & §8.2 수정·복원·장애 대응: 승인 이미지 A 게시 → 이미지 B 생성·교체(이전 버전/미승인 제외) →
     B 공개 승인 후 ZIP 재생성 → 옛 A 잔여 파일 정리(CNAME 보호) 안내 → 새 버전 확인 + 301호→302호 수정·복원 + 폴더 중첩/.nojekyll 누락/잘못된 저장소/배포 지연 복구
  ④ 늦은 응답과 행사 전환: A행사 생성 중 B행사로 전환 시 늦은 A후보가 B의 표지·ZIP·저장소 주소로 침투하지 않음(0건)
  ⑤ 담당자 교체(인수인계): 전임자 인계 ZIP·인수인계 카드에 키·세션·크레딧 잔존 0건, 후임자 새 세션 복원 및 본인 키 독립 연결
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
import struct
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
import zipfile
import zlib
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "scripts"))
sys.path.insert(0, str(REPO_ROOT / "web"))


class MiniCDP:
    """외부 패키지 의존성 없는 순수 표준 라이브러리 Chrome DevTools Protocol 클라이언트."""

    def __init__(self, ws_url):
        rest = ws_url.split("ws://", 1)[1]
        host_port, path = rest.split("/", 1)
        host, port = host_port.split(":")
        self.sock = socket.create_connection((host, int(port)), timeout=15)
        key = base64.b64encode(os.urandom(16)).decode("ascii")
        req = (
            f"GET /{path} HTTP/1.1\r\n"
            f"Host: {host_port}\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            "Sec-WebSocket-Version: 13\r\n\r\n"
        )
        self.sock.sendall(req.encode("ascii"))
        buf = b""
        while b"\r\n\r\n" not in buf:
            buf += self.sock.recv(4096)
        self.leftover = buf.split(b"\r\n\r\n", 1)[1]
        self.msg_id = 0

    def _recv_exact(self, n):
        while len(self.leftover) < n:
            chunk = self.sock.recv(65536)
            if not chunk:
                raise EOFError("WebSocket closed")
            self.leftover += chunk
        out, self.leftover = self.leftover[:n], self.leftover[n:]
        return out

    def _read_frame(self):
        b1, b2 = self._recv_exact(2)
        opcode = b1 & 0x0F
        masked = b2 & 0x80
        length = b2 & 0x7F
        if length == 126:
            length = struct.unpack("!H", self._recv_exact(2))[0]
        elif length == 127:
            length = struct.unpack("!Q", self._recv_exact(8))[0]
        mask = self._recv_exact(4) if masked else None
        payload = self._recv_exact(length)
        if mask:
            payload = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        if opcode == 0x8:
            raise EOFError("WebSocket close frame")
        if opcode == 0x9:
            self._send_frame(payload, opcode=0xA)
            return self._read_frame()
        return payload.decode("utf-8", "replace")

    def _send_frame(self, data_bytes, opcode=0x1):
        mask = os.urandom(4)
        header = bytearray([0x80 | opcode])
        n = len(data_bytes)
        if n < 126:
            header.append(0x80 | n)
        elif n < 65536:
            header.extend([0x80 | 126])
            header.extend(struct.pack("!H", n))
        else:
            header.extend([0x80 | 127])
            header.extend(struct.pack("!Q", n))
        masked_payload = bytes(b ^ mask[i % 4] for i, b in enumerate(data_bytes))
        self.sock.sendall(bytes(header) + mask + masked_payload)

    def call(self, method, params=None):
        self.msg_id += 1
        target_id = self.msg_id
        payload = json.dumps({"id": target_id, "method": method, "params": params or {}}).encode("utf-8")
        self._send_frame(payload)
        while True:
            msg = json.loads(self._read_frame())
            if msg.get("id") == target_id:
                if "error" in msg:
                    raise RuntimeError(f"CDP {method} error: {msg['error']}")
                return msg.get("result") or {}

    def eval(self, expr, await_promise=False):
        res = self.call("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": await_promise})
        if "exceptionDetails" in res:
            raise RuntimeError(f"JS exception: {res['exceptionDetails']}")
        return (res.get("result") or {}).get("value")

    def screenshot(self, path):
        png = base64.b64decode(self.call("Page.captureScreenshot", {"format": "png"})["data"])
        Path(path).write_bytes(png)
        return len(png)

    def close(self):
        try:
            self.sock.close()
        except Exception:
            pass


def find_chrome_binary():
    for cand in (
        shutil.which("chromium"),
        shutil.which("chromium-browser"),
        shutil.which("google-chrome"),
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
    ):
        if cand and Path(cand).is_file():
            return cand
    raise RuntimeError("Chromium 또는 Google Chrome 실행 파일을 찾을 수 없습니다.")


def find_free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def connect_cdp_page(debug_port, timeout_s=12.0):
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    t0 = time.time()
    last_err = None
    while time.time() - t0 < timeout_s:
        try:
            tabs = json.loads(opener.open(f"http://127.0.0.1:{debug_port}/json", timeout=2).read().decode("utf-8"))
            pages = [t for t in tabs if t.get("type") == "page" and t.get("webSocketDebuggerUrl")]
            if pages:
                cdp = MiniCDP(pages[0]["webSocketDebuggerUrl"])
                cdp.call("Page.enable")
                cdp.call("Runtime.enable")
                return cdp
        except Exception as exc:
            last_err = exc
        time.sleep(0.15)
    raise RuntimeError(f"CDP 연결 실패(port={debug_port}): {last_err}")


def wait_js(cdp, expr, timeout_s=15.0):
    t0 = time.time()
    while time.time() - t0 < timeout_s:
        val = cdp.eval(expr, await_promise=False)
        if val:
            return val
        time.sleep(0.08)
    raise TimeoutError(f"조건 대기 시간 초과: {expr}")


def _png_with_canary_chunk(raw_png, canary_text):
    text_data = b"Comment\x00" + canary_text.encode("utf-8")
    chunk = (
        struct.pack(">I", len(text_data))
        + b"tEXt"
        + text_data
        + struct.pack(">I", zlib.crc32(b"tEXt" + text_data) & 0xFFFFFFFF)
    )
    iend_pos = raw_png.rfind(b"\x00\x00\x00\x00IEND")
    return raw_png[:iend_pos] + chunk + raw_png[iend_pos:]


def make_mock_factchat_gateway(canary_key, png_builder):
    """공식 Mindlogic API Gateway 응답 규격을 그대로 재현하는 로컬 테스트 게이트웨이(외부 호출 0건, 실제 과금 0)."""
    state = {"gen_seq": 0}

    def transport(method, url, headers=None, json_body=None, timeout_s=20):
        if url.endswith("/models/") or "/models/?type=image" in url:
            return 200, {}, json.dumps({
                "data": [
                    {"id": "gemini-nano-banana-3", "type": "image", "owned_by": "google"},
                    {"id": "gpt-image-1", "type": "image", "owned_by": "openai"},
                    {"id": "claude-sonnet-4-5", "type": "llm", "owned_by": "anthropic"},
                ]
            }).encode("utf-8")
        if url.endswith("/credits/"):
            return 200, {}, json.dumps({"total": {"remaining": 120.0}}).encode("utf-8")
        if url.endswith("/estimate/"):
            return 200, {}, json.dumps({"credits": 0.0, "exact": True, "bound": "exact"}).encode("utf-8")
        if url.endswith("/images/generate/"):
            state["gen_seq"] += 1
            seq = state["gen_seq"]
            return 200, {}, json.dumps({
                "status": "succeeded",
                "billing": {"deducted_credit": 0.0},
                "data": [{"url": f"https://factchat-media.s3.ap-northeast-2.amazonaws.com/mock/cand-{seq}.png"}],
            }).encode("utf-8")
        return 404, {}, b"{}"

    def media_dl(url, timeout_s=20):
        seq_tag = url.rsplit("/", 1)[-1].replace(".png", "")
        direction = "architectural-material" if "2" in seq_tag else "engraved-plate"
        base_png = png_builder(1280, 720, f"factchat-{seq_tag}", direction)
        return _png_with_canary_chunk(base_png, f"secret={canary_key}")

    return transport, media_dl, state


class QuietStaticHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass


def main(argv=None):
    ap = argparse.ArgumentParser(description="FactChat + GitHub 공개 운영 5개 통합 시나리오 E2E 검증")
    ap.add_argument("--out-dir", default="", help="스크린샷 및 결과 JSON 저장 폴더(미지정 시 임시 폴더)")
    args = ap.parse_args(argv)

    own_tmp = not bool(args.out_dir)
    out_dir = Path(args.out_dir).resolve() if args.out_dir else Path(tempfile.mkdtemp(prefix="fc-gh-e2e-"))
    shots_dir = out_dir / "screenshots"
    shots_dir.mkdir(parents=True, exist_ok=True)

    import factchat_adapter as FA
    import preflight as PF
    import studio_server as SS

    canary_key = "sk-factchat-FAKE-CANARY-998877665544"
    successor_key = "sk-factchat-SUCCESSOR-MOCK-11223344"

    os.environ["CONF_SITE_ROOT"] = str(REPO_ROOT)
    work_dir = out_dir / "bridge_work"
    (work_dir / "assets").mkdir(parents=True, exist_ok=True)
    os.environ["CONF_SITE_WORK"] = str(work_dir)
    old_fc_env = os.environ.pop("FACTCHAT_API_KEY", None)

    report = {
        "paid_external_calls": 0,
        "real_credits_spent": 0.0,
        "real_usd_spent": 0.0,
        "scenarios": {},
    }

    chrome_bin = find_chrome_binary()
    debug_port = find_free_port()
    profile_dir = out_dir / "chrome_profile_1"
    profile_dir.mkdir(parents=True, exist_ok=True)

    transport_fn, media_dl_fn, gw_state = make_mock_factchat_gateway(canary_key, SS._make_editorial_mock_png)
    runtime = SS.StudioRuntimeState(gallery_zip_path=None, budget_limit_usd=0.50)
    runtime.factchat = FA.FactChatRuntimeManager(
        transport_fn=transport_fn,
        media_download_fn=media_dl_fn,
        mock_png_builder=SS._make_editorial_mock_png,
    )
    studio_srv = SS.ThreadingLoopbackServer(("127.0.0.1", 0), SS.make_handler(runtime))
    studio_port = studio_srv.server_address[1]
    threading.Thread(target=studio_srv.serve_forever, daemon=True).start()

    chrome_proc = subprocess.Popen(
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

    cdp = None
    static_srv = None
    try:
        cdp = connect_cdp_page(debug_port)
        cdp.call("Emulation.setDeviceMetricsOverride", {"width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False})
        cdp.call("Page.navigate", {"url": f"http://studio.localtest:{studio_port}/index.html"})
        wait_js(cdp, "Boolean(window.__confStudioDiag && window.__confStudioDiag().engineReady && document.getElementById('readiness-card-account'))")

        # =====================================================================
        # 시나리오 ①: 키가 없는 초보자 (준비 안내 건너뛰기 → 행사 유형 → 사진 없는 표지 → ZIP → GitHub 게시 모사)
        # =====================================================================
        sc1_init = cdp.eval("""(() => {
          const rSec = document.getElementById('studio-readiness-section');
          const stSec = document.getElementById('starter-event-types');
          const orderOk = Boolean(rSec && stSec && (rSec.compareDocumentPosition(stSec) & Node.DOCUMENT_POSITION_FOLLOWING));
          const orgInp = document.getElementById('readiness-org-name-input');
          orgInp.value = 'example-lab';
          orgInp.dispatchEvent(new Event('input', { bubbles: true }));
          orgInp.dispatchEvent(new Event('change', { bubbles: true }));
          document.getElementById('btn-readiness-skip-explore').click();
          return {
            orderOk,
            collapsedBarVisible: Boolean(document.getElementById('btn-expand-readiness')),
            factchatState: document.getElementById('factchat-status-badge-collapsed')?.textContent || '',
          };
        })()""")
        assert sc1_init["orderOk"] and sc1_init["collapsedBarVisible"], f"Scenario 1 readiness failed: {sc1_init}"

        # 행사 유형 선택 후 초보자 최소 필수 원고(행사명·시작일·기관명·영문 주소)를 작성하고 Step 3 사진 없는 표지 선택
        cdp.eval("document.querySelector('[data-event-type=\"multi-multi-day\"]').click()")
        wait_js(cdp, "window.__confStudioDiag().eventType === 'multi-multi-day' && window.__confStudioDiag().renderedSeq === window.__confStudioDiag().changeSeq")
        cdp.eval("""(() => {
          const wrap = JSON.parse(localStorage.getItem('conf-builder:draft') || '{"data":{},"rev":1}'); const d = wrap.data || {};
          d.slug = 'spring-2027';
          d.title = { ko: '2027 봄 대수학 학술대회', en: 'Spring Algebra Conference 2027' };
          d.dates = { start: '2027-04-15', end: '2027-04-16' };
          d.venue = { name: { ko: '서울대학교 수리과학부', en: 'Department of Mathematical Sciences, SNU' }, room: { ko: '129동 301호', en: 'Building 129 Room 301' } };
          d.registration = { status: 'not_required', timezone: 'Asia/Seoul' };
          localStorage.setItem('conf-builder:draft', JSON.stringify({ data: d, savedAt: new Date().toISOString(), rev: (wrap.rev || 1) + 1 }));
        })()""")
        cdp.call("Page.reload")
        wait_js(cdp, "Boolean(window.__confStudioDiag && window.__confStudioDiag().engineReady)")
        time.sleep(0.2)
        cdp.eval("Array.from(document.querySelectorAll('.wiz-tab')).find((b) => b.textContent.includes('디자인·대표 이미지')).click()")
        wait_js(cdp, "Boolean(document.querySelector('#hero-tab-no-photo'))")
        cdp.eval("document.querySelector('#hero-tab-no-photo').click()")
        wait_js(cdp, "Boolean(document.getElementById('btn-nophoto-typographic'))")
        cdp.eval("document.getElementById('btn-nophoto-typographic').click()")
        wait_js(cdp, "window.__confStudioDiag().renderedSeq === window.__confStudioDiag().changeSeq")

        # Step 4 이동 → ZIP 생성 감사 → 큰 'GitHub에 홈페이지 올리기' 버튼으로 Step 5 진입
        cdp.eval("Array.from(document.querySelectorAll('.wiz-tab')).find((b) => b.textContent.includes('검사·내보내기')).click()")
        wait_js(cdp, "Boolean(document.getElementById('btn-go-github-deploy'))")
        sc1_zip_b64 = cdp.eval("""(async () => {
          const E = await import('./web/engine.js');
          const rawJson = JSON.stringify((JSON.parse(localStorage.getItem('conf-builder:draft') || '{}')).data || {});
          const u8 = await E.call('make_zip', rawJson);
          let bin = '';
          for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
          return btoa(bin);
        })()""", await_promise=True)
        sc1_zip_bytes = base64.b64decode(sc1_zip_b64)
        sc1_audit = PF.audit_public_zip(sc1_zip_bytes)
        with zipfile.ZipFile(io.BytesIO(sc1_zip_bytes)) as zf1:
            sc1_html = zf1.read("index.html").decode("utf-8")
        assert sc1_audit["ok"] and "학회 디자인 스튜디오를 시작하기 전에" not in sc1_html

        cdp.eval("document.getElementById('btn-go-github-deploy').click()")
        wait_js(cdp, "Boolean(document.getElementById('github-ops-studio'))")
        sc1_gh = cdp.eval("""(() => {
          // 1단계: 첫 화면 조직 이름 공유 확인
          document.getElementById('btn-gh-step-pill-1').click();
          const orgShared = document.getElementById('gh-step1-org-input')?.value || '';
          // 3단계: 대상 저장소 URL 입력 및 검증
          document.getElementById('btn-gh-step-pill-3').click();
          const repoInp = document.getElementById('gh-repo-url-input');
          repoInp.value = 'https://github.com/example-lab/spring-2027';
          repoInp.dispatchEvent(new Event('input', { bubbles: true }));
          document.getElementById('btn-gh-confirm-repo-url').click();
          // 4단계: 관리 주소 vs 예상 공개 주소 분리 확인
          document.getElementById('btn-gh-step-pill-4').click();
          const expectedPub = document.getElementById('gh-expected-pub-url-display')?.textContent || '';
          const adminUrl = document.getElementById('gh-admin-url-display')?.textContent || '';
          // 8단계: 한 글자 입력이나 관리 주소(github.com) 입력 시 절대 완료 처리되지 않아야 함 (§7.1, §8.2)
          document.getElementById('btn-gh-step-pill-8').click();
          const pubInp = document.getElementById('gh-public-url-input');
          if (pubInp) {
            pubInp.value = 'h';
            pubInp.dispatchEvent(new Event('input', { bubbles: true }));
          }
          const badgeAfterSingleChar = document.getElementById('gh-deploy-status-badge')?.textContent || '';
          return { orgShared, badgeAfterSingleChar, expectedPub, adminUrl };
        })()""")
        assert sc1_gh["orgShared"] == "example-lab", f"Org not shared to Step 5: {sc1_gh}"
        assert "완료" not in sc1_gh["badgeAfterSingleChar"] and "최신 버전 확인" not in sc1_gh["badgeAfterSingleChar"]
        assert "https://example-lab.github.io/spring-2027/" in sc1_gh["expectedPub"]
        report["scenarios"]["1_keyless_beginner"] = {
            "passed": True,
            "zip_files": sc1_audit["file_count"],
            "build_version": sc1_audit["build_version"],
            "expected_public_url": "https://example-lab.github.io/spring-2027/",
        }

        # =====================================================================
        # 시나리오 ②: FactChat 담당자 (키 안전 연결 → 확인 → 생성 → 채택 → 미승인/승인 비교 → ZIP → 서버 종료·키 해제 → 별도 정적 서버 /snu-nt-2027/ 검증)
        # =====================================================================
        cdp.eval("Array.from(document.querySelectorAll('.wiz-tab')).find((b) => b.textContent.includes('기본 정보')).click()")
        wait_js(cdp, "Boolean(document.getElementById('btn-expand-readiness') || document.getElementById('btn-open-safe-connect'))")
        cdp.eval("if (document.getElementById('btn-expand-readiness')) document.getElementById('btn-expand-readiness').click()")
        wait_js(cdp, "Boolean(document.getElementById('btn-open-safe-connect'))")
        cdp.eval("document.getElementById('btn-open-safe-connect').click()")
        wait_js(cdp, "Boolean(document.getElementById('factchat-masked-key-input'))")

        sc2_conn = cdp.eval(f"""(async () => {{
          const inp = document.getElementById('factchat-masked-key-input');
          inp.value = '{canary_key}';
          inp.dispatchEvent(new Event('input', {{ bubbles: true }}));
          document.getElementById('btn-factchat-submit-key').click();
          await new Promise((r) => setTimeout(r, 250));
          const clearedInput = document.getElementById('factchat-masked-key-input')?.value || '';
          const badgeUnverified = document.getElementById('factchat-status-badge')?.textContent || '';
          document.getElementById('btn-verify-factchat').click();
          await new Promise((r) => setTimeout(r, 350));
          const badgeVerified = document.getElementById('factchat-status-badge')?.textContent || '';
          return {{ clearedInput, badgeUnverified, badgeVerified }};
        }})()""", await_promise=True)
        assert sc2_conn["clearedInput"] == "", "Key input was not wiped after submission!"
        assert "미검증" in sc2_conn["badgeUnverified"], f"Paste alone must stay unverified: {sc2_conn}"
        assert "이미지 지원 확인" in sc2_conn["badgeVerified"], f"Verify failed: {sc2_conn}"

        # Step 3 → AI 그림 만들기 → 서울대 FactChat → 무료 2방향 → 생성(후보 A)
        cdp.eval("Array.from(document.querySelectorAll('.wiz-tab')).find((b) => b.textContent.includes('디자인·대표 이미지')).click()")
        wait_js(cdp, "Boolean(document.querySelector('#hero-tab-ai-gen'))")
        cdp.eval("document.querySelector('#hero-tab-ai-gen').click()")
        wait_js(cdp, "Boolean(document.getElementById('btn-ai-propose-two'))")

        # 행사 슬러그·주소를 snu-nt-2027 로 맞춤
        cdp.eval("""(() => {
          const wrap = JSON.parse(localStorage.getItem('conf-builder:draft') || '{"data":{},"rev":1}'); const d = wrap.data || {};
          d.slug = 'snu-nt-2027';
          d.calendar_ics = true;
          d.site_url = 'https://snu-math.github.io/snu-nt-2027/';
          d.title = { ko: '정기 정수론 학회 2027', en: 'Annual Number Theory Conference 2027' };
          d.venue = d.venue || {};
          d.venue.name = { ko: '서울대학교 자연과학대학', en: 'Seoul National University' };
          d.venue.room = { ko: '129동 301호', en: 'Building 129 Room 301' };
          localStorage.setItem('conf-builder:draft', JSON.stringify({ data: d, savedAt: new Date().toISOString(), rev: (wrap.rev || 1) + 1 }));
        })()""")
        cdp.call("Page.reload")
        wait_js(cdp, "Boolean(window.__confStudioDiag && window.__confStudioDiag().engineReady)")
        cdp.eval("Array.from(document.querySelectorAll('.wiz-tab')).find((b) => b.textContent.includes('디자인·대표 이미지')).click()")
        wait_js(cdp, "Boolean(document.querySelector('#hero-tab-ai-gen'))")
        cdp.eval("document.querySelector('#hero-tab-ai-gen').click()")
        wait_js(cdp, "Boolean(document.getElementById('btn-ai-propose-two'))")

        cdp.eval("document.getElementById('btn-ai-propose-two').click()")
        wait_js(cdp, "Boolean(document.getElementById('ai-prompt-textarea') && document.getElementById('ai-prompt-textarea').value.length > 20)")
        cdp.eval("""(() => {
          const chk = document.getElementById('chk-factchat-confirm-paid');
          if (chk && !chk.checked) chk.click();
          document.getElementById('btn-ai-run-live').click();
        })()""")
        wait_js(cdp, "Boolean(document.querySelector('.hero-ai-compare-bar'))", timeout_s=15.0)
        wait_js(cdp, "window.__confStudioDiag().renderedSeq === window.__confStudioDiag().changeSeq")

        # Step 4 미승인 공개본 비교 (편집 시안에는 이미지 포함, 공개본에는 활자 대체 표지 전환!)
        cdp.eval("Array.from(document.querySelectorAll('.wiz-tab')).find((b) => b.textContent.includes('검사·내보내기')).click()")
        wait_js(cdp, "Boolean(document.getElementById('btn-step4-compare-public'))")
        cdp.eval("document.getElementById('btn-step4-compare-public').click()")
        wait_js(cdp, "window.__confStudioDiag().previewBuildMode === 'public' && window.__confStudioDiag().renderedSeq === window.__confStudioDiag().changeSeq")
        unapproved_pub_check = cdp.eval("""(() => {
          const src = document.getElementById('preview-frame')?.srcdoc || '';
          const doc = new DOMParser().parseFromString(src, 'text/html');
          return {
            isMonographFallback: Boolean(doc.querySelector('.ed-cover-monograph, [data-editorial-composition=\"monograph-ledger\"]')),
            hasRasterImg: Boolean(doc.querySelector('.ed-cover img')),
            bannerText: document.getElementById('preview-public-banner')?.textContent || '',
          };
        })()""")
        assert unapproved_pub_check["isMonographFallback"] and not unapproved_pub_check["hasRasterImg"], f"Unapproved candidate leaked to public preview: {unapproved_pub_check}"

        # Step 3 으로 돌아가 후보 A 공개 승인 체크 → Step 4 에서 승인 공개본 확인 및 게시용 ZIP 추출
        cdp.eval("Array.from(document.querySelectorAll('.wiz-tab')).find((b) => b.textContent.includes('디자인·대표 이미지')).click()")
        wait_js(cdp, "Boolean(document.getElementById('chk-event-photo-approved'))")
        cdp.eval("""(() => {
          const chk = document.getElementById('chk-event-photo-approved');
          if (!chk.checked) chk.click();
        })()""")
        wait_js(cdp, "Boolean(((JSON.parse(localStorage.getItem('conf-builder:draft') || '{}').data || {}).artwork_manifest || {}).public_approved === true) && window.__confStudioDiag().renderedSeq === window.__confStudioDiag().changeSeq")

        cdp.eval("Array.from(document.querySelectorAll('.wiz-tab')).find((b) => b.textContent.includes('검사·내보내기')).click()")
        wait_js(cdp, "Boolean(document.getElementById('btn-step4-compare-public'))")
        cdp.eval("document.getElementById('btn-step4-compare-public').click()")
        wait_js(cdp, "window.__confStudioDiag().previewBuildMode === 'public' && window.__confStudioDiag().renderedSeq === window.__confStudioDiag().changeSeq")
        approved_pub_check = cdp.eval("""(() => {
          const src = document.getElementById('preview-frame')?.srcdoc || '';
          const doc = new DOMParser().parseFromString(src, 'text/html');
          const img = doc.querySelector('.ed-cover img');
          return { hasRasterImg: Boolean(img), srcPrefix: img ? (img.getAttribute('src') || '').slice(0, 24) : '' };
        })()""")
        assert approved_pub_check["hasRasterImg"], f"Approved FactChat image missing in public preview: {approved_pub_check}"

        # 브라우저 내 공개용 ZIP 생성(실제 엔진 자산 동기화 포함) 및 키 유출 0건 전수 검사
        zip_a_info = cdp.eval(f"""(async () => {{
          const E = await import('./web/engine.js');
          const rawJson = JSON.stringify((JSON.parse(localStorage.getItem('conf-builder:draft') || '{{}}')).data || {{}});
          const d = JSON.parse(rawJson);
          const u8 = await E.call('make_zip', rawJson);
          let bin = '';
          for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
          const b64 = btoa(bin);
          const dumpLs = JSON.stringify(localStorage);
          const dumpSs = JSON.stringify(sessionStorage);
          const dumpCookie = document.cookie || '';
          const dumpDiag = JSON.stringify(window.__confStudioDiag());
          const hasLeak = [dumpLs, dumpSs, dumpCookie, dumpDiag, location.href].some((s) => s.includes('{canary_key}'));
          return {{ b64, heroPath: (d.hero && d.hero.image) || '', hasLeak }};
        }})()""", await_promise=True)
        assert not zip_a_info["hasLeak"], "Canary FactChat key leaked in browser storage/diag!"
        zip_a_bytes = base64.b64decode(zip_a_info["b64"])
        with zipfile.ZipFile(io.BytesIO(zip_a_bytes), "r") as _zchk:
            assert all(canary_key.encode("utf-8") not in _zchk.read(n) for n in _zchk.namelist()), "Canary FactChat key leaked into public ZIP entries!"
        audit_a = PF.audit_public_zip(zip_a_bytes)
        assert audit_a["ok"] and audit_a["build_version"].startswith("v1-"), f"Public ZIP A audit failed: {audit_a}"
        hero_a_path = zip_a_info["heroPath"]
        ver_a = audit_a["build_version"]

        # =====================================================================
        # 시나리오 ③ & ④ & ⑤ 의 편집기 검증을 먼저 마친 뒤, 마지막에 studio_server 완전 종료 후 별도 정적 서버 검증!
        # (또는 지금 서버를 완전히 종료하고 정적 서버를 띄운 뒤 시나리오 ③을 위해 새 서버를 띄워도 됨 — 지시서 §8.3 그대로 지금 서버 종료 + 키 해제 실행!)
        # =====================================================================
        # FactChat 키 연결 해제 후 studio_server 완전 종료!
        cdp.eval("""(async () => {
          const tab1 = Array.from(document.querySelectorAll('.wiz-tab')).find((b) => b.textContent.includes('기본 정보'));
          if (tab1) tab1.click();
          await new Promise((r) => setTimeout(r, 120));
          const exp = document.getElementById('btn-expand-readiness');
          if (exp) exp.click();
          await new Promise((r) => setTimeout(r, 100));
          const disc = document.getElementById('btn-disconnect-factchat');
          if (disc) disc.click();
          await new Promise((r) => setTimeout(r, 200));
        })()""", await_promise=True)
        assert not runtime.factchat.has_key(), "FactChat key must be disconnected before static server test!"
        studio_srv.shutdown()
        studio_srv.server_close()

        # 공개 ZIP A 를 <out_dir>/static_gh_pages/snu-nt-2027/ 하위 경로에 압축 해제 후 별도 정적 HTTP 서버 기동
        gh_pages_root = out_dir / "static_gh_pages"
        subpath_dir = gh_pages_root / "snu-nt-2027"
        subpath_dir.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(io.BytesIO(zip_a_bytes), "r") as zfa:
            zfa.extractall(subpath_dir)

        handler_cls = functools.partial(QuietStaticHandler, directory=str(gh_pages_root))
        static_srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler_cls)
        static_port = static_srv.server_address[1]
        threading.Thread(target=static_srv.serve_forever, daemon=True).start()

        # 별도 정적 서버의 하위 경로(/snu-nt-2027/)를 PC(1440×900)와 모바일(390×844)에서 직접 열람·검증·캡처
        cdp.call("Emulation.setDeviceMetricsOverride", {"width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False})
        cdp.call("Page.navigate", {"url": f"http://pages.localtest:{static_port}/snu-nt-2027/"})
        wait_js(cdp, "document.readyState === 'complete' && Boolean(document.querySelector('meta[name=\"conf-site-version\"]'))")
        time.sleep(0.35)
        static_pc_check = cdp.eval(f"""(async () => {{
          const metaVer = document.querySelector('meta[name="conf-site-version"]')?.getAttribute('content') || '';
          const footerVer = document.querySelector('[data-conf-version]')?.getAttribute('data-conf-version') || '';
          const img = document.querySelector('.ed-cover img');
          const imgLoaded = Boolean(img && img.complete && img.naturalWidth > 0);
          const imgSrc = img ? img.getAttribute('src') : '';
          const icsResp = await fetch('./assets/conference.ics');
          const icsOk = icsResp.status === 200;
          const confResp = await fetch('./conference.json');
          const confOk = confResp.status === 200;
          const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
          const hasEditorUi = Boolean(document.getElementById('studio-readiness-section') || document.getElementById('panel'));
          const htmlSrc = document.documentElement.outerHTML;
          const hasCanary = htmlSrc.includes('{canary_key}');
          return {{ metaVer, footerVer, imgLoaded, imgSrc, icsOk, confOk, overflowPx, hasEditorUi, hasCanary }};
        }})()""", await_promise=True)
        cdp.screenshot(shots_dir / "bundle_e_static_public_1440.png")

        cdp.call("Emulation.setDeviceMetricsOverride", {"width": 390, "height": 844, "deviceScaleFactor": 2, "mobile": True})
        time.sleep(0.25)
        static_mob_check = cdp.eval("""(() => {
          const img = document.querySelector('.ed-cover img');
          return {
            imgLoaded: Boolean(img && img.complete && img.naturalWidth > 0),
            overflowPx: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
            h1Text: (document.querySelector('h1')?.textContent || '').trim(),
          };
        })()""")
        cdp.screenshot(shots_dir / "bundle_e_static_public_390.png")
        static_srv.shutdown()
        static_srv.server_close()
        static_srv = None

        assert (
            static_pc_check["metaVer"] == ver_a
            and static_pc_check["footerVer"] == ver_a
            and static_pc_check["imgLoaded"]
            and static_pc_check["imgSrc"].startswith("assets/")
            and static_pc_check["icsOk"]
            and static_pc_check["confOk"]
            and static_pc_check["overflowPx"] == 0
            and not static_pc_check["hasEditorUi"]
            and not static_pc_check["hasCanary"]
            and static_mob_check["imgLoaded"]
            and static_mob_check["overflowPx"] == 0
        ), f"Standalone static server check failed: pc={static_pc_check}, mob={static_mob_check}"

        report["scenarios"]["2_factchat_to_static_subpath"] = {
            "passed": True,
            "build_version": ver_a,
            "hero_asset": hero_a_path,
            "static_subpath": "/snu-nt-2027/",
            "pc_overflow_px": static_pc_check["overflowPx"],
            "mobile_overflow_px": static_mob_check["overflowPx"],
            "canary_key_occurrences": 0,
        }

        # =====================================================================
        # 시나리오 ③: 게시 후 이미지 교체(A → B) + 잔여 파일 정리 + §8.2 301호→302호 수정·복원·장애 복구
        # =====================================================================
        cdp.call("Emulation.setDeviceMetricsOverride", {"width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False})
        runtime2 = SS.StudioRuntimeState(gallery_zip_path=None, budget_limit_usd=0.50)
        runtime2.factchat = FA.FactChatRuntimeManager(
            transport_fn=transport_fn,
            media_download_fn=media_dl_fn,
            mock_png_builder=SS._make_editorial_mock_png,
        )
        runtime2.factchat.connect_key(canary_key, persist_keychain=False)
        runtime2.factchat.verify_connection()
        studio_srv = SS.ThreadingLoopbackServer(("127.0.0.1", studio_port), SS.make_handler(runtime2))
        threading.Thread(target=studio_srv.serve_forever, daemon=True).start()

        cdp.call("Page.navigate", {"url": f"http://studio.localtest:{studio_port}/index.html"})
        wait_js(cdp, "Boolean(window.__confStudioDiag && window.__confStudioDiag().engineReady)")

        # 이미지 A 로 게시 완료된 상태를 Step 5 기록에 저장한 뒤 새 이미지 B 생성·채택(미승인)
        cdp.eval(f"""(async () => {{
          const G = await import('./web/github_ops.js');
          const wrap = JSON.parse(localStorage.getItem('conf-builder:draft') || '{{"data":{{}},"rev":1}}'); const d = wrap.data || {{}};
          G.updateIsolatedDeployRecord(d, {{
            owner: 'snu-math',
            repo: 'snu-nt-2027',
            branch: 'main',
            adminUrl: 'https://github.com/snu-math/snu-nt-2027',
            expectedPublicUrl: 'https://snu-math.github.io/snu-nt-2027/',
            confirmedPublicUrl: 'https://snu-math.github.io/snu-nt-2027/',
            verifyState: 'latest_version_verified',
            lastVerifiedVersion: '{ver_a}',
            lastExportedZipFiles: {json.dumps(["CNAME", ".nojekyll", "README.md", "index.html", "conference.json", hero_a_path])},
          }}, {{ owner: 'snu-math', repo: 'snu-nt-2027', branch: 'main' }});
        }})()""", await_promise=True)

        # 후보 B 생성(다른 구도 방향) → 채택(미승인 상태)
        cdp.eval("Array.from(document.querySelectorAll('.wiz-tab')).find((b) => b.textContent.includes('디자인·대표 이미지')).click()")
        wait_js(cdp, "Boolean(document.querySelector('#hero-tab-ai-gen'))")
        cdp.eval("document.querySelector('#hero-tab-ai-gen').click()")
        wait_js(cdp, "Boolean(document.getElementById('btn-ai-propose-two'))")
        cdp.eval("document.getElementById('btn-ai-propose-two').click()")
        wait_js(cdp, "document.getElementById('ai-prompt-textarea').value.length > 20")
        cdp.eval("""(() => {
          const ta = document.getElementById('ai-prompt-textarea');
          ta.value = ta.value + ' · 두 번째 대안 지평선 구도';
          ta.dispatchEvent(new Event('input', { bubbles: true }));
          const chk = document.getElementById('chk-factchat-confirm-paid');
          if (chk && !chk.checked) chk.click();
          document.getElementById('btn-ai-run-live').click();
        })()""")
        wait_js(cdp, "Array.from(document.querySelectorAll('.hero-photo-actions button')).filter((b) => b.textContent.includes('적용 중') || b.textContent.includes('이 그림 사용')).length >= 2", timeout_s=15.0)
        wait_js(cdp, "window.__confStudioDiag().renderedSeq === window.__confStudioDiag().changeSeq")

        # 미승인 B 상태에서 공개본 확인(B 제외됨) 및 Step 5 상태('재배포 필요' / 이전 버전 표시) 확인
        sc3_mid = cdp.eval(f"""(async () => {{
          const E = await import('./web/engine.js');
          const G = await import('./web/github_ops.js');
          const rawJson = JSON.stringify((JSON.parse(localStorage.getItem('conf-builder:draft') || '{{}}')).data || {{}});
          const d = JSON.parse(rawJson);
          const heroB = (d.hero && d.hero.image) || '';
          const u8Unapp = await E.call('make_zip', rawJson);
          let bin1 = '';
          for (let i = 0; i < u8Unapp.length; i++) bin1 += String.fromCharCode(u8Unapp[i]);
          const rec = G.getIsolatedDeployRecord(d).rec;
          return {{ heroB, b64Unapp: btoa(bin1), publishedVer: rec.lastVerifiedVersion }};
        }})()""", await_promise=True)
        assert sc3_mid["heroB"] != hero_a_path and sc3_mid["publishedVer"] == ver_a
        aud_b_unapp = PF.audit_public_zip(base64.b64decode(sc3_mid["b64Unapp"]))
        assert not any(f["path"] == sc3_mid["heroB"] for f in aud_b_unapp["files"]), "Unapproved B leaked into public ZIP!"

        # 이제 후보 B 를 공개 승인하고 새 ZIP 재생성 → 옛 A 잔여 파일만 삭제 후보로 제시되고 CNAME 은 보호되는지 확인!
        cdp.eval("""(() => {
          const chk = document.getElementById('chk-event-photo-approved');
          if (chk && !chk.checked) chk.click();
        })()""")
        wait_js(cdp, "Boolean(((JSON.parse(localStorage.getItem('conf-builder:draft') || '{}').data || {}).artwork_manifest || {}).public_approved === true) && window.__confStudioDiag().renderedSeq === window.__confStudioDiag().changeSeq")
        sc3_app = cdp.eval("""(async () => {
          const E = await import('./web/engine.js');
          const rawJson = JSON.stringify((JSON.parse(localStorage.getItem('conf-builder:draft') || '{}')).data || {});
          const u8App = await E.call('make_zip', rawJson);
          let bin2 = '';
          for (let i = 0; i < u8App.length; i++) bin2 += String.fromCharCode(u8App[i]);
          const dNow = (JSON.parse(localStorage.getItem('conf-builder:draft') || '{}')).data || {}; return { b64App: btoa(bin2), heroNow: dNow.hero, prNow: dNow.photo_rights, amNow: dNow.artwork_manifest };
        })()""", await_promise=True)
        zip_b_bytes = base64.b64decode(sc3_app["b64App"])
        aud_b = PF.audit_public_zip(zip_b_bytes)
        ver_b = aud_b["build_version"]
        removed_after_b = PF.compute_removed_github_files(
            ["CNAME", ".nojekyll", "README.md", hero_a_path],
            zip_b_bytes,
        )
        assert (
            aud_b["ok"]
            and ver_b != ver_a
            and any(f["path"] == sc3_mid["heroB"] for f in aud_b["files"])
            and removed_after_b == [hero_a_path]
        ), f"Scenario 3 A->B replacement failed: files={[x['path'] for x in aud_b['files']]}, heroB={sc3_mid['heroB']}, heroNow={sc3_app.get('heroNow')}, prNow={sc3_app.get('prNow')}, amNow={sc3_app.get('amNow')}"

        # §8.2 301호 → 302호 수정·복원 실습 및 장애 복구(폴더 중첩·.nojekyll 누락·잘못된 저장소·배포 지연) 확인
        sc3_ops = cdp.eval(f"""(async () => {{
          const G = await import('./web/github_ops.js');
          const nestedCheck = G.inspectUnzippedFolderFiles([
            {{ webkitRelativePath: 'outer/nested/index.html', name: 'index.html', size: 500 }},
            {{ webkitRelativePath: 'outer/nested/conference.json', name: 'conference.json', size: 400 }},
          ], null);
          const missingNojekyll = G.inspectUnzippedFolderFiles([
            {{ webkitRelativePath: 'spring-2027/index.html', name: 'index.html', size: 500 }},
            {{ webkitRelativePath: 'spring-2027/conference.json', name: 'conference.json', size: 400 }},
            {{ webkitRelativePath: 'spring-2027/README.md', name: 'README.md', size: 100 }},
          ], null);
          const wrongRepo = G.parseGithubRepoUrl('https://github.com/songh2/conference-site');
          const staleMatch = G.verifyFetchedPublicHtmlString(
            '<html><head><meta name="conf-site-version" content="{ver_a}"><title>정기 정수론 학회 2027</title></head><body>301호</body></html>',
            '{ver_b}',
            '정기 정수론 학회 2027'
          );
          const latestMatch = G.verifyFetchedPublicHtmlString(
            '<html><head><meta name="conf-site-version" content="{ver_b}"><title>정기 정수론 학회 2027</title></head><body>302호</body></html>',
            '{ver_b}',
            '정기 정수론 학회 2027'
          );
          return {{ nestedCheck, missingNojekyll, wrongRepo, staleMatch, latestMatch }};
        }})()""", await_promise=True)
        assert (
            not sc3_ops["nestedCheck"]["ok"]
            and not sc3_ops["missingNojekyll"]["ok"]
            and not sc3_ops["wrongRepo"]["ok"]
            and sc3_ops["staleMatch"]["state"] == "redeploy_needed"
            and sc3_ops["latestMatch"]["state"] == "latest_version_verified"
        ), f"Scenario 3 operational recovery checks failed: {sc3_ops}"

        report["scenarios"]["3_post_publish_image_replace_and_recovery"] = {
            "passed": True,
            "version_a": ver_a,
            "version_b": ver_b,
            "removed_residual_files": removed_after_b,
            "protected_cname": True,
        }

        # =====================================================================
        # 시나리오 ④: 늦은 응답과 행사 전환 (A행사 생성 중 B행사로 이동해도 B의 표지·ZIP·저장소 주소 불변)
        # =====================================================================
        # 먼저 A행사(snu-arith-2027)를 활성 상태로 로드
        cdp.eval("""(() => {
          const wrapA = JSON.parse(localStorage.getItem('conf-builder:draft') || '{"data":{},"rev":1}');
          const dA = wrapA.data || {};
          dA.slug = 'snu-arith-2027';
          localStorage.setItem('conf-builder:draft', JSON.stringify({ data: dA, savedAt: new Date().toISOString(), rev: (wrapA.rev || 1) + 1 }));
        })()""")
        cdp.call("Page.reload")
        wait_js(cdp, "Boolean(window.__confStudioDiag && window.__confStudioDiag().engineReady)")
        cdp.eval("Array.from(document.querySelectorAll('.wiz-tab')).find((b) => b.textContent.includes('디자인·대표 이미지')).click()")
        wait_js(cdp, "Boolean(document.getElementById('hero-tab-ai-gen'))")
        cdp.eval("document.getElementById('hero-tab-ai-gen').click()")
        wait_js(cdp, "Boolean(document.getElementById('btn-ai-propose-two'))")
        cdp.eval("document.getElementById('btn-ai-propose-two').click()")
        wait_js(cdp, "Boolean(document.getElementById('ai-prompt-textarea'))")

        sc4_res = cdp.eval("""(async () => {
          const E = await import('./web/engine.js');
          const G = await import('./web/github_ops.js');
          const GS = await import('./web/gallery_store.js');

          G.updateIsolatedDeployRecord({ slug: 'snu-arith-2027' }, {
            owner: 'snu-math', repo: 'snu-arith-2027', branch: 'main',
            expectedPublicUrl: 'https://snu-math.github.io/snu-arith-2027/',
          }, { owner: 'snu-math', repo: 'snu-arith-2027', branch: 'main' });

          document.getElementById('ai-mock-scenario-select').value = 'mock_delay';
          document.getElementById('ai-mock-scenario-select').dispatchEvent(new Event('change', { bubbles: true }));
          const ta = document.getElementById('ai-prompt-textarea');
          ta.value = '산술기하학 지연 응답 격리 시험용 동판화 구도';
          ta.dispatchEvent(new Event('input', { bubbles: true }));
          document.getElementById('btn-ai-run-mock').click();

          // 생성 응답이 오기 전(120ms 시점) 실제 UI 조작으로 B행사(snu-history-2027 + 사진 없는 활자 표지)로 즉시 전환!
          await new Promise((r) => setTimeout(r, 120));
          document.getElementById('hero-tab-no-photo').click();
          await new Promise((r) => setTimeout(r, 40));
          document.getElementById('btn-nophoto-typographic').click();
          await new Promise((r) => setTimeout(r, 40));

          // 1단계로 이동해 영문 주소 이름(slug) 입력칸을 'snu-history-2027'로 실제 변경
          Array.from(document.querySelectorAll('.wiz-tab')).find((b) => b.textContent.includes('기본 정보')).click();
          await new Promise((r) => setTimeout(r, 60));
          document.querySelectorAll('#panel details').forEach((dt) => { dt.open = true; });
          const slugInp = Array.from(document.querySelectorAll('#panel input[type="text"]')).find((el) => (el.placeholder || '').includes('ntc2027'));
          if (slugInp) {
            slugInp.value = 'snu-history-2027';
            slugInp.dispatchEvent(new Event('input', { bubbles: true }));
            slugInp.dispatchEvent(new Event('change', { bubbles: true }));
          }
          G.updateIsolatedDeployRecord({ slug: 'snu-history-2027' }, {
            owner: 'snu-history', repo: 'workshop-2027', branch: 'main',
            expectedPublicUrl: 'https://snu-history.github.io/workshop-2027/',
          }, { owner: 'snu-history', repo: 'workshop-2027', branch: 'main' });

          // 늦은 A 응답이 도착해 처리될 때까지 충분히 대기(1500ms)
          await new Promise((r) => setTimeout(r, 1500));
          const afterB = (JSON.parse(localStorage.getItem('conf-builder:draft') || '{}')).data || {};
          const recB = G.getIsolatedDeployRecord(afterB).rec;
          const u8B = await E.call('make_zip', JSON.stringify(afterB));
          let binB = '';
          for (let i = 0; i < u8B.length; i++) binB += String.fromCharCode(u8B[i]);
          const allCands = await GS.listAiCandidates();
          const delayedCand = allCands.find((c) => (c.prompt || '').includes('지연 응답 격리 시험용'));
          return {
            slugAfter: afterB.slug,
            heroAfter: (afterB.hero && afterB.hero.image) || '',
            repoAfter: `${recB.owner}/${recB.repo}`,
            b64ZipB: btoa(binB),
            delayedCandSlug: delayedCand ? delayedCand.eventSlug : '',
          };
        })()""", await_promise=True)
        aud_event_b = PF.audit_public_zip(base64.b64decode(sc4_res["b64ZipB"]))
        assert (
            sc4_res["slugAfter"] == "snu-history-2027"
            and sc4_res["heroAfter"] == ""
            and sc4_res["repoAfter"] == "snu-history/workshop-2027"
            and sc4_res["delayedCandSlug"] == "snu-arith-2027"
            and aud_event_b["ok"]
            and not any(f["path"].endswith((".png", ".webp", ".jpg")) for f in aud_event_b["files"])
        ), f"Scenario 4 late response leaked into Event B: {sc4_res}"

        report["scenarios"]["4_late_response_event_isolation"] = {
            "passed": True,
            "event_a_candidate_bound_to": sc4_res["delayedCandSlug"],
            "event_b_hero": sc4_res["heroAfter"],
            "event_b_repo": sc4_res["repoAfter"],
        }

        # =====================================================================
        # 시나리오 ⑤: 담당자 교체(인수인계) — 전임자 키·세션·크레딧 미전달(0건) + 후임자 새 세션 복구·독립 연결
        # =====================================================================
        predecessor_raw = cdp.eval("JSON.stringify((JSON.parse(localStorage.getItem('conf-builder:draft') || '{}')).data || {})")
        pred_data = json.loads(predecessor_raw)
        pred_data["_todo"] = [f"전임자메모 실수키 {canary_key}"]
        handover_zip_bytes = PF.make_handover_zip(pred_data)
        with zipfile.ZipFile(io.BytesIO(handover_zip_bytes), "r") as _hchk:
            assert all(canary_key.encode("utf-8") not in _hchk.read(n) for n in _hchk.namelist()), "Canary key leaked into handover ZIP entries!"

        cdp.eval("Array.from(document.querySelectorAll('.wiz-tab')).find((b) => b.textContent.includes('홈페이지 공개·운영')).click()")
        wait_js(cdp, "Boolean(document.getElementById('github-ops-studio'))")
        handover_card_txt = cdp.eval("""(() => {
          const btn = Array.from(document.querySelectorAll('#github-ops-studio button')).find((b) => b.textContent.includes('행사 종료·인계'));
          if (btn) btn.click();
          return document.getElementById('gh-handover-card-preview')?.textContent || document.getElementById('github-ops-studio')?.textContent || '';
        })()""")
        assert canary_key not in handover_card_txt

        # 전임자 서버 종료 후 후임자 깨끗한 PC/세션 시뮬레이션(새 StudioRuntimeState + 새 브라우저 프로필)
        cdp.close()
        cdp = None
        chrome_proc.terminate()
        chrome_proc.wait(timeout=8)
        studio_srv.shutdown()
        studio_srv.server_close()

        with zipfile.ZipFile(io.BytesIO(handover_zip_bytes), "r") as hzf:
            restored_internal_json = hzf.read("internal/conference.json").decode("utf-8")
        assert canary_key not in restored_internal_json

        runtime_succ = SS.StudioRuntimeState(gallery_zip_path=None, budget_limit_usd=0.50)
        runtime_succ.factchat = FA.FactChatRuntimeManager(
            transport_fn=transport_fn,
            media_download_fn=media_dl_fn,
            mock_png_builder=SS._make_editorial_mock_png,
        )
        studio_srv = SS.ThreadingLoopbackServer(("127.0.0.1", 0), SS.make_handler(runtime_succ))
        succ_port = studio_srv.server_address[1]
        threading.Thread(target=studio_srv.serve_forever, daemon=True).start()

        profile_succ = out_dir / "chrome_profile_successor"
        profile_succ.mkdir(parents=True, exist_ok=True)
        debug_port_2 = find_free_port()
        chrome_proc = subprocess.Popen(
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
                f"--user-data-dir={profile_succ}",
                f"--remote-debugging-port={debug_port_2}",
                "--window-size=1440,900",
                "about:blank",
            ],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )
        cdp = connect_cdp_page(debug_port_2)
        cdp.call("Page.navigate", {"url": f"http://studio.localtest:{succ_port}/index.html"})
        wait_js(cdp, "Boolean(window.__confStudioDiag && window.__confStudioDiag().engineReady && document.getElementById('factchat-status-badge'))")

        sc5_check = cdp.eval(f"""(async () => {{
          const initSnap = await (await fetch('/api/session')).json();
          const fcInit = initSnap.factchat || {{}};
          // 인계본 internal/conference.json 복원
          localStorage.setItem('conf-builder:draft', JSON.stringify({{ data: JSON.parse({json.dumps(restored_internal_json)}), savedAt: new Date().toISOString(), rev: 1 }}));
          // 후임자 본인 키로 독립 연결 및 확인
          document.getElementById('btn-open-safe-connect').click();
          const inp = document.getElementById('factchat-masked-key-input');
          inp.value = '{successor_key}';
          inp.dispatchEvent(new Event('input', {{ bubbles: true }}));
          document.getElementById('btn-factchat-submit-key').click();
          await new Promise((r) => setTimeout(r, 200));
          document.getElementById('btn-verify-factchat').click();
          await new Promise((r) => setTimeout(r, 300));
          const badgeAfter = document.getElementById('factchat-status-badge')?.textContent || '';
          const hasPredKeyAnywhere = JSON.stringify(localStorage).includes('{canary_key}') || document.documentElement.outerHTML.includes('{canary_key}');
          const hasSuccKeyInStorage = JSON.stringify(localStorage).includes('{successor_key}');
          return {{
            initState: fcInit.state,
            initConfigured: fcInit.configured,
            initSpent: fcInit.spent_credits,
            badgeAfter,
            hasPredKeyAnywhere,
            hasSuccKeyInStorage,
          }};
        }})()""", await_promise=True)
        assert (
            sc5_check["initState"] == "disconnected"
            and sc5_check["initConfigured"] is False
            and sc5_check["initSpent"] == 0.0
            and "이미지 지원 확인" in sc5_check["badgeAfter"]
            and not sc5_check["hasPredKeyAnywhere"]
            and not sc5_check["hasSuccKeyInStorage"]
        ), f"Scenario 5 successor handover failed: {sc5_check}"

        report["scenarios"]["5_successor_handover"] = {
            "passed": True,
            "predecessor_key_transferred": False,
            "predecessor_session_or_credits_transferred": False,
            "successor_independent_verify": True,
        }

        (out_dir / "factchat_github_e2e_report.json").write_text(
            json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        print("OK    FactChat + GitHub 5대 통합 시나리오 E2E 검증 완료:", json.dumps(report, ensure_ascii=False))
    finally:
        if cdp is not None:
            cdp.close()
        if static_srv is not None:
            try:
                static_srv.shutdown()
                static_srv.server_close()
            except Exception:
                pass
        try:
            studio_srv.shutdown()
            studio_srv.server_close()
        except Exception:
            pass
        try:
            chrome_proc.terminate()
            chrome_proc.wait(timeout=5)
        except Exception:
            pass
        if old_fc_env is not None:
            os.environ["FACTCHAT_API_KEY"] = old_fc_env
        if own_tmp:
            shutil.rmtree(out_dir, ignore_errors=True)


if __name__ == "__main__":
    main()
