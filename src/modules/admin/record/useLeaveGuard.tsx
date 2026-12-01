"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AdminButton } from "../ui/controls";
import { Modal } from "../ui/Modal";

export const LEAVE_TITLE = "Unsaved changes";
export const LEAVE_MESSAGE = "You have changes that aren't submitted. What do you want to do?";

/** What the prompt can do with the changes. */
export interface LeaveActions {
  /** Submit the changes; true when they were saved (then the page leaves). */
  submit: () => Promise<boolean>;
  /** Drop the changes. */
  discard: () => void;
}

/**
 * No autosave (client, 2026-10-21): while a page has unsubmitted changes,
 * leaving asks first (OPS-145). Following a link in the admin (the menu,
 * Back, a linked record) opens a modal: Submit changes (primary), Discard
 * changes, or Stay. Closing or reloading the tab gets the browser's own
 * prompt, the only one browsers allow there. `release()` lets the page
 * navigate after a successful submit; render `prompt` once on the page.
 */
export function useLeaveGuard(dirty: boolean, actions?: LeaveActions): { release: () => void; prompt: ReactNode } {
  const router = useRouter();
  const released = useRef(false);
  const [target, setTarget] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const messageId = useId();

  useEffect(() => {
    if (!dirty) {
      released.current = false;
      return;
    }
    const guarding = () => !released.current;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!guarding()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    const click = (event: MouseEvent) => {
      if (!guarding() || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]");
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin || (url.pathname === window.location.pathname && url.search === window.location.search)) return;
      // Stop the link before Next's router sees it; the modal decides.
      event.preventDefault();
      event.stopPropagation();
      setTarget(`${url.pathname}${url.search}${url.hash}`);
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", click, true);
    };
  }, [dirty]);

  const leave = (to: string) => {
    released.current = true;
    setTarget(null);
    router.push(to);
  };

  async function submitAndLeave(to: string) {
    if (!actions || submitting) return;
    setSubmitting(true);
    const saved = await actions.submit().catch(() => false);
    setSubmitting(false);
    // Not saved (a field to fix, an error): stay, with the page showing why.
    if (saved) leave(to);
    else setTarget(null);
  }

  const prompt =
    target !== null ? (
      <Modal title={LEAVE_TITLE} description={messageId} onClose={() => setTarget(null)}>
        <p id={messageId} className="mt-2 text-text-muted">
          {LEAVE_MESSAGE}
        </p>
        <div data-leave-actions className="mt-3 flex flex-wrap justify-end gap-2">
          {actions ? (
            <AdminButton primary icon="check_circle" disabled={submitting} onClick={() => void submitAndLeave(target)}>
              {submitting ? "Submitting…" : "Submit changes"}
            </AdminButton>
          ) : null}
          <AdminButton
            icon="restart_alt"
            disabled={submitting}
            onClick={() => {
              actions?.discard();
              leave(target);
            }}
          >
            Discard changes
          </AdminButton>
          <AdminButton disabled={submitting} onClick={() => setTarget(null)}>
            Stay
          </AdminButton>
        </div>
      </Modal>
    ) : null;

  return {
    /** The changes were submitted (or discarded on purpose): navigate freely. */
    release: () => {
      released.current = true;
    },
    prompt,
  };
}
