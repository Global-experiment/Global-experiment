import type { HistoryChange, HistoryItem, HistoryValue } from "../api/types";

/**
 * The words of the record history (person-record prototype, Figma p10/p14):
 * one headline per event — "updated 3 fields", "updated contact details",
 * "edited a note", "added a website", "cleared a field", "linked an
 * expense", "replaced a relation"… — computed from the event's structured
 * changes, so the API stays the single source of what changed.
 */

/** A relation field's singular, with its article, for "linked an expense". */
const SINGULAR: Record<string, string> = {
  expenses: "an expense",
  organizations: "an organization",
  expertise: "an expertise",
  contactChannels: "a contact channel",
  people: "a person",
  documents: "a document",
  recipient: "a recipient",
  permissions: "an access",
  contracts: "a contract",
};

const article = (word: string) => (/^[aeiou]/i.test(word) || word === "X" ? `an ${word}` : `a ${word}`);
/** A field label inside a sentence: lowercase, except names ("X", "LinkedIn"). */
const inSentence = (label: string) => (label === "X" || label === "LinkedIn" ? label : label.toLowerCase());

export const isEmptyValue = (value: HistoryValue) => value === null || value === "" || (Array.isArray(value) && value.length === 0);
const ids = (value: HistoryValue) => (Array.isArray(value) ? value.map((item) => item.id) : []);

/** Relation changes as removed and added items. */
export function relationDiff(change: HistoryChange) {
  const before = Array.isArray(change.before) ? change.before : [];
  const after = Array.isArray(change.after) ? change.after : [];
  const was = new Set(ids(before));
  const now = new Set(ids(after));
  return { removed: before.filter((item) => !now.has(item.id)), added: after.filter((item) => !was.has(item.id)) };
}

function updateHeadline(changes: HistoryChange[], entity: string): string {
  if (changes.length === 0) return "updated this record";
  if (changes.every((change) => change.privacy === "contact")) return "updated contact details";
  if (changes.length > 1) return `updated ${changes.length} fields`;
  const [change] = changes as [HistoryChange];
  if (change.kind === "content") return `edited the ${entity} content`;
  if (change.privacy === "private_note") return "edited a note";
  if (change.field === "publication" && change.after && typeof change.after === "object" && "key" in change.after) {
    return change.after.key === "published" ? `published this ${entity}` : `unpublished this ${entity}`;
  }
  if (change.kind === "relation") {
    const { removed, added } = relationDiff(change);
    const noun = SINGULAR[change.field] ?? "a relation";
    if (added.length > 0 && removed.length > 0) return "replaced a relation";
    if (added.length === 1) return `linked ${noun}`;
    if (removed.length === 1) return `unlinked ${noun}`;
    if (removed.length === 0 && added.length === 0) return `reordered ${inSentence(change.label)}`;
    return `updated ${inSentence(change.label)}`;
  }
  if (isEmptyValue(change.before) && !isEmptyValue(change.after)) return `added ${article(inSentence(change.label))}`;
  if (!isEmptyValue(change.before) && isEmptyValue(change.after)) return "cleared a field";
  return `updated ${inSentence(change.label)}`;
}

/**
 * A permission granted since OPS-151 (one event, client 2026-11-03): who
 * got which level on which service — "Stanley Superadmin on GitHub".
 * Undefined for the older events, which named no one.
 */
export function grantedWhat(meta: HistoryItem["meta"] | undefined): { who: string; on: string } | undefined {
  if (!meta || typeof meta.service !== "string") return undefined;
  const who = [meta.account, meta.level].filter((part): part is string => typeof part === "string" && part !== "").join(" ");
  return { who: who || "access", on: meta.service };
}

/** What an archived or restored file was (ADR 017): a supporting document or a profile picture. */
const fileKind = (meta: HistoryItem["meta"] | undefined) => (meta?.file as { kind?: string } | undefined)?.kind;

/**
 * A submission's creation (OPS-84): it always comes from the website's public form, with no account behind it, so
 * History names no one and draws no avatar: "An anonymous feedback was posted". The event's label, kept from that
 * moment ("#12 · Feedback"), is the kind it was posted as. Null for every other event.
 */
export function anonymousPostSentence(item: Pick<HistoryItem, "action"> & { meta?: HistoryItem["meta"] }, entity: string): string | null {
  if (entity !== "submission" || item.action !== "created") return null;
  return `An anonymous ${/· Issue$/.test(String(item.meta?.label ?? "")) ? "issue" : "feedback"} was posted`;
}

