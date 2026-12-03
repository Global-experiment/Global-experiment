"use client";

import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { AdminIcon } from "./adminIcons";
import { AdminButton, focusRing } from "./controls";

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

const WIDTHS = {
  /** Master-modal.pdf (OPS-145): the unsaved-changes window. */
  compact: "w-[360px]",
  default: "w-[520px]",
  wide: "w-[640px]",
} as const;

/**
 * An admin modal (the native <dialog>), open as soon as it is rendered: the
 * page behind it is dimmed and inert, so the focus stays inside; it moves in
 * and returns where it was after. Esc or a button of its dialog form closes
 * it. With `closeButton`, a ✕ before the title closes it too (Master-modal.pdf).
 * Used by the Accounts page and the unsaved-changes window (useLeaveGuard).
 */
export function Modal({
  title,
  onClose,
  children,
  wide = false,
  size = wide ? "wide" : "default",
  closeButton = false,
  description,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  size?: keyof typeof WIDTHS;
  closeButton?: boolean;
  /** The element that describes the modal (its message), for screen readers. */
  description?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    // The modal may close by unmounting (its parent stops rendering it): the focus goes back by hand then.
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.current?.showModal();
    // The action to start on (data-autofocus), else the browser's first control.
    dialog.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    return () => {
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  /** The page behind is inert, but Tab past the last control would leave for the browser's own bar: it wraps instead. */
  function trapTab(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== "Tab") return;
    const controls = [...event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((element) => !element.hasAttribute("disabled"));
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
  return (
    <dialog
      ref={dialog}
      onKeyDown={trapTab}
      aria-labelledby={titleId}
      aria-describedby={description}
      onClose={onClose}
      className={`m-auto ${WIDTHS[size]} max-w-[calc(100vw-32px)] rounded-control border border-line bg-surface-base text-body text-text-primary backdrop:bg-black/60 ${size === "compact" ? "p-2" : "p-3"}`}
    >
      {closeButton ? (
        <form method="dialog" className="flex items-center gap-2">
          <button
            type="submit"
            aria-label="Close"
            className={`flex size-4 cursor-pointer items-center justify-center rounded-control text-text-primary ${focusRing}`}
          >
            <AdminIcon name="close" />
          </button>
          <h2 id={titleId} className="font-bold">
            {title}
          </h2>
        </form>
      ) : (
        <h2 id={titleId} className="font-bold">
          {title}
        </h2>
      )}
      {children}
    </dialog>
  );
}

/** The modal's closing button: a dialog form closes its dialog. */
export const CloseButton = ({ children }: { children: ReactNode }) => (
  <form method="dialog" className="flex justify-end">
    <AdminButton type="submit">{children}</AdminButton>
  </form>
);
