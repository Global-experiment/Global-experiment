import type { AppConfig } from "../common/config/env.js";
import { addDays } from "./periods.js";
import { MATOMO_TIMEOUT_MS } from "./statistics.config.js";
import type { DateRange } from "./statistics.contracts.js";

export type MatomoConfig = NonNullable<AppConfig["statistics"]["matomo"]>;

/** A row of a Matomo table report for one day: its label, its ISO code when it has one (countries), its numbers. */
export interface MatomoRow {
  label: string;
  code: string | null;
  metrics: Record<string, number>;
}

/** One day of every report the public Statistics read (plan c, "additive reports"). */
export interface MatomoDay {
  summary: Record<string, number>;
  actions: Record<string, number>;
  frequency: Record<string, number>;
  pages: MatomoRow[];
  entryPages: MatomoRow[];
  countries: MatomoRow[];
  languages: MatomoRow[];
  devices: MatomoRow[];
  channels: MatomoRow[];
}

type MetricsKey = "summary" | "actions" | "frequency";
type RowsKey = Exclude<keyof MatomoDay, MetricsKey>;

/** The reports of the one bulk request, in its order. */
export const MATOMO_DAILY_REPORTS = [
  { key: "summary", method: "VisitsSummary.get" },
  { key: "actions", method: "Actions.get" },
  { key: "pages", method: "Actions.getPageUrls" },
  { key: "entryPages", method: "Actions.getEntryPageUrls" },
  { key: "countries", method: "UserCountry.getCountry" },
  { key: "languages", method: "UserLanguage.getLanguageCode" },
  { key: "devices", method: "DevicesDetection.getType" },
  { key: "channels", method: "Referrers.getReferrerType" },
  { key: "frequency", method: "VisitFrequency.get" },
] as const satisfies readonly { key: keyof MatomoDay; method: string }[];

const METRICS_KEYS: readonly string[] = ["summary", "actions", "frequency"] satisfies MetricsKey[];

export const emptyDay = (): MatomoDay => ({
  summary: {},
  actions: {},
  frequency: {},
  pages: [],
  entryPages: [],
  countries: [],
  languages: [],
  devices: [],
  channels: [],
});

export type MatomoFailure = "unreachable" | "timeout" | "http_error" | "bad_token" | "matomo_error" | "bad_answer";

/** Why Matomo gave nothing. Its message never holds the token. */
export class MatomoError extends Error {
  constructor(
    readonly failure: MatomoFailure,
    message: string,
  ) {
    super(redactToken(message));
    this.name = "MatomoError";
  }
}

/** A Matomo token is 32 hexadecimal characters: none may reach a message or a log. */
export const redactToken = (text: string) => text.replace(/[0-9a-f]{32}/gi, "[redacted]");

/** Matomo's daily reports, behind a token so tests use a fake (plan c). */
export interface MatomoReports {
  /** Every report for every day of `range` (both ends included); a day without data is empty. Throws MatomoError. */
  fetchDays(range: DateRange): Promise<Map<string, MatomoDay>>;
}

export const MATOMO_REPORTS = Symbol("MATOMO_REPORTS");

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function numbers(source: Record<string, unknown>): Record<string, number> {
  const metrics: Record<string, number> = {};
  for (const [name, value] of Object.entries(source)) {
    if (typeof value === "number" && Number.isFinite(value)) metrics[name] = value;
    else if (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value)) metrics[name] = Number(value);
  }
  return metrics;
}

/** A metric report's day: an object, or with `flat=1` a one-row array (Matomo 6.0.0); `[]` is a day without data. */
function metrics(value: unknown): Record<string, number> {
  const source: unknown = Array.isArray(value) ? value[0] : value;
  return isRecord(source) ? numbers(source) : {};
}

function rows(value: unknown): MatomoRow[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((row) => ({
    label: String(row.label ?? ""),
    code: typeof row.code === "string" ? row.code : null,
    metrics: numbers(row),
  }));
}

/** "Matomo refused": a bad or expired token, or one without view access. */
const TOKEN_REFUSED = /token|authenticat|requires '?view'? access|you can't access/i;

/**
 * The HTTP client: one `API.getBulkRequest` per call, posted with the token in the form body only (never in the
 * address, as "Only allow secure requests" requires), with a time limit. Plain `fetch`, no package.
 */
export class HttpMatomoReports implements MatomoReports {
  constructor(
    private readonly config: MatomoConfig,
    private readonly timeoutMs = MATOMO_TIMEOUT_MS,
  ) {}

  async fetchDays(range: DateRange): Promise<Map<string, MatomoDay>> {
    const body = new URLSearchParams({ module: "API", method: "API.getBulkRequest", format: "json", token_auth: this.config.tokenAuth });
    MATOMO_DAILY_REPORTS.forEach(({ method }, index) => {
      const query = new URLSearchParams({
        method,
        idSite: String(this.config.siteId),
        period: "day",
        date: `${range.from},${range.to}`,
        flat: "1",
        filter_limit: "-1",
      });
      body.set(`urls[${index}]`, query.toString());
    });

    let answer: unknown;
    try {
      const response = await fetch(`${this.config.url}/index.php`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
        body: body.toString(),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) throw new MatomoError("http_error", `Matomo answered HTTP ${response.status}`);
      answer = await response.json();
    } catch (error) {
      if (error instanceof MatomoError) throw error;
      if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
        throw new MatomoError("timeout", `Matomo didn't answer within ${this.timeoutMs} ms`);
      }
      if (error instanceof SyntaxError) throw new MatomoError("bad_answer", "Matomo's answer isn't JSON");
      throw new MatomoError("unreachable", `Matomo could not be reached (${error instanceof Error ? error.name : "unknown error"})`);
    }
    return this.parse(answer, range);
  }

  private parse(answer: unknown, range: DateRange): Map<string, MatomoDay> {
    const refusal = (value: unknown) => {
      if (!isRecord(value) || value.result !== "error") return;
      const message = typeof value.message === "string" ? value.message : "no message";
      throw new MatomoError(TOKEN_REFUSED.test(message) ? "bad_token" : "matomo_error", `Matomo refused the request: ${message}`);
    };
    refusal(answer);
    if (!Array.isArray(answer) || answer.length !== MATOMO_DAILY_REPORTS.length) {
      throw new MatomoError("bad_answer", "Matomo's answer doesn't hold one result per report");
    }

    const days = new Map<string, MatomoDay>();
    for (let day = range.from; day <= range.to; day = addDays(day, 1)) days.set(day, emptyDay());
    MATOMO_DAILY_REPORTS.forEach(({ key }, index) => {
      const report: unknown = answer[index];
      refusal(report);
      if (!isRecord(report)) throw new MatomoError("bad_answer", `Matomo's ${key} report isn't one entry per day`);
      for (const [date, value] of Object.entries(report)) {
        const day = days.get(date);
        if (!day) continue;
        if (METRICS_KEYS.includes(key)) day[key as MetricsKey] = metrics(value);
        else day[key as RowsKey] = rows(value);
      }
    });
    return days;
  }
}
