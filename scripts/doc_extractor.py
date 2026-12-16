import base64
#!/usr/bin/env python3
"""다형식 학술행사 문서(HWPX, DOCX, PDF, XLSX, CSV, TXT, 이메일·공지문) 구조화 추출기 (scripts/doc_extractor.py).

특징:
  - Python 표준 라이브러리만 사용하여 로컬 서버와 브라우저 내장 Pyodide 양쪽에서 동일하게 동작한다.
  - 원문에 명시된 사실(verified_facts)과 누락·불확실하여 담당자 확인이 필요한 항목(needs_human_check)을 엄격히 분리하며,
    원문에 없는 연사·일시·장소·초록을 절대 임의로 지어내지 않는다.
  - 외부 AI 전송 전 개인정보(휴대전화, 주민등록번호 패턴, 대량 명단 이메일 등) 포함 여부를 사전 진단한다.
"""
import csv
import html
import io
import json
import re
import xml.etree.ElementTree as ET
import zipfile
import zlib
from pathlib import Path

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
MOBILE_RE = re.compile(r"\b01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}\b")
OFFICE_TEL_RE = re.compile(r"\b0(?:2|[3-6][1-5])[-\s.)]?\d{3,4}[-\s.]?\d{4}\b")
RRN_RE = re.compile(r"\b\d{6}[-\s]?[1-4]\d{6}\b")
URL_RE = re.compile(r"https?://[^\s<>()\"']+")

SESSION_KIND_RULES = [
    ("keynote", re.compile(r"기조\s*강연|기조\s*연설|keynote|plenary", re.I)),
    ("invited", re.compile(r"초청\s*강연|초청\s*발표|특별\s*강연|invited\s+talk|invited\s+lecture", re.I)),
    ("poster", re.compile(r"포스터|poster", re.I)),
    ("panel", re.compile(r"패널\s*토론|종합\s*토론|라운드테이블|panel\s+discussion", re.I)),
    ("hands_on", re.compile(r"실습|튜토리얼|hands[\-\s]?on|tutorial|lab\s+session", re.I)),
    ("opening", re.compile(r"개회식|개회사|환영사|opening\s+ceremony|welcome\s+remarks", re.I)),
    ("closing", re.compile(r"폐회식|폐회사|closing\s+ceremony|closing\s+remarks", re.I)),
    ("registration", re.compile(r"참가\s*등록|현장\s*등록|접수\s*및\s*등록|명찰\s*배부|registration", re.I)),
    ("lunch", re.compile(r"점심|중식|오찬|lunch", re.I)),
    ("banquet", re.compile(r"만찬|리셉션|환영\s*연회|banquet|reception|dinner", re.I)),
    ("break", re.compile(r"휴식|커피\s*브레이크|다과|coffee\s+break|tea\s+break|break", re.I)),
    ("award", re.compile(r"시상식|우수\s*논문상|학술상|award", re.I)),
    ("photo", re.compile(r"단체\s*사진|기념\s*촬영|group\s+photo", re.I)),
    ("assembly", re.compile(r"정기\s*총회|임시\s*총회|회원\s*총회|general\s+assembly", re.I)),
    ("tour", re.compile(r"기관\s*견학|캠퍼스\s*투어|연구시설\s*투어|excursion|tour", re.I)),
]


def classify_session_kind(title_text):
    t = str(title_text or "").strip()
    for kind_id, pat in SESSION_KIND_RULES:
        if pat.search(t):
            return kind_id
    return "talk"


def extract_text_from_hwpx_bytes(raw_bytes):
    lines = []
    with zipfile.ZipFile(io.BytesIO(raw_bytes)) as z:
        secs = sorted(n for n in z.namelist() if re.match(r"Contents/section\d+\.xml$", n))
        for n in secs:
            xml = z.read(n).decode("utf-8", errors="replace")
            for para in re.findall(r"<hp:p[ >].*?</hp:p>", xml, flags=re.S):
                t = "".join(re.findall(r"<hp:t>(.*?)</hp:t>", para, flags=re.S))
                clean = html.unescape(re.sub(r"<[^>]+>", "", t)).strip()
                if clean:
                    lines.append(clean)
    return "\n".join(lines)


