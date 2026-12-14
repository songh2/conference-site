#!/usr/bin/env python3
"""선택형 Google Nano Banana 3 (`gemini-nano-banana-3`) 원화 제작 어댑터 (5.3절).

핵심 안전 계약:
1. 기본값은 유료 호출 꺼짐(enabled=False). 공개 GitHub Pages 에는 API 키 입력창을 두지 않는다.
   로컬 CLI/제작 환경에서만 GEMINI_API_KEY 환경변수를 읽고, 브라우저 단독 사용자는 프롬프트 내보내기와 완성 원화 가져오기를 사용한다.
2. 공식 모델 식별자는 `gemini-nano-banana-3` 로 고정하며, 실패 시 다른 유료 모델을 무단 대체 호출하지 않는다.
   타임아웃 발생 시 중복 과금 방지를 위해 자동 재시도하지 않는다.
3. 호출 전 전송 원고 요약(개인정보·연락처·명단·응답 주소·비동의 얼굴 완전 제거), 참조 해시, 시안 수, 해상도(1K/2K/4K/8K),
   표준 이미지 출력 추정 단가 및 요청 상한을 산출하고 한도 안에서만 실행한다.
4. 캐시 키는 (정제된 시각 브리프, 모델, 비율, 해상도, 프롬프트, 참조 파일 해시)로만 계산하므로
   시간표·강의실·전화번호·공지 문구를 수정해도 원화 재생성 호출은 0회다.
5. 생성 모델은 문자·숫자·로고·QR·실존 인물이 없는 원화(배경·질감·개념 장면)만 담당하며,
   이전 원화 이력을 보존해 재생성 결과가 어색하면 즉시 원안으로 되돌릴 수 있다.
"""
import base64
import hashlib
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path

MODEL_ID = "gemini-nano-banana-3"

# 2026-12-14 기준 표준 이미지 출력 단가(USD, 입력·사고·문자 토큰 제외 추정치 — 총액 보장값 아님)
STANDARD_IMAGE_OUTPUT_USD = {
    "1K": 0.0336,
    "2K": 0.0504,
    "4K": 0.1130,
    "8K": 0.3402,
}

RESOLUTION_LONG_EDGE_PX = {
    "1K": 1024,
    "2K": 2048,
    "4K": 4096,
    "8K": 8192,
}

API_KEY_LEAK_RE = re.compile(r"(AIza[0-9A-Za-z_-]{32,45}|GEMINI_API_KEY\s*=\s*['\"]?[A-Za-z0-9_-]{16,})")


def recommend_resolution_for_target(width_mm=420.0, height_mm=594.0, crop_usage_ratio=1.0, target_ppi=250.0):
    """인쇄 면적과 크롭 후 실제 사용 비율을 기준으로 필요한 최소 해상도 등급(1K~8K)을 제안한다."""
    longer_mm = max(float(width_mm or 0), float(height_mm or 0))
    usage = max(0.25, min(1.0, float(crop_usage_ratio or 1.0)))
    needed_px = (longer_mm / 25.4) * float(target_ppi) / usage
    for tier in ("1K", "2K", "4K", "8K"):
        if RESOLUTION_LONG_EDGE_PX[tier] >= needed_px:
            return tier
    return "8K"


def estimate_image_output_cost(counts_by_resolution):
    """해상도별 장수 딕셔너리(예: {'1K': 3, '4K': 1})로 이미지 출력 추정 단가 합계를 계산한다."""
    total = 0.0
    total_images = 0
    breakdown = []
    for res, cnt in (counts_by_resolution or {}).items():
        if res not in STANDARD_IMAGE_OUTPUT_USD:
            raise ValueError(f"지원하지 않는 해상도 등급입니다: {res}")
        n = int(cnt or 0)
        if n < 0:
            raise ValueError("이미지 장수는 0 이상이어야 합니다.")
        if n:
            sub = round(STANDARD_IMAGE_OUTPUT_USD[res] * n, 6)
            total += sub
            total_images += n
            breakdown.append({"resolution": res, "count": n, "unit_usd": STANDARD_IMAGE_OUTPUT_USD[res], "subtotal_usd": round(sub, 4)})
    return {
        "model": MODEL_ID,
        "total_images": total_images,
        "estimated_output_usd": round(total, 4),
        "breakdown": breakdown,
        "cost_uncertainty_note": (
            "위 금액은 표준 이미지 출력 단가 기준 추정치이며 총액 보장값이 아닙니다. "
            "프롬프트 입력·사고(thinking)·문자 출력·참조 편집 토큰 비용이 추가될 수 있습니다."
        ),
    }


