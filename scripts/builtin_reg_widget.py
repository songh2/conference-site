#!/usr/bin/env python3
"""모든 학회 홈페이지 템플릿 공통 내장 참가 신청 · 뱅큇(만찬) 조사 · 학회별 비밀번호 관리자 위젯 주입기.

Google Forms·Google Sheets 없이 정적 학회 홈페이지(GitHub Pages) 안에서 곧바로:
1. 참가 신청 및 일자별 참석 · 뱅큇(만찬) 참석 여부 · 식사 제한(채식/할랄/알레르기) 접수
2. 참가자 본인의 신청 확인 코드(REG-XXXX-XXXX) 발급 및 본인 조회 · 변경 · 취소
3. 공개 동의자의 참가자 명단(이름·소속만, 이메일 완전 제외) 실시간 표시
4. 학회별 전용 비밀번호 기반 [담당자 관리] 대시보드 (?admin 또는 하단 버튼):
   - 실시간 유효 신청자 · 일자별 인원 · 뱅큇 옵션별 인원 · 식사 제한 요청자 집계
   - 홈페이지 재배포 없는 원클릭 접수 마감 / 재오픈 및 정원 변경
   - 명단 검색 · 필터(뱅큇 참석자 등) · 개별 취소/복원 및 만찬 상태 수정
   - 외부 라이브러리 없는 순수 클라이언트 3시트 엑셀(.xlsx: 전체명단 / 뱅큇·일자집계 / 명찰인쇄용) 및 한글 호환 UTF-8 BOM CSV 다운로드 (수식 주입 방어 포함)
   - 행사 종료 후 비밀번호 재확인 + 확인 문구 기반 개인정보 일괄 영구 파기 및 파기 확인서(.txt) 발급
5. Worker 주소 연결 전에도 스튜디오 미리보기에서 모든 흐름을 즉시 시험할 수 있는 [미리보기 체험 모드] 지원
"""
import json
from typing import Any


def derive_default_attendance_options(data: dict) -> list[dict]:
    """행사 날짜(dates / program)에서 기본 참석 구분 선택지를 자동 생성한다."""
    reg = (data or {}).get("registration") or {}
    d1 = reg.get("d1") if isinstance(reg.get("d1"), dict) else {}
    custom = d1.get("attendance_options") or reg.get("attendance_options") or []
    valid_custom = []
    for i, opt in enumerate(custom):
        if not isinstance(opt, dict):
            continue
        oid = str(opt.get("id") or f"opt-{i+1}").strip()
        lbl = opt.get("label") if isinstance(opt.get("label"), dict) else {"ko": str(opt.get("label") or oid), "en": str(opt.get("label") or oid)}
        days = [str(x).strip() for x in (opt.get("days") or []) if str(x).strip()]
        valid_custom.append({
            "id": oid,
            "label": {"ko": str(lbl.get("ko") or lbl.get("en") or oid), "en": str(lbl.get("en") or lbl.get("ko") or oid)},
            "days": days,
        })
    if valid_custom:
        return valid_custom

    prog_days = []
    for day in ((data or {}).get("program") or []):
        if isinstance(day, dict) and str(day.get("date") or "").strip():
            dt = str(day.get("date")).strip()
            if dt not in prog_days:
                prog_days.append(dt)

    dates_obj = (data or {}).get("dates") or {}
    start_d = str(dates_obj.get("start") or "").strip()
    end_d = str(dates_obj.get("end") or "").strip()
    if not prog_days and start_d:
        prog_days.append(start_d)
        if end_d and end_d != start_d:
            prog_days.append(end_d)

    if len(prog_days) <= 1:
        only_days = prog_days if prog_days else ([start_d] if start_d else [])
        return [{
            "id": "attend-all",
            "label": {"ko": "행사 참석", "en": "Attend Event"},
            "days": only_days,
        }]

    opts = [{
        "id": "all-days",
        "label": {"ko": f"전 일정 참석 ({len(prog_days)}일)", "en": f"All Days ({len(prog_days)} days)"},
        "days": list(prog_days),
    }]
    for idx, dt in enumerate(prog_days, start=1):
        opts.append({
            "id": f"day-{idx}",
            "label": {"ko": f"{idx}일차만 참석 ({dt})", "en": f"Day {idx} Only ({dt})"},
            "days": [dt],
        })
    return opts


def derive_default_banquet_options(data: dict) -> list[dict]:
    """뱅큇(만찬) 기본 선택지를 반환한다."""
    reg = (data or {}).get("registration") or {}
    d1 = reg.get("d1") if isinstance(reg.get("d1"), dict) else {}
    raw_opts = d1.get("banquet_options") or []
    out = []
    for i, item in enumerate(raw_opts):
        if not isinstance(item, dict):
            continue
        bid = str(item.get("id") or f"bq-{i+1}").strip()
        lbl = item.get("label") if isinstance(item.get("label"), dict) else {"ko": str(item.get("label") or bid), "en": str(item.get("label") or bid)}
        out.append({
            "id": bid,
            "attending": bool(item.get("attending", bid not in ("no", "none", "decline", "not-attending"))),
            "label": {
                "ko": str(lbl.get("ko") or lbl.get("en") or bid),
                "en": str(lbl.get("en") or lbl.get("ko") or bid),
            },
        })
    if out:
        return out
    return [
        {"id": "banquet-yes", "attending": True, "label": {"ko": "뱅큇(공식 만찬) 참석", "en": "Attend Official Banquet"}},
        {"id": "banquet-no", "attending": False, "label": {"ko": "뱅큇(공식 만찬) 불참", "en": "Will Not Attend Banquet"}},
    ]


def build_public_d1_widget_config(public_data: dict) -> dict[str, Any]:
    """공개 HTML에 삽입할 비민감 설정 JSON을 구성한다 (비밀번호·해시·내부 메모 절대 미포함)."""
    d = public_data or {}
    reg = d.get("registration") or {}
    d1 = reg.get("d1") if isinstance(reg.get("d1"), dict) else {}
    title_obj = d.get("title") if isinstance(d.get("title"), dict) else {"ko": str(d.get("title") or ""), "en": ""}
    priv = d1.get("privacy_notice") or reg.get("privacy_notice") or {}
    if not isinstance(priv, dict) or not (str(priv.get("ko") or "").strip() or str(priv.get("en") or "").strip()):
        priv = {
            "ko": "수집 항목: 성명, 소속, 이메일(및 선택 입력 항목) · 목적: 학술행사 참석 확인, 명찰 준비, 뱅큇(만찬) 인원 및 식사 제한 집계 · 보유 및 파기: 행사 종료 및 정산 완료 후 지체 없이 데이터베이스에서 영구 파기합니다.",
            "en": "Collected items: Name, affiliation, email (and optional fields). Purpose: Attendance verification, badge preparation, and banquet/dietary headcount. Retention: Permanently purged from the database promptly after the conference concludes.",
        }

    return {
        "slug": str(d.get("slug") or "conference-event").strip(),
        "title": {
            "ko": str(title_obj.get("ko") or title_obj.get("en") or "학술행사").replace("\n", " ").strip(),
            "en": str(title_obj.get("en") or title_obj.get("ko") or "Conference").replace("\n", " ").strip(),
        },
        "langDefault": "en" if d.get("lang_default") == "en" else "ko",
        "apiBase": str(d1.get("api_base") or "").strip().rstrip("/"),
        "deadline": str(reg.get("deadline") or "").strip(),
        "capacity": max(0, int(d1.get("capacity") or 0)),
        "banquetEnabled": d1.get("banquet_enabled") is not False,
        "dietaryEnabled": d1.get("dietary_enabled") is not False,
        "roleEnabled": d1.get("role_enabled") is not False,
        "phoneEnabled": bool(d1.get("phone_enabled", False)),
        "memoEnabled": bool(d1.get("memo_enabled", False)),
        "publicRosterEnabled": d1.get("public_roster_enabled") is not False,
        "attendanceOptions": derive_default_attendance_options(d),
        "banquetOptions": derive_default_banquet_options(d),
        "privacyNotice": {
            "ko": str(priv.get("ko") or priv.get("en") or "").strip(),
            "en": str(priv.get("en") or priv.get("ko") or "").strip(),
        },
    }


