#!/usr/bin/env python3
"""Build subscribable deadline calendars (iCalendar, RFC 5545) from site/opportunities.json.

Run from anywhere:  python3 scripts/build_ics.py [OUTPUT_DIR]

Writes OUTPUT_DIR/calendars/all.ics plus one feed per audience (undergraduate, masters, phd,
professional). Records open to all students go in every audience feed. Only records with a
real `deadline` date are included. OUTPUT_DIR defaults to site/. Standard library only.

The feeds are build output: CI generates them on deploy, so they are not committed."""
import argparse, datetime, json, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE_URL = "https://edg-r.github.io/tidepool-ucsd/"
FEEDS = {
    "all": ("Tidepool: all deadlines", None),
    "undergraduate": ("Tidepool: undergraduate deadlines", "undergraduate"),
    "masters": ("Tidepool: master's deadlines", "masters"),
    "phd": ("Tidepool: PhD deadlines", "phd"),
    "professional": ("Tidepool: professional student deadlines", "professional"),
}
CAVEAT = "Deadlines change. Confirm the date on the official page before you plan around it."


def escape_text(s):
    """Escape a TEXT value (RFC 5545 section 3.3.11)."""
    s = str(s).replace("\r\n", "\n").replace("\r", "\n")
    return s.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


def fold(line):
    """Fold a content line at 75 octets without splitting a UTF-8 character (section 3.1)."""
    out, cur, size, limit = [], "", 0, 75
    for ch in line:
        n = len(ch.encode("utf-8"))
        if size + n > limit:
            out.append(cur)
            cur, size, limit = " ", 1, 75  # continuation lines start with one space
        cur += ch
        size += n
    out.append(cur)
    return "\r\n".join(out)


def parse_date(s):
    try:
        return datetime.date.fromisoformat(str(s)[:10])
    except (TypeError, ValueError):
        return None


def description(r):
    amount = r.get("amount_text")
    if not amount:
        v = r.get("amount_max") if r.get("amount_max") is not None else r.get("amount_min")
        amount = f"${v:,.0f}" if isinstance(v, (int, float)) else "Not published"
    parts = [f"Amount: {amount}", f"Sponsor: {r.get('sponsor', '')}"]
    if r.get("deadline_text"):
        parts.append(f"Deadline details: {r['deadline_text']}")
    parts += [f"Official page: {r.get('source_url', '')}", CAVEAT, f"Tidepool listing: {SITE_URL}#/o/{r['id']}"]
    return "\n".join(parts)


def plain_title(t):
    t = str(t or "")
    return t[len("[SAMPLE] "):] if t.startswith("[SAMPLE] ") else t


def event_lines(r, stamp):
    d = parse_date(r["deadline"])
    title = plain_title(r["title"])
    lines = [
        "BEGIN:VEVENT",
        f"UID:{r['id']}@tidepool",
        f"DTSTAMP:{stamp}",
        f"DTSTART;VALUE=DATE:{d:%Y%m%d}",
        f"DTEND;VALUE=DATE:{d + datetime.timedelta(days=1):%Y%m%d}",
        f"SUMMARY:{escape_text('Deadline: ' + title)}",
        f"DESCRIPTION:{escape_text(description(r))}",
    ]
    if r.get("source_url"):
        lines.append(f"URL:{r['source_url']}")
    lines += [
        "TRANSP:TRANSPARENT",
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        f"DESCRIPTION:{escape_text('One week left: ' + title)}",
        "TRIGGER:-P7D",
        "END:VALARM",
        "END:VEVENT",
    ]
    return lines


def calendar(name, records, stamp):
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Tidepool//UC San Diego deadlines//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        f"X-WR-CALNAME:{escape_text(name)}",
        f"X-WR-CALDESC:{escape_text('Application deadlines from Tidepool, an independent student-run list of UC San Diego funding. ' + CAVEAT)}",
        "REFRESH-INTERVAL;VALUE=DURATION:P1D",
        "X-PUBLISHED-TTL:P1D",
    ]
    for r in records:
        lines += event_lines(r, stamp)
    lines.append("END:VCALENDAR")
    return "".join(fold(l) + "\r\n" for l in lines)


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("out", nargs="?", default=str(ROOT / "site"), help="output directory (default: site/)")
    ap.add_argument("--data", default=str(ROOT / "site" / "opportunities.json"), help="input records")
    args = ap.parse_args()

    records = json.loads(pathlib.Path(args.data).read_text())
    dated = [r for r in records if r.get("id") and r.get("title") and parse_date(r.get("deadline"))]
    dated.sort(key=lambda r: (r["deadline"], r["id"]))
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")

    out = pathlib.Path(args.out) / "calendars"
    out.mkdir(parents=True, exist_ok=True)
    for slug, (name, aud) in FEEDS.items():
        subset = dated if aud is None else [r for r in dated if aud in (r.get("audience") or []) or "all-students" in (r.get("audience") or [])]
        (out / f"{slug}.ics").write_bytes(calendar(name, subset, stamp).encode("utf-8"))
        print(f"{out / (slug + '.ics')}: {len(subset)} deadlines")


if __name__ == "__main__":
    sys.exit(main())
