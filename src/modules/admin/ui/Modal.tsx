"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { AdminButton } from "./controls";

/**
 * An admin modal (the native <dialog>), open as soon as it is rendered: the
 * page behind it is inert, the focus moves in and returns after, Esc or a
 * button of its dialog form closes it. Used by the Accounts page and the
 * unsaved-changes prompt (LeaveDialog).
 */
export function Modal({
  title,
  onClose,
  children,
  wide = false,
  description,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  /** The element that describes the modal (its message), for screen readers. */
  description?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={description}
      onClose={onClose}
      className={`m-auto ${wide ? "w-[640px]" : "w-[520px]"} max-w-[calc(100vw-32px)] rounded-control border border-line bg-surface-base p-3 text-body text-text-primary backdrop:bg-black/60`}
    >
      <h2 id={titleId} className="font-bold">
        {title}
      </h2>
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