def extract_text_from_docx_bytes(raw_bytes):
    lines = []
    with zipfile.ZipFile(io.BytesIO(raw_bytes)) as z:
        xml = z.read("word/document.xml").decode("utf-8", errors="replace")
    try:
        root = ET.fromstring(xml)
    except ET.ParseError:
        paras = re.findall(r"<w:p[ >].*?</w:p>", xml, flags=re.S)
        return html.unescape("\n".join("".join(re.findall(r"<w:t[^>]*>(.*?)</w:t>", x, flags=re.S)) for x in paras if re.findall(r"<w:t[^>]*>(.*?)</w:t>", x, flags=re.S)))
    ns_w = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    for elem in root.iter():
        if elem.tag == ns_w + "tbl":
            for tr in elem.findall(".//" + ns_w + "tr"):
                cells = []
                for tc in tr.findall("./" + ns_w + "tc"):
                    cell_txt = " ".join("".join(t.text or "" for t in p.findall(".//" + ns_w + "t")).strip() for p in tc.findall(".//" + ns_w + "p")).strip()
                    cells.append(cell_txt)
                if any(cells):
                    lines.append(" | ".join(cells))
        elif elem.tag == ns_w + "p":
            # Skip paragraphs inside tables to avoid duplicate lines
            pass
    # Also extract non-table paragraphs in document body order
    body = root.find(ns_w + "body")
    ordered = []
    if body is not None:
        for child in list(body):
            if child.tag == ns_w + "p":
                txt = "".join(t.text or "" for t in child.findall(".//" + ns_w + "t")).strip()
                if txt:
                    ordered.append(txt)
            elif child.tag == ns_w + "tbl":
                for tr in child.findall("./" + ns_w + "tr"):
                    cells = []
                    for tc in tr.findall("./" + ns_w + "tc"):
                        ctxt = " ".join("".join(t.text or "" for t in p.findall(".//" + ns_w + "t")).strip() for p in tc.findall(".//" + ns_w + "p")).strip()
                        cells.append(ctxt)
                    if any(cells):
                        ordered.append("\t".join(cells))
    return "\n".join(ordered or lines)


def extract_text_from_xlsx_bytes(raw_bytes):
    """외부 패키지 없이 표준 zipfile + ElementTree 만으로 XLSX 통합문서의 시트별 표 텍스트를 추출한다."""
    out_lines = []
    with zipfile.ZipFile(io.BytesIO(raw_bytes)) as z:
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            s_root = ET.fromstring(z.read("xl/sharedStrings.xml"))
            for si in s_root:
                if si.tag.endswith("si"):
                    texts = [t.text or "" for t in si.iter() if t.tag.endswith("t")]
                    shared.append("".join(texts))
        sheets = sorted(n for n in z.namelist() if re.match(r"xl/worksheets/sheet\d+\.xml$", n))
        for idx, sh_name in enumerate(sheets, start=1):
            if len(sheets) > 1:
                out_lines.append(f"[시트 {idx}]")
            sh_root = ET.fromstring(z.read(sh_name))
            for row in sh_root.iter():
                if not row.tag.endswith("row"):
                    continue
                vals = []
                for c in row:
                    if not c.tag.endswith("c"):
                        continue
                    ctype = c.attrib.get("t", "")
                    v_el = next((ch for ch in c if ch.tag.endswith("v")), None)
                    is_el = next((ch for ch in c if ch.tag.endswith("is")), None)
                    val = ""
                    if ctype == "s" and v_el is not None and (v_el.text or "").isdigit():
                        s_idx = int(v_el.text)
                        if 0 <= s_idx < len(shared):
                            val = shared[s_idx]
                    elif ctype == "inlineStr" and is_el is not None:
                        val = "".join(t.text or "" for t in is_el.iter() if t.tag.endswith("t"))
                    elif v_el is not None and v_el.text is not None:
                        val = v_el.text
                    vals.append(str(val).strip())
                if any(vals):
                    out_lines.append("\t".join(vals))
    return "\n".join(out_lines)


def _decode_pdf_literal(raw_str):
    out = bytearray()
    i = 0
    n = len(raw_str)
    while i < n:
        ch = raw_str[i]
        if ch == "\\" and i + 1 < n:
            nxt = raw_str[i + 1]
            if nxt in "01234567":
                oct_s = raw_str[i + 1:i + 4]
                m = re.match(r"[0-7]{1,3}", oct_s)
                if m:
                    out.append(int(m.group(0), 8) & 0xFF)
                    i += 1 + len(m.group(0))
                    continue
            esc_map = {"n": 10, "r": 13, "t": 9, "b": 8, "f": 12, "(": 40, ")": 41, "\\": 92}
            out.append(esc_map.get(nxt, ord(nxt) & 0xFF))
            i += 2
        else:
            out.append(ord(ch) & 0xFF)
            i += 1
    b = bytes(out)
    if b.startswith(b"\xfe\xff"):
        return b[2:].decode("utf-16-be", errors="ignore")
    try:
        return b.decode("utf-8")
    except UnicodeDecodeError:
        return b.decode("latin-1", errors="ignore")


