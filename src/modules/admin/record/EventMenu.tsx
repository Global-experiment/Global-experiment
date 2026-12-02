"use client";

import { useRef, useState } from "react";
import { reportHref } from "@/shared/navigation/sourcePage";
import { Icon } from "@/shared/ui/icons";
import { AdminIcon } from "../ui/adminIcons";
import { focusRing, Popover } from "../ui/controls";

/**
 * A history event's ⋮ menu (client, 2026-10-23; OPS-84), on the History page
 * and in every record's History panel: Report issue and Send feedback, the
 * website's own forms (Feedbacks and issues), opened with this event as the
 * page they're about, so the admins can find it from the submission.
 */
export function EventMenu({ eventId, title }: { eventId: string; title: string }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const source = `/admin/history?event=${encodeURIComponent(eventId)}`;
  const item = `flex h-8 w-full items-center gap-2 rounded-control px-2 text-body whitespace-nowrap text-text-primary hover:bg-surface-raised ${focusRing}`;
  return (
    <span className="relative shrink-0">
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Actions for this event on ${title}`}
        onClick={() => setOpen((value) => !value)}
        className={`flex cursor-pointer rounded-control text-text-muted hover:text-text-primary ${focusRing}`}
      >
        <AdminIcon name="more_vert" />
      </button>
      <Popover
        open={open}
        onClose={() => setOpen(false)}
        triggerRef={trigger}
        label="Event options"
        className="top-[calc(100%+4px)] right-0 flex min-w-40 flex-col p-1"
      >
        {/* Plain links: the form needs a full page load for its bot check (OPS-167, ADR 023). */}
        <a href={reportHref("issue", source)} onClick={() => setOpen(false)} className={item}>
          <Icon name="new_releases" />
          Report issue
        </a>
        <a href={reportHref("feedback", source)} onClick={() => setOpen(false)} className={item}>
          <Icon name="lightbulb" />
          Send feedback
        </a>
      </Popover>
    </span>
  );
}
