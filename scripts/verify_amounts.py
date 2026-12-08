#!/usr/bin/env python3
"""Flag funding amounts and deadlines absent from the record's cited sources.

Run from any directory with python3 -I path/to/scripts/verify_amounts.py.
Use --id to check selected records. Public PDFs require pdftotext (Poppler).
Matches are textual leads. Review the surrounding text for the award, cycle,
and units. Weekly budget totals require a matching rate and week count in
a cited source. Cross-check other calculated totals against the components.
"""

import argparse
import calendar
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo
from decimal import Decimal
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import shutil
import subprocess
from urllib.parse import quote, urldefrag, urlsplit
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parent.parent
NUMBER = r"(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?(?!\d|[,\.]\d)"
MONEY = re.compile(
    rf"\$\s*({NUMBER})([kK]\b)?(?:\s*(?:[-–—]|to)\s*\$?\s*({NUMBER})([kK]\b)?)?"
)
WEEKLY_CLAIM = re.compile(rf"\$\s*({NUMBER})/week for (\d+) weeks\b", re.I)
WEEKLY_BUDGET = re.compile(
    rf"\$\s*({NUMBER})\s*/\s*(?:wk|week)\s*[x×]\s*(\d+)\s*(?:wks?|weeks?)\b",
    re.I,
)
URL = re.compile(r"https?://[^\s<>()]+")


class PageText(HTMLParser):
    """Extract text while ignoring inline scripts, styles, and hidden templates."""

    BLOCKS = set("br div h1 h2 h3 h4 h5 h6 li p section table td th tr".split())
    IGNORED = {"script", "style", "template"}

    def __init__(self):
        super().__init__()
        self.parts = []
        self.ignored = None

    def handle_starttag(self, tag, attrs):
        if tag in self.IGNORED:
            self.ignored = tag
        elif self.ignored is None:
            if tag in self.BLOCKS:
                self.parts.append("\n")
            attributes = dict(attrs)
            timestamp = attributes.get("data-render-react-date")
            if timestamp and "data-adjust-midnight" in attributes:
                # Submittable displays midnight as the end of the preceding day.
                try:
                    cutoff = datetime.fromisoformat(timestamp.replace("Z", "+00:00")).astimezone(
                        ZoneInfo("America/Los_Angeles")
                    )
                except ValueError:
                    pass
                else:
                    if cutoff.hour == cutoff.minute == cutoff.second == 0:
                        self.parts.append(" " + (cutoff.date() - timedelta(days=1)).isoformat())

    def handle_endtag(self, tag):
        if tag == self.ignored:
            self.ignored = None
        elif tag in self.BLOCKS and self.ignored is None:
            self.parts.append("\n")

    def handle_data(self, data):
        if self.ignored is None:
            self.parts.append(data)


