#!/usr/bin/env python3
"""Merge data/raw/*.json into data/opportunities.json and site/opportunities.json.

Checks required fields and enum values, drops duplicates (same id, or same
normalized title + sponsor), refreshes status from the deadline, and prints a
report. Run: python3 -I scripts/merge.py
"""
import json, re, sys, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
schema = json.loads((ROOT / "data/schema.json").read_text())
props, required = schema["properties"], schema["required"]
today = datetime.date.today()

def norm(s):
    return re.sub(r"[^a-z0-9]+", " ", (s or "").lower()).strip()

records, problems, seen_ids, seen_keys = [], [], set(), {}
for f in sorted((ROOT / "data/raw").glob("*.json")):
    try:
        data = json.loads(f.read_text())
    except json.JSONDecodeError as e:
        problems.append(f"{f.name}: invalid JSON ({e})"); continue
    for r in data:
        rid = r.get("id", "?")
        missing = [k for k in required if not r.get(k)]
        if missing:
            problems.append(f"{f.name}:{rid}: missing {missing}"); continue
        for k, spec in props.items():
            allowed = spec.get("enum") or spec.get("items", {}).get("enum")
            v = r.get(k)
            if allowed and v is not None:
                bad = [x for x in (v if isinstance(v, list) else [v]) if x not in allowed]
                if bad:
                    problems.append(f"{f.name}:{rid}: {k} has {bad}")
        if not str(r["source_url"]).startswith("http"):
            problems.append(f"{f.name}:{rid}: bad source_url"); continue
        key = (norm(r["title"]), norm(r["sponsor"]))
        if rid in seen_ids or key in seen_keys:
            problems.append(f"{f.name}:{rid}: duplicate of {seen_keys.get(key, rid)}"); continue
        seen_ids.add(rid); seen_keys[key] = rid
        dl = r.get("deadline")
        if dl:
            try:
                d = datetime.date.fromisoformat(dl)
                if d < today:
                    r["status"] = "closed-recurring" if r.get("cycle") in ("annual", "quarterly") else "unknown"
                elif r.get("status") in (None, "unknown"):
                    r["status"] = "open"
            except ValueError:
                problems.append(f"{f.name}:{rid}: bad deadline {dl!r}"); r["deadline"] = None
        records.append(r)

records.sort(key=lambda r: (r.get("deadline") or "9999", r["title"]))
out = json.dumps(records, indent=1, ensure_ascii=False)
(ROOT / "data/opportunities.json").write_text(out)
(ROOT / "site").mkdir(exist_ok=True)
(ROOT / "site/opportunities.json").write_text(out)

from collections import Counter
print(f"{len(records)} records written")
print("by category:", dict(Counter(r["category"] for r in records)))
print("with deadline:", sum(1 for r in records if r.get("deadline")),
      "| with amount:", sum(1 for r in records if r.get("amount_max") or r.get("amount_min")))
print(f"{len(problems)} problems")
for p in problems: print("  -", p)
sys.exit(0)
