#!/usr/bin/env python3
"""Build crawlable Tidepool listing pages and search engine discovery files."""

import argparse
from datetime import date
from html import escape
import json
from pathlib import Path
import re
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET

SITE = Path(__file__).resolve().parents[1] / "site"
BASE_URL = "https://edg-r.github.io/tidepool-ucsd/"
AUDIENCE = {
    "undergraduate": "Undergraduate students",
    "masters": "Master’s students",
    "phd": "PhD students",
    "professional": "Professional students",
    "all-students": "All students",
}
MASTHEAD = """  <header class="masthead">
    <div class="wrap masthead__row">
      <a class="brand" href="../../" aria-label="Tidepool home">
        <svg class="brand__mark" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
          <path d="M4 16c0-7 6-12 13-12s11 5 11 11-5 13-13 13S4 22 4 16z" class="brand__rim"/>
          <path d="M8 16c0-5 4-8 9-8s7 3 7 7-3 9-9 9-7-3-7-8z" class="brand__water"/>
        </svg>
        <span class="brand__name">Tidepool</span>
      </a>
      <nav aria-label="Main">
        <ul class="nav">
          <li><a href="../../#/">Browse</a></li>
          <li><a href="../../#/calendar">Calendar</a></li>
          <li><a href="../../#/submit">Submit</a></li>
          <li><a href="../../#/about">About</a></li>
          <li><a href="../../agents.html"><span class="nav__wide">Use with </span>AI</a></li>
        </ul>
      </nav>
    </div>
  </header>"""


def listing_url(slug):
    return f"{BASE_URL}o/{slug}/"


def official_link(url, label):
    if url:
        try:
            parsed = urlsplit(url)
            if parsed.scheme in ("http", "https") and parsed.hostname:
                return f'<a class="btn btn--ghost" href="{escape(url)}">{label}</a>'
        except ValueError:
            pass
    return ""


def money(value):
    return "$" + f"{value:,.2f}".removesuffix(".00")


def grant_amount(record):
    minimum, maximum = record.get("amount_min"), record.get("amount_max")
    amount = {"@type": "MonetaryAmount"}
    if minimum is not None or maximum is not None:
        amount["currency"] = "USD"
        if minimum == maximum:
            amount["value"] = minimum
            label = money(minimum)
        elif minimum is None:
            amount["maxValue"] = maximum
            label = f"Up to {money(maximum)}"
        elif maximum is None:
            amount["minValue"] = minimum
            label = f"At least {money(minimum)}"
        else:
            amount.update(minValue=minimum, maxValue=maximum)
            label = f"{money(minimum)} to {money(maximum)}"
        return record.get("amount_text") or label, amount
    if record.get("amount_text"):
        amount["value"] = record["amount_text"]
        return record["amount_text"], amount
    return "Not published", None


def time_element(iso_date):
    day = date.fromisoformat(iso_date)
    return f'<time datetime="{day.isoformat()}">{day:%B} {day.day}, {day.year}</time>'


def render_listing(record):
    slug = record["id"]
    url = listing_url(slug)
    title = record["title"]
    sponsor = record["sponsor"]
    description = record.get("description") or ""
    meta_description = " ".join(description.split()) or f"{title}, offered by {sponsor}."
    amount_label, amount = grant_amount(record)
    grant = {
        "@context": "https://schema.org",
        "@type": "MonetaryGrant" if amount else "Grant",
        "name": title,
        "url": url,
        "description": meta_description,
        "funder": {"@type": "Organization", "name": sponsor},
    }
    if amount:
        grant["amount"] = amount
    # Prevent third-party content from closing the script element.
    structured_data = json.dumps(grant, ensure_ascii=False, allow_nan=False).replace("<", "\\u003c")

    deadline = escape(record.get("deadline_text") or "Not published")
    if record.get("deadline"):
        deadline = time_element(record["deadline"])
        if record.get("deadline_text"):
            deadline += f'<br>{escape(record["deadline_text"])}'
    audience = ", ".join(AUDIENCE.get(value, value) for value in record["audience"])
    source = official_link(record["source_url"], "Read the official source")
    apply = official_link(record.get("apply_url"), "Apply on the official site")
    description_html = f"<p>{escape(description)}</p>" if description else ""
    application_method = record.get("application_method")
    method_row = (
        f"<dt>How to apply</dt><dd>{escape(application_method)}</dd>"
        if application_method else ""
    )

    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{escape(title)} · Tidepool</title>
  <meta name="description" content="{escape(meta_description)}">
  <meta name="color-scheme" content="light dark">
  <link rel="canonical" href="{url}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Tidepool">
  <meta property="og:title" content="{escape(title)}">
  <meta property="og:description" content="{escape(meta_description)}">
  <meta property="og:url" content="{url}">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:ital,wght@0,400;0,700;1,400&amp;family=Young+Serif&amp;display=swap">
  <link rel="stylesheet" href="../../styles.css">
  <link rel="icon" href="data:,">
  <script type="application/ld+json">{structured_data}</script>
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
{MASTHEAD}
  <main id="main" class="wrap">
    <article class="prose" style="overflow-wrap: anywhere">
      <h1>{escape(title)}</h1>
      <p>{escape(sponsor)}</p>
      {description_html}
      <dl class="facts">
        <dt>Amount</dt><dd>{escape(amount_label)}</dd>
        <dt>Deadline</dt><dd>{deadline}</dd>
        <dt>Audience</dt><dd>{escape(audience or "Not published")}</dd>
        <dt>Eligibility</dt><dd>{escape(record.get("eligibility") or "Not published")}</dd>
        {method_row}
        <dt>Last verified</dt><dd>{time_element(record["last_verified"])}</dd>
      </dl>
      <div class="links">
        <a class="btn" href="../../#/o/{slug}">Open in Tidepool</a>
        {source}
        {apply}
      </div>
      <p>Tidepool is independent and not affiliated with UC San Diego.</p>
    </article>
  </main>
</body>
</html>
"""


def build_pages(output_dir):
    records = json.loads((SITE / "opportunities.json").read_text(encoding="utf-8"))
    slugs = set()
    for record in records:
        slug = record["id"]
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug) or slug in slugs:
            raise ValueError(f"Invalid or duplicate listing ID: {slug!r}")
        slugs.add(slug)

    sitemap = ET.Element("urlset", xmlns="http://www.sitemaps.org/schemas/sitemap/0.9")
    for url in (BASE_URL, f"{BASE_URL}agents.html"):
        ET.SubElement(ET.SubElement(sitemap, "url"), "loc").text = url

    output_dir.mkdir(parents=True, exist_ok=True)
    for record in records:
        slug = record["id"]
        page = render_listing(record)
        page_dir = output_dir / "o" / slug
        page_dir.mkdir(parents=True, exist_ok=True)
        (page_dir / "index.html").write_text(page, encoding="utf-8")
        entry = ET.SubElement(sitemap, "url")
        ET.SubElement(entry, "loc").text = listing_url(slug)
        ET.SubElement(entry, "lastmod").text = record["last_verified"]

    ET.indent(sitemap)
    ET.ElementTree(sitemap).write(output_dir / "sitemap.xml", encoding="utf-8", xml_declaration=True)
    (output_dir / "robots.txt").write_text(
        f"User-agent: *\nAllow: /\nSitemap: {BASE_URL}sitemap.xml\n", encoding="utf-8"
    )
    print(f"Built {len(records)} listing pages in {output_dir}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output_dir", nargs="?", type=Path, default=SITE)
    build_pages(parser.parse_args().output_dir)
