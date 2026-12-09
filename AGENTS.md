# UCSD Opportunities

A public reference website that lists hard-to-find paid opportunities at UC San Diego for undergraduate and graduate students: grants, fellowships, scholarships, awards, paid research programs, and paid or stipended service roles (student government, peer mentor, ambassador, and similar stipended positions). Regular jobs belong on Handshake; this site does not duplicate them. Started 2026-12-08.

## Scope
In scope:
- Fellowships, grants, scholarships, travel and research awards run by or open through UCSD (campus-wide, Graduate Division, divisions, schools, departments, research centers, colleges).
- External fellowships that UCSD formally nominates for or routes through a campus office (for example, campus-nominated awards).
- Paid research programs (stipended summer research, McNair-type programs).
- Stipended or paid service roles: elected or appointed student government roles with stipends, peer mentors, ambassadors, orientation leaders, stipended committee seats, and similar.

Out of scope: ordinary hourly jobs, TA/reader/tutor hiring, staff jobs, unpaid volunteering, and anything only on Handshake.

## Data
- `data/schema.json`: the JSON Schema each record follows.
- `data/raw/*.json`: research output, one file per research slice. Arrays of records.
- `data/opportunities.json`: merged, deduplicated dataset the site reads (built by `scripts/merge.py`).
- Every record must cite an official UCSD (or sponsor) URL and a `last_verified` date. Never invent amounts or deadlines; use null and put what is known in `notes`.

## Site
- `site/`: static site (HTML, CSS, JS, no build step required). Reads `opportunities.json`.
- Create, update, delete happen through moderation: the site's "Submit" and "Suggest an edit" and "Report closed" actions open a pre-filled GitHub issue. A maintainer merges changes into the data files. No public write backend.
- Deploying publicly is outward-facing: get Edgar's approval first.

## Name and repository
- Name: Tidepool (Edgar approved 2026-12-08).
- Repository: https://github.com/edg-r/tidepool-ucsd (public since 2026-12-08, Edgar's call "for now"; branch `main`).
- Live site: GitHub Pages, deployed from `site/` by `.github/workflows/pages.yml` on every push to `main`.
- Submissions arrive as issues on this repo with labels `submission`, `edit`, `report`.

## AI connector (MCP)
- `mcp/`: read-only Model Context Protocol server, a Cloudflare Worker on Edgar's account (signed in through `npx wrangler login`).
- Live endpoint: https://tidepool-mcp.edgar-agunias.workers.dev/mcp (deployed 2026-12-08). It reads the live `opportunities.json` from GitHub Pages and caches it for an hour, so data updates need no redeploy.
- Redeploy code changes: `cd mcp && npx wrangler deploy`. Test: `node test/smoke.mjs <endpoint>`.
- Student guide: `site/agents.html`; agent summary: `site/llms.txt`.
