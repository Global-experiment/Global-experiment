import { afterEach, describe, expect, it, vi } from "vitest";
import { HttpMatomoReports, MATOMO_DAILY_REPORTS, MatomoError, type MatomoConfig } from "./matomo-reports.js";

const TOKEN = "0123456789abcdef0123456789abcdef"; // made up
const CONFIG: MatomoConfig = { url: "https://stats.example.org", siteId: 1, tokenAuth: TOKEN };
const RANGE = { from: "2026-12-08", to: "2026-12-09" };

/** Matomo's bulk answer: one entry per report, each keyed by day. */
function bulkAnswer(perReport: (method: string) => Record<string, unknown>): unknown[] {
  return MATOMO_DAILY_REPORTS.map(({ method }) => perReport(method));
}

function matomoAnswers(answer: unknown, status = 200) {
  const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
    async () => new Response(JSON.stringify(answer), { status, headers: { "content-type": "application/json" } }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const failure = async (promise: Promise<unknown>) => {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(MatomoError);
  return error as MatomoError;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("HttpMatomoReports", () => {
  it("posts one bulk request of the nine daily reports, with the token in the form body only", async () => {
    const fetchMock = matomoAnswers(bulkAnswer(() => ({ "2026-12-08": [], "2026-12-09": [] })));
    await new HttpMatomoReports(CONFIG).fetchDays(RANGE);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://stats.example.org/index.php");
    expect(url).not.toContain(TOKEN);
    expect(init.method).toBe("POST");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const body = new URLSearchParams(String(init.body));
    expect(Object.fromEntries([...body].filter(([key]) => !key.startsWith("urls[")))).toEqual({
      module: "API",
      method: "API.getBulkRequest",
      format: "json",
      token_auth: TOKEN,
    });
    const subRequests = MATOMO_DAILY_REPORTS.map((_, index) => Object.fromEntries(new URLSearchParams(body.get(`urls[${index}]`) ?? "")));
    expect(subRequests.map((request) => request.method)).toEqual([
      "VisitsSummary.get",
      "Actions.get",
      "Actions.getPageUrls",
      "Actions.getEntryPageUrls",
      "UserCountry.getCountry",
      "UserLanguage.getLanguageCode",
      "DevicesDetection.getType",
      "Referrers.getReferrerType",
      "VisitFrequency.get",
    ]);
    for (const request of subRequests) {
      expect(request).toMatchObject({ idSite: "1", period: "day", date: "2026-12-08,2026-12-09", flat: "1", filter_limit: "-1" });
      expect(request).not.toHaveProperty("token_auth");
    }
  });

  it("reads every day's numbers and rows, with an empty day where Matomo has nothing", async () => {
    matomoAnswers(
      bulkAnswer((method) => {
        if (method === "VisitsSummary.get") return { "2026-12-08": { nb_visits: 12, nb_actions: "30", bounce_rate: "40%" }, "2026-12-09": [] };
        if (method === "UserCountry.getCountry") return { "2026-12-08": [{ label: "Switzerland", code: "ch", nb_visits: 7 }], "2026-12-09": [] };
        // Days outside the range are ignored.
        return { "2026-12-07": [{ label: "old", nb_visits: 1 }], "2026-12-08": [], "2026-12-09": [] };
      }),
    );
    const days = await new HttpMatomoReports(CONFIG).fetchDays(RANGE);

    expect([...days.keys()]).toEqual(["2026-12-08", "2026-12-09"]);
    expect(days.get("2026-12-08")).toMatchObject({
      summary: { nb_visits: 12, nb_actions: 30 },
      countries: [{ label: "Switzerland", code: "ch", metrics: { nb_visits: 7 } }],
      pages: [],
    });
    expect(days.get("2026-12-09")).toMatchObject({ summary: {}, countries: [], devices: [] });
  });

  it("reads the daily totals in Matomo 6.0.0's list shape (flat=1: one row per day, [] when empty)", async () => {
    // Matomo 6.0.0's real answer for a day range with flat=1 (production, 2026-12-18).
    matomoAnswers(
      bulkAnswer((method) => {
        if (method === "VisitsSummary.get") {
          return {
            "2026-12-08": [{ nb_uniq_visitors: 1, nb_users: 0, nb_visits: 2, nb_actions: 4, bounce_rate: "0%", nb_actions_per_visit: 2 }],
            "2026-12-09": [],
          };
        }
        if (method === "Actions.get") return { "2026-12-08": [{ nb_pageviews: 4, nb_uniq_pageviews: 2, hits: 4 }], "2026-12-09": [] };
        if (method === "VisitFrequency.get") return { "2026-12-08": [{ nb_visits_new: 1, nb_visits_returning: 1 }], "2026-12-09": [] };
        if (method === "UserCountry.getCountry") return { "2026-12-08": [{ label: "France", code: "fr", nb_visits: 2 }], "2026-12-09": [] };
        return { "2026-12-08": [], "2026-12-09": [] };
      }),
    );
    const days = await new HttpMatomoReports(CONFIG).fetchDays(RANGE);

    expect(days.get("2026-12-08")).toMatchObject({
      summary: { nb_visits: 2, nb_actions: 4, nb_actions_per_visit: 2 },
      actions: { nb_pageviews: 4 },
      frequency: { nb_visits_new: 1, nb_visits_returning: 1 },
      countries: [{ label: "France", code: "fr", metrics: { nb_visits: 2 } }],
    });
    expect(days.get("2026-12-09")).toMatchObject({ summary: {}, actions: {}, frequency: {}, countries: [] });
  });

  it("tells a refused token apart, and never repeats the token in its message", async () => {
    matomoAnswers({ result: "error", message: `Unable to authenticate with the provided token ${TOKEN}. It is either invalid or expired.` });
    const error = await failure(new HttpMatomoReports(CONFIG).fetchDays(RANGE));
    expect(error.failure).toBe("bad_token");
    expect(error.message).not.toContain(TOKEN);
    expect(error.message).toContain("[redacted]");
  });

  it("reports Matomo's other refusals, HTTP errors and malformed answers", async () => {
    matomoAnswers(bulkAnswer((method) => (method === "Actions.get" ? { result: "error", message: "Archiving failed" } : {})));
    expect((await failure(new HttpMatomoReports(CONFIG).fetchDays(RANGE))).failure).toBe("matomo_error");

    matomoAnswers({ oops: true }, 502);
    expect((await failure(new HttpMatomoReports(CONFIG).fetchDays(RANGE))).failure).toBe("http_error");

    matomoAnswers([{}, {}]);
    expect((await failure(new HttpMatomoReports(CONFIG).fetchDays(RANGE))).failure).toBe("bad_answer");
  });

  it("gives up after its time limit", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
          }),
      ),
    );
    const error = await failure(new HttpMatomoReports(CONFIG, 20).fetchDays(RANGE));
    expect(error.failure).toBe("timeout");
  });

  it("reports an unreachable Matomo without the request's details", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError(`fetch failed for token_auth=${TOKEN}`);
      }),
    );
    const error = await failure(new HttpMatomoReports(CONFIG).fetchDays(RANGE));
    expect(error.failure).toBe("unreachable");
    expect(error.message).not.toContain(TOKEN);
  });
});
