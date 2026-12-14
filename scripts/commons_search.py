#!/usr/bin/env python3
"""Wikimedia Commons 무료 공개 이미지 검색·검증·다운로드 모듈 (5.2절).

원칙:
- 검색은 제작 시에만 수행하며 공개 홈페이지 런타임에는 정적 파생 자산과 출처 문구만 남긴다.
- MediaWiki Imageinfo API(action=query, generator=search, gsrnamespace=6)를 호출해
  실제 파일 크기·MIME·extmetadata(저작자, 촬영일, 라이선스명·링크)를 검증한다.
- 서울대입구역·지하철역·병원(연건)·시위/기자회견·로고·지도·PDF 등 행사 장소 전경과 무관한 결과를 걸러낸다.
- 초기 자동 채택은 출처와 저작자가 확인된 CC0 · Public domain · CC BY 로 한정한다.
  CC BY-SA 는 동일조건변경허락(ShareAlike) 및 출처 표기를 명시적으로 허용(allow_bysa=True)한 경우에만 조건부 허용한다.
- 임의 외부 URL 다운로드(SSRF)를 차단하고 upload.wikimedia.org / commons.wikimedia.org 의 https 이미지 파일만 제한된 크기·시간 안에 내려받는다.
"""
import html
import json
import re
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

COMMONS_API_URL = "https://commons.wikimedia.org/w/api.php"
ALLOWED_DOWNLOAD_HOSTS = frozenset(("upload.wikimedia.org", "commons.wikimedia.org"))
ALLOWED_IMAGE_MIMES = frozenset(("image/jpeg", "image/png", "image/webp"))
USER_AGENT = (
    "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"
)

# 장소 전경 검색 시 제외할 노이즈 키워드 (지하철역, 타 캠퍼스/병원, 시위/기자회견, 문서/아이콘)
NEGATIVE_TITLE_PATTERNS = re.compile(
    r"(?i)(\bstation\b|\bmetro\b|\bsubway\b|입구역|지하철역|전철역|역명판|nameplate"
    r"|\bhospital\b|대학교병원|연건캠퍼스|연건동"
    r"|press\s+conference|protest|demonstration|rally|기자회견|집회"
    r"|\blogo\b|\bemblem\b|\bcoat\s+of\s+arms\b|\bflag\b|\bmap\b|\bdiagram\b|\bchart\b"
    r"|\.pdf$|\.djvu$|\.ogg$|\.webm$|\.ogv$)"
)

TAG_STRIP_RE = re.compile(r"<[^>]+>")
WS_COLLAPSE_RE = re.compile(r"\s+")


def clean_html_meta(raw_val):
    """extmetadata 의 HTML 태그와 엔티티를 읽기 쉬운 평문으로 정제한다."""
    if not raw_val:
        return ""
    txt = TAG_STRIP_RE.sub(" ", str(raw_val))
    txt = html.unescape(txt)
    return WS_COLLAPSE_RE.sub(" ", txt).strip()


def classify_license(short_name, usage_terms="", license_url=""):
    """라이선스를 auto_ok(CC0/PD/CC BY), conditional_bysa(CC BY-SA), rejected 로 구분한다."""
    blob = f"{short_name} {usage_terms}".strip().lower()
    if not blob:
        return "rejected", "라이선스 정보 누락"
    if any(k in blob for k in ("noncommercial", "nc", "nd", "no derivatives", "all rights reserved", "fair use")):
        return "rejected", f"상업/변경 제한 또는 권리 불명확({short_name})"
    if (
        blob.startswith("cc0")
        or "public domain" in blob
        or blob.startswith("pd")
        or "no restrictions" in blob
    ):
        return "auto_ok", "퍼블릭 도메인 / CC0"
    if "cc by-sa" in blob or "cc-by-sa" in blob:
        return "conditional_bysa", f"동일조건변경허락 조건부({short_name})"
    if ("cc by" in blob or "cc-by" in blob) and "sa" not in blob:
        return "auto_ok", f"출처 표기 조건 허용({short_name})"
    return "rejected", f"자동 판별 보류 라이선스({short_name})"


def compute_print_ppi(px_w, px_h, box_mm_w=420.0, box_mm_h=594.0):
    """가로 기준 PPI 와 세로 전면 기준 PPI, 최소 유효 PPI 를 계산한다."""
    if not px_w or not px_h or box_mm_w <= 0 or box_mm_h <= 0:
        return {"ppi_w": 0.0, "ppi_h": 0.0, "ppi_min": 0.0}
    ppi_w = round(px_w / (box_mm_w / 25.4), 1)
    ppi_h = round(px_h / (box_mm_h / 25.4), 1)
    return {"ppi_w": ppi_w, "ppi_h": ppi_h, "ppi_min": min(ppi_w, ppi_h)}