/** The headline after the actor's name. `entity` names the record ("record", "entry"). */
export function historyHeadline(item: Pick<HistoryItem, "action" | "changes"> & { meta?: HistoryItem["meta"] }, entity = "record"): string {
  switch (item.action) {
    case "created":
      return `created this ${entity}`;
    case "imported":
      return `imported this ${entity}`;
    case "duplicated":
      return `duplicated ${article(entity)}`;
    case "archived":
      return `archived this ${entity}`;
    case "restored":
      return `restored this ${entity}`;
    case "deleted":
      return `deleted this ${entity}`;
    case "comment_added":
      return "left a comment";
    case "comment_edited":
      return "edited a comment";
    case "comment_deleted":
      return "deleted a comment";
    case "comment_archived":
      return "archived a comment";
    case "comment_restored":
      return "restored a comment";
    case "file_archived":
      return fileKind(item.meta) === "picture" ? "removed the profile picture" : "archived a document";
    case "file_restored":
      return fileKind(item.meta) === "picture" ? "used a previous profile picture" : "restored a document";
    case "published":
      return `published this ${entity}`;
    case "unpublished":
      return `unpublished this ${entity}`;
    case "viewed":
      return "viewed this page";
    case "updated":
      return updateHeadline(item.changes, entity);
    case "access_granted": {
      const granted = grantedWhat(item.meta);
      return granted ? `granted ${granted.who} on ${granted.on}` : "granted access";
    }
    case "access_changed":
      return "changed access";
    case "access_revoked":
      return "revoked access";
    case "invited":
      return `invited this ${entity}`;
    case "activated":
      return `activated this ${entity}`;
    case "link_created":
      return "created a one-time link";
    case "link_revoked":
      return "revoked a one-time link";
    case "password_changed":
      return "changed the password";
    case "email_changed":
      return "changed the email";
    case "deactivated":
      return `deactivated this ${entity}`;
    case "reactivated":
      return `reactivated this ${entity}`;
    case "permission_denied":
      return "was refused an action";
  }
}

/** A URL as the history shows it: without the protocol and a trailing slash ("workana.com"). */
export const shortUrl = (url: string) => url.replace(/^https?:\/\//i, "").replace(/\/$/, "");

/** The private-note sentence (the text is never shown in the history). */
export const PRIVATE_NOTE_TEXT = ["Private note updated.", "Previous and new text available to authorized viewers."] as const;

/**
 * Monitoring → History names the record by its title (client, 2026-10-23:
 * "'Admin' did action on 'Entry title'"): the headline split around where
 * the title goes — "updated 3 fields on |Stanley Qiang|", "archived
 * |EXP-12 Hosting|", "commented on |…|".
 */
export function historyPageHeadline(
  item: Pick<HistoryItem, "action" | "changes"> & { meta?: HistoryItem["meta"] },
  entity = "record",
): { before: string; after: string } {
  switch (item.action) {
    case "comment_added":
      return { before: "commented on", after: "" };
    case "comment_edited":
      return { before: "edited a comment on", after: "" };
    case "comment_deleted":
      return { before: "deleted a comment on", after: "" };
    case "viewed":
      return { before: "viewed", after: "" };
    case "duplicated":
      return { before: "created", after: "as a duplicate" };
    case "access_granted": {
      // The page names the service, linked to the permission (HistoryScreen).
      const granted = grantedWhat(item.meta);
      return { before: granted ? `granted ${granted.who} on` : "granted access on", after: "" };
    }
    case "access_changed":
      return { before: "changed access on", after: "" };
    case "access_revoked":
      return { before: "revoked access on", after: "" };
    case "link_created":
      // An invitation link (OPS-141) is its own subject: "created |Invitation link|".
      return { before: entity === "invitation link" ? "created" : "created a one-time link for", after: "" };
    case "link_revoked":
      return { before: "revoked", after: "" };
    case "password_changed":
      return { before: "changed the password of", after: "" };
    case "email_changed":
      return { before: "changed the email of", after: "" };
    case "permission_denied":
      return { before: "was refused an action as", after: "" };
  }
  const headline = historyHeadline(item, entity);
  const marker = `this ${entity}`;
  const at = headline.indexOf(marker);
  if (at !== -1) return { before: headline.slice(0, at).trimEnd(), after: headline.slice(at + marker.length).trim() };
  return { before: `${headline} on`, after: "" };
}
