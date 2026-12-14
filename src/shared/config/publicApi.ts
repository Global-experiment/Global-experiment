import { adminApiOrigin } from "./adminApi";
import type { DonationCurrency } from "@/shared/donate/money";
import type { DonationFrequency } from "@/shared/donate/donateParams";
import type { ContentBlock } from "@/shared/content/types";
import type { StatisticDetail, StatisticList, StatisticsOverview } from "@/shared/statistics/types";

/**
 * The native API's public routes, as the Next.js server reads them (server
 * components only — never imported by client code). The browser reaches the
 * same routes same-origin through the rewrites in next.config.ts.
 *
 * Caching (docs/architecture/overview.md §3.7): Treasury figures are cached
 * under the `treasury` tag and revalidated on demand — the API calls
 * /api/revalidate after every ledger write — with a 5-minute time-based
 * fallback. The donation configuration (flags from settings) and Checkout
 * session checks are never cached. Home and Documentation (native since
 * Delivery 6, ADR 020) are cached the same way under the `home` and
 * `documentation` tags, revalidated on every publication. Feedback and issue
 * submissions (`feedback`) are sent by the browser and never cached.
 */
export const PUBLIC_API_PREFIXES = ["donations", "stripe", "treasury", "cms", "feedback"] as const;

/** Tags the API may revalidate (apps/api/src/revalidation/revalidation.service.ts). */
export const PUBLIC_CACHE_TAGS = { treasury: "treasury", home: "home", documentation: "documentation" } as const;
export const TREASURY_REVALIDATE_SECONDS = 300;
export const CMS_REVALIDATE_SECONDS = 300;

/** Same API process as the admin routes (single API instance in v0.1). */
export const publicApiOrigin = adminApiOrigin;

export interface DonationConfig {
  available: boolean;
  /** False until donations open (donations.enabled); true earlier only with a valid preview token. */
  enabled: boolean;
  currencies: DonationCurrency[];
  defaultCurrency: DonationCurrency;
  presets: number[];
  minimum: number;
  maximum: number;
  monthly: boolean;
  /**
   * How a one-off card donation is paid (donations.checkout, decided
   * 2026-10-19): "embedded" = Stripe's card fields on the donate page, no
   * email; "hosted" = Stripe Checkout. Absent from an older API: hosted.
   */
  checkout?: "embedded" | "hosted";
  /** Stripe's publishable key (public by design), set with checkout = "embedded". */
  publishableKey?: string | null;
  methods: { key: DonationMethodKey; currencies: DonationCurrency[]; frequencies: DonationFrequency[] }[];
  customerPortalUrl: string | null;
}

export type DonationMethodKey = "card" | "apple_pay" | "google_pay" | "paypal" | "sepa_debit";

export interface DonationSummary {
  currency: DonationCurrency;
  totalDonated: number;
  donationCount: number;
  medianDonation: number | null;
  monthlyDonors: number;
  lastEntryAt: string | null;
}

export interface CheckoutStatus {
  status: string | null;
  paymentStatus: string;
  frequency: DonationFrequency;
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number | null };

async function getJson<T>(path: string, init: RequestInit & { next?: { revalidate?: number; tags?: string[] } }): Promise<ApiResult<T>> {
  const origin = publicApiOrigin();
  if (!origin) return { ok: false, status: null };
  try {
    const response = await fetch(`${origin}${path}`, { ...init, headers: { accept: "application/json", ...init.headers }, signal: AbortSignal.timeout(5000) });
    if (!response.ok) return { ok: false, status: response.status };
    return { ok: true, data: (await response.json()) as T };
  } catch {
    // API down or unreachable: callers render their "unavailable" state.
    return { ok: false, status: null };
  }
}

/** `previewToken`: the private preview link's token, checked by the API (never logged). */
export function fetchDonationConfig(previewToken?: string): Promise<ApiResult<DonationConfig>> {
  return getJson("/api/donations/config", { cache: "no-store", headers: previewToken ? { "x-donations-preview": previewToken } : undefined });
}