def fetch_text(url):
    parsed = urlsplit(url)
    drive_file = re.fullmatch(r"/file/d/([\w-]+)(?:/.*)?", parsed.path)
    if parsed.hostname == "drive.google.com" and drive_file:
        url = f"https://drive.usercontent.google.com/download?id={drive_file[1]}&export=download"
    headers = {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/pdf,*/*;q=0.8",
    }
    request = Request(quote(url, safe=":/?&=%+,;@"), headers=headers)
    with urlopen(request, timeout=20) as response:
        body = response.read()
        kind = response.headers.get_content_type()
        charset = response.headers.get_content_charset() or "utf-8"
    if body.startswith(b"%PDF-") or kind == "application/pdf":
        if not shutil.which("pdftotext"):
            raise RuntimeError("pdftotext unavailable")
        result = subprocess.run(
            ["pdftotext", "-layout", "-", "-"],
            input=body, capture_output=True, check=True, timeout=20,
        )
        page = result.stdout.decode("utf-8", errors="replace")
        if not page.strip():
            raise RuntimeError("PDF has no extractable text")
        return page
    if kind not in {"text/html", "application/xhtml+xml", "text/plain"}:
        raise RuntimeError(f"unsupported content type {kind}")
    page = body.decode(charset, errors="replace")
    if kind == "text/plain":
        return page
    parser = PageText()
    parser.feed(page)
    return "".join(parser.parts)


def cited_urls(record):
    urls = [
        record["source_url"],
        record.get("apply_url"),
        *URL.findall(record.get("notes") or ""),
    ]
    return list(dict.fromkeys(urldefrag(url.rstrip(".,;]")).url for url in urls if url))


def money_values(page):
    return {
        Decimal(value.replace(",", "")) * (1000 if thousands else 1)
        for match in MONEY.finditer(page)
        for value, thousands in (match.groups()[:2], match.groups()[2:])
        if value
    }


def budget_total(record, pages):
    claim = WEEKLY_CLAIM.search(record.get("amount_text") or "")
    if not claim:
        return set()
    rate, weeks = Decimal(claim[1].replace(",", "")), int(claim[2])
    if any(
        Decimal(match[1].replace(",", "")) == rate and int(match[2]) == weeks
        for page in pages for match in WEEKLY_BUDGET.finditer(page)
    ):
        return {rate * weeks}
    return set()


def amount_claims(record):
    amounts = {
        Decimal(str(record[field]))
        for field in ("amount_min", "amount_max")
        if record.get(field) is not None
    }
    return amounts | money_values(record.get("amount_text") or "")


def deadline_matches(value, page):
    day = date.fromisoformat(value)
    month_names = f"{calendar.month_name[day.month]}|{calendar.month_abbr[day.month]}\\.?"
    month_day = rf"(?:{month_names})\s+0?{day.day}(?:st|nd|rd|th)?"
    patterns = [
        re.escape(value),
        rf"0?{day.month}[/.-]0?{day.day}[/.-](?:{day.year}|{day.year % 100:02})",
        rf"{month_day}[,\s]+{day.year}",
    ]
    return re.search(r"(?<!\w)(?:" + "|".join(patterns) + r")(?!\w)", page, re.I) is not None


def safe_fetch(url):
    try:
        return fetch_text(url), None
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as error:
        return "", str(error)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--id", action="append", help="Check only this record ID. Repeat as needed.")
    options = parser.parse_args()
    all_records = [
        record for path in sorted((ROOT / "data" / "raw").glob("*.json"))
        for record in json.loads(path.read_text(encoding="utf-8"))
    ]
    if options.id:
        unknown = set(options.id) - {record["id"] for record in all_records}
        if unknown:
            parser.error("unknown record IDs: " + ", ".join(sorted(unknown)))
    records = [
        record for record in all_records
        if (not options.id or record["id"] in options.id)
        and (amount_claims(record) or record.get("deadline"))
    ]
    urls = sorted({url for record in records for url in cited_urls(record)})
    with ThreadPoolExecutor(max_workers=12) as pool:
        fetched = dict(zip(urls, pool.map(safe_fetch, urls)))
    flagged = 0
    for record in records:
        sources = cited_urls(record)
        pages = [fetched[url][0] for url in sources]
        supported = set().union(*(money_values(page) for page in pages))
        supported.update(budget_total(record, pages))
        missing = amount_claims(record) - supported
        findings = [f"amount ${amount:,f}" for amount in sorted(missing)]
        deadline = record.get("deadline")
        if deadline:
            try:
                if not any(deadline_matches(deadline, page) for page in pages):
                    findings.append(f"deadline {deadline}")
            except ValueError:
                findings.append(f"invalid deadline {deadline!r}")
        if findings:
            flagged += 1
            print(f"{record['id']}: {', '.join(findings)}")
            for url in sources:
                if fetched[url][1]:
                    print(f"  Fetch failed: {url} ({fetched[url][1]})")
    print(f"{len(records)} records checked against {len(urls)} URLs; {flagged} flagged.")
    return int(flagged > 0)


if __name__ == "__main__":
    raise SystemExit(main())
