#!/usr/bin/env python3
"""Build site/preview.html: one self-contained page (inline CSS, JS, and data) for inline chat previews.

Run from anywhere:  python3 scripts/build_preview.py [--limit N]

--limit N keeps the page small (default 40 records). The sample keeps the soonest deadlines
(so the pool has its creatures) and then takes records from every category in turn.
Use --limit 0 for the full dataset."""
import argparse, datetime, json, pathlib, re

ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
ap.add_argument("--limit", type=int, default=40, help="number of records to embed (0 = all)")
args = ap.parse_args()

site = pathlib.Path(__file__).resolve().parent.parent / "site"
css = (site / "styles.css").read_text()
# Inline previews size their frame to the content, so a viewport-height hero would grow without end.
# Swap viewport-height units for a fixed height (100vh -> 760px) in the preview copy only.
css = re.sub(r"(\d+(?:\.\d+)?)(dvh|svh|lvh|vh)\b", lambda m: f"{float(m.group(1)) * 7.6:g}px", css)
js = (site / "app.js").read_text()
data = json.loads((site / "opportunities.json").read_text())
index = (site / "index.html").read_text()

def sample(records, n):
    if n <= 0 or n >= len(records):
        return records
    today = datetime.date.today().isoformat()
    upcoming = sorted((r for r in records if (r.get("deadline") or "") >= today), key=lambda r: r["deadline"])
    picked, per = [], {}
    for r in upcoming:  # soonest deadlines, at most two per category (matches the pool)
        if per.get(r["category"], 0) < 2 and len(picked) < n:
            picked.append(r); per[r["category"]] = per.get(r["category"], 0) + 1
    ids = {r["id"] for r in picked}
    queues = {}
    for r in sorted(records, key=lambda r: (r.get("deadline") is None, r.get("deadline") or "", r["title"])):
        if r["id"] not in ids:
            queues.setdefault(r["category"], []).append(r)
    while len(picked) < n and any(queues.values()):
        for q in queues.values():
            if q and len(picked) < n:
                picked.append(q.pop(0))
    order = {r["id"]: i for i, r in enumerate(records)}
    return sorted(picked, key=lambda r: order[r["id"]])

subset = sample(data, args.limit)
data_js = json.dumps(subset, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
js_safe = js.replace("</script", "<\\/script")
body = index.split("<body>", 1)[1].split('<script src="app.js"></script>', 1)[0]
fonts = re.search(r'<link rel="stylesheet" href="(https://fonts\.googleapis\.com/[^"]+)">', index).group(1)
note = "" if len(subset) == len(data) else f"<!-- Preview sample: {len(subset)} of {len(data)} records. The live site loads all of them. -->"
html = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tidepool preview</title>
<link rel="icon" href="data:,">
<link rel="stylesheet" href="{fonts}">
<style>{css}</style></head>
<body>{note}{body}
<script>window.__TIDEPOOL_DATA__ = {data_js};</script>
<script>{js_safe}</script>
</body></html>"""

# Inline previews need no viewport units and no full-height html/body.
assert not re.search(r"\d(dvh|svh|lvh|vh)\b", css), "viewport-height units found in styles.css"
assert not re.search(r"(html|body)\s*\{[^}]*height:\s*100%", css), "html/body height:100% found"
(site / "preview.html").write_text(html)
size = len(html.encode())
print(f"wrote {site / 'preview.html'}: {len(subset)} records, {size:,} bytes")
if size > 450_000:
    raise SystemExit("preview.html is over 450 KB; lower --limit")
