"use client";

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ConsentBanner } from "./ConsentBanner";
import { readConsent, writeConsent, type ConsentChoice } from "./consentChoice";
import { allowTracking, isTrackedPath, stopTracking, trackedReferrer, trackedUrl, trackPageView } from "./matomo";

interface ConsentBannerState {
  /** The banner is on screen: the page's sticky action bar steps aside for it (Home v0.2 frames). */
  bannerOpen: boolean;
  /** "Change data collection consent": shows the banner again; focus goes to it, then back to `opener`. */
  reopen: (opener: HTMLElement | null) => void;
}

const ConsentContext = createContext<ConsentBannerState>({ bannerOpen: false, reopen: () => {} });

export function useConsentBanner(): ConsentBannerState {
  return useContext(ConsentContext);
}

// The stored choice as an external store: read on the client only, so the server and the first client render agree
// (no banner, no tracker), then the banner appears if there is no answer yet.
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}
const clientChoice = () => readConsent();
const serverChoice = () => undefined;

/**
 * The public site's data-collection consent (Candide's spec, 2026-12-08; Home.pdf, "Home v0.2 - Consent banner" and
 * "Banner closed"): the banner on every public page until the visitor answers, Matomo only after Accept, one page
 * view per page (first load and client-side navigation). Admin pages are outside this provider and never tracked.
 */
export function ConsentProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const choice = useSyncExternalStore<ConsentChoice | null | undefined>(subscribe, clientChoice, serverChoice);
  const [reopened, setReopened] = useState(false);
  const [bannerHeight, setBannerHeight] = useState(0);
  const banner = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const lastTracked = useRef<string | null>(null);
  const bannerOpen = choice === null || reopened;

  const reopen = useCallback((element: HTMLElement | null) => {
    opener.current = element;
    setReopened(true);
  }, []);

  const answer = useCallback((next: ConsentChoice) => {
    writeConsent(next);
    if (next === "declined") {
      stopTracking();
      lastTracked.current = null;
    }
    setReopened(false);
    for (const listener of listeners) listener();
    // Back to the link that reopened the banner; a first answer leaves focus where the visitor was going.
    opener.current?.focus();
    opener.current = null;
  }, []);

  // Reopened on purpose: take the visitor to it.
  useEffect(() => {
    if (reopened) banner.current?.focus();
  }, [reopened]);

  // One page view per page while the choice is Accept.
  useEffect(() => {
    if (choice !== "accepted" || !isTrackedPath(pathname)) return;
    allowTracking();
    const url = trackedUrl(window.location.origin, pathname);
    if (lastTracked.current === url) return;
    const referrer = lastTracked.current ?? trackedReferrer(document.referrer, window.location.origin);
    lastTracked.current = url;
    // After the new page's title is in place.
    const frame = window.requestAnimationFrame(() => trackPageView({ url, title: document.title, referrer }));
    return () => window.cancelAnimationFrame(frame);
  }, [choice, pathname]);

  // An expired or missing answer: no Matomo cookie stays behind while the banner asks again.
  useEffect(() => {
    if (choice === null) stopTracking();
  }, [choice]);

  return (
    <ConsentContext.Provider value={{ bannerOpen, reopen }}>
      {/* First in the page's order, so the keyboard reaches it before the content it sits over. */}
      {bannerOpen ? <ConsentBanner ref={banner} onAnswer={answer} onResize={setBannerHeight} /> : null}
      {children}
      {/* The page's end can still scroll above the banner (it covers the bottom, like the sticky bar it replaces). */}
      {bannerOpen ? <div aria-hidden="true" data-consent-spacer className="shrink-0" style={{ height: bannerHeight }} /> : null}
    </ConsentContext.Provider>
  );
}