export function fetchDonationSummary(currency: DonationCurrency): Promise<ApiResult<DonationSummary>> {
  return getJson(`/api/treasury/summary?currency=${currency}`, {
    next: { revalidate: TREASURY_REVALIDATE_SECONDS, tags: [PUBLIC_CACHE_TAGS.treasury] },
  });
}

export function fetchCheckoutStatus(sessionId: string): Promise<ApiResult<CheckoutStatus>> {
  return getJson(`/api/donations/checkout/${encodeURIComponent(sessionId)}`, { cache: "no-store" });
}

/** An embedded card donation's status, for the thank-you page; the reference replaces the email receipt. */
export interface PaymentIntentStatus {
  status: string;
  amount: number;
  currency: string;
  reference: string;
}

export function fetchPaymentIntentStatus(id: string): Promise<ApiResult<PaymentIntentStatus>> {
  return getJson(`/api/donations/payment-intents/${encodeURIComponent(id)}`, { cache: "no-store" });
}

/** One public Treasury entry (apps/api/src/treasury/treasury-public.contracts.ts). No personal data. */
export interface PublicTreasuryEntry {
  number: number;
  type: "donation" | "expense" | "refund" | "dispute";
  currency: DonationCurrency;
  /** Signed minor units: expenses and refunds are negative. */
  amount: number;
  cadence: string;
  occurredOn: string;
  occurredAt: string | null;
  publishedAt: string;
  /** False → "Not qualified yet" (listed only while unqualified entries may be published). */
  qualified: boolean;
  description: string | null;
  expenseTypes: { key: string; label: string }[];
  /** Only while recipient names are public (treasury.public_recipient_names). */
  recipient: { kind: "person" | "organization"; name: string } | null;
  adjustsNumber: number | null;
  /** A Stripe test-mode (sandbox) donation shown in production before go-live (treasury.show_test_donations): marked Test. */
  test: boolean;
}

export interface TreasuryOverview {
  currency: DonationCurrency;
  wiseConnected: boolean;
  /** Balance and Sustainability are sample figures (before Wise): the page says so. Absent from an older API. */
  sampleFigures?: boolean;
  balance: number | null;
  sustainability: number | null;
  /**
   * Percent change from 30 days earlier, one decimal; null without a base.
   * Absent from an older API: a response cached before a deploy can reach a
   * newer page, which then shows no trends rather than failing.
   */
  trends?: { balance: number | null; sustainability: number | null; medianDonation: number | null; expenses: number | null };
  medianDonation: number | null;
  donationCount: number;
  expensesTotal: number;
  expenseCount: number;
  donationAppeal: boolean;
  /** Search, sort, filters and the currency switch (treasury.public_toolbar). Absent from an older API: off. */
  publicToolbar?: boolean;
  lastUpdatedAt: string | null;
  filters: { currencies: DonationCurrency[]; expenseTypes: { key: string; label: string }[]; firstDate: string | null; lastDate: string | null };
}

export interface TreasuryEntriesQuery {
  type?: "expense" | "donation";
  currency?: readonly string[];
  from?: string;
  to?: string;
  expenseType?: readonly string[];
  q?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
}

export interface TreasuryEntriesPage {
  items: PublicTreasuryEntry[];
  total: number;
  page: number;
  pageSize: number;
}

const treasuryCache = { next: { revalidate: TREASURY_REVALIDATE_SECONDS, tags: [PUBLIC_CACHE_TAGS.treasury] } };

/** Without a currency, the API answers in the stats currency setting (treasury.stats_currency). */
export function fetchTreasuryOverview(currency?: DonationCurrency): Promise<ApiResult<TreasuryOverview>> {
  return getJson(currency ? `/api/treasury/overview?currency=${currency}` : "/api/treasury/overview", treasuryCache);
}

