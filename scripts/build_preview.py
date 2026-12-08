#!/usr/bin/env python3
"""Build site/preview.html: one self-contained page (inline CSS, JS, and data) for inline chat previews.
Run from anywhere: python3 scripts/build_preview.py"""
import json, pathlib
site = pathlib.Path(__file__).resolve().parent.parent / "site"
css = (site / "styles.css").read_text()
js = (site / "app.js").read_text()
data = json.loads((site / "opportunities.json").read_text())
index = (site / "index.html").read_text()
data_js = json.dumps(data).replace("</", "<\\/")
js_safe = js.replace("</script", "<\\/script")
body = index.split("<body>", 1)[1].split('<script src="app.js"></script>', 1)[0]
html = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tidepool preview</title>
<link rel="icon" href="data:,">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:ital,wght@0,400;0,700;1,400&family=Bricolage+Grotesque:opsz,wght@12..96,400..800&display=swap">
<style>{css}</style></head>
<body>{body}
<script>window.__TIDEPOOL_DATA__ = {data_js};</script>
<script>{js_safe}</script>
</body></html>"""
assert "vh" not in css.replace("vertical", "")
(site / "preview.html").write_text(html)
print("wrote", site / "preview.html", len(html), "bytes")