WIDGET_CSS = r"""
/* === conference-site 내장 참가 신청 · 뱅큇 조사 · 학회별 담당자 관리 시스템 === */
.d1-reg-shell {
  margin-top: 18px;
  border: 1px solid rgba(15, 23, 42, 0.14);
  border-radius: 14px;
  background: #ffffff;
  color: #0f172a;
  padding: 20px 22px;
  box-shadow: 0 4px 18px rgba(15, 23, 42, 0.04);
  font-family: -apple-system, BlinkMacSystemFont, "Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif;
  line-height: 1.55;
  text-align: left;
  box-sizing: border-box;
  max-width: 100%;
}
.d1-reg-shell *, .d1-admin-backdrop * { box-sizing: border-box; }
.d1-reg-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  padding-bottom: 14px;
  border-bottom: 1px solid #e2e8f0;
  margin-bottom: 16px;
}
.d1-reg-tabs {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
}
.d1-tab-btn {
  appearance: none;
  border: 1px solid #cbd5e1;
  background: #f8fafc;
  color: #334155;
  font-size: 13.5px;
  font-weight: 600;
  padding: 8px 14px;
  min-height: 38px;
  border-radius: 9px;
  cursor: pointer;
}
.d1-tab-btn[aria-selected="true"] {
  background: #0f172a;
  border-color: #0f172a;
  color: #ffffff;
}
.d1-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 700;
  padding: 5px 11px;
  border-radius: 999px;
  background: #ecfdf5;
  color: #047857;
  border: 1px solid #a7f3d0;
}
.d1-status-pill.is-closed {
  background: #fef2f2;
  color: #b91c1c;
  border-color: #fecaca;
}
.d1-status-pill.is-sandbox {
  background: #fffbeb;
  color: #b45309;
  border-color: #fde68a;
}
.d1-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 13px 16px;
}
@media (max-width: 640px) {
  .d1-reg-shell { padding: 15px 14px; }
  .d1-form-grid { grid-template-columns: minmax(0, 1fr); }
}
.d1-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.d1-field.is-full { grid-column: 1 / -1; }
.d1-label { font-size: 13px; font-weight: 700; color: #1e293b; }
.d1-req { color: #dc2626; margin-left: 2px; }
.d1-input, .d1-select, .d1-textarea {
  width: 100%;
  min-height: 42px;
  padding: 9px 12px;
  border-radius: 9px;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #0f172a;
  font-size: 14px;
  font-family: inherit;
}
.d1-input:focus, .d1-select:focus, .d1-textarea:focus {
  outline: none;
  border-color: #1d4ed8;
  box-shadow: 0 0 0 3px rgba(29, 78, 216, 0.14);
}
.d1-choice-group {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 8px;
}
.d1-choice-card {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid #cbd5e1;
  background: #f8fafc;
  cursor: pointer;
  font-size: 13.5px;
  font-weight: 600;
  color: #0f172a;
}
.d1-choice-card:has(input:checked) {
  border-color: #0f172a;
  background: #f1f5f9;
}
.d1-banquet-box {
  padding: 13px 14px;
  border-radius: 11px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
}
.d1-check-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 13px;
  color: #334155;
  cursor: pointer;
  margin-top: 4px;
}
.d1-privacy-box {
  margin-top: 4px;
  padding: 10px 12px;
  border-radius: 9px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  font-size: 12.5px;
  color: #475569;
}
.d1-btn-primary {
  appearance: none;
  border: none;
  background: #0f172a;
  color: #ffffff;
  font-size: 14.5px;
  font-weight: 700;
  min-height: 44px;
  padding: 10px 20px;
  border-radius: 10px;
  cursor: pointer;
}
.d1-btn-primary:disabled { opacity: 0.55; cursor: not-allowed; }
.d1-btn-ghost {
  appearance: none;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #1e293b;
  font-size: 13px;
  font-weight: 600;
  min-height: 36px;
  padding: 6px 12px;
  border-radius: 8px;
  cursor: pointer;
}
.d1-btn-danger {
  appearance: none;
  border: 1px solid #fca5a5;
  background: #fef2f2;
  color: #b91c1c;
  font-size: 13px;
  font-weight: 700;
  min-height: 38px;
  padding: 7px 13px;
  border-radius: 8px;
  cursor: pointer;
}
.d1-msg {
  margin-top: 12px;
  padding: 11px 13px;
  border-radius: 10px;
  font-size: 13.5px;
  font-weight: 600;
}
.d1-msg.is-ok { background: #ecfdf5; color: #065f46; border: 1px solid #a7f3d0; }
.d1-msg.is-err { background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; }
.d1-receipt-card {
  padding: 16px;
  border-radius: 12px;
  background: #f0fdf4;
  border: 1.5px solid #86efac;
}
.d1-receipt-code {
  display: inline-block;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 18px;
  font-weight: 800;
  letter-spacing: 0.04em;
  padding: 6px 12px;
  border-radius: 8px;
  background: #ffffff;
  border: 1px dashed #16a34a;
  color: #14532d;
  margin: 6px 0;
}
.d1-roster-box {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid #e2e8f0;
}
.d1-roster-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}
.d1-roster-chip {
  font-size: 12.5px;
  padding: 4px 10px;
  border-radius: 999px;
  background: #f1f5f9;
  color: #1e293b;
}
.d1-reg-foot {
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px dashed #e2e8f0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 12px;
  color: #64748b;
}
.d1-admin-backdrop {
  position: fixed;
  inset: 0;
  z-index: 9999;
  background: rgba(15, 23, 42, 0.58);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}
.d1-admin-modal {
  width: min(980px, 100%);
  max-height: 90vh;
  overflow-y: auto;
  background: #ffffff;
  color: #0f172a;
  border-radius: 16px;
  padding: 20px 22px;
  box-shadow: 0 22px 50px rgba(15, 23, 42, 0.28);
  font-family: -apple-system, BlinkMacSystemFont, "Pretendard", "Noto Sans KR", sans-serif;
}
.d1-kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 10px;
  margin: 14px 0;
}
.d1-kpi-card {
  padding: 12px 14px;
  border-radius: 11px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
}
.d1-kpi-card span { display: block; font-size: 12px; color: #64748b; }
.d1-kpi-card strong { font-size: 20px; color: #0f172a; }
.d1-agg-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(270px, 1fr));
  gap: 12px;
  margin-bottom: 14px;
}
.d1-table-wrap {
  width: 100%;
  overflow-x: auto;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
}
.d1-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;
}
.d1-table th, .d1-table td {
  padding: 8px 10px;
  border-bottom: 1px solid #e2e8f0;
  text-align: left;
  vertical-align: middle;
}
.d1-table th { background: #f8fafc; font-weight: 700; color: #334155; white-space: nowrap; }
.d1-purge-zone {
  margin-top: 16px;
  padding: 13px 15px;
  border-radius: 11px;
  border: 1px solid #fecaca;
  background: #fff5f5;
}
"""