def build_venue_queries(data):
    """행사 원고(장소·시기·제목)에서 한국어·영어 검색어 묶음을 도출한다."""
    d = data or {}
    venue = d.get("venue") or {}
    v_ko = ((venue.get("name") or {}).get("ko") or "").strip()
    v_en = ((venue.get("name") or {}).get("en") or "").strip()
    start = ((d.get("dates") or {}).get("start") or "").strip()
    month = int(start[5:7]) if len(start) >= 7 and start[5:7].isdigit() else 0
    season_en = (
        "winter" if month in (12, 1, 2)
        else "spring" if month in (3, 4, 5)
        else "summer" if month in (6, 7, 8)
        else "autumn" if month in (9, 10, 11)
        else ""
    )
    queries = []
    if "서울대학교" in v_ko or "seoul national university" in v_en.lower():
        queries.extend([
            "서울대학교 정문광장",
            "Seoul National University Gwanak campus panorama",
            f"Seoul National University campus {season_en}".strip(),
        ])
    else:
        if v_ko:
            queries.append(f"{v_ko} 전경")
        if v_en:
            queries.append(f"{v_en} campus" if "university" in v_en.lower() else f"{v_en} exterior")
            if season_en:
                queries.append(f"{v_en} {season_en}")
    # 중복 제거
    return list(dict.fromkeys(q for q in queries if q))


def evaluate_commons_candidate(page, target_print_mm=(420.0, 594.0), min_web_width=1200, min_print_ppi=150.0, allow_bysa=False):
    """단일 MediaWiki page 응답을 검증하고 웹·포스터 적합성 및 출처 문구를 산출한다."""
    title = str((page or {}).get("title") or "").strip()
    iis = (page or {}).get("imageinfo") or []
    if not iis:
        return {"title": title, "eligible_web": False, "eligible_print": False, "reject_reason": "이미지 메타데이터 없음"}
    ii = iis[0]
    mime = str(ii.get("mime") or "").lower()
    width = int(ii.get("width") or 0)
    height = int(ii.get("height") or 0)
    url = str(ii.get("url") or "")
    thumb_url = str(ii.get("thumburl") or url)
    desc_url = str(ii.get("descriptionurl") or f"https://commons.wikimedia.org/wiki/{urllib.parse.quote(title.replace(' ', '_'))}")

    ext = ii.get("extmetadata") or {}
    artist = clean_html_meta((ext.get("Artist") or {}).get("value"))
    lic_short = clean_html_meta((ext.get("LicenseShortName") or {}).get("value"))
    lic_url = clean_html_meta((ext.get("LicenseUrl") or {}).get("value"))
    usage = clean_html_meta((ext.get("UsageTerms") or {}).get("value"))
    desc = clean_html_meta((ext.get("ImageDescription") or {}).get("value"))
    obj_name = clean_html_meta((ext.get("ObjectName") or {}).get("value")) or title.replace("File:", "")
    taken_at = clean_html_meta((ext.get("DateTimeOriginal") or {}).get("value"))

    reasons = []
    if mime not in ALLOWED_IMAGE_MIMES:
        reasons.append(f"지원하지 않는 파일 형식({mime or 'unknown'})")
    norm_title = title.replace("_", " ")
    if NEGATIVE_TITLE_PATTERNS.search(norm_title) or NEGATIVE_TITLE_PATTERNS.search(desc):
        reasons.append("행사장 전경과 무관한 역·병원·집회·도표 제외")

    lic_tier, lic_note = classify_license(lic_short, usage, lic_url)
    if lic_tier == "rejected":
        reasons.append(lic_note)
    elif lic_tier == "conditional_bysa" and not allow_bysa:
        reasons.append(f"{lic_note} — 기본 자동 채택 제외(동일조건 적용·출처 표기 동의 필요)")

    if not artist and "public domain" not in lic_short.lower() and not lic_short.lower().startswith("cc0"):
        reasons.append("저작자 표기 정보 누락")

    ppi = compute_print_ppi(width, height, target_print_mm[0], target_print_mm[1])
    web_ok = not reasons and width >= min_web_width
    # 가로 띠 배치(ppi_w)와 세로 전면 배치(ppi_min)를 구분하여 기록
    print_band_ok = not reasons and ppi["ppi_w"] >= min_print_ppi
    print_full_ok = not reasons and ppi["ppi_min"] >= min_print_ppi

    if not reasons and width < min_web_width:
        reasons.append(f"해상도 부족({width}×{height}px, 최소 가로 {min_web_width}px 필요)")

    credit_ko = " · ".join(
        part for part in [
            f"사진: {artist}" if artist else "사진: Wikimedia Commons",
            obj_name,
            f"{lic_short} ({lic_url})" if lic_url else lic_short,
            f"출처: {desc_url}",
        ] if part
    )
    credit_en = " · ".join(
        part for part in [
            f"Photo: {artist}" if artist else "Photo: Wikimedia Commons",
            obj_name,
            f"{lic_short} ({lic_url})" if lic_url else lic_short,
            f"Source: {desc_url}",
        ] if part
    )

    return {
        "title": title,
        "object_name": obj_name,
        "description": desc,
        "taken_at": taken_at,
        "mime": mime,
        "width": width,
        "height": height,
        "url": url,
        "thumb_url": thumb_url,
        "description_url": desc_url,
        "artist": artist,
        "license_short": lic_short,
        "license_url": lic_url,
        "license_tier": lic_tier,
        "ppi": ppi,
        "eligible_web": web_ok,
        "eligible_print_band": print_band_ok,
        "eligible_print_full": print_full_ok,
        "reject_reason": "; ".join(reasons),
        "credit": {"ko": credit_ko, "en": credit_en},
    }


