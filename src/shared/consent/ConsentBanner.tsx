"use client";

import Link from "next/link";
import { useId, useLayoutEffect, useRef, type Ref } from "react";
import { Button } from "@/shared/ui/Button";
import { Container } from "@/shared/ui/Container";
import { linkClassName } from "@/shared/ui/RichText";
import type { ConsentChoice } from "./consentChoice";

/**
 * The documentation page that explains the data collection (Candide is writing it). Until it exists this points to
 * the documentation home; set the page's address here once it's published, e.g. "/documentation/data-collection".
 */
export const DATA_COLLECTION_DOC_HREF = "/documentation";

/**
 * Home.pdf, "Home v0.2 - Consent banner": a "Data collection" card at the bottom, where the sticky action bar
 * sits (same 8px/16px band, same safe-area padding), the text with its link, then Decline and Accept side by side.
 * No ✕, no settings, no backdrop: the page stays usable behind it. A region labelled by its heading; focusable so
 * "Change data collection consent" can take the visitor to it.
 */
export function ConsentBanner({
  ref,
  onAnswer,
  onResize,
}: {
  ref: Ref<HTMLElement>;
  onAnswer: (choice: ConsentChoice) => void;
  /** The band's height, so the page can reserve the same space at its end. */
  onResize: (height: number) => void;
}) {
  const headingId = useId();
  const band = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = band.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => onResize(entry?.borderBoxSize[0]?.blockSize ?? element.offsetHeight));
    observer.observe(element);
    return () => {
      observer.disconnect();
      onResize(0);
    };
  }, [onResize]);

  return (
    <div
      ref={band}
      data-consent-banner
      className="fixed inset-x-0 bottom-0 z-30 ml-(--scrollbar-offset) bg-surface-base pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:pt-4 md:pb-4"
    >
      <Container>
        <section
          ref={ref}
          tabIndex={-1}
          aria-labelledby={headingId}
          className="rounded-control bg-surface-raised px-2 pt-2 pb-3 text-meta text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text-primary"
        >
          {/* Frame (412 wide, measured at 4×): 12px title and text, 20px apart; 32px buttons 12px below, 8px apart. */}
          <h2 id={headingId} className="font-bold">
            Data collection
          </h2>
          <p className="mt-1.5">
            This site collects navigation data to produce{" "}
            <Link href={DATA_COLLECTION_DOC_HREF} className={linkClassName}>
              community statistics
            </Link>
            .
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {/* Decline keeps the page's own background inside the card (the frame's black, white in light). `!`: the
                outlined button's own bg-transparent would otherwise win or lose by stylesheet order. */}
            <Button size="compact" icon="close" onClick={() => onAnswer("declined")} fullWidth className="bg-surface-base!">
              Decline
            </Button>
            <Button size="compact" variant="primary" icon="check" onClick={() => onAnswer("accepted")} fullWidth>
              Accept
            </Button>
          </div>
        </section>
      </Container>
    </div>
  );
}