WIDGET_JS = r"""
(function () {
  if (window.__CONF_D1_WIDGET_BOOTED__) return;
  window.__CONF_D1_WIDGET_BOOTED__ = true;

  var cfgEl = document.getElementById('conf-d1-reg-config');
  if (!cfgEl) return;
  var CFG;
  try { CFG = JSON.parse(cfgEl.textContent || '{}'); } catch (e) { return; }
  if (!CFG || !CFG.slug) return;

  function curLang() {
    var docL = (document.documentElement.getAttribute('lang') || '').toLowerCase();
    if (docL.indexOf('en') === 0) return 'en';
    if (docL.indexOf('ko') === 0) return 'ko';
    return CFG.langDefault === 'en' ? 'en' : 'ko';
  }
  function bi(obj) {
    if (!obj) return '';
    if (typeof obj === 'string') return obj;
    var l = curLang();
    return obj[l] || obj.ko || obj.en || '';
  }

  var T = {
    ko: {
      tab_reg: '참가 신청 · 뱅큇 조사',
      tab_lookup: '내 신청 확인 · 변경 · 취소',
      open_badge: '참가 신청 접수 중',
      closed_badge: '참가 신청 마감',
      sandbox_badge: '미리보기 체험 모드 (샘플 동작)',
      name: '성명', name_ph: '예: 홍길동',
      aff: '소속 기관 · 학과', aff_ph: '예: 서울대학교 수리과학부',
      role: '직위 · 구분', role_opts: ['선택 안 함', '교수 · 강사', '박사후연구원 · 연구원', '대학원생', '학부생', '기관 · 산업계 · 일반'],
      email: '이메일 (신청 확인·변경용)', email_ph: 'participant' + '@' + 'example.org',
      phone: '연락처 (선택)', phone_ph: '010-0000-0000',
      attend: '참석 일정 구분',
      banquet: '뱅큇(만찬) 참석 여부 조사',
      dietary: '식사 제한 · 알레르기 메모 (선택 · 채식/할랄/알레르기 등)',
      dietary_ph: '예: 채식(페스코), 땅콩 알레르기 없음 등 식당 전달 사항',
      memo: '발표 · 기타 요청 메모 (선택)',
      consent_pub: '홈페이지 참가자 명단에 성명과 소속만 공개하는 것에 동의합니다 (선택 · 이메일 비공개)',
      consent_priv: '개인정보 수집·이용 안내를 읽었으며 이에 동의합니다 (필수)',
      submit: '참가 신청 제출하기',
      submitting: '접수 처리 중…',
      closed_msg: '현재 온라인 참가 신청이 마감되었습니다. 기존 신청자의 조회 및 취소는 상단 [내 신청 확인 · 변경 · 취소] 탭에서 가능합니다.',
      receipt_title: '참가 신청이 접수되었습니다',
      receipt_help: '아래 신청 확인 코드를 메모해 두시면 언제든 참석 일정·뱅큇 여부를 변경하거나 취소할 수 있습니다.',
      copy_code: '확인 코드 복사',
      copied: '복사됨',
      new_form: '처음 화면으로',
      lookup_desc: '신청 시 입력한 이메일과 발급받은 신청 확인 코드(REG-XXXX-XXXX)를 입력해 주세요.',
      code_label: '신청 확인 코드',
      lookup_btn: '내 신청 내역 불러오기',
      cancel_reg_btn: '신청 취소하기',
      roster_title: '등록 참가자 명단 (공개 동의자)',
      foot_note: '학회별 독립 암호화 보관 · 행사 종료 후 일괄 파기',
      admin_btn: '담당자 관리',
    },
    en: {
      tab_reg: 'Register & Banquet Survey',
      tab_lookup: 'Check / Modify / Cancel',
      open_badge: 'Registration Open',
      closed_badge: 'Registration Closed',
      sandbox_badge: 'Preview Sandbox Mode',
      name: 'Full Name', name_ph: 'e.g. Gildong Hong',
      aff: 'Affiliation / Department', aff_ph: 'e.g. Seoul National University',
      role: 'Position / Role', role_opts: ['Prefer not to say', 'Faculty', 'Postdoc / Researcher', 'Graduate Student', 'Undergraduate', 'Industry / General'],
      email: 'Email (for confirmation & changes)', email_ph: 'name' + '@' + 'example.org',
      phone: 'Phone (optional)', phone_ph: '+82-10-0000-0000',
      attend: 'Attendance Schedule',
      banquet: 'Official Banquet Attendance',
      dietary: 'Dietary Restrictions / Allergies (optional)',
      dietary_ph: 'e.g. Vegetarian, Halal, nut allergy',
      memo: 'Additional Remarks (optional)',
      consent_pub: 'I agree to list my name and affiliation on the public participant roster (optional; email is never shown)',
      consent_priv: 'I have read and agree to the Privacy Notice (required)',
      submit: 'Submit Registration',
      submitting: 'Submitting…',
      closed_msg: 'Online registration is currently closed. Existing registrants can still check or cancel via the [Check / Modify / Cancel] tab.',
      receipt_title: 'Your registration is confirmed',
      receipt_help: 'Please save your confirmation code below to view, update banquet attendance, or cancel your registration later.',
      copy_code: 'Copy Code',
      copied: 'Copied',
      new_form: 'Back to Form',
      lookup_desc: 'Enter the email address used during registration and your confirmation code (REG-XXXX-XXXX).',
      code_label: 'Confirmation Code',
      lookup_btn: 'Load My Registration',
      cancel_reg_btn: 'Cancel Registration',
      roster_title: 'Registered Participants (Consented)',
      foot_note: 'Isolated per-conference storage · Purged after event',
      admin_btn: 'Organizer Admin',
    }
  };
  function tr(k) { var l = curLang(); return (T[l] && T[l][k]) || T.ko[k] || k; }

  // ---------- Worker 미연결 미리보기용 인메모리 체험 샌드박스 ----------
  var sandboxStore = {
    reg_open: true,
    capacity: Number(CFG.capacity || 0),
    purged_at: '',
    admin_pw: 'admin1234',
    seq: 2,
    rows: [
      {
        id: 1, receipt_code: 'REG-DEMO-1001', name: '김수리 (체험 예시)', affiliation: '서울대학교 수리과학부',
        role_title: '교수 · 강사', email: 'demo-prof' + '@' + 'example.org', phone: '',
        attendance_id: (CFG.attendanceOptions[0] && CFG.attendanceOptions[0].id) || 'all-days',
        attendance_label: bi(CFG.attendanceOptions[0] && CFG.attendanceOptions[0].label) || '전 일정 참석',
        attendance_days_json: JSON.stringify((CFG.attendanceOptions[0] && CFG.attendanceOptions[0].days) || []),
        banquet_choice: (CFG.banquetOptions[0] && CFG.banquetOptions[0].id) || 'banquet-yes',
        banquet_label: bi(CFG.banquetOptions[0] && CFG.banquetOptions[0].label) || '뱅큇 참석',
        dietary_note: '채식(페스코) 희망', memo: '', consent_public: true, status: 'active',
        created_at: '2026-12-20T09:00:00Z', updated_at: '2026-12-20T09:00:00Z'
      }
    ]
  };

  function isSandboxMode() {
    return !CFG.apiBase;
  }

  async function apiCall(method, subPath, bodyObj, adminToken) {
    if (isSandboxMode()) {
      return sandboxApiCall(method, subPath, bodyObj, adminToken);
    }
    var url = CFG.apiBase + '/api/events/' + encodeURIComponent(CFG.slug) + '/' + subPath;
    var headers = { 'Accept': 'application/json' };
    if (bodyObj !== null && bodyObj !== undefined) headers['Content-Type'] = 'application/json';
    if (adminToken) headers['Authorization'] = 'Bearer ' + adminToken;
    var res = await fetch(url, {
      method: method,
      headers: headers,
      body: (bodyObj !== null && bodyObj !== undefined) ? JSON.stringify(bodyObj) : undefined,
      credentials: 'omit',
      cache: 'no-store'
    });
    var j = await res.json().catch(function () { return { ok: false, error: 'HTTP ' + res.status }; });
    if (!res.ok || !j.ok) {
      var err = new Error(j.error || ('요청 처리 실패 (' + res.status + ')'));
      err.code = j.code || '';
      err.status = res.status;
      throw err;
    }
    return j;
  }

  function sandboxComputeSummary() {
    var byAtt = {}, byDay = {}, byBq = {}, diet = [];
    var act = 0, can = 0;
    sandboxStore.rows.forEach(function (r) {
      if (r.status === 'cancelled') { can++; return; }
      act++;
      var ak = r.attendance_label || r.attendance_id;
      byAtt[ak] = (byAtt[ak] || 0) + 1;
      try {
        JSON.parse(r.attendance_days_json || '[]').forEach(function (d) { byDay[d] = (byDay[d] || 0) + 1; });
      } catch (e) {}
      var bk = r.banquet_label || r.banquet_choice || '미선택';
      byBq[bk] = (byBq[bk] || 0) + 1;
      if (r.dietary_note) diet.push({ id: r.id, name: r.name, affiliation: r.affiliation, banquet_label: bk, dietary_note: r.dietary_note });
    });
    return {
      total_active: act, total_cancelled: can, reg_open: sandboxStore.reg_open,
      capacity: sandboxStore.capacity, deadline_iso: CFG.deadline || '', purged_at: sandboxStore.purged_at,
      by_attendance: byAtt, by_day: byDay, by_banquet: byBq, dietary_items: diet
    };
  }

  async function sandboxApiCall(method, subPath, body, tok) {
    var b = body || {};
    if (method === 'GET' && subPath === 'public') {
      var actRows = sandboxStore.rows.filter(function (r) { return r.status === 'active'; });
      var isFull = sandboxStore.capacity > 0 && actRows.length >= sandboxStore.capacity;
      return {
        ok: true, initialized: true, reg_open: sandboxStore.reg_open && !isFull,
        capacity: sandboxStore.capacity, active_count: actRows.length, is_full: isFull,
        participants: CFG.publicRosterEnabled ? actRows.filter(function (r) { return r.consent_public; }).map(function (r) { return { name: r.name, affiliation: r.affiliation }; }) : []
      };
    }
    if (method === 'POST' && subPath === 'register') {
      if (!sandboxStore.reg_open) throw new Error('참가 신청 접수가 마감되었습니다.');
      if (!b.name || !b.affiliation || !b.email || !b.consent_privacy) throw new Error('필수 항목과 개인정보 동의를 확인해 주세요.');
      var em = String(b.email).trim().toLowerCase();
      var ex = sandboxStore.rows.find(function (r) { return r.email.toLowerCase() === em; });
      var now = new Date().toISOString();
      if (ex && ex.status === 'active') {
        if (!b.receipt_code || String(b.receipt_code).toUpperCase() !== ex.receipt_code) {
          throw new Error('이미 신청된 이메일입니다. [내 신청 확인 · 변경 · 취소] 탭에서 확인 코드로 수정해 주세요.');
        }
        Object.assign(ex, {
          name: b.name, affiliation: b.affiliation, role_title: b.role_title || '', phone: b.phone || '',
          attendance_id: b.attendance_id, attendance_label: b.attendance_label,
          attendance_days_json: JSON.stringify(b.attendance_days || []),
          banquet_choice: b.banquet_choice || 'none', banquet_label: b.banquet_label || '',
          dietary_note: b.dietary_note || '', memo: b.memo || '', consent_public: Boolean(b.consent_public), updated_at: now
        });
        return { ok: true, status: 'updated', receipt_code: ex.receipt_code };
      }
      var code = 'REG-DEMO-' + String(1000 + (++sandboxStore.seq));
      var rec = {
        id: sandboxStore.seq, receipt_code: code, name: b.name, affiliation: b.affiliation,
        role_title: b.role_title || '', email: b.email.trim(), phone: b.phone || '',
        attendance_id: b.attendance_id, attendance_label: b.attendance_label,
        attendance_days_json: JSON.stringify(b.attendance_days || []),
        banquet_choice: b.banquet_choice || 'none', banquet_label: b.banquet_label || '',
        dietary_note: b.dietary_note || '', memo: b.memo || '', consent_public: Boolean(b.consent_public),
        status: 'active', created_at: now, updated_at: now
      };
      if (ex) Object.assign(ex, rec); else sandboxStore.rows.unshift(rec);
      return { ok: true, status: 'created', receipt_code: code };
    }
    if (method === 'POST' && (subPath === 'self-lookup' || subPath === 'self-cancel')) {
      var em2 = String(b.email || '').trim().toLowerCase();
      var cd2 = String(b.receipt_code || '').trim().toUpperCase();
      var hit = sandboxStore.rows.find(function (r) { return r.email.toLowerCase() === em2 && r.receipt_code === cd2; });
      if (!hit) throw new Error('이메일 또는 신청 확인 코드가 일치하지 않습니다.');
      if (subPath === 'self-cancel') { hit.status = 'cancelled'; return { ok: true, status: 'cancelled' }; }
      return { ok: true, record: hit };
    }
    if (method === 'POST' && subPath === 'admin/login') {
      if (String(b.password || '').trim() !== sandboxStore.admin_pw) throw new Error('체험 모드 기본 비밀번호는 admin1234 입니다.');
      return { ok: true, token: 'sandbox-token-' + CFG.slug };
    }
    if (tok !== 'sandbox-token-' + CFG.slug) throw new Error('관리자 로그인이 필요합니다.');
    if (method === 'GET' && subPath === 'admin/dashboard') {
      return { ok: true, event_slug: CFG.slug, title_ko: CFG.title.ko, summary: sandboxComputeSummary(), rows: sandboxStore.rows.slice() };
    }
    if (method === 'POST' && subPath === 'admin/toggle-status') {
      if (b.reg_open !== undefined) sandboxStore.reg_open = Boolean(b.reg_open);
      if (b.capacity !== undefined) sandboxStore.capacity = Math.max(0, parseInt(b.capacity, 10) || 0);
      return { ok: true, reg_open: sandboxStore.reg_open, capacity: sandboxStore.capacity };
    }
    if (method === 'POST' && subPath === 'admin/update-row') {
      var rw = sandboxStore.rows.find(function (r) { return r.id === Number(b.id); });
      if (!rw) throw new Error('대상을 찾을 수 없습니다.');
      if (b.status) rw.status = b.status;
      if (b.banquet_choice !== undefined) rw.banquet_choice = b.banquet_choice;
      if (b.banquet_label !== undefined) rw.banquet_label = b.banquet_label;
      return { ok: true, id: rw.id, status: rw.status };
    }
    if (method === 'POST' && subPath === 'admin/purge-pii') {
      if (b.confirm_phrase !== '개인정보영구파기' && b.confirm_phrase !== 'PURGE') throw new Error("확인 문구 '개인정보영구파기'를 입력해 주세요.");
      if (String(b.password || '').trim() !== sandboxStore.admin_pw) throw new Error('관리자 비밀번호가 일치하지 않습니다.');
      var cnt = sandboxStore.rows.length;
      sandboxStore.rows = [];
      sandboxStore.reg_open = false;
      sandboxStore.purged_at = new Date().toISOString();
      return { ok: true, deleted_count: cnt, purged_at: sandboxStore.purged_at };
    }
    throw new Error('지원하지 않는 요청');
  }

  // ---------- 순수 클라이언트 엑셀(.xlsx 3시트 OpenXML + UTF-8 BOM .csv) 생성기 (수식 주입 방어 내장) ----------
  function safeSpreadsheetCell(val) {
    if (val === null || val === undefined) return '';
    var s = String(val).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    if (/^[=+\-@\t\r]/.test(s)) return "'" + s;
    return s;
  }

  function xmlEsc(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function colLetter(idx) {
    var n = idx + 1, s = '';
    while (n > 0) {
      var m = (n - 1) % 26;
      s = String.fromCharCode(65 + m) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function buildWorksheetXml(aoa) {
    var rowsXml = [];
    for (var r = 0; r < aoa.length; r++) {
      var row = aoa[r] || [];
      var cells = [];
      for (var c = 0; c < row.length; c++) {
        var ref = colLetter(c) + String(r + 1);
        var raw = row[c];
        var styleAttr = r === 0 ? ' s="1"' : ' s="0"';
        if (typeof raw === 'number' && isFinite(raw) && r > 0) {
          cells.push('<c r="' + ref + '"' + styleAttr + '><v>' + String(raw) + '</v></c>');
        } else {
          var txt = xmlEsc(safeSpreadsheetCell(raw));
          cells.push('<c r="' + ref + '" t="inlineStr"' + styleAttr + '><is><t xml:space="preserve">' + txt + '</t></is></c>');
        }
      }
      rowsXml.push('<row r="' + String(r + 1) + '">' + cells.join('') + '</row>');
    }
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
      + '<sheetData>' + rowsXml.join('') + '</sheetData></worksheet>';
  }

  var CRC_TABLE = (function () {
    var tbl = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      tbl[n] = c >>> 0;
    }
    return tbl;
  })();

  function crc32Bytes(u8) {
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < u8.length; i++) crc = CRC_TABLE[(crc ^ u8[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function makeStoreZipBytes(entries) {
    var enc = new TextEncoder();
    var localParts = [], centralParts = [], offset = 0;
    entries.forEach(function (ent) {
      var nameBytes = enc.encode(ent.name);
      var dataBytes = typeof ent.data === 'string' ? enc.encode(ent.data) : ent.data;
      var crc = crc32Bytes(dataBytes);
      var sz = dataBytes.length;

      var lh = new Uint8Array(30 + nameBytes.length);
      var lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0x5921, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, sz, true);
      lv.setUint32(22, sz, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);

      var ch = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0x5921, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, sz, true);
      cv.setUint32(24, sz, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);

      localParts.push(lh, dataBytes);
      centralParts.push(ch);
      offset += lh.length + dataBytes.length;
    });

    var cdSize = centralParts.reduce(function (a, b) { return a + b.length; }, 0);
    var eocd = new Uint8Array(22);
    var ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);

    var total = offset + cdSize + 22;
    var out = new Uint8Array(total);
    var pos = 0;
    localParts.concat(centralParts).concat([eocd]).forEach(function (chunk) {
      out.set(chunk, pos);
      pos += chunk.length;
    });
    return out;
  }

  function buildThreeSheetXlsxBytes(dashData) {
    var rows = dashData.rows || [];
    var sum = dashData.summary || {};

    var s1 = [['번호', '상태', '성명', '소속', '직위/구분', '이메일', '연락처', '참석구분', '뱅큇(만찬)', '식사제한/알레르기', '비고', '명단공개동의', '접수시각']];
    rows.forEach(function (r) {
      s1.push([
        Number(r.id || 0),
        r.status === 'cancelled' ? '취소됨' : '유효 신청',
        r.name || '', r.affiliation || '', r.role_title || '', r.email || '', r.phone || '',
        r.attendance_label || r.attendance_id || '',
        r.banquet_label || r.banquet_choice || '',
        r.dietary_note || '', r.memo || '',
        r.consent_public ? '동의' : '미동의',
        r.created_at || ''
      ]);
    });

    var s2 = [
      ['집계 구분', '항목', '인원(명)'],
      ['전체 현황', '유효 신청자 합계', Number(sum.total_active || 0)],
      ['전체 현황', '취소자 합계', Number(sum.total_cancelled || 0)]
    ];
    Object.keys(sum.by_banquet || {}).forEach(function (k) {
      s2.push(['뱅큇(만찬) 집계', k, Number(sum.by_banquet[k] || 0)]);
    });
    Object.keys(sum.by_attendance || {}).forEach(function (k) {
      s2.push(['참석 구분별 집계', k, Number(sum.by_attendance[k] || 0)]);
    });
    Object.keys(sum.by_day || {}).sort().forEach(function (k) {
      s2.push(['일자별 참석 집계', k, Number(sum.by_day[k] || 0)]);
    });
    if ((sum.dietary_items || []).length) {
      s2.push(['', '', '']);
      s2.push(['식사 제한 요청자', '성명 (소속)', '요청 내용']);
      sum.dietary_items.forEach(function (it) {
        s2.push([it.banquet_label || '뱅큇', it.name + ' (' + it.affiliation + ')', it.dietary_note]);
      });
    }

    var s3 = [['성명', '소속', '직위/구분', '참석구분', '뱅큇표시']];
    rows.filter(function (r) { return r.status !== 'cancelled'; }).forEach(function (r) {
      s3.push([r.name || '', r.affiliation || '', r.role_title || '', r.attendance_label || '', r.banquet_label || '']);
    });

    var files = [
      {
        name: '[Content_Types].xml',
        data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
          + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
          + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
          + '<Default Extension="xml" ContentType="application/xml"/>'
          + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
          + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
          + '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
          + '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
          + '<Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
          + '</Types>'
      },
      {
        name: '_rels/.rels',
        data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
          + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
          + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
          + '</Relationships>'
      },
      {
        name: 'xl/workbook.xml',
        data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
          + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
          + '<sheets>'
          + '<sheet name="1_전체신청명단" sheetId="1" r:id="rId1"/>'
          + '<sheet name="2_뱅큇_일자집계" sheetId="2" r:id="rId2"/>'
          + '<sheet name="3_명찰인쇄용" sheetId="3" r:id="rId3"/>'
          + '</sheets></workbook>'
      },
      {
        name: 'xl/_rels/workbook.xml.rels',
        data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
          + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
          + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
          + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>'
          + '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>'
          + '<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
          + '</Relationships>'
      },
      {
        name: 'xl/styles.xml',
        data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
          + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
          + '<fonts count="2"><font><sz val="11"/><name val="Malgun Gothic"/></font><font><b/><sz val="11"/><name val="Malgun Gothic"/></font></fonts>'
          + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
          + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
          + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
          + '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>'
          + '</styleSheet>'
      },
      { name: 'xl/worksheets/sheet1.xml', data: buildWorksheetXml(s1) },
      { name: 'xl/worksheets/sheet2.xml', data: buildWorksheetXml(s2) },
      { name: 'xl/worksheets/sheet3.xml', data: buildWorksheetXml(s3) }
    ];
    return makeStoreZipBytes(files);
  }

  function buildUtf8BomCsv(dashData) {
    var rows = dashData.rows || [];
    var header = ['번호', '상태', '성명', '소속', '직위/구분', '이메일', '연락처', '참석구분', '뱅큇(만찬)', '식사제한', '비고', '명단공개동의', '접수시각'];
    var lines = [header];
    rows.forEach(function (r) {
      lines.push([
        r.id, r.status === 'cancelled' ? '취소됨' : '유효 신청', r.name, r.affiliation, r.role_title,
        r.email, r.phone, r.attendance_label || r.attendance_id, r.banquet_label || r.banquet_choice,
        r.dietary_note, r.memo, r.consent_public ? 'Y' : 'N', r.created_at
      ]);
    });
    var csvBody = lines.map(function (cols) {
      return cols.map(function (v) {
        var s = safeSpreadsheetCell(v);
        if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
        return s;
      }).join(',');
    }).join('\r\n');
    return '\uFEFF' + csvBody;
  }

  function triggerBlobDownload(bytesOrText, mime, filename) {
    var blob = new Blob([bytesOrText], { type: mime });
    var u = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = u;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { a.remove(); URL.revokeObjectURL(u); }, 400);
  }

  // 글로벌 테스트 훅 (E2E에서 실제 생성된 XLSX 바이트 무결성 검사용 · 민감정보 비포함)
  window.__confD1BuildXlsxPreviewBytes = buildThreeSheetXlsxBytes;

  // ---------- UI 상태 및 DOM 생성 도우미 ----------
  var ui = {
    tab: 'register', // 'register' | 'lookup'
    publicState: { loaded: false, reg_open: true, active_count: 0, capacity: CFG.capacity || 0, participants: [] },
    submitting: false,
    msg: '',
    msgKind: 'ok',
    lastReceipt: null, // { code, name, attendance_label, banquet_label, email }
    lookupRecord: null,
    lookupEmail: '',
    lookupCode: '',
    adminOpen: false,
    adminToken: '', // 순수 메모리 전용! 탭 닫으면 즉시 소멸
    adminDash: null,
    adminFilter: 'all', // 'all' | 'active' | 'banquet' | 'cancelled'
    adminSearch: '',
    adminMsg: '',
    lastPurgeCert: null
  };

  window.addEventListener('pagehide', function () { ui.adminToken = ''; ui.adminDash = null; });
  window.addEventListener('beforeunload', function () { ui.adminToken = ''; ui.adminDash = null; });

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'text') node.textContent = String(v);
        else if (k.indexOf('on') === 0 && typeof v === 'function') node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v === true ? k : String(v));
      });
    }
    (children || []).forEach(function (c) {
      if (!c) return;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  }

  async function refreshPublicStatus() {
    try {
      var res = await apiCall('GET', 'public');
      ui.publicState = {
        loaded: true,
        initialized: res.initialized !== false,
        reg_open: Boolean(res.reg_open),
        active_count: Number(res.active_count || 0),
        capacity: Number(res.capacity || 0),
        participants: Array.isArray(res.participants) ? res.participants : []
      };
    } catch (e) {
      ui.publicState.loaded = true;
    }
    paintWidget();
  }

  function buildRegisterTabDom() {
    if (ui.lastReceipt) {
      var rc = ui.lastReceipt;
      var copyBtn = el('button', {
        type: 'button', class: 'd1-btn-ghost', id: 'btn-d1-copy-receipt',
        text: tr('copy_code'),
        onclick: function () {
          if (navigator.clipboard) navigator.clipboard.writeText(rc.code);
          copyBtn.textContent = tr('copied') + ' ✓';
        }
      });
      return el('div', { class: 'd1-receipt-card', id: 'd1-receipt-card' }, [
        el('h4', { style: 'margin:0 0 6px;font-size:16px;color:#14532d', text: tr('receipt_title') }),
        el('p', { style: 'margin:0 0 8px;font-size:13px;color:#166534', text: tr('receipt_help') }),
        el('div', { style: 'display:flex;align-items:center;gap:10px;flex-wrap:wrap' }, [
          el('span', { class: 'd1-receipt-code', id: 'd1-receipt-code-val', text: rc.code }),
          copyBtn
        ]),
        el('div', { style: 'margin-top:8px;font-size:13px;color:#1e293b' }, [
          rc.name + ' · ' + rc.attendance_label + (rc.banquet_label ? (' · ' + rc.banquet_label) : '')
        ]),
        el('div', { style: 'margin-top:12px' }, [
          el('button', {
            type: 'button', class: 'd1-btn-ghost', text: tr('new_form'),
            onclick: function () { ui.lastReceipt = null; ui.msg = ''; paintWidget(); }
          })
        ])
      ]);
    }

    if (ui.publicState.loaded && !ui.publicState.reg_open) {
      return el('div', { class: 'd1-msg is-err', id: 'd1-closed-notice', text: tr('closed_msg') });
    }

    var attOpts = CFG.attendanceOptions && CFG.attendanceOptions.length
      ? CFG.attendanceOptions
      : [{ id: 'attend-all', label: { ko: '행사 참석', en: 'Attend' }, days: [] }];
    var bqOpts = CFG.banquetOptions && CFG.banquetOptions.length
      ? CFG.banquetOptions
      : [{ id: 'banquet-yes', attending: true, label: { ko: '뱅큇 참석', en: 'Attend Banquet' } }, { id: 'banquet-no', attending: false, label: { ko: '뱅큇 불참', en: 'Decline Banquet' } }];

    var prefill = ui.lookupRecord || {};
    var nameIn = el('input', { type: 'text', class: 'd1-input', id: 'd1-in-name', required: 'required', placeholder: tr('name_ph'), value: prefill.name || '' });
    var affIn = el('input', { type: 'text', class: 'd1-input', id: 'd1-in-affiliation', required: 'required', placeholder: tr('aff_ph'), value: prefill.affiliation || '' });
    var emailIn = el('input', { type: 'email', class: 'd1-input', id: 'd1-in-email', required: 'required', placeholder: tr('email_ph'), value: prefill.email || '' });
    var roleSel = el('select', { class: 'd1-select', id: 'd1-in-role' }, tr('role_opts').map(function (opt, idx) {
      var val = idx === 0 ? '' : opt;
      return el('option', { value: val, selected: prefill.role_title === val ? 'selected' : null, text: opt });
    }));
    var phoneIn = el('input', { type: 'tel', class: 'd1-input', id: 'd1-in-phone', placeholder: tr('phone_ph'), value: prefill.phone || '' });
    var dietIn = el('input', { type: 'text', class: 'd1-input', id: 'd1-in-dietary', placeholder: tr('dietary_ph'), value: prefill.dietary_note || '' });
    var memoIn = el('textarea', { class: 'd1-textarea', id: 'd1-in-memo', rows: '2', text: prefill.memo || '' });
    var hpIn = el('input', { type: 'text', tabindex: '-1', autocomplete: 'off', style: 'position:absolute;left:-9999px;width:1px;height:1px' });

    var selectedAttId = prefill.attendance_id || attOpts[0].id;
    var selectedBqId = prefill.banquet_choice || bqOpts[0].id;

    var attGroup = el('div', { class: 'd1-choice-group', role: 'radiogroup', 'aria-label': tr('attend') }, attOpts.map(function (o) {
      var r = el('input', {
        type: 'radio', name: 'd1-att-choice', value: o.id,
        checked: selectedAttId === o.id ? 'checked' : null,
        onchange: function () { selectedAttId = o.id; }
      });
      return el('label', { class: 'd1-choice-card' }, [r, el('span', { text: bi(o.label) })]);
    }));

    var bqGroup = el('div', { class: 'd1-choice-group', role: 'radiogroup', 'aria-label': tr('banquet') }, bqOpts.map(function (bo) {
      var r = el('input', {
        type: 'radio', name: 'd1-bq-choice', value: bo.id,
        checked: selectedBqId === bo.id ? 'checked' : null,
        onchange: function () { selectedBqId = bo.id; }
      });
      return el('label', { class: 'd1-choice-card' }, [r, el('span', { text: bi(bo.label) })]);
    }));

    var pubChk = el('input', { type: 'checkbox', id: 'd1-in-consent-pub', checked: prefill.consent_public ? 'checked' : null });
    var privChk = el('input', { type: 'checkbox', id: 'd1-in-consent-priv', required: 'required', checked: ui.lookupRecord ? 'checked' : null });

    var form = el('form', {
      id: 'd1-builtin-reg-form',
      onsubmit: async function (ev) {
        ev.preventDefault();
        if (ui.submitting) return;
        var chosenAtt = attOpts.find(function (x) { return x.id === selectedAttId; }) || attOpts[0];
        var chosenBq = bqOpts.find(function (x) { return x.id === selectedBqId; }) || bqOpts[0];
        ui.submitting = true;
        ui.msg = '';
        paintWidget();
        try {
          var payload = {
            name: nameIn.value.trim(),
            affiliation: affIn.value.trim(),
            role_title: CFG.roleEnabled ? roleSel.value : '',
            email: emailIn.value.trim(),
            phone: CFG.phoneEnabled ? phoneIn.value.trim() : '',
            attendance_id: chosenAtt.id,
            attendance_label: bi(chosenAtt.label),
            attendance_days: chosenAtt.days || [],
            banquet_choice: CFG.banquetEnabled ? chosenBq.id : 'not-applicable',
            banquet_label: CFG.banquetEnabled ? bi(chosenBq.label) : '',
            dietary_note: (CFG.banquetEnabled && CFG.dietaryEnabled) ? dietIn.value.trim() : '',
            memo: CFG.memoEnabled ? memoIn.value.trim() : '',
            consent_public: CFG.publicRosterEnabled ? Boolean(pubChk.checked) : false,
            consent_privacy: Boolean(privChk.checked),
            receipt_code: ui.lookupRecord ? ui.lookupCode : '',
            hp: hpIn.value
          };
          var res = await apiCall('POST', 'register', payload);
          ui.lastReceipt = {
            code: res.receipt_code,
            name: payload.name,
            email: payload.email,
            attendance_label: payload.attendance_label,
            banquet_label: payload.banquet_label
          };
          ui.lookupRecord = null;
          ui.msg = '';
          await refreshPublicStatus();
        } catch (err) {
          ui.msg = err.message;
          ui.msgKind = 'err';
        } finally {
          ui.submitting = false;
          paintWidget();
        }
      }
    }, [
      hpIn,
      ui.lookupRecord ? el('div', { class: 'd1-msg is-ok', style: 'margin:0 0 12px' }, [
        '기존 신청 내역을 불러왔습니다. 참석 일정이나 뱅큇 여부를 수정한 뒤 제출 버튼을 누르세요.'
      ]) : null,
      el('div', { class: 'd1-form-grid' }, [
        el('label', { class: 'd1-field' }, [
          el('span', { class: 'd1-label' }, [tr('name'), el('span', { class: 'd1-req', text: '*' })]),
          nameIn
        ]),
        el('label', { class: 'd1-field' }, [
          el('span', { class: 'd1-label' }, [tr('aff'), el('span', { class: 'd1-req', text: '*' })]),
          affIn
        ]),
        el('label', { class: 'd1-field' }, [
          el('span', { class: 'd1-label' }, [tr('email'), el('span', { class: 'd1-req', text: '*' })]),
          emailIn
        ]),
        CFG.roleEnabled ? el('label', { class: 'd1-field' }, [
          el('span', { class: 'd1-label', text: tr('role') }),
          roleSel
        ]) : null,
        CFG.phoneEnabled ? el('label', { class: 'd1-field' }, [
          el('span', { class: 'd1-label', text: tr('phone') }),
          phoneIn
        ]) : null,
        el('div', { class: 'd1-field is-full' }, [
          el('span', { class: 'd1-label' }, [tr('attend'), el('span', { class: 'd1-req', text: '*' })]),
          attGroup
        ]),
        CFG.banquetEnabled ? el('div', { class: 'd1-field is-full d1-banquet-box' }, [
          el('span', { class: 'd1-label' }, [tr('banquet'), el('span', { class: 'd1-req', text: '*' })]),
          el('div', { style: 'margin-top:6px' }, [bqGroup]),
          CFG.dietaryEnabled ? el('label', { class: 'd1-field', style: 'margin-top:10px' }, [
            el('span', { class: 'd1-label', style: 'font-weight:600', text: tr('dietary') }),
            dietIn
          ]) : null
        ]) : null,
        CFG.memoEnabled ? el('label', { class: 'd1-field is-full' }, [
          el('span', { class: 'd1-label', text: tr('memo') }),
          memoIn
        ]) : null,
        el('div', { class: 'd1-field is-full' }, [
          el('div', { class: 'd1-privacy-box', text: bi(CFG.privacyNotice) }),
          el('label', { class: 'd1-check-row' }, [privChk, el('span', { text: tr('consent_priv') })]),
          CFG.publicRosterEnabled ? el('label', { class: 'd1-check-row' }, [pubChk, el('span', { text: tr('consent_pub') })]) : null
        ])
      ]),
      el('div', { style: 'margin-top:14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap' }, [
        el('button', {
          type: 'submit', class: 'd1-btn-primary', id: 'btn-d1-submit-reg',
          disabled: ui.submitting ? 'disabled' : null,
          text: ui.submitting ? tr('submitting') : (ui.lookupRecord ? '신청·뱅큇 변경 저장하기' : tr('submit'))
        })
      ]),
      ui.msg ? el('div', { class: 'd1-msg ' + (ui.msgKind === 'err' ? 'is-err' : 'is-ok'), id: 'd1-form-msg', text: ui.msg }) : null
    ]);
    return form;
  }

  function buildLookupTabDom() {
    var emIn = el('input', { type: 'email', class: 'd1-input', id: 'd1-lookup-email', placeholder: tr('email_ph'), value: ui.lookupEmail });
    var cdIn = el('input', { type: 'text', class: 'd1-input', id: 'd1-lookup-code', placeholder: 'REG-XXXX-XXXX', value: ui.lookupCode });

    var box = el('div', { id: 'd1-lookup-panel' }, [
      el('p', { style: 'margin:0 0 12px;font-size:13.5px;color:#475569', text: tr('lookup_desc') }),
      el('div', { class: 'd1-form-grid' }, [
        el('label', { class: 'd1-field' }, [el('span', { class: 'd1-label', text: tr('email') }), emIn]),
        el('label', { class: 'd1-field' }, [el('span', { class: 'd1-label', text: tr('code_label') }), cdIn])
      ]),
      el('div', { style: 'margin-top:12px;display:flex;gap:8px;flex-wrap:wrap' }, [
        el('button', {
          type: 'button', class: 'd1-btn-primary', id: 'btn-d1-do-lookup',
          text: tr('lookup_btn'),
          onclick: async function () {
            ui.lookupEmail = emIn.value.trim();
            ui.lookupCode = cdIn.value.trim().toUpperCase();
            ui.msg = '';
            try {
              var res = await apiCall('POST', 'self-lookup', { email: ui.lookupEmail, receipt_code: ui.lookupCode });
              ui.lookupRecord = res.record;
              ui.msg = '신청 내역을 확인했습니다 (' + (res.record.status === 'cancelled' ? '취소됨' : '유효 신청') + ').';
              ui.msgKind = 'ok';
            } catch (err) {
              ui.lookupRecord = null;
              ui.msg = err.message;
              ui.msgKind = 'err';
            }
            paintWidget();
          }
        })
      ])
    ]);

    if (ui.lookupRecord) {
      var rec = ui.lookupRecord;
      box.appendChild(el('div', { class: 'd1-banquet-box', style: 'margin-top:14px' }, [
        el('strong', { text: rec.name + ' (' + rec.affiliation + ') — ' + (rec.status === 'cancelled' ? '취소됨' : '정상 등록') }),
        el('div', { style: 'font-size:13px;margin-top:4px;color:#334155', text: '참석: ' + (rec.attendance_label || '-') + (rec.banquet_label ? (' · 뱅큇: ' + rec.banquet_label) : '') + (rec.dietary_note ? (' · 식사 메모: ' + rec.dietary_note) : '') }),
        rec.status !== 'cancelled' ? el('div', { style: 'margin-top:10px;display:flex;gap:8px;flex-wrap:wrap' }, [
          el('button', {
            type: 'button', class: 'd1-btn-ghost', id: 'btn-d1-edit-my-reg',
            text: '일정 · 뱅큇 참석 변경하기',
            onclick: function () { ui.tab = 'register'; ui.msg = ''; paintWidget(); }
          }),
          el('button', {
            type: 'button', class: 'd1-btn-danger', id: 'btn-d1-cancel-my-reg',
            text: tr('cancel_reg_btn'),
            onclick: async function () {
              try {
                await apiCall('POST', 'self-cancel', { email: ui.lookupEmail, receipt_code: ui.lookupCode });
                ui.lookupRecord.status = 'cancelled';
                ui.msg = '참가 신청이 취소되었습니다.';
                ui.msgKind = 'ok';
                await refreshPublicStatus();
              } catch (err) {
                ui.msg = err.message;
                ui.msgKind = 'err';
                paintWidget();
              }
            }
          })
        ]) : null
      ]));
    }
    if (ui.msg) {
      box.appendChild(el('div', { class: 'd1-msg ' + (ui.msgKind === 'err' ? 'is-err' : 'is-ok'), text: ui.msg }));
    }
    return box;
  }

  // ---------- 학회별 비밀번호 보호 담당자 관리 모달 ----------
  async function loadAdminDashboard() {
    if (!ui.adminToken) return;
    var res = await apiCall('GET', 'admin/dashboard', null, ui.adminToken);
    ui.adminDash = res;
    paintAdminModal();
  }

  function paintAdminModal() {
    var existing = document.getElementById('d1-admin-backdrop');
    if (!ui.adminOpen) {
      if (existing) existing.remove();
      return;
    }
    if (!existing) {
      existing = el('div', {
        class: 'd1-admin-backdrop', id: 'd1-admin-backdrop', role: 'dialog', 'aria-modal': 'true',
        onclick: function (ev) { if (ev.target === existing) { ui.adminOpen = false; paintAdminModal(); } }
      });
      document.body.appendChild(existing);
    }
    existing.innerHTML = '';

    var card = el('div', { class: 'd1-admin-modal', id: 'd1-admin-modal' });
    card.appendChild(el('div', { style: 'display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;padding-bottom:12px;border-bottom:1px solid #e2e8f0' }, [
      el('div', {}, [
        el('div', { style: 'font-size:12px;font-weight:700;color:#1d4ed8', text: '학회 고유 공간 격리 관리 · ' + CFG.slug }),
        el('h3', { style: 'margin:2px 0 0;font-size:19px', text: bi(CFG.title) + ' — 참가자 · 뱅큇 관리' })
      ]),
      el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' }, [
        ui.adminToken ? el('button', {
          type: 'button', class: 'd1-btn-ghost', id: 'btn-d1-admin-logout',
          text: '로그아웃 (메모리 잠금)',
          onclick: function () { ui.adminToken = ''; ui.adminDash = null; ui.adminMsg = ''; paintAdminModal(); }
        }) : null,
        el('button', {
          type: 'button', class: 'd1-btn-ghost', id: 'btn-d1-admin-close',
          text: '닫기',
          onclick: function () { ui.adminOpen = false; paintAdminModal(); }
        })
      ])
    ]));

    if (!ui.adminToken) {
      var pwIn = el('input', {
        type: 'password', class: 'd1-input', id: 'd1-admin-pw-input',
        autocomplete: 'off', placeholder: isSandboxMode() ? '미리보기 체험 비밀번호: admin1234' : ('[' + CFG.slug + '] 학회 전용 관리자 비밀번호 입력')
      });
      card.appendChild(el('form', {
        style: 'margin-top:16px;max-width:440px',
        onsubmit: async function (ev) {
          ev.preventDefault();
          var rawPw = pwIn.value.trim();
          pwIn.value = '';
          ui.adminMsg = '';
          try {
            var res = await apiCall('POST', 'admin/login', { password: rawPw });
            ui.adminToken = res.token;
            await loadAdminDashboard();
          } catch (err) {
            ui.adminMsg = err.message;
            paintAdminModal();
          }
        }
      }, [
        isSandboxMode() ? el('div', { class: 'd1-msg is-ok', style: 'margin:0 0 12px' }, [
          '현재 미리보기 체험 모드입니다. 체험용 비밀번호 admin1234 를 입력하면 명단·뱅큇 집계·마감·엑셀(.xlsx)·개인정보 파기 화면을 모두 시험할 수 있습니다.'
        ]) : el('p', { style: 'margin:0 0 10px;font-size:13.5px;color:#475569', text: '스튜디오 [제작 5]에서 이 학회 전용으로 설정한 관리자 비밀번호를 입력하세요. 다른 학회 비밀번호로는 접근할 수 없으며, 창을 닫으면 자동 로그아웃됩니다.' }),
        el('label', { class: 'd1-field' }, [
          el('span', { class: 'd1-label', text: '이 학회 전용 관리자 비밀번호' }),
          pwIn
        ]),
        el('div', { style: 'margin-top:12px' }, [
          el('button', { type: 'submit', class: 'd1-btn-primary', id: 'btn-d1-admin-login-submit', text: '관리 대시보드 열기' })
        ]),
        ui.adminMsg ? el('div', { class: 'd1-msg is-err', text: ui.adminMsg }) : null
      ]));
      existing.appendChild(card);
      setTimeout(function () { pwIn.focus(); }, 30);
      return;
    }

    var dash = ui.adminDash || { summary: {}, rows: [] };
    var sum = dash.summary || {};
    var bqTotalYes = 0;
    Object.keys(sum.by_banquet || {}).forEach(function (k) {
      if (!/불참|not|decline|none/i.test(k)) bqTotalYes += Number(sum.by_banquet[k] || 0);
    });

    // 1) 상단 핵심 지표 4종
    card.appendChild(el('div', { class: 'd1-kpi-grid', id: 'd1-admin-kpi-grid' }, [
      el('div', { class: 'd1-kpi-card' }, [
        el('span', { text: '유효 신청자 (취소 제외)' }),
        el('strong', { id: 'd1-kpi-active', text: String(sum.total_active || 0) + '명' + (sum.capacity ? (' / 정원 ' + sum.capacity + '명') : '') })
      ]),
      el('div', { class: 'd1-kpi-card' }, [
        el('span', { text: '뱅큇(만찬) 참석 예정' }),
        el('strong', { id: 'd1-kpi-banquet', text: String(bqTotalYes) + '명' })
      ]),
      el('div', { class: 'd1-kpi-card' }, [
        el('span', { text: '식사 제한 · 알레르기 요청' }),
        el('strong', { text: String((sum.dietary_items || []).length) + '건' })
      ]),
      el('div', { class: 'd1-kpi-card' }, [
        el('span', { text: '현재 접수 상태' }),
        el('strong', {
          id: 'd1-kpi-open-state',
          style: 'color:' + (sum.reg_open ? '#047857' : '#b91c1c'),
          text: sum.reg_open ? '접수 진행 중' : '접수 마감됨'
        })
      ])
    ]));

    // 2) 원클릭 마감/오픈 & 엑셀 다운로드 제어 막대
    var capIn = el('input', {
      type: 'number', min: '0', class: 'd1-input', style: 'width:105px;min-height:36px;padding:5px 9px',
      value: String(sum.capacity || 0), title: '0이면 정원 무제한'
    });
    var slugDate = CFG.slug + '-' + new Date().toISOString().slice(0, 10);
    card.appendChild(el('div', { style: 'display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;padding:11px 13px;border-radius:11px;background:#f8fafc;border:1px solid #e2e8f0;margin-bottom:14px' }, [
      el('div', { style: 'display:flex;align-items:center;gap:8px;flex-wrap:wrap' }, [
        el('button', {
          type: 'button',
          class: sum.reg_open ? 'd1-btn-danger' : 'd1-btn-primary',
          id: 'btn-d1-toggle-open',
          text: sum.reg_open ? '지금 바로 접수 마감하기' : '참가 신청 다시 열기',
          onclick: async function () {
            await apiCall('POST', 'admin/toggle-status', { reg_open: !sum.reg_open, capacity: Number(capIn.value || 0) }, ui.adminToken);
            await refreshPublicStatus();
            await loadAdminDashboard();
          }
        }),
        el('label', { style: 'font-size:12.5px;font-weight:600;display:inline-flex;align-items:center;gap:5px' }, ['정원(0=무제한)', capIn]),
        el('button', {
          type: 'button', class: 'd1-btn-ghost', text: '정원 적용',
          onclick: async function () {
            await apiCall('POST', 'admin/toggle-status', { reg_open: sum.reg_open, capacity: Number(capIn.value || 0) }, ui.adminToken);
            await refreshPublicStatus();
            await loadAdminDashboard();
          }
        })
      ]),
      el('div', { style: 'display:flex;align-items:center;gap:8px;flex-wrap:wrap' }, [
        el('button', {
          type: 'button', class: 'd1-btn-primary', id: 'btn-d1-download-xlsx',
          style: 'min-height:38px;font-size:13px;padding:7px 14px',
          text: '엑셀 다운로드 (.xlsx · 명단/만찬집계/명찰)',
          onclick: function () {
            var bytes = buildThreeSheetXlsxBytes(dash);
            triggerBlobDownload(bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', slugDate + '-registrations.xlsx');
          }
        }),
        el('button', {
          type: 'button', class: 'd1-btn-ghost', id: 'btn-d1-download-csv',
          text: 'CSV 내려받기',
          onclick: function () {
            var csv = buildUtf8BomCsv(dash);
            triggerBlobDownload(csv, 'text/csv;charset=utf-8', slugDate + '-registrations.csv');
          }
        })
      ])
    ]));

    // 3) 뱅큇(만찬) & 참석 일정별 세부 집계표
    var bqRows = Object.keys(sum.by_banquet || {}).map(function (k) {
      return el('tr', {}, [el('td', { text: k }), el('td', { style: 'font-weight:700', text: String(sum.by_banquet[k]) + '명' })]);
    });
    var attRows = Object.keys(sum.by_attendance || {}).map(function (k) {
      return el('tr', {}, [el('td', { text: k }), el('td', { style: 'font-weight:700', text: String(sum.by_attendance[k]) + '명' })]);
    });
    Object.keys(sum.by_day || {}).sort().forEach(function (d) {
      attRows.push(el('tr', {}, [el('td', { text: '일자별 · ' + d }), el('td', { style: 'font-weight:700', text: String(sum.by_day[d]) + '명' })]));
    });

    card.appendChild(el('div', { class: 'd1-agg-grid' }, [
      el('div', { class: 'd1-table-wrap', style: 'padding:10px 12px' }, [
        el('strong', { style: 'font-size:13.5px;display:block;margin-bottom:6px', text: '뱅큇(만찬) 참석 및 식사 제한 집계' }),
        bqRows.length ? el('table', { class: 'd1-table' }, [el('tbody', {}, bqRows)]) : el('div', { style: 'font-size:12.5px;color:#64748b', text: '접수된 내역 없음' }),
        (sum.dietary_items || []).length ? el('div', { style: 'margin-top:8px;font-size:12px;color:#334155' }, [
          el('strong', { text: '식사 제한 메모: ' }),
          sum.dietary_items.map(function (d) { return d.name + '(' + d.dietary_note + ')'; }).join(', ')
        ]) : null
      ]),
      el('div', { class: 'd1-table-wrap', style: 'padding:10px 12px' }, [
        el('strong', { style: 'font-size:13.5px;display:block;margin-bottom:6px', text: '참석 구분 · 일자별 인원 집계' }),
        attRows.length ? el('table', { class: 'd1-table' }, [el('tbody', {}, attRows)]) : el('div', { style: 'font-size:12.5px;color:#64748b', text: '접수된 내역 없음' })
      ])
    ]));

    // 4) 신청자 명단 검색 · 필터 · 개별 관리 표
    var searchIn = el('input', {
      type: 'search', class: 'd1-input', style: 'width:210px;max-width:100%;min-height:36px;padding:5px 10px',
      placeholder: '이름 · 소속 · 이메일 검색', value: ui.adminSearch,
      oninput: function (ev) { ui.adminSearch = ev.target.value; paintAdminModal(); }
    });
    var filterSel = el('select', {
      class: 'd1-select', style: 'width:auto;min-height:36px;padding:5px 10px',
      onchange: function (ev) { ui.adminFilter = ev.target.value; paintAdminModal(); }
    }, [
      ['all', '전체 보기 (' + (dash.rows || []).length + ')'],
      ['active', '유효 신청만 (' + (sum.total_active || 0) + ')'],
      ['banquet', '뱅큇 참석자만 (' + bqTotalYes + ')'],
      ['cancelled', '취소자 (' + (sum.total_cancelled || 0) + ')']
    ].map(function (p) { return el('option', { value: p[0], selected: ui.adminFilter === p[0] ? 'selected' : null, text: p[1] }); }));

    card.appendChild(el('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px' }, [
      el('strong', { style: 'font-size:14px', text: '참가 신청 명단' }),
      el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' }, [searchIn, filterSel])
    ]));

    var q = (ui.adminSearch || '').trim().toLowerCase();
    var filtered = (dash.rows || []).filter(function (r) {
      if (ui.adminFilter === 'active' && r.status === 'cancelled') return false;
      if (ui.adminFilter === 'cancelled' && r.status !== 'cancelled') return false;
      if (ui.adminFilter === 'banquet' && (r.status === 'cancelled' || /불참|not|decline|none/i.test(r.banquet_label || r.banquet_choice || ''))) return false;
      if (q && ((r.name || '') + ' ' + (r.affiliation || '') + ' ' + (r.email || '')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });

    var tbodyRows = filtered.map(function (r) {
      var isCan = r.status === 'cancelled';
      return el('tr', { style: isCan ? 'opacity:0.58;background:#f8fafc' : '' }, [
        el('td', { text: String(r.id) }),
        el('td', {}, [el('strong', { text: r.name }), r.role_title ? el('div', { style: 'font-size:11px;color:#64748b', text: r.role_title }) : null]),
        el('td', { text: r.affiliation }),
        el('td', { text: r.email }),
        el('td', { text: r.attendance_label || r.attendance_id }),
        el('td', {}, [
          el('span', { text: r.banquet_label || r.banquet_choice || '-' }),
          r.dietary_note ? el('div', { style: 'font-size:11px;color:#b45309', text: '식단: ' + r.dietary_note }) : null
        ]),
        el('td', { text: isCan ? '취소됨' : '유효' }),
        el('td', {}, [
          el('button', {
            type: 'button', class: 'd1-btn-ghost', style: 'min-height:28px;padding:3px 8px;font-size:11.5px',
            text: isCan ? '복원' : '취소 처리',
            onclick: async function () {
              await apiCall('POST', 'admin/update-row', { id: r.id, status: isCan ? 'active' : 'cancelled' }, ui.adminToken);
              await refreshPublicStatus();
              await loadAdminDashboard();
            }
          })
        ])
      ]);
    });

    card.appendChild(el('div', { class: 'd1-table-wrap' }, [
      el('table', { class: 'd1-table' }, [
        el('thead', {}, [el('tr', {}, ['번호', '성명', '소속', '이메일', '참석구분', '뱅큇 · 식단', '상태', '관리'].map(function (hTxt) { return el('th', { text: hTxt }); }))]),
        el('tbody', {}, tbodyRows.length ? tbodyRows : [el('tr', {}, [el('td', { colspan: '8', style: 'text-align:center;color:#64748b;padding:16px', text: '표시할 신청 내역이 없습니다.' })])])
      ])
    ]));

    // 5) 행사 종료 후 개인정보 일괄 영구 파기 구역
    var purgePwIn = el('input', { type: 'password', class: 'd1-input', id: 'd1-purge-pw-input', autocomplete: 'off', placeholder: '관리자 비밀번호 재확인' });
    var purgePhraseIn = el('input', { type: 'text', class: 'd1-input', id: 'd1-purge-phrase-input', placeholder: '개인정보영구파기' });

    card.appendChild(el('details', { class: 'd1-purge-zone', id: 'd1-purge-zone', open: ui.lastPurgeCert ? 'open' : null }, [
      el('summary', { style: 'cursor:pointer;font-weight:700;color:#b91c1c;font-size:13.5px', text: '행사 종료 · 정산 완료 후 개인정보 일괄 영구 파기' }),
      el('p', { style: 'margin:8px 0 10px;font-size:12.5px;color:#7f1d1d', text: '필요한 집계표·명찰 엑셀을 내려받은 뒤 실행하세요. 이 학회(' + CFG.slug + ')의 신청자 개인정보 레코드가 데이터베이스에서 즉시 영구 삭제되며 복구할 수 없습니다(다른 학회 데이터에는 영향을 주지 않습니다).' }),
      el('div', { class: 'd1-form-grid', style: 'margin-bottom:10px' }, [
        el('label', { class: 'd1-field' }, [el('span', { class: 'd1-label', text: '관리자 비밀번호 재입력' }), purgePwIn]),
        el('label', { class: 'd1-field' }, [el('span', { class: 'd1-label', text: "확인 문구 입력 ('개인정보영구파기')" }), purgePhraseIn])
      ]),
      el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' }, [
        el('button', {
          type: 'button', class: 'd1-btn-danger', id: 'btn-d1-execute-purge',
          text: '이 학회 개인정보 영구 파기 실행',
          onclick: async function () {
            var pw = purgePwIn.value.trim();
            var ph = purgePhraseIn.value.trim();
            purgePwIn.value = '';
            try {
              var pRes = await apiCall('POST', 'admin/purge-pii', { password: pw, confirm_phrase: ph }, ui.adminToken);
              ui.lastPurgeCert = {
                slug: CFG.slug,
                title: bi(CFG.title),
                deleted_count: pRes.deleted_count,
                purged_at: pRes.purged_at
              };
              ui.adminMsg = pRes.message_ko || '개인정보 영구 파기를 완료했습니다.';
              await refreshPublicStatus();
              await loadAdminDashboard();
            } catch (err) {
              ui.adminMsg = err.message;
              paintAdminModal();
            }
          }
        }),
        ui.lastPurgeCert ? el('button', {
          type: 'button', class: 'd1-btn-ghost', id: 'btn-d1-download-purge-cert',
          text: '개인정보 파기 확인서(.txt) 내려받기',
          onclick: function () {
            var c = ui.lastPurgeCert;
            var txt = '[개인정보 영구 파기 확인서]\r\n'
              + '행사명: ' + c.title + '\r\n'
              + '학회 식별자(slug): ' + c.slug + '\r\n'
              + '영구 삭제된 신청 레코드 수: ' + c.deleted_count + '건 (잔존 0건)\r\n'
              + '파기 일시(UTC): ' + c.purged_at + '\r\n'
              + '처리 방식: 학회별 격리 D1/SQLite 테이블 DELETE 영구 삭제 및 접수 마감 잠금\r\n';
            triggerBlobDownload(txt, 'text/plain;charset=utf-8', c.slug + '-pii-purge-certificate.txt');
          }
        }) : null
      ]),
      ui.adminMsg ? el('div', { class: 'd1-msg ' + (ui.lastPurgeCert ? 'is-ok' : 'is-err'), id: 'd1-admin-msg', text: ui.adminMsg }) : null
    ]));

    existing.appendChild(card);
  }

  function ensureHostContainer() {
    var sec = document.getElementById('registration');
    if (!sec) {
      sec = el('section', { id: 'registration', style: 'max-width:980px;margin:32px auto;padding:0 18px' }, [
        el('h2', { text: curLang() === 'en' ? 'Registration' : '참가 신청' })
      ]);
      var mainEl = document.querySelector('main') || document.getElementById('app') || document.body;
      mainEl.appendChild(sec);
    }
    var mount = document.getElementById('d1-reg-root');
    if (!mount) {
      // 기존 템플릿의 '링크 준비 중' 비활성 안내나 중복 폼을 숨기고 깔끔하게 마운트
      Array.from(sec.querySelectorAll('.at-reg-actions, .ed-reg-inactive, .reg-fallback, .tba')).forEach(function (n) {
        n.style.display = 'none';
      });
      mount = el('div', { class: 'd1-reg-shell', id: 'd1-reg-root' });
      var innerWrap = sec.querySelector('.at-reg-box, .ed-grid-wrap, .reg-box, .wrap') || sec;
      innerWrap.appendChild(mount);
    }
    return mount;
  }

  function paintWidget() {
    var mount = ensureHostContainer();
    mount.innerHTML = '';

    var pillClass = 'd1-status-pill' + (isSandboxMode() ? ' is-sandbox' : (!ui.publicState.reg_open ? ' is-closed' : ''));
    var pillText = isSandboxMode() ? tr('sandbox_badge') : (ui.publicState.reg_open ? tr('open_badge') : tr('closed_badge'));

    mount.appendChild(el('div', { class: 'd1-reg-top' }, [
      el('div', { class: 'd1-reg-tabs', role: 'tablist' }, [
        el('button', {
          type: 'button', role: 'tab', class: 'd1-tab-btn', id: 'btn-d1-tab-reg',
          'aria-selected': ui.tab === 'register' ? 'true' : 'false',
          text: tr('tab_reg'),
          onclick: function () { ui.tab = 'register'; ui.msg = ''; paintWidget(); }
        }),
        el('button', {
          type: 'button', role: 'tab', class: 'd1-tab-btn', id: 'btn-d1-tab-lookup',
          'aria-selected': ui.tab === 'lookup' ? 'true' : 'false',
          text: tr('tab_lookup'),
          onclick: function () { ui.tab = 'lookup'; ui.msg = ''; paintWidget(); }
        })
      ]),
      el('span', { class: pillClass, id: 'd1-public-status-pill', text: pillText })
    ]));

    mount.appendChild(ui.tab === 'lookup' ? buildLookupTabDom() : buildRegisterTabDom());

    // 공개 동의 참가자 명단 (성명 · 소속만 표시)
    if (CFG.publicRosterEnabled && ui.publicState.participants && ui.publicState.participants.length > 0) {
      mount.appendChild(el('div', { class: 'd1-roster-box', id: 'd1-public-roster' }, [
        el('strong', { style: 'font-size:13.5px', text: tr('roster_title') + ' (' + ui.publicState.participants.length + ')' }),
        el('div', { class: 'd1-roster-chips' }, ui.publicState.participants.map(function (p) {
          return el('span', { class: 'd1-roster-chip', text: p.name + (p.affiliation ? (' (' + p.affiliation + ')') : '') });
        }))
      ]));
    }

    // 하단 보안 안내 + 학회별 담당자 관리 진입 버튼
    mount.appendChild(el('div', { class: 'd1-reg-foot' }, [
      el('span', { text: tr('foot_note') }),
      el('button', {
        type: 'button', class: 'd1-btn-ghost', id: 'btn-open-d1-admin',
        style: 'min-height:30px;padding:4px 10px;font-size:12px',
        text: tr('admin_btn'),
        onclick: function () {
          ui.adminOpen = true;
          paintAdminModal();
          if (ui.adminToken) loadAdminDashboard();
        }
      })
    ]));
  }

  function boot() {
    paintWidget();
    refreshPublicStatus();
    if (/[?&]admin\b/.test(location.search || '') || location.hash === '#admin-reg') {
      ui.adminOpen = true;
      paintAdminModal();
    }
    // 언어 전환이나 SPA 재렌더링 시에도 위젯이 사라지지 않도록 감시
    var obs = new MutationObserver(function () {
      if (!document.getElementById('d1-reg-root')) {
        paintWidget();
      }
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    if (document.body) {
      obs.observe(document.body, { childList: true, subtree: false });
      var appRoot = document.getElementById('app');
      if (appRoot) obs.observe(appRoot, { childList: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
"""


def inject_builtin_d1_registration_widget(html_text: str, public_data: dict) -> str:
    """`registration.d1.enabled` 가 켜진 행사 HTML 에 내장 신청·뱅큇·관리 위젯을 삽입한다."""
    reg = (public_data or {}).get("registration") or {}
    d1 = reg.get("d1") if isinstance(reg.get("d1"), dict) else {}
    if not d1.get("enabled"):
        return html_text
    if 'id="conf-d1-reg-config"' in html_text:
        return html_text

    cfg = build_public_d1_widget_config(public_data)
    cfg_json = json.dumps(cfg, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")

    style_tag = f'<style id="conf-d1-reg-style">{WIDGET_CSS}</style>\n'
    script_tags = (
        f'\n<script id="conf-d1-reg-config" type="application/json">{cfg_json}</script>\n'
        f'<script id="conf-d1-reg-runtime">{WIDGET_JS}</script>\n'
    )

    out = html_text
    if "</head>" in out:
        out = out.replace("</head>", style_tag + "</head>", 1)
    else:
        out = style_tag + out

    if "</body>" in out:
        out = out.replace("</body>", script_tags + "</body>", 1)
    else:
        out = out + script_tags
    return out
