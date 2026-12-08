import type { BrowserContext } from "@playwright/test";

/**
 * A visitor who has already answered the data-collection banner (Decline): for specs about other things, so the
 * banner doesn't take the sticky bar's place or cover the bottom of the page. consent-banner.spec.ts tests the
 * banner itself, from a visitor who hasn't answered. Dated now: an answer counts for 6 months.
 */
const KEY = "ge-data-collection-consent";
const answer = () => JSON.stringify({ choice: "declined", decidedAt: new Date().toISOString(), version: 1 });

export const CONSENT_ANSWERED = {
  cookies: [],
  origins: [{ origin: `http://localhost:${Number(process.env.E2E_PORT ?? 3000)}`, localStorage: [{ name: KEY, value: answer() }] }],
};

/** The same for a context a spec creates itself (kept if the page has stored its own answer). */
export async function answerConsent(context: BrowserContext): Promise<void> {
  await context.addInitScript(
    ([key, value]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    },
    [KEY, answer()] as const,
  );
}