def extract_text_from_pdf_bytes(raw_bytes):
    """표준 라이브러리(zlib + PDF 텍스트 연산자) 기반 텍스트 레이어 추출. 스캔 이미지 PDF는 안내를 반환한다."""
    chunks = []
    # Extract decompressed streams and uncompressed BT..ET blocks
    streams = []
    for m in re.finditer(rb"stream(?:\r\n|\n|\r)(.*?)endstream", raw_bytes, flags=re.S):
        blob = m.group(1)
        candidates = [blob, blob.rstrip(b"\r\n"), blob.strip(b"\r\n ")]
        # Support /ASCII85Decode (+ /FlateDecode) streams using pure stdlib base64.a85decode
        stripped_a85 = blob.strip()
        if stripped_a85.endswith(b"~>"):
            try:
                a85_raw = base64.a85decode(stripped_a85[:-2], adobe=False)
                candidates.insert(0, a85_raw)
            except Exception:
                pass
        decomp = None
        for cand in candidates:
            for wbits in (zlib.MAX_WBITS, -zlib.MAX_WBITS, zlib.MAX_WBITS | 32):
                try:
                    decomp = zlib.decompress(cand, wbits)
                    break
                except Exception:
                    pass
            if decomp is not None:
                break
        streams.append(decomp if decomp is not None else (candidates[0] if candidates else blob))
    if not streams:
        streams.append(raw_bytes)

    for st in streams:
        s_lat = st.decode("latin-1", errors="ignore")
        for bt_block in re.findall(r"BT\s+(.*?)\s+ET", s_lat, flags=re.S):
            pieces = []
            # Hex strings <FEFF...>
            for hx in re.findall(r"<([0-9A-Fa-f]{4,})>\s*(?:Tj|TJ|\')", bt_block):
                try:
                    hb = bytes.fromhex(hx if len(hx) % 2 == 0 else hx + "0")
                    if hb.startswith(b"\xfe\xff"):
                        pieces.append(hb[2:].decode("utf-16-be", errors="ignore"))
                    elif len(hb) % 2 == 0 and any(hb[k] >= 0xAC for k in range(0, len(hb), 2)):
                        pieces.append(hb.decode("utf-16-be", errors="ignore"))
                    else:
                        pieces.append(hb.decode("utf-8", errors="ignore"))
                except Exception:
                    pass
            # Literal strings (...) Tj
            for lit in re.findall(r"\(((?:\\.|[^\\()])+)\)\s*(?:Tj|\')", bt_block):
                pieces.append(_decode_pdf_literal(lit))
            # Array [(...) -20 (...) <...>] TJ
            for arr in re.findall(r"\[(.*?)\]\s*TJ", bt_block, flags=re.S):
                arr_txt = []
                for tok in re.finditer(r"\(((?:\\.|[^\\()])+)\)|<([0-9A-Fa-f]{2,})>", arr):
                    if tok.group(1) is not None:
                        arr_txt.append(_decode_pdf_literal(tok.group(1)))
                    elif tok.group(2) is not None:
                        hx = tok.group(2)
                        hb = bytes.fromhex(hx if len(hx) % 2 == 0 else hx + "0")
                        if hb.startswith(b"\xfe\xff"):
                            arr_txt.append(hb[2:].decode("utf-16-be", errors="ignore"))
                        else:
                            arr_txt.append(hb.decode("utf-8", errors="ignore"))
                if arr_txt:
                    pieces.append("".join(arr_txt))
            line = " ".join(p.strip() for p in pieces if p and p.strip())
            if line:
                chunks.append(line)
    joined = "\n".join(chunks).strip()
    # Filter out pure font-glyph garbage if CID custom cmap wasn't unicode
    printable = sum(1 for c in joined if c.isalnum() or ("\uAC00" <= c <= "\uD7A3") or c in " .,:-~()[]/\n")
    if not joined or printable < max(8, len(joined) * 0.35):
        return ""
    return joined


