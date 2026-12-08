"use client";

import { useConsentBanner } from "./ConsentProvider";

/**
 * Home.pdf, "Home v0.2 - Banner closed": the last line of the homepage, bold. It reopens the "Data collection"
 * banner (an action, so a button), where the visitor can change their answer.
 */
export function ChangeConsentButton({ className = "" }: { className?: string }) {
  const { reopen } = useConsentBanner();
  return (
    <button
      type="button"
      onClick={(event) => reopen(event.currentTarget)}
      className={`cursor-pointer text-left text-body font-bold text-text-primary underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text-primary ${className}`}
    >
      Change data collection consent
    </button>
  );
}
