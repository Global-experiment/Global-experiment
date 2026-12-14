import type { ShippedDetail } from "./shipped";

/**
 * The Statistics page's text (Statistics.pdf, the pages used on 18 December 2026). Section descriptions name only
 * what is shown; the feedback and issue explanations say that a submission the team removes (archives) no longer
 * counts (decision of 2026-12-14).
 */
export const STATISTICS_COPY = {
  pageTitle: "Statistics",
  description: "Visits, page views and participation in the Global Experiment, with privacy protections.",
  menuLabel: "Page actions",
  about: {
    title: "About statistics",
    body: "Statistics provide an overview of activity on the platform. Only data collected with consent is displayed, and privacy measures prevent individuals from being identified through the information shown.",
    geolocation: "IP Geolocation by DB-IP",
    geolocationHref: "https://db-ip.com",
  },
  share: "Share page",
  period: {
    field: (current: string) => `Period: ${current}`,
    sheetTitle: "Filter date",
    reset: "Reset",
    apply: "Apply filter",
  },
  noData: "No data",
  notEnough: "Not enough data to display",
  notEnoughExplanation:
    "When a group is too small, combining its statistics with other information could make individuals identifiable. Selecting a broader period may provide enough data to display a result.",
  unavailable: "Statistics are not available right now. Please try again later.",
  top: "Top",
  sections: {
    traffic: { title: "Website traffic", description: "Visits and page views during the selected period." },
    context: { title: "Visitor context", description: "Where visits come from." },
    participation: { title: "Participation", description: "Issues and feedback submitted." },
  },
  tiles: {
    visits: "Visits",
    "page-views": "Page views",
    "pages-per-visit": "Pages per visit",
    issues: "Issues submitted",
    feedbacks: "Feedback submitted",
    topCountry: "Top country",
  } satisfies Record<ShippedDetail | "topCountry", string>,
  details: {
    visits: {
      title: "Visits",
      body: "Counts visits recorded on the public website. A person can open several pages in one visit and visit again later.",
    },
    "page-views": {
      title: "Page views",
      body: "Counts each time a public page was viewed. Opening the same page twice in one visit adds two page views.",
    },
    "pages-per-visit": {
      title: "Average pages per visit",
      body: "Shows how many public pages were viewed per recorded visit, on average. For example, 300 page views across 100 visits gives an average of 3, including repeat views of the same page.",
    },
    feedbacks: {
      title: "Feedbacks submitted",
      body: "Counts submissions that visitors originally sent as feedback. A submission still counts here if reviewers later classify it as an issue. A submission the team removes no longer counts.",
    },
    issues: {
      title: "Issues submitted",
      body: "Counts submissions that visitors originally reported as issues. Two reports about the same problem count twice. A report still counts if reviewers later classify it as feedback; one the team removes no longer counts.",
    },
  } satisfies Record<ShippedDetail, { title: string; body: string }>,
  countries: {
    name: "Visits by country",
    body: "Groups visits by the estimated country or area of the internet connection, using a masked network address. Someone travelling abroad may appear under the country they are visiting. Unknown means the location could not be determined.",
    other: "Other",
    unknown: "Unknown",
    empty: "No visits in this period.",
  },
  actions: { feedback: "Send feedback", issue: "Report issue", documentation: "Documentation" },
} as const;