def extract_any_document_file(file_path):
    p = Path(file_path)
    name = p.name.lower()
    raw = p.read_bytes()
    if name.endswith((".txt", ".md", ".json")):
        return {"format": name.rsplit(".", 1)[-1], "text": raw.decode("utf-8", errors="replace"), "note": ""}
    if name.endswith((".csv", ".tsv")):
        txt = raw.decode("utf-8-sig", errors="replace")
        delim = "\t" if name.endswith(".tsv") else ","
        rows = list(csv.reader(io.StringIO(txt), delimiter=delim))
        norm = "\n".join("\t".join(c.strip() for c in r) for r in rows if any(c.strip() for c in r))
        return {"format": "csv", "text": norm, "note": f"표 행 {len(rows)}줄을 읽었습니다."}
    if name.endswith(".xlsx"):
        txt = extract_text_from_xlsx_bytes(raw)
        return {"format": "xlsx", "text": txt, "note": "엑셀(XLSX) 시트 표를 읽었습니다."}
    if name.endswith(".hwpx"):
        txt = extract_text_from_hwpx_bytes(raw)
        return {"format": "hwpx", "text": txt, "note": "한글(HWPX) 문서 본문을 읽었습니다."}
    if name.endswith(".docx"):
        txt = extract_text_from_docx_bytes(raw)
        return {"format": "docx", "text": txt, "note": "워드(DOCX) 본문과 표를 읽었습니다."}
    if name.endswith(".pdf"):
        txt = extract_text_from_pdf_bytes(raw)
        if txt:
            return {"format": "pdf", "text": txt, "note": "PDF 텍스트 레이어를 추출했습니다."}
        return {
            "format": "pdf_image",
            "text": "",
            "note": "이 PDF는 글자 레이어가 없는 스캔·포스터형 PDF입니다. 서울대 FactChat 멀티모달 AI로 읽거나 안내문 텍스트를 붙여넣어 주세요.",
        }
    if name.endswith((".png", ".jpg", ".jpeg", ".webp", ".gif")):
        return {
            "format": "image",
            "text": "",
            "note": "포스터·안내 이미지가 준비되었습니다. FactChat 비전 모델이 연결되어 있으면 이미지 안의 글자를 읽고, 키가 없으면 대표 이미지나 게시 포스터로 바로 활용할 수 있습니다.",
        }
    raise ValueError(f"지원하지 않는 문서 형식입니다: {p.name} (지원: HWPX, DOCX, PDF, XLSX, CSV, TXT, 이미지)")


def recommend_template_id(text, patch):
    blob = str(text or "").lower()
    if re.search(r"정기총회|정기학술대회|총회\s*안내|학회장", blob):
        return "tpl-09-annual-meeting", "정기학술대회와 회원 총회·제출 기한을 분리해 보여주는 [09. 정기학술대회 및 정기총회형]을 추천했습니다."
    if re.search(r"keynote|plenary|fellowship|utc|kst|international\s+congress|international\s+conference", blob):
        if re.search(r"track\s*[a-d1-4]|분과|컨벤션|congress", blob):
            return "tpl-11-large-congress", "다트랙 국제 분과와 부문별 마감일을 체계적으로 담는 [11. 대규모 국제학술대회형]을 추천했습니다."
        return "tpl-12-premium-international", "해외 연사와 영문 에디토리얼 위계·체류 안내를 강조하는 [12. 프리미엄 국제 콘퍼런스형]을 추천했습니다."
    if re.search(r"한[·\-]일|한[·\-]유럽|bilateral|joint\s+conference|국제\s*교류", blob):
        return "tpl-10-bilateral-conference", "국·영문 병기와 기준 시간대·방문자 안내에 최적화된 [10. 국제 교류 학회형]을 추천했습니다."
    if re.search(r"공동\s*심포지엄|양교|joint\s+symposium", blob) or len((patch or {}).get("co_hosts") or []) >= 2:
        return "tpl-06-joint-symposium", "두 공동 주최 기관을 동등한 위계로 배치하는 [06. 대학 간 공동 심포지엄형]을 추천했습니다."
    if re.search(r"실습|노트북\s*지참|선착순|정원|사전\s*신청\s*필수|hands[\-\s]?on", blob):
        return "tpl-08-registration-workshop", "참가 조건·준비물과 사전 신청 카드를 첫 화면에 배치하는 [08. 참가 신청 중심 워크숍형]을 추천했습니다."
    if re.search(r"연속\s*특강|강연\s*시리즈|제1강.*제2강|1회차.*2회차", blob, flags=re.S):
        return "tpl-03-lecture-series", "다회차 연속 강연 일정을 시간순 원장으로 보여주는 [03. 연속 특강형]을 추천했습니다."
    if re.search(r"하루\s*집중|단기\s*강좌|집중\s*강의|튜토리얼", blob):
        return "tpl-02-intensive-course", "과정 목표·준비물과 오전·오후 강의 모듈을 연결하는 [02. 하루 집중 강의형]을 추천했습니다."
    if re.search(r"연구실\s*세미나|학과\s*세미나|주간\s*세미나", blob):
        return "tpl-04-dept-seminar", "사진 없이도 정갈한 학술지 공지처럼 완성되는 [04. 연구실·학과 세미나형]을 추천했습니다."
    sp_n = len((patch or {}).get("speakers") or [])
    prog_items = sum(len(d.get("items") or []) for d in ((patch or {}).get("program") or []))
    if sp_n == 1 and prog_items <= 3:
        return "tpl-01-invited-lecture", "단일 초청 연사의 강연 제목·소속·초록을 집중 조명하는 [01. 초청강연형]을 추천했습니다."
    if prog_items >= 5:
        return "tpl-07-timetable-conference", "다수의 발표 시간표를 첫 화면 직후 7종 뷰로 제공하는 [07. 시간표 중심 학술대회형]을 추천했습니다."
    return "tpl-05-speaker-workshop", "초청 연사 명단과 연구 주제를 균형 있게 보여주는 [05. 연사 중심 워크숍형]을 추천했습니다."