export function fetchTreasuryEntries(query: TreasuryEntriesQuery): Promise<ApiResult<TreasuryEntriesPage>> {
  const params = new URLSearchParams();
  if (query.type) params.set("type", query.type);
  if (query.currency?.length) params.set("currency", query.currency.join(","));
  if (query.from) params.set("from", query.from);
  if (query.to) params.set("to", query.to);
  if (query.expenseType?.length) params.set("expenseType", query.expenseType.join(","));
  if (query.q) params.set("q", query.q);
  if (query.sort) params.set("sort", query.sort);
  if (query.page) params.set("page", String(query.page));
  if (query.pageSize) params.set("pageSize", String(query.pageSize));
  const search = params.toString();
  return getJson(`/api/treasury/entries${search ? `?${search}` : ""}`, treasuryCache);
}

export function fetchTreasuryEntry(number: number): Promise<ApiResult<PublicTreasuryEntry>> {
  return getJson(`/api/treasury/entries/${number}`, treasuryCache);
}

/** The published Home (apps/api/src/cms/cms.contracts.ts). 404 until Home has been published. */
export interface PublicHome {
  content: ContentBlock[];
  publishedAt: string;
}

/** A published Documentation article: no author names, dates only. */
export interface PublicArticle {
  slug: string;
  title: string;
  displayOrder: number;
  expertise: string[];
  /** First publication ("Published …"). */
  publishedAt: string;
  /** When the words shown were written ("last updated …"). */
  updatedAt: string;
  content: ContentBlock[];
}

/** One published version of an article (the public Document history). */
export interface PublicVersion {
  number: number;
  title: string;
  expertise: string[];
  publishedAt: string;
  content: ContentBlock[];
}

export function fetchCmsHome(): Promise<ApiResult<PublicHome>> {
  return getJson("/api/cms/home", { next: { revalidate: CMS_REVALIDATE_SECONDS, tags: [PUBLIC_CACHE_TAGS.home] } });
}

const documentationCache = { next: { revalidate: CMS_REVALIDATE_SECONDS, tags: [PUBLIC_CACHE_TAGS.documentation] } };

export function fetchCmsDocumentation(): Promise<ApiResult<{ articles: PublicArticle[] }>> {
  return getJson("/api/cms/documentation", documentationCache);
}

export function fetchCmsVersions(slug: string): Promise<ApiResult<{ versions: PublicVersion[] }>> {
  return getJson(`/api/cms/documentation/${encodeURIComponent(slug)}/versions`, documentationCache);
}

/** A renamed article's current slug (404 when the slug never belonged to a published article). */
export function fetchCurrentSlug(slug: string): Promise<ApiResult<{ slug: string }>> {
  return getJson(`/api/cms/documentation/${encodeURIComponent(slug)}/current-slug`, documentationCache);
}

/**
 * The public Statistics (ADR 026): read by the server only, cached for 5 minutes (the API itself refreshes Matomo's
 * figures every 15 minutes). Each period is its own cache entry.
 */
export const STATISTICS_REVALIDATE_SECONDS = 300;
const statisticsCache = { next: { revalidate: STATISTICS_REVALIDATE_SECONDS } };

export function fetchStatisticsOverview(period: string): Promise<ApiResult<StatisticsOverview>> {
  return getJson(`/api/statistics?period=${encodeURIComponent(period)}`, statisticsCache);
}

export function fetchStatisticDetail(stat: string, period: string): Promise<ApiResult<StatisticDetail>> {
  return getJson(`/api/statistics/${encodeURIComponent(stat)}/detail?period=${encodeURIComponent(period)}`, statisticsCache);
}

export function fetchStatisticList(list: string, period: string): Promise<ApiResult<StatisticList>> {
  return getJson(`/api/statistics/${encodeURIComponent(list)}/list?period=${encodeURIComponent(period)}`, statisticsCache);
}
