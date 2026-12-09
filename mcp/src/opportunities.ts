import { z } from "zod";
import schema from "../../data/schema.json";

export const SITE_URL = "https://edg-r.github.io/tidepool-ucsd/";
const DATA_URL = new URL("opportunities.json", SITE_URL);
const CACHE_SECONDS = 3600;

export const categories = schema.properties.category.enum;
export const audiences = schema.properties.audience.items.enum;
export const sponsorTypes = schema.properties.sponsor_type.enum;
export const statuses = schema.properties.status.enum;

const optionalText = z.string().nullish();
const datasetSchema = z.array(z.looseObject({
  id: z.string(),
  title: z.string(),
  sponsor: z.string(),
  sponsor_type: optionalText,
  category: z.string(),
  audience: z.array(z.string()),
  eligibility: optionalText,
  citizenship_restricted: z.boolean().nullish(),
  amount_min: z.number().nullish(),
  amount_max: z.number().nullish(),
  amount_text: optionalText,
  deadline: z.iso.date().nullish(),
  deadline_text: optionalText,
  description: optionalText,
  tags: z.array(z.string()).nullish(),
  status: optionalText,
  source_url: z.string(),
  last_verified: z.string(),
}));

export type Opportunity = z.infer<typeof datasetSchema>[number];

export async function loadOpportunities(requestUrl: URL, ctx: ExecutionContext) {
  const key = new URL("/__tidepool_opportunities_v1", requestUrl.origin);
  const cache = caches.default;
  const cached = await cache.match(key.href).catch(() => undefined);
  if (cached) return datasetSchema.parse(await cached.json());

  const response = await fetch(DATA_URL, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`Tidepool feed returned HTTP ${response.status}`);
  const records = datasetSchema.parse(await response.json());

  ctx.waitUntil(cache.put(key.href, Response.json(records, {
    headers: { "Cache-Control": `public, max-age=${CACHE_SECONDS}` },
  })).catch((error) => console.warn("Unable to cache the Tidepool feed", error)));
  return records;
}

export function tidepoolUrl(record: Opportunity) {
  return `${SITE_URL}#/o/${encodeURIComponent(record.id)}`;
}

export function compact(record: Opportunity) {
  return {
    id: record.id,
    title: record.title,
    sponsor: record.sponsor,
    category: record.category,
    amount_text: record.amount_text ?? null,
    deadline: record.deadline ?? null,
    deadline_text: record.deadline_text ?? null,
    audience: record.audience,
    eligibility: record.eligibility ?? null,
    citizenship_restricted: record.citizenship_restricted ?? null,
    status: record.status ?? null,
    source_url: record.source_url,
    tidepool_url: tidepoolUrl(record),
    last_verified: record.last_verified,
  };
}

const pacificDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Los_Angeles",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function today() {
  return pacificDate.format(new Date());
}

export function addDays(date: string, days: number) {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

export function matchesAudience(record: Opportunity, audience?: string) {
  return audience === undefined || record.audience.includes(audience) ||
    (audience !== "all-students" && record.audience.includes("all-students"));
}

function normalized(value: string) {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

export function queryTerms(query: string) {
  return [...new Set(normalized(query).match(/[\p{L}\p{N}]+/gu) ?? [])];
}

export function relevance(record: Opportunity, terms: string[]) {
  if (!terms.length) return 0;
  const title = normalized(record.title);
  const searchable = normalized([
    record.id, record.sponsor, record.category, record.eligibility,
    record.description, ...(record.tags ?? []),
  ].join(" "));
  let score = 0;
  for (const term of terms) {
    if (title.includes(term)) score += 3;
    else if (searchable.includes(term)) score += 1;
    else return -1;
  }
  return score;
}

function byTitle(a: Opportunity, b: Opportunity) {
  return a.title.localeCompare(b.title, "en") || a.id.localeCompare(b.id, "en");
}

export function byDeadline(a: Opportunity, b: Opportunity) {
  return (a.deadline ?? "9999-12-31").localeCompare(b.deadline ?? "9999-12-31") || byTitle(a, b);
}

export function byAmount(a: Opportunity, b: Opportunity) {
  const aAmount = a.amount_max ?? a.amount_min ?? -1;
  const bAmount = b.amount_max ?? b.amount_min ?? -1;
  return bAmount - aAmount || byTitle(a, b);
}
