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

/* Words that say nothing about which listing is wanted: every Tidepool record is funding
   for students, and level words belong in the audience filter. Dropping them lets plain
   requests like "travel funding for master's students in international affairs" match. */
const STOPWORDS = new Set((
  "a an and any are as at be by can do for from have i in into is it me my of on or our " +
  "the their there this to what which with who want looking find show list need help " +
  "ucsd uc san diego student students funding fund funds money opportunity opportunities " +
  "master masters ms ma phd doctoral doctorate grad graduate undergrad undergraduate " +
  "program programs available apply s"
).split(" "));

/* Related words students use for the same idea, so a query term also matches its kin. */
const RELATED: Record<string, string[]> = {
  international: ["global", "foreign", "abroad", "overseas", "gps", "policy", "diplomacy", "world"],
  affairs: ["policy", "relations", "global", "gps", "diplomacy"],
  policy: ["public", "gps", "governance", "affairs"],
  travel: ["conference", "trip", "fieldwork", "abroad"],
  conference: ["travel", "presentation", "symposium"],
  research: ["fieldwork", "dissertation", "thesis", "lab"],
  abroad: ["international", "overseas", "exchange", "uceap", "global"],
  dissertation: ["thesis", "research", "fellowship"],
  stipend: ["stipended", "paid", "compensation"],
  job: ["stipended", "role", "position", "paid"],
  scholarship: ["award", "aid"],
  grant: ["award", "funding"],
  fellowship: ["fellow", "fellows"],
};

function stem(term: string) {
  return term.length > 4 ? term.replace(/(ies)$/, "y").replace(/(?<!s)s$/, "") : term;
}

export function queryTerms(query: string) {
  const words = normalized(query).replace(/['’]s\b/g, "").match(/[\p{L}\p{N}]+/gu) ?? [];
  return [...new Set(words.filter((w) => !STOPWORDS.has(w)).map(stem))];
}

/* Score each meaningful term: title hits count most, then other fields, then related words.
   A record must match at least one term; records matching every term rank highest. */
export function relevance(record: Opportunity, terms: string[]) {
  if (!terms.length) return 0;
  const title = normalized(record.title);
  const searchable = normalized([
    record.id, record.sponsor, record.category, record.sponsor_type ?? "", record.eligibility,
    record.description, record.amount_text ?? "", ...(record.tags ?? []),
  ].join(" "));
  let score = 0, hits = 0;
  for (const term of terms) {
    if (title.includes(term)) { score += 4; hits++; }
    else if (searchable.includes(term)) { score += 2; hits++; }
    else if ((RELATED[term] ?? []).some((kin) => title.includes(kin) || searchable.includes(kin))) { score += 1; hits++; }
  }
  if (!hits) return -1;
  return score + (hits === terms.length ? 3 : 0);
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