def search_wikimedia_commons(query, limit=12, timeout=8.0, allow_bysa=False, target_print_mm=(420.0, 594.0), fetch_fn=None):
    """Wikimedia Commons 에서 후보 이미지를 검색·평가한다.

    반환 status:
      - 'ok': 적격 후보 1개 이상
      - 'filtered_out': 검색 결과는 있었으나 해상도·장소·권리 조건 미충족
      - 'empty': 검색 결과 0건
      - 'network_blocked': 오프라인 또는 통신 실패 (가짜 완료 상태를 만들지 않음)
      - 'invalid_response': API 응답 파싱 실패
    """
    q = str(query or "").strip()
    if not q:
        return {"status": "empty", "query": "", "candidates": [], "rejected": [], "fallback": "typographic_or_plate"}

    lim = max(1, min(25, int(limit or 12)))
    params = urllib.parse.urlencode({
        "action": "query",
        "generator": "search",
        "gsrnamespace": "6",
        "gsrsearch": q,
        "gsrlimit": str(lim),
        "prop": "imageinfo",
        "iiprop": "url|size|mime|extmetadata",
        "iiurlwidth": "800",
        "format": "json",
        "formatversion": "2",
    })
    req_url = f"{COMMONS_API_URL}?{params}"

    try:
        if fetch_fn is not None:
            raw_bytes = fetch_fn(req_url, timeout)
        else:
            req = urllib.request.Request(req_url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw_bytes = resp.read(2 * 1024 * 1024)
    except Exception as exc:  # noqa: BLE001
        return {
            "status": "network_blocked",
            "query": q,
            "error": str(exc),
            "candidates": [],
            "rejected": [],
            "fallback": "domain_plate_or_upload",
        }

    try:
        payload = json.loads(raw_bytes.decode("utf-8"))
    except Exception as exc:  # noqa: BLE001
        return {
            "status": "invalid_response",
            "query": q,
            "error": str(exc),
            "candidates": [],
            "rejected": [],
            "fallback": "domain_plate_or_upload",
        }

    pages = ((payload.get("query") or {}).get("pages")) or []
    if not pages:
        return {
            "status": "empty",
            "query": q,
            "candidates": [],
            "rejected": [],
            "fallback": "domain_plate_or_upload",
        }

    candidates, rejected = [], []
    for pg in pages:
        ev = evaluate_commons_candidate(pg, target_print_mm=target_print_mm, allow_bysa=allow_bysa)
        if ev.get("eligible_web"):
            candidates.append(ev)
        else:
            rejected.append(ev)

    status = "ok" if candidates else "filtered_out"
    return {
        "status": status,
        "query": q,
        "candidates": candidates,
        "rejected": rejected,
        "fallback": "" if candidates else "domain_plate_or_upload",
    }


def download_selected_candidate(candidate, dest_path, timeout=12.0, max_bytes=15 * 1024 * 1024, use_thumb=False, fetch_fn=None):
    """사용자가 선택한 후보 1장만 안전하게 내려받는다 (임의 로컬/외부 호스트 SSRF 차단)."""
    if not isinstance(candidate, dict):
        raise ValueError("유효하지 않은 이미지 후보입니다.")
    target_url = str(candidate.get("thumb_url") if use_thumb else candidate.get("url") or "").strip()
    parsed = urllib.parse.urlsplit(target_url)
    if parsed.scheme != "https" or (parsed.hostname or "").lower() not in ALLOWED_DOWNLOAD_HOSTS:
        raise ValueError(f"허용되지 않은 다운로드 출처입니다: {target_url}")

    if fetch_fn is not None:
        data = fetch_fn(target_url, timeout)
    else:
        req = urllib.request.Request(target_url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            ctype = (resp.headers.get("Content-Type") or "").split(";")[0].strip().lower()
            if ctype and ctype not in ALLOWED_IMAGE_MIMES:
                raise ValueError(f"허용되지 않는 이미지 MIME 유형입니다: {ctype}")
            data = resp.read(max_bytes + 1)

    if len(data) > max_bytes:
        raise ValueError(f"이미지 파일 크기가 허용 한도({max_bytes // (1024 * 1024)} MiB)를 초과합니다.")
    if not (data.startswith(b"\xff\xd8\xff") or data.startswith(b"\x89PNG\r\n\x1a\n") or (data[:4] == b"RIFF" and data[8:12] == b"WEBP")):
        raise ValueError("내려받은 파일의 이미지 시그니처(JPEG/PNG/WebP)를 확인할 수 없습니다.")

    out = Path(dest_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(data)
    return {"path": str(out), "bytes": len(data), "credit": candidate.get("credit")}


def build_commons_api_url(query, limit=12, thumb_width=800):
    lim = max(1, min(25, int(limit or 12)))
    params = urllib.parse.urlencode({
        "action": "query",
        "generator": "search",
        "gsrnamespace": "6",
        "gsrsearch": str(query or "").strip(),
        "gsrlimit": str(lim),
        "prop": "imageinfo",
        "iiprop": "url|size|mime|extmetadata",
        "iiurlwidth": str(int(thumb_width or 800)),
        "format": "json",
        "formatversion": "2",
    })
    return f"{COMMONS_API_URL}?{params}"


def parse_commons_imageinfo_payload(payload, box_w_mm=420.0, box_h_mm=297.0, allow_by_sa=False):
    pages = ((payload or {}).get("query") or {}).get("pages") or []
    if not pages:
        return {"status": "empty", "candidates": [], "rejected": [], "fallback": "domain_plate_or_upload"}
    candidates, rejected = [], []
    for pg in pages:
        ev = evaluate_commons_candidate(
            pg,
            target_print_mm=(float(box_w_mm), float(box_h_mm)),
            allow_bysa=bool(allow_by_sa),
        )
        if ev["eligible_web"]:
            candidates.append(ev)
        else:
            rejected.append(ev)
    candidates.sort(key=lambda c: (-c["width"] * c["height"], c["title"]))
    return {
        "status": "ok" if candidates else "filtered_out",
        "candidates": candidates,
        "rejected": rejected,
        "fallback": "" if candidates else "domain_plate_or_upload",
    }


def main():
    import argparse
    ap = argparse.ArgumentParser(description="Wikimedia Commons 무료 공개 사진 검색·권리·인쇄 PPI 검증 도구")
    ap.add_argument("--site", help="conference.json 이 있는 폴더 또는 파일 경로")
    ap.add_argument("--query", help="직접 검색어 지정 (생략 시 행사 장소·계절에서 자동 생성)")
    ap.add_argument("--limit", type=int, default=8)
    ap.add_argument("--allow-bysa", action="store_true", help="동일조건변경허락(CC BY-SA) 후보도 포함")
    ap.add_argument("--download", type=int, default=-1, help="적격 후보 중 0-기반 번호 1장만 다운로드해 assets/ 에 저장")
    ap.add_argument("--out", help="다운로드 저장 파일 경로 (예: sites/slug/assets/commons-hero.jpg)")
    args = ap.parse_args()

    queries = []
    if args.query:
        queries = [args.query]
    elif args.site:
        sp = Path(args.site)
        cfg = sp / "conference.json" if sp.is_dir() else sp
        queries = build_venue_queries(json.loads(cfg.read_text(encoding="utf-8")))
    if not queries:
        raise SystemExit("--query 또는 --site 가 필요합니다.")

    all_cands = []
    for q in queries:
        res = search_wikimedia_commons(q, limit=args.limit, allow_bysa=args.allow_bysa)
        print(f"[{res['status']}] query={q!r} -> 적격 {len(res['candidates'])}건 / 제외 {len(res['rejected'])}건")
        for c in res["candidates"]:
            all_cands.append(c)
            print(f"  ({len(all_cands)-1}) {c['title']} | {c['width']}x{c['height']}px | A2 가로띠 {c['ppi']['ppi_w']}ppi / 전면 {c['ppi']['ppi_min']}ppi | {c['license_short']} | {c['artist']}")
        for r in res["rejected"][:4]:
            print(f"  [제외] {r['title']}: {r['reject_reason']}")

    if args.download >= 0:
        if args.download >= len(all_cands):
            raise SystemExit(f"후보 번호 {args.download} 가 범위를 벗어났습니다 (총 {len(all_cands)}건).")
        if not args.out:
            raise SystemExit("--download 사용 시 --out 저장 경로를 지정하세요.")
        chosen = all_cands[args.download]
        dl = download_selected_candidate(chosen, Path(args.out), use_thumb_width=0)
        print(json.dumps(dl, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
