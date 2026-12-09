import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const site = "https://edg-r.github.io/tidepool-ucsd/";
const endpoint = new URL(process.argv[2] ?? "http://localhost:8787/mcp");
const res = await fetch(new URL("opportunities.json", site), { signal: AbortSignal.timeout(10000) });
assert.ok(res.ok, `Live dataset returned HTTP ${res.status}`);
const feed = await res.json();
assert.ok(Array.isArray(feed) && feed.length > 0);
const byId = new Map(feed.map((record) => [record.id, record]));
const origin = "https://edg-r.github.io";
const preflight = await fetch(endpoint, {
  method: "OPTIONS",
  headers: {
    Origin: origin,
    "Access-Control-Request-Method": "POST",
    "Access-Control-Request-Headers": "content-type, mcp-protocol-version",
  },
});
assert.equal(preflight.status, 204);
assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), "*");
assert.match(preflight.headers.get("Access-Control-Allow-Methods"), /POST/);
const stream = await fetch(endpoint, { headers: { Accept: "text/event-stream" } });
assert.equal(stream.status, 405);

const client = new Client({ name: "tidepool-smoke-test", version: "1.0.0" });
const transport = new StreamableHTTPClientTransport(endpoint, { requestInit: { headers: { Origin: origin } } });
await client.connect(transport);
assert.equal(transport.sessionId, undefined);

async function call(name, args = {}, isError = false) {
  const response = await client.callTool({ name, arguments: args });
  assert.equal(Boolean(response.isError), isError, JSON.stringify(response));
  assert.deepEqual(JSON.parse(response.content[0].text), response.structuredContent);
  assert.match(response.structuredContent.reminder, /official source_url before applying/);
  assert.match(response.structuredContent.reminder, /independent and not affiliated with UC San Diego/);
  return response.structuredContent;
}

function checkCompact(records) {
  for (const record of records) {
    const source = byId.get(record.id);
    assert.ok(source, record.id);
    assert.equal(record.title, source.title);
    assert.equal(record.source_url, source.source_url);
    assert.equal(record.deadline, source.deadline ?? null);
    assert.equal(record.tidepool_url, `${site}#/o/${encodeURIComponent(record.id)}`);
  }
}

try {
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(({ name }) => name).sort(), [
    "get_opportunity", "list_filters", "search_opportunities", "upcoming_deadlines",
  ]);
  assert.ok(tools.every(({ annotations }) => annotations.readOnlyHint));

  const { total_opportunities, categories, audiences, sponsor_types } = await call("list_filters");
  assert.equal(total_opportunities, feed.length);
  for (const [counts, field] of [[categories, "category"], [audiences, "audience"], [sponsor_types, "sponsor_type"]]) {
    for (const [tag, count] of Object.entries(counts)) {
      assert.equal(count, feed.filter((record) => [record[field]].flat().includes(tag)).length);
    }
  }

  const keywordMatches = await call("search_opportunities", {
    query: "travel", category: "travel-funding", audience: "phd", limit: 2,
  });
  assert.ok(keywordMatches.total_matches >= 2);
  assert.equal(keywordMatches.opportunities.length, 2);
  checkCompact(keywordMatches.opportunities);
  for (const record of keywordMatches.opportunities) {
    assert.equal(record.category, "travel-funding");
    assert.ok(record.audience.includes("phd") || record.audience.includes("all-students"));
  }

  const { id } = keywordMatches.opportunities[0];
  const full = await call("get_opportunity", { id });
  assert.deepEqual(full.opportunity, {
    ...byId.get(id), tidepool_url: `${site}#/o/${encodeURIComponent(id)}`,
  });
  await call("get_opportunity", { id: "__missing_opportunity__" }, true);

  const upcoming = await call("upcoming_deadlines", { audience: "phd" });
  const { from_date: today, through_date: through, opportunities: deadlines } = upcoming;
  assert.equal((Date.parse(through) - Date.parse(today)) / 86400000, 60);
  const expectedIds = feed.filter((record) => (
    (record.audience.includes("phd") || record.audience.includes("all-students")) &&
    record.deadline >= today && record.deadline <= through
  )).map(({ id }) => id).sort();
  assert.deepEqual(deadlines.map(({ id }) => id).sort(), expectedIds);
  assert.deepEqual(deadlines.map(({ deadline }) => deadline), deadlines.map(({ deadline }) => deadline).sort());
  checkCompact(deadlines);

  const intl = await call("search_opportunities", {
    audience: "phd", open_to_international: true,
    deadline_after: "2026-12-07", deadline_before: "2027-03-01", sort: "deadline",
  });
  const expectedIntl = feed.filter((r) => (
    (r.audience.includes("phd") || r.audience.includes("all-students")) &&
    r.citizenship_restricted === false && r.deadline > "2026-12-07" && r.deadline < "2027-03-01"
  ));
  assert.equal(intl.total_matches, expectedIntl.length);
  assert.ok(intl.opportunities.every((r) => expectedIntl.some(({ id }) => id === r.id)));
  await call("search_opportunities", { deadline_before: "2027-03-01", deadline_after: "2027-03-02" }, true);

  for (const openToInternational of [true, false]) {
    const result = await call("search_opportunities", { open_to_international: openToInternational });
    const expected = feed.filter((r) => r.citizenship_restricted === !openToInternational).length;
    assert.equal(result.total_matches, expected);
    assert.equal(result.opportunities.length, Math.min(expected, 10));
    assert.ok(result.opportunities.every((r) => r.citizenship_restricted === !openToInternational));
  }

  const facets = await call("search_opportunities", {
    sponsor_type: "department", status: "unknown", min_amount: 1000, sort: "amount",
  });
  const eligibleIds = feed.filter((r) => r.sponsor_type === "department" && r.status === "unknown" && (r.amount_max ?? r.amount_min) != null && (r.amount_max ?? r.amount_min) >= 1000)
    .map(({ id }) => id);
  assert.equal(facets.total_matches, eligibleIds.length);
  assert.equal(facets.opportunities.length, Math.min(eligibleIds.length, 10));
  assert.ok(facets.opportunities.every(({ id }) => eligibleIds.includes(id)));
  const amounts = facets.opportunities.map(({ id }) => byId.get(id).amount_max ?? byId.get(id).amount_min);
  assert.deepEqual(amounts, [...amounts].sort((a, b) => b - a));

  const { prompts } = await client.listPrompts();
  assert.ok(prompts.some(({ name }) => name === "find_funding_for_me"));
  const prompt = await client.getPrompt({ name: "find_funding_for_me" });
  assert.match(prompt.messages[0].content.text, /student level.*field.*international.*timeframe/);

  const example = ({ id, title, amount_text, deadline, source_url }) => ({ id, title, amount_text, deadline, source_url });
  console.log(JSON.stringify({
    search_travel_funding: {
      total: keywordMatches.total_matches, first_two: keywordMatches.opportunities.map(example),
    },
    search_international_phd_before_march_2027: intl,
    upcoming_phd_deadlines: {
      from: today, through, total: deadlines.length, first_three: deadlines.slice(0, 3).map(example),
    },
  }, null, 2));
  console.log(`PASS: four tools, funding prompt, and HTTP transport tested against ${feed.length} live records.`);
} finally {
  await client.close();
}