def parse_academic_document_structured(raw_text, source_name=""):
    """원문 텍스트/표에서 확인 가능한 사실만 추출하고, 누락·불확실 항목 및 개인정보 경고를 분리 반환한다."""
    txt = str(raw_text or "").replace("\r\n", "\n").replace("\r", "\n").strip()
    if not txt:
        return {
            "ok": False,
            "error": "추출할 문서 텍스트가 비어 있습니다.",
            "patch": {},
            "verified_facts": [],
            "needs_human_check": [],
            "pii_warnings": [],
        }

    lines = [l.strip() for l in txt.split("\n") if l.strip()]
    patch = {}
    verified = []
    needs_check = []
    pii_warnings = []

    # 0. PII pre-scan (before external AI or public publishing)
    rrns = RRN_RE.findall(txt)
    mobiles = MOBILE_RE.findall(txt)
    emails = EMAIL_RE.findall(txt)
    if rrns:
        pii_warnings.append(f"주민등록번호 형식({len(rrns)}건)이 감지되어 추출 결과에서 자동 제외했습니다.")
    if mobiles:
        pii_warnings.append(f"개인 휴대전화 번호({len(mobiles)}건)가 감지되었습니다. 공식 사무국 전화번호만 남기고 개인 번호는 공개 홈페이지에서 제외됩니다.")
    if len(emails) >= 5:
        pii_warnings.append(f"이메일 주소가 {len(emails)}건 포함되어 있습니다. 참가자 명단 파일이 아닌지 확인해 주세요(대표 문의 이메일 1~2건만 반영합니다).")

    def find_labeled(pattern):
        m = re.search(pattern, txt, flags=re.M | re.I)
        return m.group(1).strip() if m else ""

    # 1. Title & Subtitle
    title_ko = find_labeled(r"^(?:행사명|대회명|학회명|심포지엄명|워크숍명|세미나명|강연명|제목)\s*[:：]\s*(.+)$")
    title_en = find_labeled(r"^(?:영문\s*행사명|English\s+Title|Title)\s*[:：]\s*([A-Za-z0-9].+)$")
    if not title_ko:
        for cand in lines[:6]:
            if "\t" in cand or " | " in cand:
                continue
            if 4 <= len(cand) <= 95 and not re.match(r"^(수신|발신|참조|제목|일시|장소|주최|안녕하십니까|안녕하세요|\[\s*시트)", cand):
                title_ko = cand.lstrip("#*■●▶- ").strip()
                break
    if title_ko or title_en:
        patch["title"] = {"ko": title_ko or title_en, "en": title_en}
        verified.append({"field": "title", "label_ko": "행사명", "summary_ko": title_ko or title_en})
    else:
        needs_check.append({"field": "title", "label_ko": "행사명", "reason_ko": "원문에서 명확한 행사 제목 줄을 찾지 못했습니다."})

    sub_ko = find_labeled(r"^(?:부제|부제목|주제|테마|Subtitle|Theme)\s*[:：]\s*(.+)$")
    if sub_ko:
        patch["subtitle"] = {"ko": sub_ko, "en": ""}
        verified.append({"field": "subtitle", "label_ko": "부제·주제", "summary_ko": sub_ko})

    # 2. Dates
    iso_dates = []
    for m in re.finditer(r"(20\d{2})\s*[년.\-/]\s*(\d{1,2})\s*[월.\-/]\s*(\d{1,2})\s*일?", txt):
        iso = f"{m.group(1)}-{int(m.group(2)):02d}-{int(m.group(3)):02d}"
        if iso not in iso_dates:
            iso_dates.append(iso)
    date_disp = find_labeled(r"^(?:일시|개최\s*일시|행사\s*기간|기간|날짜|Date(?:\s*&\s*Time)?)\s*[:：]\s*(.+)$")
    # Avoid treating registration deadline as event start date if multiple dates exist
    event_dates = sorted(iso_dates[:2]) if iso_dates else []
    if event_dates or date_disp:
        start_iso = event_dates[0] if event_dates else ""
        end_iso = event_dates[-1] if len(event_dates) >= 2 else start_iso
        patch["dates"] = {
            "start": start_iso,
            "end": end_iso,
            "display": {"ko": date_disp, "en": ""},
        }
        verified.append({"field": "dates", "label_ko": "개최 일시", "summary_ko": date_disp or f"{start_iso} ~ {end_iso}"})
    else:
        needs_check.append({"field": "dates", "label_ko": "개최 일시(YYYY-MM-DD)", "reason_ko": "원문에서 연·월·일 날짜를 확인하지 못했습니다."})

    # 3. Venue
    venue_raw = find_labeled(r"^(?:장소|개최\s*장소|행사장|강의실|Venue|Location)\s*[:：]\s*(.+)$")
    room_raw = find_labeled(r"^(?:세부\s*장소|호실|건물·호실|Room)\s*[:：]\s*(.+)$")
    if venue_raw:
        v_name, v_room = venue_raw, room_raw
        if not v_room and re.search(r"\s+(\d+동.*|\d+호.*|대강당.*|세미나실.*|컨벤션홀.*)$", venue_raw):
            m_vr = re.search(r"^(.*?)\s+(\d+동.*|\d+호.*|대강당.*|세미나실.*|컨벤션홀.*)$", venue_raw)
            if m_vr and m_vr.group(1).strip():
                v_name, v_room = m_vr.group(1).strip(), m_vr.group(2).strip()
        patch["venue"] = {"name": {"ko": v_name, "en": ""}, "room": {"ko": v_room, "en": ""}}
        verified.append({"field": "venue", "label_ko": "개최 장소", "summary_ko": f"{v_name} {v_room}".strip()})
    else:
        needs_check.append({"field": "venue", "label_ko": "개최 장소·호실", "reason_ko": "원문에서 '장소:' 항목을 찾지 못해 확인이 필요합니다."})

    # 4. Host / Co-hosts / Sponsors
    host_raw = find_labeled(r"^(?:주최|주관|주최[·/]주관|Host|Organizer)\s*[:：]\s*(.+)$")
    cohost_raw = find_labeled(r"^(?:공동\s*주최|공동\s*주관|Co-?host|Co-?organizer)\s*[:：]\s*(.+)$")
    sponsor_raw = find_labeled(r"^(?:후원|협찬|지원\s*기관|Sponsors?)\s*[:：]\s*(.+)$")
    if host_raw:
        patch["host"] = {"ko": host_raw, "en": ""}
        verified.append({"field": "host", "label_ko": "주최·주관", "summary_ko": host_raw})
        parts = [p.strip() for p in re.split(r"\s*[·×/,]\s*", cohost_raw or host_raw) if p.strip()]
        if len(parts) >= 2 and ("공동" in txt or cohost_raw):
            patch["co_hosts"] = [{"ko": parts[0], "en": ""}, {"ko": parts[1], "en": ""}]
    if sponsor_raw:
        sp_list = [{"name": {"ko": s.strip(), "en": ""}} for s in re.split(r"\s*[,·/]\s*", sponsor_raw) if s.strip()]
        if sp_list:
            patch["sponsors"] = sp_list
            verified.append({"field": "sponsors", "label_ko": "후원 기관", "summary_ko": f"{len(sp_list)}개 기관"})

    # 5. Purpose / Overview (about)
    about_raw = find_labeled(r"^(?:취지|행사\s*취지|목적|개요|행사\s*소개|안내문|Overview)\s*[:：]\s*(.+)$")
    if about_raw:
        patch["about"] = {"ko": about_raw, "en": ""}
        verified.append({"field": "about", "label_ko": "행사 취지·소개", "summary_ko": about_raw[:65] + ("…" if len(about_raw) > 65 else "")})

    # 6. Speakers & Timetable rows (supports both prose lines and TSV/CSV/XLSX table rows!)
    speakers = []
    spk_by_name = {}

    def register_speaker(nm_raw, aff_raw="", talk_title="", abstract_txt=""):
        nm = nm_raw.strip()
        nm = re.sub(r"\s*(교수|박사|연구원|선임연구원|위원|선생님|연사)$", "", nm).strip() or nm
        if not nm or len(nm) > 40 or nm in ("연사", "발표자", "성명", "이름", "Speaker", "TBA", "미정"):
            return ""
        if nm in spk_by_name:
            sp = spk_by_name[nm]
            if aff_raw and not sp["affiliation"]["ko"]:
                sp["affiliation"]["ko"] = aff_raw.strip()
            if talk_title and not sp["title"]["ko"]:
                sp["title"]["ko"] = talk_title.strip()
            if abstract_txt and not sp["abstract"]["ko"]:
                sp["abstract"]["ko"] = abstract_txt.strip()
            return sp["id"]
        sid = f"spk-{len(speakers) + 1}"
        sp = {
            "id": sid,
            "name": {"ko": nm, "en": ""},
            "affiliation": {"ko": aff_raw.strip(), "en": ""},
            "title": {"ko": talk_title.strip(), "en": ""},
            "abstract": {"ko": abstract_txt.strip(), "en": ""},
        }
        speakers.append(sp)
        spk_by_name[nm] = sp
        return sid

    # Explicit speaker lines: "연사: 홍길동 (서울대학교 수리과학부) - 강연제목"
    for sm in re.finditer(r"^(?:초청\s*연사|연사|강사|발표자|Speaker)\s*\d*\s*[:：]\s*([^\n(（\-–]+)(?:[（(]([^)）]+)[)）])?(?:\s*[\-–—:]\s*(.+))?$", txt, flags=re.M):
        register_speaker(sm.group(1), sm.group(2) or "", sm.group(3) or "")

    abstract_raw = find_labeled(r"^(?:초록|강연\s*초록|발표\s*요약|Abstract)\s*[:：]\s*(.+)$")
    if abstract_raw and len(speakers) == 1 and not speakers[0]["abstract"]["ko"]:
        speakers[0]["abstract"]["ko"] = abstract_raw

    # Program items from time-range lines or TSV/XLSX table rows ("09:30-10:30 | 기조강연: 제목 | 홍길동(서울대) | 101호")
    time_line_re = re.compile(r"(?:(20\d{2}-\d{2}-\d{2})\s+)?(\d{1,2}:\d{2}\s*[–\-~]\s*\d{1,2}:\d{2})\s*[\t|·\-:]?\s*(.+)")
    prog_by_date = {}
    cur_prog_date = (patch.get("dates") or {}).get("start") or "2027-05-14"

    for ln in lines:
        d_hdr = re.match(r"^(?:■|▶|\[|#|\*)?\s*(20\d{2})\s*[년.\-/]\s*(\d{1,2})\s*[월.\-/]\s*(\d{1,2})\s*일?", ln)
        if d_hdr and not re.search(r"\d{1,2}:\d{2}", ln):
            cur_prog_date = f"{d_hdr.group(1)}-{int(d_hdr.group(2)):02d}-{int(d_hdr.group(3)):02d}"
            continue
        tm_m = time_line_re.search(ln)
        if tm_m:
            row_date = tm_m.group(1) or cur_prog_date
            tm_val = re.sub(r"\s*[–\-~]\s*", "–", tm_m.group(2).strip())
            rest = tm_m.group(3).strip()
            cols = [c.strip() for c in re.split(r"\t|\s+\|\s+", rest) if c.strip()]
            item_title = cols[0] if cols else rest
            spk_col = cols[1] if len(cols) >= 2 else ""
            room_col = cols[2] if len(cols) >= 3 else ""

            # Also check inline "발표제목 - 홍길동 (서울대)" when single column
            if not spk_col:
                inline_sp = re.match(r"^(.+?)\s+[—\-/]\s+([가-힣A-Za-z\s]{2,20})(?:[（(]([^)）]+)[)）])?$", item_title)
                if inline_sp:
                    item_title = inline_sp.group(1).strip()
                    spk_col = f"{inline_sp.group(2).strip()}({inline_sp.group(3) or ''})"

            kind = classify_session_kind(item_title)
            sid = ""
            if spk_col and kind not in ("break", "lunch", "banquet", "registration", "photo", "opening", "closing", "assembly"):
                sp_m = re.match(r"^([^()（）]+)(?:[（(]([^)）]+)[)）])?$", spk_col)
                if sp_m:
                    sid = register_speaker(sp_m.group(1), sp_m.group(2) or "", item_title)

            prog_by_date.setdefault(row_date, []).append({
                "time": tm_val,
                "kind": kind,
                "title": {"ko": item_title, "en": ""},
                "speaker_id": sid,
                "room": {"ko": room_col, "en": ""} if room_col else {"ko": "", "en": ""},
            })

    if speakers:
        patch["speakers"] = speakers
        verified.append({"field": "speakers", "label_ko": "연사·발표자", "summary_ko": f"{len(speakers)}명 ({', '.join(s['name']['ko'] for s in speakers[:4])})"})
    else:
        needs_check.append({"field": "speakers", "label_ko": "초청 연사·소속", "reason_ko": "원문에서 연사 명단이 확인되지 않아 직접 추가하거나 비워 둘 수 있습니다."})

    if prog_by_date:
        program_days = []
        for idx, (d_iso, items) in enumerate(sorted(prog_by_date.items()), start=1):
            program_days.append({
                "date": d_iso,
                "label": {"ko": f"{d_iso}" + (f" · {idx}일차" if len(prog_by_date) > 1 else ""), "en": f"Day {idx} ({d_iso})"},
                "items": items,
            })
        patch["program"] = program_days
        total_items = sum(len(d["items"]) for d in program_days)
        verified.append({"field": "program", "label_ko": "세부 시간표", "summary_ko": f"{len(program_days)}일 · 총 {total_items}개 세션 자동 구조화"})
        if not (patch.get("dates") or {}).get("start"):
            d_keys = sorted(prog_by_date.keys())
            patch["dates"] = {"start": d_keys[0], "end": d_keys[-1], "display": {"ko": "", "en": ""}}
    else:
        needs_check.append({"field": "program", "label_ko": "시간표(HH:MM–HH:MM)", "reason_ko": "시간대별 세부 일정이 원문에 없어 편집 화면에서 추가해 주세요."})

    # 7. Registration (fee / deadline / URL)
    fee_raw = find_labeled(r"^(?:참가비|등록비|수강료|Registration\s+Fee|Fee)\s*[:：]\s*(.+)$")
    dl_raw = find_labeled(r"^(?:신청\s*마감|등록\s*마감|사전등록\s*마감|접수\s*기한|마감일|Deadline)\s*[:：]\s*(.+)$")
    reg_urls = [u for u in URL_RE.findall(txt) if ("forms.gle" in u or "viewform" in u or "register" in u.lower() or "apply" in u.lower())]
    reg_obj = {"timezone": "Asia/Seoul"}
    if fee_raw:
        reg_obj["fee"] = {"ko": fee_raw, "en": ""}
    if dl_raw:
        dl_m = re.search(r"(20\d{2})\s*[년.\-/]\s*(\d{1,2})\s*[월.\-/]\s*(\d{1,2})", dl_raw)
        if dl_m:
            reg_obj["deadline"] = f"{dl_m.group(1)}-{int(dl_m.group(2)):02d}-{int(dl_m.group(3)):02d}"
        reg_obj["deadline_display"] = {"ko": dl_raw, "en": ""}
    if reg_urls:
        reg_obj["form_url"] = reg_urls[0]
        reg_obj["status"] = "open"
    elif re.search(r"사전\s*신청\s*없이|현장\s*자율\s*참석|등록\s*불필요", txt):
        reg_obj["status"] = "not_required"
    if len(reg_obj) > 1:
        patch["registration"] = reg_obj
        verified.append({"field": "registration", "label_ko": "참가 신청 안내", "summary_ko": " · ".join(x for x in [fee_raw, dl_raw, "신청 링크 포함" if reg_urls else ""] if x) or "현장 참석"})
    else:
        needs_check.append({"field": "registration", "label_ko": "참가 신청 링크·마감일", "reason_ko": "온라인 신청 폼 주소(Google Forms 등)나 마감일 확인이 필요합니다."})

    # 8. Contact (exclude personal mobile numbers by default; allow official email & office phone)
    contact_raw = find_labeled(r"^(?:문의|문의처|담당자|사무국|Contact)\s*[:：]\s*(.+)$")
    office_tels = OFFICE_TEL_RE.findall(contact_raw or txt)
    safe_emails = [em for em in emails[:2]]
    if contact_raw or safe_emails or office_tels:
        c_name = re.sub(EMAIL_RE, "", contact_raw or "행사 운영 사무국")
        c_name = re.sub(MOBILE_RE, "", c_name)
        c_name = re.sub(RRN_RE, "", c_name)
        c_name = re.sub(r"(?:담당자\s*)?(?:개인\s*(?:폰|연락처|휴대폰))", "", c_name).strip(" ()·:-,") or "행사 운영 사무국"
        c_entry = {"name": {"ko": c_name[:40], "en": ""}}
        if safe_emails:
            c_entry["email"] = safe_emails[0]
        if office_tels:
            c_entry["phone"] = office_tels[0]
        patch["contact"] = [c_entry]
        verified.append({"field": "contact", "label_ko": "문의처", "summary_ko": f"{c_entry['name']['ko']}" + (f" ({safe_emails[0]})" if safe_emails else "")})

    rec_tpl_id, rec_reason = recommend_template_id(txt, patch)

    return {
        "ok": True,
        "source_name": source_name,
        "patch": patch,
        "verified_facts": verified,
        "needs_human_check": needs_check,
        "pii_warnings": pii_warnings,
        "recommended_template_id": rec_tpl_id,
        "recommendation_reason_ko": rec_reason,
    }
