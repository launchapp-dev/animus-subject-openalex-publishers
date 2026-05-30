import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-openalex-publishers";
const VERSION = "0.1.0";
const SUBJECT_KIND = "openalex.publisher";
const DEFAULT_API_URL = "https://api.openalex.org";
const DEFAULT_SEARCH = "Springer Nature";

interface Config {
  apiUrl: string;
  search: string;
  filter?: string;
  sort?: string;
  mailto?: string;
  localQuery?: string;
  limit: number;
}

interface OpenAlexPublisherSummary {
  id?: string;
  display_name?: string;
}

interface OpenAlexPublisher {
  id?: string;
  display_name?: string;
  alternate_titles?: string[];
  country_codes?: string[];
  hierarchy_level?: number | null;
  parent_publisher?: OpenAlexPublisherSummary | null;
  works_count?: number;
  cited_by_count?: number;
  summary_stats?: { h_index?: number; i10_index?: number; "2yr_mean_citedness"?: number };
  ids?: Record<string, string | number | null | undefined>;
  counts_by_year?: Array<{ year?: number; works_count?: number; cited_by_count?: number }>;
  sources_api_url?: string;
  created_date?: string;
  updated_date?: string;
}

interface OpenAlexListResponse {
  meta?: { count?: number; per_page?: number; page?: number; next_cursor?: string };
  results?: OpenAlexPublisher[];
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function readConfig(): Config {
  return {
    apiUrl: normalizeBaseUrl(optionalEnv("OPENALEX_API_URL"), DEFAULT_API_URL),
    search: optionalEnv("OPENALEX_PUBLISHER_SEARCH") ?? optionalEnv("OPENALEX_SEARCH") ?? DEFAULT_SEARCH,
    filter: optionalEnv("OPENALEX_PUBLISHER_FILTER") ?? optionalEnv("OPENALEX_FILTER"),
    sort: optionalEnv("OPENALEX_PUBLISHER_SORT") ?? optionalEnv("OPENALEX_SORT"),
    mailto: optionalEnv("OPENALEX_MAILTO"),
    localQuery: optionalEnv("OPENALEX_PUBLISHER_LOCAL_QUERY") ?? optionalEnv("OPENALEX_LOCAL_QUERY"),
    limit: readPositiveInt(optionalEnv("OPENALEX_PUBLISHER_LIMIT") ?? optionalEnv("OPENALEX_LIMIT"), 25, 100),
  };
}

function encodePart(value: string): string {
  return encodeURIComponent(value);
}

function decodePart(value: string): string {
  return decodeURIComponent(value);
}

function normalizeLabelValue(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "unknown";
}

function publisherId(publisher: OpenAlexPublisher): string {
  return publisher.id ?? "";
}

function shortPublisherId(id: string): string {
  return id.replace(/^https?:\/\/openalex\.org\//, "");
}

function publisherSubjectId(id: string): string {
  return `${SUBJECT_KIND}:${encodePart(id)}`;
}

function parsePublisherSubjectId(id: string): string {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const value = decodePart(raw).trim();
  if (!value) throw new Error(`expected id '${SUBJECT_KIND}:<openalex-publisher-id>', got '${id}'`);
  return value;
}

function toIso(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const millis = Date.parse(value);
  return Number.isFinite(millis) ? new Date(millis).toISOString() : undefined;
}

function titleFromPublisher(publisher: OpenAlexPublisher): string {
  return publisher.display_name || shortPublisherId(publisherId(publisher));
}

function nativeStatus(publisher: OpenAlexPublisher): string {
  if (publisher.hierarchy_level === 0) return "top-level";
  if (typeof publisher.hierarchy_level === "number") return `hierarchy-level-${publisher.hierarchy_level}`;
  return "publisher";
}

function statusFromPublisher(publisher: OpenAlexPublisher): SubjectStatus {
  return publisherId(publisher) && titleFromPublisher(publisher) ? "done" : "ready";
}

function priorityFromPublisher(publisher: OpenAlexPublisher): number {
  const cited = publisher.cited_by_count ?? 0;
  if (cited >= 10000000) return 1;
  if (cited >= 1000000) return 2;
  if ((publisher.works_count ?? 0) > 0) return 3;
  return 4;
}

function labelsFromPublisher(config: Config, publisher: OpenAlexPublisher): string[] {
  const labels = new Set<string>(["openalex", "publisher", nativeStatus(publisher)]);
  if (config.search) labels.add(`search:${normalizeLabelValue(config.search)}`);
  if (typeof publisher.hierarchy_level === "number") labels.add(`hierarchy:${publisher.hierarchy_level}`);
  if (publisher.parent_publisher?.display_name) labels.add(`parent:${normalizeLabelValue(publisher.parent_publisher.display_name)}`);
  for (const country of publisher.country_codes?.slice(0, 4) ?? []) labels.add(`country:${normalizeLabelValue(country)}`);
  if (publisher.ids?.ror) labels.add("ror");
  if (publisher.ids?.wikidata) labels.add("wikidata");
  return [...labels];
}

function descriptionFromPublisher(publisher: OpenAlexPublisher): string {
  const countries = publisher.country_codes?.join(", ");
  const stats = [`works:${publisher.works_count ?? 0}`, `citations:${publisher.cited_by_count ?? 0}`];
  const hIndex = publisher.summary_stats?.h_index === undefined ? undefined : `h-index:${publisher.summary_stats.h_index}`;
  return [publisher.parent_publisher?.display_name, countries, ...stats, hIndex].filter(Boolean).join(" | ");
}

function subjectFromPublisher(config: Config, publisher: OpenAlexPublisher, fetchedAt = new Date().toISOString()): Subject {
  const id = publisherId(publisher);
  return {
    id: publisherSubjectId(id),
    kind: SUBJECT_KIND,
    title: titleFromPublisher(publisher),
    description: descriptionFromPublisher(publisher),
    status: statusFromPublisher(publisher),
    created_at: toIso(publisher.created_date) ?? fetchedAt,
    updated_at: toIso(publisher.updated_date) ?? fetchedAt,
    labels: labelsFromPublisher(config, publisher),
    assignee: publisher.parent_publisher?.display_name || publisher.country_codes?.[0],
    url: id || undefined,
    native_status: nativeStatus(publisher),
    priority: priorityFromPublisher(publisher),
    custom: {
      openalex_id: id,
      short_id: shortPublisherId(id),
      alternate_titles: publisher.alternate_titles,
      country_codes: publisher.country_codes,
      hierarchy_level: publisher.hierarchy_level,
      parent_publisher: publisher.parent_publisher,
      works_count: publisher.works_count,
      cited_by_count: publisher.cited_by_count,
      summary_stats: publisher.summary_stats,
      ids: publisher.ids,
      counts_by_year: publisher.counts_by_year,
      sources_api_url: publisher.sources_api_url,
      raw: publisher,
    },
  };
}

function matchesConfiguredFilters(config: Config, publisher: OpenAlexPublisher): boolean {
  if (!config.localQuery) return true;
  const needle = config.localQuery.toLowerCase();
  const haystack = [
    publisher.id,
    publisher.display_name,
    publisher.alternate_titles?.join(" "),
    publisher.country_codes?.join(" "),
    publisher.parent_publisher?.id,
    publisher.parent_publisher?.display_name,
    Object.values(publisher.ids ?? {}).join(" "),
    publisher.sources_api_url,
  ].join(" ").toLowerCase();
  return haystack.includes(needle);
}

function matchesFilters(config: Config, publisher: OpenAlexPublisher, params: SubjectListParams): boolean {
  if (!publisherId(publisher) || !matchesConfiguredFilters(config, publisher)) return false;
  const subject = subjectFromPublisher(config, publisher);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((label) => labels.has(label))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((label) => labels.has(label))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

function listLimit(params: SubjectListParams, fallback: number): number {
  const value = params.limit;
  if (value === undefined || !Number.isFinite(value) || value < 1) return fallback;
  return Math.min(Math.trunc(value), fallback);
}

class OpenAlexPublishersClient {
  constructor(private readonly config: Config) {}

  async requestJson<T>(path: string, query: Record<string, string | number | undefined> = {}): Promise<T> {
    const url = new URL(`${this.config.apiUrl}${path}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    if (this.config.mailto) url.searchParams.set("mailto", this.config.mailto);
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME}; mailto:opensource@launchapp.dev)`,
      },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`OpenAlex API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    return JSON.parse(text) as T;
  }

  async list(limit = this.config.limit): Promise<OpenAlexPublisher[]> {
    const payload = await this.requestJson<OpenAlexListResponse>("/publishers", {
      search: this.config.search,
      filter: this.config.filter,
      sort: this.config.sort,
      per_page: limit,
    });
    return payload.results ?? [];
  }

  async get(id: string): Promise<OpenAlexPublisher> {
    return this.requestJson<OpenAlexPublisher>(`/publishers/${encodePart(shortPublisherId(id))}`);
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: OpenAlexPublishersClient; config: Config } | null = null;
  const runtime = (): { client: OpenAlexPublishersClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new OpenAlexPublishersClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const records = await client.list(listLimit(params, config.limit));
      return {
        subjects: records.filter((record) => matchesFilters(config, record, params)).map((record) => subjectFromPublisher(config, record)),
        next_cursor: null,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client, config } = runtime();
      return subjectFromPublisher(config, await client.get(parsePublisherSubjectId(params.id)));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["publisher", "top-level", "hierarchy-level-1", "hierarchy-level-2", "hierarchy-level-3"],
        status_dispatch_hints: [{ native_status: "top-level", status: "done" }],
        custom_fields: ["openalex_id", "short_id", "alternate_titles", "country_codes", "hierarchy_level", "parent_publisher", "works_count", "cited_by_count", "summary_stats", "ids", "counts_by_year", "sources_api_url", "raw"],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.list(1);
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  OpenAlexPublishersClient,
  descriptionFromPublisher,
  labelsFromPublisher,
  listLimit,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  parsePublisherSubjectId,
  priorityFromPublisher,
  publisherId,
  publisherSubjectId,
  shortPublisherId,
  statusFromPublisher,
  subjectFromPublisher,
  titleFromPublisher,
  toIso,
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "OpenAlex publishers subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "OPENALEX_PUBLISHER_SEARCH", description: `Optional OpenAlex publisher search query. Defaults to ${DEFAULT_SEARCH}.`, required: false },
    { name: "OPENALEX_API_URL", description: `Optional OpenAlex API base URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "OPENALEX_PUBLISHER_FILTER", description: "Optional OpenAlex publishers filter expression.", required: false },
    { name: "OPENALEX_PUBLISHER_SORT", description: "Optional OpenAlex publishers sort expression.", required: false },
    { name: "OPENALEX_PUBLISHER_LOCAL_QUERY", description: "Optional local text query applied to publishers after fetch.", required: false },
    { name: "OPENALEX_PUBLISHER_LIMIT", description: "Optional maximum publisher count from 1 to 100. Defaults to 25.", required: false },
    { name: "OPENALEX_MAILTO", description: "Optional contact email sent to OpenAlex polite pool.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
