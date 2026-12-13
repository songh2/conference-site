#!/usr/bin/env python3
"""conference.json 일정 -> RFC 5545 UTF-8 .ics 캘린더 파일 생성 (표준 라이브러리 전용)."""
import re
from datetime import datetime, timedelta

TIME_SPAN_RE = re.compile(r"(\d{1,2}):(\d{2})(?:\s*[–\-~]\s*(\d{1,2}):(\d{2}))?")


def _tx(obj, lang="ko"):
    if obj is None:
        return ""
    if isinstance(obj, str):
        return obj.strip()
    if isinstance(obj, dict):
        other = "en" if lang == "ko" else "ko"
        return str(obj.get(lang) or obj.get(other) or "").strip()
    return ""


def _esc_ics(text):
    s = str(text or "")
    s = s.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,")
    s = s.replace("\r\n", "\\n").replace("\n", "\\n")
    return s


def _fold_line(line):
    raw = line.encode("utf-8")
    if len(raw) <= 75:
        return line
    chunks = []
    cur = bytearray()
    limit = 75
    for ch in line:
        b = ch.encode("utf-8")
        if len(cur) + len(b) > limit:
            chunks.append(cur.decode("utf-8"))
            cur = bytearray(b" " + b)
            limit = 75
        else:
            cur.extend(b)
    if cur:
        chunks.append(cur.decode("utf-8"))
    return "\r\n".join(chunks)


def build_ics(data, lang=None):
    """conference.json 객체로부터 RFC 5545 .ics 문자열을 생성한다."""
    lg = lang or data.get("lang_default") or "ko"
    slug = re.sub(r"[^a-z0-9\-]", "-", str(data.get("slug") or "conference").lower()).strip("-") or "conference"
    conf_title = _tx(data.get("title"), lg).replace("\n", " ").strip() or "Academic Conference"
    venue = data.get("venue") or {}
    loc = " ".join(x for x in [_tx(venue.get("name"), lg), _tx(venue.get("room"), lg)] if x).strip()
    speakers = {s.get("id"): s for s in (data.get("speakers") or []) if isinstance(s, dict) and s.get("id")}
    dates = data.get("dates") or {}
    start_date = str(dates.get("start") or "").strip()
    end_date = str(dates.get("end") or start_date).strip()

    dtstamp = "20261211T000000Z"
    updated = str(data.get("updated") or "").strip()
    if re.match(r"^\d{4}-\d{2}-\d{2}$", updated):
        dtstamp = updated.replace("-", "") + "T000000Z"

    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        f"PRODID:-//ConferenceSiteStudio//{slug}//KO",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        f"X-WR-CALNAME:{_esc_ics(conf_title)}",
        "X-WR-TIMEZONE:Asia/Seoul",
        "BEGIN:VTIMEZONE",
        "TZID:Asia/Seoul",
        "BEGIN:STANDARD",
        "TZOFFSETFROM:+0900",
        "TZOFFSETTO:+0900",
        "TZNAME:KST",
        "DTSTART:19700101T000000",
        "END:STANDARD",
        "END:VTIMEZONE",
    ]

    event_count = 0
    for d_idx, day in enumerate(data.get("program") or []):
        if not isinstance(day, dict):
            continue
        iso = str(day.get("date") or start_date).strip()
        if not re.match(r"^\d{4}-\d{2}-\d{2}$", iso):
            continue
        ymd = iso.replace("-", "")
        for i_idx, it in enumerate(day.get("items") or []):
            if not isinstance(it, dict):
                continue
            tm = str(it.get("time") or "").strip()
            m = TIME_SPAN_RE.search(tm)
            spk = speakers.get(it.get("speaker_id")) if it.get("speaker_id") else None
            ttl = (_tx(spk.get("title"), lg) if spk else "") or _tx(it.get("title"), lg)
            if not ttl and not m:
                continue
            who = ""
            if spk:
                aff = _tx(spk.get("affiliation"), lg)
                who = _tx(spk.get("name"), lg) + (f" ({aff})" if aff else "")
            elif _tx(it.get("speaker"), lg):
                who = _tx(it.get("speaker"), lg)
            summary = f"[{conf_title}] {ttl or 'Session'}"
            desc_parts = [conf_title]
            if who:
                desc_parts.append(who)
            if _tx(it.get("note"), lg):
                desc_parts.append(_tx(it.get("note"), lg))
            if data.get("site_url"):
                desc_parts.append(str(data["site_url"]))
            item_loc = _tx(it.get("room"), lg) or loc

            if m:
                sh, sm = int(m.group(1)), int(m.group(2))
                if m.group(3) and m.group(4):
                    eh, em = int(m.group(3)), int(m.group(4))
                else:
                    dt0 = datetime(int(iso[:4]), int(iso[5:7]), int(iso[8:10]), sh, sm) + timedelta(minutes=50)
                    eh, em = dt0.hour, dt0.minute
                dtstart_line = f"DTSTART;TZID=Asia/Seoul:{ymd}T{sh:02d}{sm:02d}00"
                dtend_line = f"DTEND;TZID=Asia/Seoul:{ymd}T{eh:02d}{em:02d}00"
            else:
                dt0 = datetime.strptime(iso, "%Y-%m-%d")
                dt1 = dt0 + timedelta(days=1)
                dtstart_line = f"DTSTART;VALUE=DATE:{dt0.strftime('%Y%m%d')}"
                dtend_line = f"DTEND;VALUE=DATE:{dt1.strftime('%Y%m%d')}"

            event_count += 1
            lines.extend([
                "BEGIN:VEVENT",
                f"UID:{slug}-d{d_idx + 1}-s{i_idx + 1}-ics-local",
                f"DTSTAMP:{dtstamp}",
                dtstart_line,
                dtend_line,
                f"SUMMARY:{_esc_ics(summary)}",
                f"DESCRIPTION:{_esc_ics(' / '.join(x for x in desc_parts if x))}",
            ])
            if item_loc:
                lines.append(f"LOCATION:{_esc_ics(item_loc)}")
            lines.append("END:VEVENT")

    if event_count == 0 and re.match(r"^\d{4}-\d{2}-\d{2}$", start_date):
        dt0 = datetime.strptime(start_date, "%Y-%m-%d")
        dt_end = datetime.strptime(end_date, "%Y-%m-%d") if re.match(r"^\d{4}-\d{2}-\d{2}$", end_date) else dt0
        dt1 = dt_end + timedelta(days=1)
        lines.extend([
            "BEGIN:VEVENT",
            f"UID:{slug}-all-ics-local",
            f"DTSTAMP:{dtstamp}",
            f"DTSTART;VALUE=DATE:{dt0.strftime('%Y%m%d')}",
            f"DTEND;VALUE=DATE:{dt1.strftime('%Y%m%d')}",
            f"SUMMARY:{_esc_ics(conf_title)}",
            f"DESCRIPTION:{_esc_ics(str(data.get('site_url') or conf_title))}",
        ])
        if loc:
            lines.append(f"LOCATION:{_esc_ics(loc)}")
        lines.append("END:VEVENT")

    lines.append("END:VCALENDAR")
    return "\r\n".join(_fold_line(ln) for ln in lines) + "\r\n"
