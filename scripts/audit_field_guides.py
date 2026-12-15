#!/usr/bin/env python3
"""4차 전 입력·설정 항목 도움말 누락 0건 자동 검출 및 경로별 매핑 표(docs/field-guide-coverage.md) 생성기."""
import json
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent


def run_audit(write_doc=True):
    node_script = """
import { TABS, WIZARD_STEPS } from './web/fields.js';
import { resolveFieldGuide, isExplicitlyAuthoredGuide, STUDIO_CONTROL_GUIDES } from './web/field_guides.js';

const rows = [];
const seen = new Set();

function walkFields(fields, prefix, modeName, tabTitle) {
  for (const f of (fields || [])) {
    if (!f || !f.key) continue;
    const path = prefix ? `${prefix}.${f.key}` : f.key;
    if (f.type === 'group') {
      walkFields(f.fields || [], path, modeName, tabTitle);
      continue;
    }
    if (f.type === 'list') {
      const itemPrefix = `${path}.0`;
      if (Array.isArray(f.fields)) {
        walkFields(f.fields, itemPrefix, modeName, tabTitle);
      } else {
        record(itemPrefix, f.label || f.key, modeName, tabTitle, f);
      }
      continue;
    }
    record(path, f.label || f.key, modeName, tabTitle, f);
  }
}

function record(path, label, modeName, tabTitle, f) {
  const key = `${path}`;
  const existing = rows.find((r) => r.path === key);
  if (existing) {
    if (!existing.modes.includes(modeName)) existing.modes.push(modeName);
    return;
  }
  const g = resolveFieldGuide(path, f);
  const authored = isExplicitlyAuthoredGuide(path);
  const has5Parts = Boolean(g && g.short && g.purpose && g.example && g.blank && g.verify && g.recovery);
  rows.push({
    path,
    label,
    modes: [modeName],
    location: `${tabTitle} · 입력칸 아래 안내 + [작성 방법] 펼침`,
    authored,
    has5Parts,
    hasExample: Boolean(g && g.example),
    hasRecovery: Boolean(g && g.recovery),
  });
}

for (const s of WIZARD_STEPS) walkFields(s.fields, '', '단계별 안내', s.title);
for (const t of TABS) walkFields(t.fields, '', '전체 편집', t.title);
for (const [k, sg] of Object.entries(STUDIO_CONTROL_GUIDES)) {
  rows.push({
    path: k,
    label: sg.label,
    modes: ['스튜디오 공통 조작'],
    location: '해당 조작 카드 바로 옆 안내',
    authored: true,
    has5Parts: Boolean(sg.short && sg.purpose && sg.example && sg.blank && sg.verify && sg.recovery),
    hasExample: Boolean(sg.example),
    hasRecovery: Boolean(sg.recovery),
  });
}

console.log(JSON.stringify(rows));
"""
    import shutil
    node_bin = shutil.which("node") or ("/opt/homebrew/bin/node" if Path("/opt/homebrew/bin/node").is_file() else "/usr/local/bin/node")
    tmp_mjs = REPO_ROOT / ".tmp_audit_guides.mjs"
    tmp_mjs.write_text(node_script, encoding="utf-8")
    try:
        proc = subprocess.run([node_bin, str(tmp_mjs)], cwd=str(REPO_ROOT), capture_output=True, text=True, check=True)
    finally:
        tmp_mjs.unlink(missing_ok=True)
    rows = json.loads(proc.stdout)
    omissions = [r for r in rows if not (r["authored"] and r["has5Parts"] and r["hasExample"] and r["hasRecovery"])]

    if write_doc:
        lines = [
            "# 4차 초보자 스튜디오 전 입력·조작 항목 도움말 검수표",
            "",
            f"- 총 점검 항목 수: **{len(rows)}개** (`fields.js` 기본·동적 행 + 스튜디오 전용 조작 6종)",
            f"- 5요소(용도·예시·필수/빈칸 동작·확인법·실수 복구) 누락 건수: **{len(omissions)}건**",
            "",
            "| 항목 경로 | 화면 항목명 | 노출 모드 | 도움말 위치 | 예시·오류 복구 포함 |",
            "|---|---|---|---|---|",
        ]
        for r in rows:
            ok_mark = "예 (5요소 완비)" if (r["authored"] and r["has5Parts"]) else "누락"
            lines.append(f"| `{r['path']}` | {r['label']} | {', '.join(r['modes'])} | {r['location']} | {ok_mark} |")
        (REPO_ROOT / "docs" / "field-guide-coverage.md").write_text("\n".join(lines) + "\n", encoding="utf-8")

    if omissions:
        print("FAIL 도움말 누락 항목:", json.dumps(omissions, ensure_ascii=False, indent=2))
        return 1, rows, omissions
    print(f"OK    전 입력·설정 항목 도움말 검사 통과: 총 {len(rows)}개 항목, 누락 0건")
    return 0, rows, omissions


if __name__ == "__main__":
    code, _rows, _om = run_audit(write_doc=True)
    raise SystemExit(code)
