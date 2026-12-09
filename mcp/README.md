# Tidepool MCP server

Tidepool exposes four read-only tools and a funding-search prompt through the Model Context Protocol (MCP). The Cloudflare Worker serves stateless Streamable HTTP at `/mcp` with cross-origin access and no authentication. It reads the [live opportunities feed](https://edg-r.github.io/tidepool-ucsd/opportunities.json) and caches successful snapshots at the edge for one hour. Tidepool is independent and not affiliated with UC San Diego. Verify application details at the official source.

## Run and test locally

Use Node.js 22.12 or later. From the repository root:

```sh
cd mcp
npm ci
npm run typecheck
npx wrangler dev
```

In another terminal, from `mcp/`:

```sh
npm test
```

The smoke test connects an official SDK client to `http://localhost:8787/mcp`. It discovers and calls all four tools, retrieves the funding prompt, and compares returned records with the public feed. You can pass a different endpoint as an argument, for example `npm test -- http://localhost:8789/mcp`.

## Deploy

1. Sign in to the target Cloudflare account with `npx wrangler login`. Confirm the account has a `workers.dev` subdomain and permission to deploy Workers.
2. Use the configured Worker name, `tidepool-mcp`, or set your preferred name in `wrangler.toml`.
3. In `mcp/`, run `npx wrangler deploy`. The MCP endpoint is the deployed URL with `/mcp` appended.
4. Run `npm test -- <deployed-endpoint>`. Then replace the placeholders in `site/agents.html` and `site/llms.txt` before publishing the site updates. If the record schema changes later, copy `data/schema.json` to `site/schema.json` again and redeploy the Worker to refresh the allowed filters.

## Tool behavior

| Tool | Behavior |
| --- | --- |
| `search_opportunities` | Matches each keyword against listing text. Filters combine with AND. Results default to 10, with a maximum of 50 per call. Relevance favors title matches, then earlier deadlines. |
| `get_opportunity` | Returns the full existing record for the supplied opportunity ID and adds the Tidepool link. |
| `upcoming_deadlines` | Uses explicit dates from today through 60 days ahead by default, inclusive, in the San Diego time zone. The window can be set from 1 to 365 days. |
| `list_filters` | Returns valid categories, audiences, and sponsor types with exact tag counts, including zero counts. |

Specific audience filters include listings tagged `all-students`, while facet counts use exact tags. Deadline bounds in search are exclusive and exclude records with missing dates. The feed includes historical dates and uncertain future cycles. The server uses recorded dates and statuses as-is. `min_amount` uses the numeric award floor. An international filter of `true` requires confirmed eligibility in the dataset. Omit the filter to review unconfirmed listings separately.

The server uses JSON responses over Streamable HTTP. It requires an MCP client that supports that transport. Support for displaying named prompts depends on the client. Eligibility and deadlines can change between verifications, and a temporary failure in the upstream feed can interrupt lookups after the cached snapshot expires.