def sanitize_manuscript_for_artwork(data):
    """비공개 명단·연락처·응답 주소·승인 안 된 얼굴·세부 시간표를 완전히 제거한 시각 요약만 추출한다."""
    d = data or {}
    title_ko = ((d.get("title") or {}).get("ko") or "").strip()
    title_en = ((d.get("title") or {}).get("en") or "").strip()
    venue_ko = (((d.get("venue") or {}).get("name") or {}).get("ko") or "").strip()
    start = ((d.get("dates") or {}).get("start") or "").strip()
    month = start[5:7] if len(start) >= 7 and start[5:7].isdigit() else ""
    return {
        "event_topic": title_ko or title_en or "학술대회",
        "venue_general": venue_ko,
        "season_month": month,
        "strict_exclusions": [
            "사람·실존 연사 얼굴 금지",
            "글자·숫자·수식·로고·QR 코드 금지",
            "실제 건물의 허위 변형 및 가상의 특정 캠퍼스 현판 금지",
        ],
    }


def build_artwork_prompt(data, direction_note="", edit_instruction=""):
    """행사 주제·계절·여백 조건만 담은 원화 전용 프롬프트(또는 참조 편집 프롬프트)를 구성한다."""
    brief = sanitize_manuscript_for_artwork(data)
    if edit_instruction.strip():
        return (
            "선택한 원화의 형태와 종이 결·색조는 그대로 유지한다. "
            f"{edit_instruction.strip()} "
            "사람, 글자, 숫자, 로고, 기호, QR 코드는 추가하지 않는다."
        )
    month_txt = f"{int(brief['season_month'])}월의 " if brief["season_month"] else ""
    extra = f" {direction_note.strip()}" if direction_note.strip() else ""
    return (
        f"{month_txt}학술 행사를 위한 절제된 판화·수채 원화(주제 단서: {brief['event_topic']}). "
        "제목 두 행이 또렷하게 읽힐 차분한 여백을 남기고 섬세한 종이 결과 두세 가지 절제된 안료만으로 깊이를 만든다."
        f"{extra} 장소를 허위로 특정하는 가상 건축물, 사람, 글자, 숫자, 로고, 기호, QR은 넣지 않는다."
    )


def compute_artwork_cache_key(data, prompt, aspect_ratio="16:9", resolution="2K", ref_file_hashes=None, model=MODEL_ID):
    """시간표·연락처·공지 문구 변경에 흔들리지 않는 시각 전용 해시 키를 만든다."""
    brief = sanitize_manuscript_for_artwork(data)
    canonical = {
        "model": model,
        "brief": brief,
        "prompt": str(prompt or "").strip(),
        "aspect_ratio": str(aspect_ratio or "16:9"),
        "resolution": str(resolution or "2K"),
        "refs": sorted(ref_file_hashes or []),
    }
    raw = json.dumps(canonical, ensure_ascii=False, sort_keys=True).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()[:24]


