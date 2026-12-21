#!/usr/bin/env python3
"""학회 홈페이지 내장 참가 신청 · 뱅큇 조사 · 학회별 관리자 · 3시트 엑셀(.xlsx) · 개인정보 파기 통합 브라우저 E2E 검증."""
import argparse
import base64
import functools
import io
import json
import shutil
import sys
import tempfile
import threading
import time
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "scripts"))
sys.path.insert(0, str(REPO_ROOT / "web"))

from verify_factchat_github_e2e import connect_cdp_page, find_chrome_binary, find_free_port, wait_js  # noqa: E402
from verify_staff_pc_3areas_e2e import QuietStaticHandler, assert_no_horizontal_overflow, launch_headless_chrome  # noqa: E402
import build as BUILD_MOD  # noqa: E402
import preflight as PF  # noqa: E402
import studio_server as SRV  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out-dir", default="")
    args = ap.parse_args()

    own_tmp = not bool(args.out_dir)
    shots_dir = Path(args.out_dir) if args.out_dir else Path(tempfile.mkdtemp(prefix="d1-reg-e2e-shots-"))
    shots_dir.mkdir(parents=True, exist_ok=True)
    tmp_work = Path(tempfile.mkdtemp(prefix="d1-reg-e2e-work-"))

    admin_pw_secret = "snu-math-admin-pw-2027!"
    rt = SRV.StudioRuntimeState(
        repo_root=REPO_ROOT,
        profile_dir=tmp_work / "profile",
        allow_env_api_key=False,
        port_number=0,
    )
    srv = SRV.ThreadingLoopbackServer(("127.0.0.1", 0), SRV.make_handler(rt))
    port = srv.server_address[1]
    rt.port_number = port
    threading.Thread(target=srv.serve_forever, daemon=True).start()

    pub_site_dir = tmp_work / "published_conf_site"
    pub_site_dir.mkdir(parents=True, exist_ok=True)
    pages_srv = SRV.ThreadingLoopbackServer(
        ("127.0.0.1", 0),
        functools.partial(QuietStaticHandler, directory=str(pub_site_dir)),
    )
    pages_port = pages_srv.server_address[1]
    threading.Thread(target=pages_srv.serve_forever, daemon=True).start()

    dbg = find_free_port()
    chrome_prof = tmp_work / "chrome_prof"
    chrome_prof.mkdir(parents=True, exist_ok=True)
    proc = launch_headless_chrome(find_chrome_binary(), chrome_prof, dbg)
    cdp = None
    report = {"ok": False, "checks": {}, "responsive": {}, "screenshots": [], "console_errors": []}

    try:
        cdp = connect_cdp_page(dbg)
        cdp.call("Emulation.setDeviceMetricsOverride", {"width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False})
        cdp.call("Page.navigate", {"url": f"http://studio.localtest:{port}/index.html"})
        wait_js(cdp, "Boolean(window.__confStudioDiag && window.__confStudioDiag().engineReady && document.getElementById('home-hub-panel'))", timeout_s=25.0)
        cdp.eval("""
          window.__d1E2eErrors = [];
          window.addEventListener('error', (e) => window.__d1E2eErrors.push(String(e.message || e)));
          window.addEventListener('unhandledrejection', (e) => window.__d1E2eErrors.push(String(e.reason || e)));
        """)

        # 1) 스튜디오 제작 4에서 2일 학회 정보 설정 후 제작 5로 이동
        cdp.eval("""(() => {
          const pid = window.__confStudioDiag().profileId;
          const k = pid && pid !== 'default' ? `conf-builder:draft::${pid}` : 'conf-builder:draft';
          const wrap = JSON.parse(localStorage.getItem(k) || '{"data":{},"rev":1}');
          const d = wrap.data || {};
          delete d._virtual_sample;
          d.slug = 'snu-alg-2027';
          d.web_style = 'tpl-08-registration-workshop';
          d.title = { ko: '2027 서울대학교 대수기하 워크숍', en: '2027 SNU Algebraic Geometry Workshop' };
          d.dates = { start: '2027-06-10', end: '2027-06-11' };
          d.venue = { name: { ko: '서울대학교 상산수리과학관', en: 'Sangsan Mathematical Sciences Bldg, SNU' }, room: { ko: '101호', en: 'Room 101' } };
          d.registration = { status: 'open', deadline: '2027-06-01', timezone: 'Asia/Seoul' };
          d.program = [
            { date: '2027-06-10', label: { ko: '1일차', en: 'Day 1' }, items: [{ time: '10:00–11:00', title: { ko: '개회 및 기조강연', en: 'Opening Keynote' } }] },
            { date: '2027-06-11', label: { ko: '2일차', en: 'Day 2' }, items: [{ time: '10:00–11:00', title: { ko: '초청 강연', en: 'Invited Talk' } }] },
          ];
          localStorage.setItem(k, JSON.stringify({ data: d, savedAt: new Date().toISOString(), rev: (wrap.rev || 1) + 1 }));
        })()""")
        cdp.call("Page.navigate", {"url": f"http://studio.localtest:{port}/index.html?t=1#create-5"})
        time.sleep(0.6)
        wait_js(cdp, "window.__confStudioDiag().activeTab === 'create-5' && Boolean(document.getElementById('reg5-d1-builtin-box'))", timeout_s=20.0)

        # 로컬 시험 서버 연결 + 학회 날짜 동기화 + 학회 전용 비밀번호로 공간 개설
        cdp.eval("document.getElementById('btn-reg5-d1-use-local-mirror').click()")
        time.sleep(0.15)
        cdp.eval("document.getElementById('btn-reg5-d1-sync-days').click()")
        time.sleep(0.15)
        cdp.eval(f"""(() => {{
          const pw = document.getElementById('reg5-d1-admin-pw');
          pw.value = {json.dumps(admin_pw_secret)};
          document.getElementById('btn-reg5-d1-init-space').click();
        }})()""")
        wait_js(cdp, "Boolean(document.getElementById('reg5-d1-init-feedback')) && (document.getElementById('reg5-d1-init-feedback').textContent || '').includes('✓')", timeout_s=10.0)

        # 비밀번호가 DOM·localStorage·sessionStorage 어디에도 남지 않았는지 검증
        studio_leak = cdp.eval(f"""(() => {{
          const s = {json.dumps(admin_pw_secret)};
          return {{
            pwInputCleared: document.getElementById('reg5-d1-admin-pw').value === '',
            inLs: JSON.stringify(Object.entries(localStorage)).includes(s),
            inSs: JSON.stringify(Object.entries(sessionStorage)).includes(s),
            inDom: document.documentElement.innerHTML.includes(s),
          }};
        }})()""")
        assert studio_leak["pwInputCleared"] and not studio_leak["inLs"] and not studio_leak["inSs"] and not studio_leak["inDom"], f"스튜디오 비밀번호 노출!: {studio_leak}"
        report["checks"]["studio_create5_init_and_zero_pw_leak"] = True

        s1 = shots_dir / "01_studio_create5_d1_1440x900.png"
        cdp.screenshot(s1)
        report["screenshots"].append(s1.name)

        time.sleep(0.6)
        # 2) 현재 원고로 실제 공개 학회 홈페이지 빌드 후 pages.localtest 로 접속
        draft_json_str = cdp.eval("""(() => {
          const pid = window.__confStudioDiag().profileId;
          const k = pid && pid !== 'default' ? `conf-builder:draft::${pid}` : 'conf-builder:draft';
          return JSON.stringify(JSON.parse(localStorage.getItem(k)).data);
        })()""")
        src_site = tmp_work / "src_site"
        shutil.copytree(REPO_ROOT / "sites" / "example-2027", src_site)
        (src_site / "conference.json").write_text(draft_json_str, encoding="utf-8")
        BUILD_MOD.build(src_site, deploy_dir=pub_site_dir, quiet=True)
        zip_audit = PF.audit_public_zip(PF.pack_dir_to_zip_bytes(pub_site_dir))
        assert zip_audit["ok"], f"내장 신청 홈페이지 공개 ZIP 감사 실패: {zip_audit}"
        assert admin_pw_secret not in (pub_site_dir / "index.html").read_text(encoding="utf-8")

        cdp.call("Page.navigate", {"url": f"http://pages.localtest:{pages_port}/index.html#registration"})
        time.sleep(0.5)
        wait_js(cdp, "Boolean(document.getElementById('d1-builtin-reg-form'))", timeout_s=15.0)

        s2 = shots_dir / "02_conf_site_reg_banquet_1440x900.png"
        cdp.screenshot(s2)
        report["screenshots"].append(s2.name)

        # 모바일 390px & 320px 가로 넘침 0건 확인 및 캡처
        report["responsive"]["conf_site_390x844"] = assert_no_horizontal_overflow(cdp, 390, 844, "conf_site_390x844")
        s2m = shots_dir / "02b_conf_site_reg_mobile_390x844.png"
        cdp.screenshot(s2m)
        report["screenshots"].append(s2m.name)
        report["responsive"]["conf_site_320x740"] = assert_no_horizontal_overflow(cdp, 320, 740, "conf_site_320x740")
        cdp.call("Emulation.setDeviceMetricsOverride", {"width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False})
        time.sleep(0.2)

        # 3) 참가자 1 신청 (전 일정 + 공식 만찬 참석 + 채식 메모 + 공개 명단 동의)
        cdp.eval("""(() => {
          document.getElementById('d1-in-name').value = '김가우스';
          document.getElementById('d1-in-affiliation').value = '서울대학교 수리과학부';
          document.getElementById('d1-in-email').value = 'gauss@example.org';
          document.getElementById('d1-in-dietary').value = '채식(페스코), 견과류 알레르기';
          document.getElementById('d1-in-consent-pub').checked = true;
          document.getElementById('d1-in-consent-priv').checked = true;
          document.getElementById('btn-d1-submit-reg').click();
        })()""")
        wait_js(cdp, "Boolean(document.getElementById('d1-receipt-code-val'))", timeout_s=10.0)
        receipt1 = cdp.eval("document.getElementById('d1-receipt-code-val').textContent.trim()")
        assert receipt1.startswith("REG-")

        # 4) 참가자 2 신청 (2일차만 + 만찬 불참 + 수식 주입 방어 시험용 소속 '=CMD()')
        cdp.eval("document.querySelector('#d1-receipt-card .d1-btn-ghost:last-child')?.click()")
        cdp.eval("""(() => {
          const btns = Array.from(document.querySelectorAll('#d1-receipt-card button'));
          const back = btns.find((b) => (b.textContent || '').includes('처음'));
          if (back) back.click();
        })()""")
        wait_js(cdp, "Boolean(document.getElementById('d1-builtin-reg-form'))", timeout_s=10.0)
        cdp.eval("""(() => {
          document.getElementById('d1-in-name').value = '이리만';
          document.getElementById('d1-in-affiliation').value = '=SUM(1,2) 연구소';
          document.getElementById('d1-in-email').value = 'riemann@example.org';
          const attRadios = document.querySelectorAll('input[name="d1-att-choice"]');
          if (attRadios[1]) { attRadios[1].checked = true; attRadios[1].dispatchEvent(new Event('change')); }
          const bqRadios = document.querySelectorAll('input[name="d1-bq-choice"]');
          if (bqRadios[1]) { bqRadios[1].checked = true; bqRadios[1].dispatchEvent(new Event('change')); }
          document.getElementById('d1-in-consent-priv').checked = true;
          document.getElementById('btn-d1-submit-reg').click();
        })()""")
        wait_js(cdp, "Boolean(document.getElementById('d1-receipt-code-val'))", timeout_s=10.0)

        # 공개 명단에 김가우스만 표시되고 이메일은 절대 노출되지 않는지 확인
        roster_chk = cdp.eval("""(() => {
          const txt = document.getElementById('d1-public-roster')?.textContent || '';
          return {
            hasGauss: txt.includes('김가우스'),
            noRiemann: !txt.includes('이리만'),
            noEmail: !document.documentElement.innerHTML.includes('gauss@example.org'),
          };
        })()""")
        assert all(roster_chk.values()), f"공개 참가자 명단 오류: {roster_chk}"
        report["checks"]["participant_register_banquet_and_privacy_roster"] = True

        # 5) 학회 홈페이지 내 [담당자 관리] 로그인 -> 실시간 집계·3시트 엑셀(.xlsx) 무결성·원클릭 마감·개인정보 영구 파기 검증
        cdp.eval("document.getElementById('btn-open-d1-admin').click()")
        wait_js(cdp, "Boolean(document.getElementById('d1-admin-pw-input'))", timeout_s=10.0)
        cdp.eval(f"""(() => {{
          const inp = document.getElementById('d1-admin-pw-input');
          inp.value = {json.dumps(admin_pw_secret)};
          document.getElementById('btn-d1-admin-login-submit').click();
        }})()""")
        wait_js(cdp, "Boolean(document.getElementById('d1-admin-kpi-grid'))", timeout_s=10.0)
        time.sleep(0.2)

        s3 = shots_dir / "03_conf_site_admin_dashboard_1440x900.png"
        cdp.screenshot(s3)
        report["screenshots"].append(s3.name)

        kpis = cdp.eval("""(() => ({
          active: document.getElementById('d1-kpi-active')?.textContent || '',
          banquet: document.getElementById('d1-kpi-banquet')?.textContent || '',
          openState: document.getElementById('d1-kpi-open-state')?.textContent || '',
        }))()""")
        assert "2명" in kpis["active"] and "1명" in kpis["banquet"] and "접수 진행 중" in kpis["openState"], f"관리자 KPI 불일치: {kpis}"

        # 실제 3시트 XLSX 바이트 생성 및 XML/수식주입 방어 검증
        xlsx_b64 = cdp.eval("""(async () => {
          // 현재 화면의 대시보드 데이터와 동일 구조로 XLSX 생성 함수 직접 검증
          const bytes = window.__confD1BuildXlsxPreviewBytes({
            summary: { total_active: 2, total_cancelled: 0, by_banquet: { '뱅큇 참석': 1, '뱅큇 불참': 1 }, by_attendance: { '전 일정': 1, '1일차': 1 }, by_day: { '2027-06-10': 2, '2027-06-11': 1 }, dietary_items: [{ name: '김가우스', affiliation: '서울대', banquet_label: '뱅큇 참석', dietary_note: '채식(페스코)' }] },
            rows: [
              { id: 1, status: 'active', name: '김가우스', affiliation: '서울대학교 수리과학부', email: 'gauss@example.org', attendance_label: '전 일정 참석', banquet_label: '뱅큇 참석', dietary_note: '채식(페스코)', consent_public: true },
              { id: 2, status: 'active', name: '이리만', affiliation: '=SUM(1,2) 연구소', email: 'riemann@example.org', attendance_label: '1일차만 참석', banquet_label: '뱅큇 불참', dietary_note: '', consent_public: false },
            ]
          });
          let bin = '';
          for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
          return btoa(bin);
        })()""", await_promise=True)
        xlsx_raw = base64.b64decode(xlsx_b64)
        with zipfile.ZipFile(io.BytesIO(xlsx_raw), "r") as zf:
            names = set(zf.namelist())
            assert {"[Content_Types].xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml", "xl/worksheets/sheet3.xml"}.issubset(names)
            wb_xml = zf.read("xl/workbook.xml").decode("utf-8")
            assert "1_전체신청명단" in wb_xml and "2_뱅큇_일자집계" in wb_xml and "3_명찰인쇄용" in wb_xml
            s1_xml = zf.read("xl/worksheets/sheet1.xml").decode("utf-8")
            ET.fromstring(s1_xml)  # 유효한 XML인지 파싱 검증
            parsed_texts = "".join(ET.fromstring(s1_xml).itertext())
            assert "김가우스" in parsed_texts and "'=SUM(1,2) 연구소" in parsed_texts, f"수식 주입 방어 누락: {parsed_texts}"
        report["checks"]["three_sheet_xlsx_and_formula_escape"] = True

        # 원클릭 접수 마감 확인
        cdp.eval("document.getElementById('btn-d1-toggle-open').click()")
        wait_js(cdp, "(document.getElementById('d1-kpi-open-state')?.textContent || '').includes('마감')", timeout_s=10.0)
        assert "마감" in cdp.eval("document.getElementById('d1-public-status-pill')?.textContent || ''")
        report["checks"]["one_click_live_close"] = True

        # 행사 종료 후 개인정보 일괄 영구 파기 + 파기 확인서 버튼 활성화 확인
        cdp.eval(f"""(() => {{
          document.getElementById('d1-purge-zone').open = true;
          document.getElementById('d1-purge-pw-input').value = {json.dumps(admin_pw_secret)};
          document.getElementById('d1-purge-phrase-input').value = '개인정보영구파기';
          document.getElementById('btn-d1-execute-purge').click();
        }})()""")
        wait_js(cdp, "Boolean(document.getElementById('btn-d1-download-purge-cert'))", timeout_s=10.0)
        after_purge_active = cdp.eval("document.getElementById('d1-kpi-active')?.textContent || ''")
        assert after_purge_active.startswith("0명"), f"영구 파기 후 인원 잔존!: {after_purge_active}"
        report["checks"]["permanent_pii_purge_and_certificate"] = True

        errs = cdp.eval("window.__d1E2eErrors || []")
        report["console_errors"] = errs
        assert len(errs) == 0, f"콘솔 런타임 오류: {errs}"
        report["ok"] = True
    finally:
        if cdp:
            cdp.close()
        proc.terminate()
        try:
            proc.wait(timeout=4)
        except Exception:
            proc.kill()
        srv.shutdown()
        srv.server_close()
        pages_srv.shutdown()
        pages_srv.server_close()
        shutil.rmtree(tmp_work, ignore_errors=True)
        if own_tmp:
            shutil.rmtree(shots_dir, ignore_errors=True)

    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
