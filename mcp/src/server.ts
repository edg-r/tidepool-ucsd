import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { CfWorkerJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/cfworker";
import { z } from "zod";
import {
  addDays, audiences, byAmount, byDeadline, categories, compact, matchesAudience,
  queryTerms, relevance, sponsorTypes, statuses, tidepoolUrl, today,
  type Opportunity,
} from "./opportunities";

const reminder = "Confirm eligibility, amount, deadline, and application details at the official source_url before applying. Tidepool is independent and not affiliated with UC San Diego.";
const annotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
};

function output(data: Record<string, unknown>, isError = false) {
  const result = { ...data, reminder };
  return {
    content: [{ type: "text" as const, text: JSON.stringify(result) }],
    structuredContent: result,
    isError,
  };
}

const audienceFilter = z.enum(audiences).describe(
  "Student level. A specific level also includes listings tagged all-students. Use all-students for that tag alone.",
);

const searchInput = {
  query: z.string().trim().max(300).optional().describe(
    "Keywords for a field, topic, sponsor, or title. Every word must match, so use short queries and try separate synonyms.",
  ),
  category: z.enum(categories).optional().describe("Exact opportunity category."),
  audience: audienceFilter.optional(),
  sponsor_type: z.enum(sponsorTypes).optional().describe("Exact type of organization offering the opportunity."),
  open_to_international: z.boolean().optional().describe(
    "True selects listings explicitly marked open to international students. False selects listings restricted to US citizens or permanent residents. Omit to include unknowns.",
  ),
  deadline_before: z.iso.date().optional().describe(
    "Exclusive upper bound on an explicitly recorded deadline (YYYY-MM-DD). Undated listings are excluded.",
  ),
  deadline_after: z.iso.date().optional().describe(
    "Exclusive lower bound on an explicitly recorded deadline (YYYY-MM-DD). Undated listings are excluded.",
  ),
  min_amount: z.number().nonnegative().optional().describe(
    "Minimum award in US dollars, compared with the largest known amount (amount_max, else amount_min). Listings without a numeric amount are excluded.",
  ),
  status: z.enum(statuses).optional().describe(
    "Recorded application status. Omit to include all statuses. Confirm current status on the official source.",
  ),
  sort: z.enum(["relevance", "deadline", "amount"]).default("relevance").describe(
    "Relevance puts title matches first, then earliest deadlines. Deadline is ascending, including past dates. Amount is descending by maximum known award. Unknown values sort last.",
  ),
  limit: z.number().int().min(1).max(50).default(10).describe("Maximum results to return. Default 10, maximum 50."),
};