class NanoBananaAdapter:
    """선택형 gemini-nano-banana-3 로컬/모의 어댑터 (기본 꺼짐, 예산·상한·캐시·되돌리기 내장)."""

    def __init__(
        self,
        cache_dir,
        enabled=False,
        mode="mock",
        max_calls=0,
        max_images=0,
        budget_usd=0.0,
        api_key=None,
        sdk_client=None,
    ):
        self.cache_dir = Path(cache_dir)
        self.enabled = bool(enabled)
        self.mode = mode  # 'mock' | 'live'
        self.max_calls = int(max_calls or 0)
        self.max_images = int(max_images or 0)
        self.budget_usd = float(budget_usd or 0.0)
        self._explicit_key = api_key
        self._sdk_client = sdk_client
        self.calls_made = 0
        self.images_made = 0
        self.estimated_spent_usd = 0.0
        self.history = []  # [{'cache_key', 'path', 'model', 'created_at', 'resolution', 'mode'}]

    def _resolve_api_key(self):
        return self._explicit_key if self._explicit_key is not None else os.environ.get("GEMINI_API_KEY", "")

    def plan_request(self, data, prompt, resolution="2K", count=1, aspect_ratio="16:9", ref_paths=None):
        """호출 전 전송 요약·예상 비용·캐시 적중 여부를 반환한다."""
        if resolution not in STANDARD_IMAGE_OUTPUT_USD:
            raise ValueError(f"지원하지 않는 해상도입니다: {resolution}")
        n = int(count or 1)
        ref_hashes = []
        for rp in (ref_paths or []):
            p = Path(rp)
            if p.is_file():
                ref_hashes.append(hashlib.sha256(p.read_bytes()).hexdigest()[:16])
        cache_key = compute_artwork_cache_key(
            data, prompt=prompt, aspect_ratio=aspect_ratio, resolution=resolution, ref_file_hashes=ref_hashes
        )
        cached_file = self.cache_dir / f"{cache_key}_{resolution}.png"
        cost = estimate_image_output_cost({resolution: n})
        return {
            "model": MODEL_ID,
            "enabled": self.enabled,
            "mode": self.mode,
            "sanitized_brief": sanitize_manuscript_for_artwork(data),
            "prompt": prompt,
            "aspect_ratio": aspect_ratio,
            "resolution": resolution,
            "requested_images": n,
            "ref_hashes": ref_hashes,
            "cache_key": cache_key,
            "cache_hit": cached_file.is_file(),
            "cached_path": str(cached_file) if cached_file.is_file() else "",
            "cost_estimate": cost,
            "caps": {
                "max_calls": self.max_calls,
                "max_images": self.max_images,
                "budget_usd": self.budget_usd,
                "calls_made": self.calls_made,
                "images_made": self.images_made,
                "estimated_spent_usd": round(self.estimated_spent_usd, 4),
            },
        }

    def generate_or_get_cached(self, data, prompt, resolution="2K", count=1, aspect_ratio="16:9", ref_paths=None):
        """캐시 적중 시 0회 호출로 즉시 반환하고, 미적중 시 모든 상한·키 검증 후 실행한다."""
        plan = self.plan_request(data, prompt, resolution=resolution, count=count, aspect_ratio=aspect_ratio, ref_paths=ref_paths)
        if plan["cache_hit"]:
            return {
                "ok": True,
                "from_cache": True,
                "api_calls_used": 0,
                "path": plan["cached_path"],
                "cache_key": plan["cache_key"],
                "model": MODEL_ID,
                "estimated_usd": 0.0,
            }

        if not self.enabled:
            return {"ok": False, "error_code": "disabled_by_default", "message": "유료 원화 생성이 기본 꺼짐 상태입니다(무료 도판·사진 검색 또는 프롬프트 내보내기를 사용하세요)."}

        key = self._resolve_api_key()
        if self.mode == "live" and not key:
            return {"ok": False, "error_code": "missing_api_key", "message": "GEMINI_API_KEY 환경변수가 설정되지 않았습니다."}

        est_cost = plan["cost_estimate"]["estimated_output_usd"]
        req_imgs = plan["requested_images"]
        if self.budget_usd <= 0 or (self.estimated_spent_usd + est_cost) > self.budget_usd + 1e-9:
            return {"ok": False, "error_code": "budget_exceeded", "message": f"선택한 예상 비용 한도(${self.budget_usd:.4f})를 초과하여 호출을 중단했습니다(예상 추가 ${est_cost:.4f})."}
        if self.max_calls <= 0 or (self.calls_made + 1) > self.max_calls:
            return {"ok": False, "error_code": "call_cap_reached", "message": f"호출 횟수 상한({self.max_calls}회)에 도달했습니다."}
        if self.max_images > 0 and (self.images_made + req_imgs) > self.max_images:
            return {"ok": False, "error_code": "image_cap_reached", "message": f"생성 장수 상한({self.max_images}장)에 도달했습니다."}

        self.cache_dir.mkdir(parents=True, exist_ok=True)
        out_path = self.cache_dir / f"{plan['cache_key']}_{resolution}.png"

        if self.mode == "mock":
            # 모의 모드: 실제 유료 과금 없이 결정론적 1x1 PNG 원화 스텁을 기록하고 모의 실행임을 명시
            img_bytes = base64.b64decode(
                "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP4/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg=="
            )
        else:
            img_bytes, err = self._invoke_live_sdk(key, prompt, resolution, aspect_ratio, ref_paths)
            if err is not None:
                return err

        out_path.write_bytes(img_bytes)
        self.calls_made += 1
        self.images_made += req_imgs
        self.estimated_spent_usd = round(self.estimated_spent_usd + est_cost, 6)
        rec = {
            "cache_key": plan["cache_key"],
            "path": str(out_path),
            "model": MODEL_ID,
            "mode": self.mode,
            "resolution": resolution,
            "aspect_ratio": aspect_ratio,
            "estimated_usd": est_cost,
            "created_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        }
        self.history.append(rec)
        return {"ok": True, "from_cache": False, "api_calls_used": 1, **rec}

    def _invoke_live_sdk(self, api_key, prompt, resolution, aspect_ratio, ref_paths):
        """실제 Google GenAI SDK `client.interactions.create(model='gemini-nano-banana-3', ...)` 호출.
        타임아웃 시 중복 과금 방지를 위해 자동 재시도하지 않으며, 다른 모델로 무단 폴백하지 않는다.
        """
        client = self._sdk_client
        if client is None:
            try:
                from google import genai  # type: ignore
                client = genai.Client(api_key=api_key)
            except Exception as exc:  # noqa: BLE001
                return None, {"ok": False, "error_code": "sdk_unavailable", "message": f"google-genai SDK 를 불러올 수 없습니다: {exc}"}

        if not hasattr(client, "interactions") or not hasattr(client.interactions, "create"):
            return None, {"ok": False, "error_code": "model_unsupported", "message": "설치된 SDK 버전이 interactions.create 인터페이스를 지원하지 않습니다."}

        try:
            resp = client.interactions.create(
                model=MODEL_ID,
                input=prompt,
            )
        except TimeoutError:
            self.calls_made += 1  # 과금 미확정 타임아웃 기록 — 자동 재시도 금지
            return None, {"ok": False, "error_code": "timeout_no_retry", "message": "응답 시간이 초과되었습니다. 중복 과금 방지를 위해 자동 재시도하지 않습니다."}
        except Exception as exc:  # noqa: BLE001
            msg = str(exc)
            low = msg.lower()
            if "401" in low or "403" in low or "api key" in low or "permission" in low or "auth" in low:
                code = "auth_failed"
            elif "429" in low or "quota" in low or "resource_exhausted" in low:
                code = "quota_exceeded"
            elif "not found" in low or "404" in low or "unsupported" in low:
                code = "model_unsupported"
            else:
                code = "call_failed"
            return None, {"ok": False, "error_code": code, "message": f"{MODEL_ID} 호출 실패({code}): {msg}"}

        # 응답 형식 검증 (output_image.data 또는 outputs[].data)
        raw_data = None
        out_img = getattr(resp, "output_image", None)
        if out_img is not None and getattr(out_img, "data", None):
            raw_data = out_img.data
        elif isinstance(resp, dict) and isinstance(resp.get("output_image"), dict):
            raw_data = resp["output_image"].get("data")

        if not raw_data:
            return None, {"ok": False, "error_code": "malformed_response", "message": "응답에서 output_image.data 원화 바이트를 찾을 수 없습니다."}

        if isinstance(raw_data, str):
            try:
                img_bytes = base64.b64decode(raw_data, validate=True)
            except Exception as exc:  # noqa: BLE001
                return None, {"ok": False, "error_code": "malformed_response", "message": f"원화 base64 디코딩 실패: {exc}"}
        elif isinstance(raw_data, (bytes, bytearray)):
            img_bytes = bytes(raw_data)
        else:
            return None, {"ok": False, "error_code": "malformed_response", "message": "알 수 없는 output_image.data 형식입니다."}

        if not (img_bytes.startswith(b"\x89PNG\r\n\x1a\n") or img_bytes.startswith(b"\xff\xd8\xff") or img_bytes[:4] == b"RIFF"):
            return None, {"ok": False, "error_code": "malformed_response", "message": "반환된 데이터가 유효한 PNG/JPEG/WebP 이미지가 아닙니다."}
        return img_bytes, None

    def revert_to_previous(self):
        """재생성으로 색·구도가 달라졌을 때 직전 원안으로 되돌린다."""
        if len(self.history) < 2:
            return None
        self.history.pop()
        return dict(self.history[-1])


def scan_text_for_api_keys(text):
    """웹·포스터·로그·인수인계 문서 내 API 키 노출 여부를 검사한다."""
    return [m.group(0)[:10] + "..." for m in API_KEY_LEAK_RE.finditer(str(text or ""))]


def main():
    import argparse
    ap = argparse.ArgumentParser(description="선택형 gemini-nano-banana-3 로컬 원화 제작 어댑터 (기본 유료 호출 꺼짐)")
    ap.add_argument("site_dir", help="conference.json 이 있는 폴더 또는 파일")
    ap.add_argument("--mode", choices=["plan", "mock", "live"], default="plan", help="plan: 프롬프트·예산만 출력(0달러) / mock: 로컬 모의 시험 / live: GEMINI_API_KEY 실호출")
    ap.add_argument("--resolution", choices=["1K", "2K", "4K", "8K"], default="2K")
    ap.add_argument("--aspect", default="16:9")
    ap.add_argument("--direction", default="", help="원화 방향 보조 메모")
    ap.add_argument("--edit", default="", help="기존 원화 부분 수정 지시문")
    ap.add_argument("--budget-usd", type=float, default=0.0, help="사용자 승인 예산 상한(USD)")
    ap.add_argument("--max-calls", type=int, default=1)
    ap.add_argument("--cache-dir", default="/tmp/conf-site-nb-cache")
    args = ap.parse_args()

    sp = Path(args.site_dir)
    cfg = sp / "conference.json" if sp.is_dir() else sp
    data = json.loads(cfg.read_text(encoding="utf-8"))
    prompt = build_artwork_prompt(data, direction_note=args.direction, edit_instruction=args.edit)

    adapter = NanoBananaAdapter(
        cache_dir=args.cache_dir,
        enabled=(args.mode in ("mock", "live")),
        mode=("live" if args.mode == "live" else "mock"),
        max_calls=args.max_calls,
        max_images=args.max_calls,
        budget_usd=args.budget_usd,
    )
    plan = adapter.plan_request(data, prompt, resolution=args.resolution, count=1, aspect_ratio=args.aspect)
    print("=== [전송 전 원화 요청 요약 · 개인정보 제외 확인] ===")
    print(json.dumps(plan, ensure_ascii=False, indent=2))
    if args.mode == "plan":
        print("NOTE  기본 모드(plan): 유료 API 를 호출하지 않았습니다 (비용 $0.00).")
        return
    res = adapter.generate_or_get_cached(data, prompt, resolution=args.resolution, count=1, aspect_ratio=args.aspect)
    print(json.dumps(res, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
