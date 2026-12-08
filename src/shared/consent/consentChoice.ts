/**
 * The visitor's answer to the "Data collection" banner (Candide's spec, 2026-12-08), kept first-party in
 * localStorage only: no cookie is set before Accept. It holds the choice, when it was made and the banner's version;
 * the banner asks again 6 months after the choice, or when the version changes (new wording, new purposes).
 */
export type ConsentChoice = "accepted" | "declined";

export const CONSENT_STORAGE_KEY = "ge-data-collection-consent";
/** Raise when what the visitor agrees to changes: every earlier answer is then asked again. */
export const CONSENT_VERSION = 1;
export const CONSENT_MAX_AGE_MONTHS = 6;

interface StoredConsent {
  choice: ConsentChoice;
  /** ISO 8601, UTC. */
  decidedAt: string;
  version: number;
}

/** The moment an answer given at `decidedAt` stops counting: the same day and time, 6 calendar months later. */
export function consentExpiry(decidedAt: Date): Date {
  const expiry = new Date(decidedAt.getTime());
  expiry.setUTCMonth(expiry.getUTCMonth() + CONSENT_MAX_AGE_MONTHS);
  return expiry;
}

/** The stored answer if it still counts; null when there is none, it can't be read, it's for an older banner, or it's 6 months old. */
export function parseConsent(raw: string | null, now: Date): ConsentChoice | null {
  if (!raw) return null;
  let stored: Partial<StoredConsent>;
  try {
    stored = JSON.parse(raw) as Partial<StoredConsent>;
  } catch {
    return null;
  }
  if (stored.choice !== "accepted" && stored.choice !== "declined") return null;
  if (stored.version !== CONSENT_VERSION || typeof stored.decidedAt !== "string") return null;
  const decidedAt = new Date(stored.decidedAt);
  if (Number.isNaN(decidedAt.getTime()) || decidedAt.getTime() > now.getTime()) return null;
  return now.getTime() < consentExpiry(decidedAt).getTime() ? stored.choice : null;
}

export function serializeConsent(choice: ConsentChoice, now: Date): string {
  const stored: StoredConsent = { choice, decidedAt: now.toISOString(), version: CONSENT_VERSION };
  return JSON.stringify(stored);
}

/** localStorage can throw (blocked storage, private modes): then there is no answer, and the banner asks again. */
export function readConsent(now = new Date()): ConsentChoice | null {
  try {
    return parseConsent(window.localStorage.getItem(CONSENT_STORAGE_KEY), now);
  } catch {
    return null;
  }
}

export function writeConsent(choice: ConsentChoice, now = new Date()): void {
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, serializeConsent(choice, now));
  } catch {
    // Not stored: the choice still applies to this visit, and the banner asks again on the next one.
  }
}