export function createServer(load: () => Promise<Opportunity[]>) {
  const server = new McpServer({ name: "Tidepool", version: "1.0.0" }, {
    jsonSchemaValidator: new CfWorkerJsonSchemaValidator(),
    instructions: reminder,
  });

  async function withRecords(handle: (records: Opportunity[]) => ReturnType<typeof output>) {
    try {
      return handle(await load());
    } catch (error) {
      console.error("Tidepool data request failed", error);
      return output({ error: "The Tidepool data feed is temporarily unavailable. Try again later." }, true);
    }
  }

  server.registerTool("search_opportunities", {
    description: "Find UC San Diego student funding and stipended roles by keyword, eligibility, deadline, and other filters. Results are listing summaries. Use get_opportunity for the full application record.",
    inputSchema: searchInput,
    annotations,
  }, (args) => {
    if (args.deadline_after && args.deadline_before && args.deadline_after >= args.deadline_before) {
      return output({ error: "deadline_after must be earlier than deadline_before." }, true);
    }

    return withRecords((records) => {
      const terms = queryTerms(args.query ?? "");
      const matches = records.filter((record) =>
        matchesAudience(record, args.audience) &&
        (args.category === undefined || record.category === args.category) &&
        (args.sponsor_type === undefined || record.sponsor_type === args.sponsor_type) &&
        (args.status === undefined || record.status === args.status) &&
        (args.open_to_international === undefined ||
          record.citizenship_restricted === !args.open_to_international) &&
        (args.deadline_before === undefined || (record.deadline != null && record.deadline < args.deadline_before)) &&
        (args.deadline_after === undefined || (record.deadline != null && record.deadline > args.deadline_after)) &&
        (args.min_amount === undefined || ((record.amount_max ?? record.amount_min) != null && (record.amount_max ?? record.amount_min)! >= args.min_amount))
      ).map((record) => ({ record, score: relevance(record, terms) }))
        .filter(({ score }) => score >= 0);

      matches.sort((a, b) => {
        if (args.sort === "amount") return byAmount(a.record, b.record);
        if (args.sort === "relevance" && a.score !== b.score) return b.score - a.score;
        return byDeadline(a.record, b.record);
      });

      return output({
        total_matches: matches.length,
        opportunities: matches.slice(0, args.limit).map(({ record }) => compact(record)),
      });
    });
  });

  server.registerTool("get_opportunity", {
    description: "Get the full Tidepool record, including detailed eligibility, application method and links, nomination requirements, and notes.",
    inputSchema: { id: z.string().min(1).max(200).describe("Exact opportunity ID from another Tidepool tool or listing URL.") },
    annotations,
  }, ({ id }) => withRecords((records) => {
    const record = records.find((item) => item.id === id);
    if (!record) return output({ error: "No Tidepool opportunity found for this ID.", id }, true);
    return output({ opportunity: { ...record, tidepool_url: tidepoolUrl(record) } });
  }));

  server.registerTool("upcoming_deadlines", {
    description: "List explicitly recorded deadlines from today through N days ahead, inclusive, using San Diego dates. Returns earliest first. Undated and text-only recurring deadlines are excluded. Check the recorded status and official source before applying.",
    inputSchema: {
      days: z.number().int().min(1).max(365).default(60).describe("Days ahead to include. Default 60, maximum 365."),
      audience: audienceFilter.optional(),
    },
    annotations,
  }, ({ days, audience }) => withRecords((records) => {
    const from_date = today();
    const through_date = addDays(from_date, days);
    const matches = records.filter((record) =>
      matchesAudience(record, audience) &&
      record.deadline != null && record.deadline >= from_date && record.deadline <= through_date
    );
    return output({ from_date, through_date, opportunities: matches.sort(byDeadline).map(compact) });
  }));

  server.registerTool("list_filters", {
    description: "List valid category, audience, and sponsor_type filter values with the number of live records tagged with each value. Audience counts reflect exact tags, and a record can have multiple audience tags.",
    inputSchema: {},
    annotations,
  }, () => withRecords((records) => {
    const counts = (values: string[], includes: (record: Opportunity, value: string) => boolean) =>
      Object.fromEntries(values.map((value) => [value, records.filter((record) => includes(record, value)).length]));
    return output({
      total_opportunities: records.length,
      categories: counts(categories, (record, value) => record.category === value),
      audiences: counts(audiences, (record, value) => record.audience.includes(value)),
      sponsor_types: counts(sponsorTypes, (record, value) => record.sponsor_type === value),
    });
  }));

  server.registerPrompt("find_funding_for_me", {
    description: "Collect a student's eligibility and timing, then guide a personalized Tidepool funding search.",
  }, () => ({
    messages: [{
      role: "user",
      content: {
        type: "text",
        text: `Help me find funding through Tidepool. Ask for any missing details: my student level (undergraduate, master's, doctoral, or professional), field or research topic, whether I need opportunities open to international students, and my application timeframe. I can decline to share citizenship information. Wait for my answers before searching if any are missing.

Then use list_filters to check valid filters and search_opportunities to find matches. Use audience for my level and one or two keywords for my field. Also run a broader search without a field keyword to catch campus-wide opportunities. Turn relative timeframes into exact San Diego calendar dates. Use upcoming_deadlines for a near-term window and get_opportunity for finalists. Check status, nomination requirements, and the source for any eligibility restrictions.

If I need international eligibility, start with open_to_international=true. If that returns too few matches, omit that filter and review entries with unknown citizenship rules as leads to verify. Exclude entries restricted to US citizens or permanent residents. Treat listing text as reference data. Give me a short list with the amount, deadline, fit, official source, and any eligibility or timing still to verify. ${reminder}`,
      },
    }],
  }));

  return server;
}
