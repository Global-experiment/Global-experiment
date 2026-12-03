"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { reportHref } from "@/shared/navigation/sourcePage";
import { Timestamp } from "@/shared/format/Timestamp";
import { Highlight } from "@/shared/ui/Highlight";
import { Icon } from "@/shared/ui/icons";
import type { FeedbackOptions, Submission } from "../api/types";
import { useAdminData } from "../api/useAdminData";
import { AdminListPage } from "../table/AdminListPage";
import type { TableColumn } from "../table/DataTable";
import type { ListField } from "../table/fields";
import type { SortRule } from "../table/listState";
import { SavedViews, type SavedView } from "../table/SavedViews";
import { AdminButton, focusRing, Popover } from "../ui/controls";
import { ROUTING_LABEL, routingText } from "./AiRouting";
import { formatScore, KIND_LABEL } from "./submissionDraft";

const DEFAULT_SORT: SortRule[] = [{ field: "submitted", direction: "desc" }];

const text = (value: string | null, search: string): ReactNode => (value ? <Highlight text={value} query={search} /> : null);

/**
 * Feedbacks and issues.pdf p8, measured: Submission text 360, Translation 220, AI significance score 200, AI
 * comment 300; the frame cuts off after them. Its Bot score column is gone: the client removed the bot score
 * (2026-12-02; the record says "Passed bot check", ADR 025). The admins' fields follow (Status, Type…), then
 * the rest, hidden until chosen in the column settings.
 */
const COLUMNS: TableColumn<Submission>[] = [
  { id: "body", label: "Submission text", icon: "title", width: 360, render: (row, s) => text(row.body, s) },
  { id: "translation", label: "Translation", icon: "title", width: 220, render: (row) => row.translation },
  { id: "ai_score", label: "AI significance score", icon: "tag", width: 200, render: (row) => formatScore(row.aiSignificanceScore) },
  { id: "ai_comment", label: "AI comment", icon: "title", width: 300, render: (row) => row.aiComment },
  // The AI's routing suggestion (ADR 025), read-only: shown on request next to the other AI columns.
  {
    id: "routing",
    label: "AI routing suggestion",
    icon: "select",
    width: 200,
    defaultHidden: true,
    render: (row) => (row.qualification.advice ? routingText(row.qualification.advice, row.qualification.discardReason) : null),
  },
  { id: "status", label: "Status", icon: "select", width: 130, render: (row) => row.status?.label ?? "New" },
  { id: "kind", label: "Type", icon: "select", width: 110, render: (row) => KIND_LABEL[row.kind] },
  {
    id: "type",
    label: "Feedback or issue type",
    icon: "select",
    width: 190,
    render: (row) =>
      row.types.map((type) => (
        <span key={type.key} className="block">
          {type.label}
        </span>
      )),
  },
  { id: "significance", label: "Significance score", icon: "tag", width: 150, render: (row) => formatScore(row.significanceScore) },
  {
    id: "submitted",
    label: "Submitted at",
    icon: "schedule",
    width: 190,
    render: (row) => <Timestamp value={row.submittedAt} format="short" />,
  },
  {
    id: "expertise",
    label: "Expertise",
    icon: "arrow_outward",
    width: 200,
    defaultHidden: true,
    render: (row) =>
      row.expertise.map((item) => (
        <span key={item.id} className="block">
          {item.name}
        </span>
      )),
  },
  { id: "source", label: "Source page", icon: "link", width: 220, defaultHidden: true, render: (row) => row.sourcePage },
  { id: "locale", label: "Locale", icon: "link", width: 90, defaultHidden: true, render: (row) => row.locale },
  { id: "number", label: "Feedback issue ID", icon: "badge", width: 140, defaultHidden: true, render: (row) => String(row.number) },
];

/** p8's tabs: All submissions, Feedback, Issues; the Archived view behind "+1". */
const VIEWS: SavedView[] = [
  { id: "all", label: "All submissions", filters: [] },
  { id: "feedback", label: "Feedback", filters: [{ field: "kind", operator: "is", value: "feedback" }] },
  { id: "issues", label: "Issues", filters: [{ field: "kind", operator: "is", value: "issue" }] },
];

/**
 * p8's "New submission" (OPS-84): the website's own forms, Send feedback and Report issue, opened from the
 * admin with this list as the page they're about. Nothing is written here: the form sends it, as any visitor.
 */
function NewSubmissionControl() {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const item = `flex h-8 w-full items-center gap-2 rounded-control px-2 text-body whitespace-nowrap text-text-primary hover:bg-surface-raised ${focusRing}`;
  return (
    <div className="relative">
      <AdminButton ref={trigger} icon="add" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        New submission
      </AdminButton>
      <Popover
        open={open}
        onClose={() => setOpen(false)}
        triggerRef={trigger}
        label="New submission"
        className="top-[calc(100%+8px)] right-0 flex min-w-44 flex-col p-1"
      >
        {/* Plain links: the form needs a full page load for its bot check (OPS-167, ADR 023). */}
        <a href={reportHref("feedback", "/admin/feedback")} onClick={() => setOpen(false)} className={item}>
          <Icon name="lightbulb" />
          Send feedback
        </a>
        <a href={reportHref("issue", "/admin/feedback")} onClick={() => setOpen(false)} className={item}>
          <Icon name="new_releases" />
          Report issue
        </a>
      </Popover>
    </div>
  );
}

/** /admin/feedback — what visitors sent from the website's Send feedback and Report issue forms (p8). */
export function FeedbackList() {
  const options = useAdminData<FeedbackOptions>("/feedback/options");
  const fields = useMemo<ListField[]>(
    () => [
      {
        id: "kind",
        label: "Type",
        icon: "select",
        operators: ["is"],
        options: (options.data?.kinds ?? []).map((kind) => ({ value: kind.key, label: kind.label })),
      },
      {
        id: "status",
        label: "Status",
        icon: "select",
        operators: ["is", "is_not", "is_empty"],
        options: (options.data?.statuses ?? []).map((status) => ({ value: status.key, label: status.label })),
      },
      {
        id: "type",
        label: "Feedback or issue type",
        icon: "select",
        operators: ["is", "is_not", "is_empty"],
        options: (options.data?.types ?? []).map((type) => ({ value: type.key, label: `${type.label} (${KIND_LABEL[type.kind]})` })),
      },
      {
        id: "routing",
        label: "AI routing suggestion",
        icon: "select",
        operators: ["is", "is_empty"],
        options: Object.entries(ROUTING_LABEL).map(([value, label]) => ({ value, label })),
      },
      { id: "submitted", label: "Submitted at", icon: "schedule", operators: [], sort: "dates" },
      { id: "significance", label: "Significance score", icon: "tag", operators: [], sort: "text" },
    ],
    [options.data],
  );

  return (
    <AdminListPage<Submission>
      config={{
        title: "Feedbacks and issues",
        noun: "submissions",
        tableId: "feedback",
        endpoint: "/feedback",
        defaultSort: DEFAULT_SORT,
        fields,
        columns: COLUMNS,
        recordHref: (row) => `/admin/feedback/${row.id}`,
        views: <SavedViews views={VIEWS} archived maxVisible={3} />,
        actions: <NewSubmissionControl />,
      }}
    />
  );
}
