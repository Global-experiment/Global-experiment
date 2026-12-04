/**
 * The admin API's JSON contracts as the frontend sees them (mirrors
 * apps/api/src/{people,organizations,expertise}/*.contracts.ts). Components
 * only ever handle these shapes — never database rows.
 */

export interface EntityRef {
  id: string;
  name: string;
}

export interface ExpertiseRef extends EntityRef {
  stableId: string | null;
  /** Only Active expertise can be newly linked; others show greyed out. */
  status: VocabularyEntry | null;
  field: EntityRef;
  domain: EntityRef;
}

/** GET /expertise/search result. */
export interface ExpertiseSearchItem extends ExpertiseRef {
  /** "Domain > Field > Expertise". */
  path: string;
  teams: VocabularyEntry[];
  selectable: boolean;
}

export type PersonCompletenessField = "State" | "Source" | "Description" | "Expertise";
export type OrganizationCompletenessField = "Description" | "Website" | "Email" | "Wise recipient ID" | "Expertise";

export interface VocabularyEntry {
  key: string;
  label: string;
}

export interface Person {
  id: string;
  /** Person ID, shown as `PER-n` (see formatPersonNumber). */
  personNumber: number;
  /** Set when the person was imported from Notion (read-only). */
  notionPageId: string | null;
  name: string;
  state: VocabularyEntry | null;
  source: VocabularyEntry | null;
  description: string | null;
  doNotContact: boolean;
  email: string | null;
  phone: string | null;
  website: string | null;
  linkedin: string | null;
  x: string | null;
  otherContact: string | null;
  wiseRecipientId: string | null;
  otherSocials: string | null;
  /** Next planned follow-up: an instant (ISO), shown in the viewer's time zone. */
  nextFollowupAt: string | null;
  /** Calendar dates (YYYY-MM-DD), never converted. */
  firstContactOn: string | null;
  lastContactOn: string | null;
  /** Whole scores 0–10. */
  aiRelevanceScore: number | null;
  relevanceScore: number | null;
  contactChannels: VocabularyEntry[];
  expenses: ExpenseRef[];
  /** Their access grants (Permissions, Figma p14). */
  permissions: GrantRef[];
  /** The former "last follow-up" value, kept as-is (read-only). */
  lastFollowupAtLegacy: string | null;
  /** The next follow-up has passed, and neither Rejected nor Do not contact. */
  followUpOverdue: boolean;
  archivedAt: string | null;
  missing: PersonCompletenessField[];
  createdAt: string;
  updatedAt: string;
  organizations: EntityRef[];
  expertise: ExpertiseRef[];
}

export interface ExpenseRef {
  id: string;
  entryNumber: number;
  currency: string;
  /** Minor units (negative for an expense). */
  grossAmount: number;
}

export interface PersonInput {
  name?: string;
  stateKey?: string | null;
  sourceKey?: string | null;
  description?: string | null;
  doNotContact?: boolean;
  email?: string | null;
  phone?: string | null;
  website?: string | null;
  linkedin?: string | null;
  x?: string | null;
  otherContact?: string | null;
  wiseRecipientId?: string | null;
  otherSocials?: string | null;
  nextFollowupAt?: string | null;
  firstContactOn?: string | null;
  lastContactOn?: string | null;
  aiRelevanceScore?: number | null;
  relevanceScore?: number | null;
  contactChannelKeys?: string[];
  expenseIds?: string[];
  organizationIds?: string[];
  expertiseIds?: string[];
}

export interface Organization {
  id: string;
  /** Organization ID, shown as `ORG-n` (see formatOrgNumber). */
  orgNumber: number;
  /** Set when the organization was imported from Notion (read-only). */
  notionPageId: string | null;
  name: string;
  description: string | null;
  website: string | null;
  email: string | null;
  wiseRecipientId: string | null;
  missing: OrganizationCompletenessField[];
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  people: EntityRef[];
  expertise: ExpertiseRef[];
}

export interface OrganizationInput {
  name?: string;
  description?: string | null;
  website?: string | null;
  email?: string | null;
  wiseRecipientId?: string | null;
  expertiseIds?: string[];
  personIds?: string[];
}

export const formatPersonNumber = (n: number) => `PER-${n}`;
export const formatOrgNumber = (n: number) => `ORG-${n}`;

export interface PeopleOptions {
  contactChannels: VocabularyEntry[];
  /** ai.enabled: the AI relevance score is filled automatically (read-only). */
  aiScoreReadOnly: boolean;
  states: VocabularyEntry[];
  sources: VocabularyEntry[];
}

export interface Page<Item> {
  items: Item[];
  page: number;
  pageSize: number;
  total: number;
}

/** Notion-side taxonomy attributes, set by the import (read-only in the admin). */
export interface TaxonomyNotionAttributes {
  stableId: string | null;
  status: VocabularyEntry | null;
}

export interface ExpertiseItemNode extends TaxonomyNotionAttributes {
  id: string;
  name: string;
  teams: VocabularyEntry[];
  peopleCount: number;
  organizationCount: number;
}

export interface ExpertiseFieldNode extends TaxonomyNotionAttributes {
  id: string;
  name: string;
  items: ExpertiseItemNode[];
}

export interface ExpertiseDomainNode extends TaxonomyNotionAttributes {
  id: string;
  name: string;
  fields: ExpertiseFieldNode[];
}

export interface ExpertiseTree {
  domains: ExpertiseDomainNode[];
}

/** An import_runs row (GET /imports/runs): CSV imports, and the Notion runs from before OPS-154. */
export interface ImportRun {
  id: string;
  kind: string;
  mode: "dry_run" | "apply" | "failed";
  startedAt: string;
  finishedAt: string | null;
  triggeredBy: string;
  counts: { changes?: number } & Record<string, unknown>;
  issues: { kind?: string; code?: string; detail?: string; name?: string }[];
}

// ---- CSV import of People and Organizations (mirrors apps/api/src/import/csv) ----

export type CsvTable = "people" | "organizations";

export interface CsvCounts {
  fileName: string;
  rows: number;
  create: number;
  duplicates: number;
  duplicatesIncluded: number;
  errors: number;
  /** Rows imported without a value they named (OPS-153). */
  warnings: number;
}

/** The columns whose values must name something that exists (OPS-153). */
export type CsvValueField = "state" | "source" | "contactChannels" | "organizations" | "expertise";
/** Per field: an unknown value's key → an option's id, or null to skip it. */
export type CsvValueChoices = Partial<Record<CsvValueField, Record<string, string | null>>>;

export interface CsvUnknownField {
  field: CsvValueField;
  label: string;
  values: { value: string; key: string; rows: number; problem: "unknown" | "several"; choice?: string | null }[];
  options: { id: string; label: string }[];
}

export interface CsvDuplicate {
  reason: string;
  existing: { id: string; name: string } | null;
  line: number | null;
}

export interface CsvPreviewRow {
  line: number;
  name: string;
  status: "create" | "duplicate" | "error";
  errors: string[];
  /** Values left out of the record (OPS-153). */
  warnings: string[];
  duplicate: CsvDuplicate | null;
  included: boolean;
}

export interface CsvPreview {
  table: CsvTable;
  fileName: string;
  delimiter: "," | ";";
  headers: string[];
  samples: string[][];
  mapping: (string | null)[];
  fields: { key: string; label: string; required: boolean }[];
  counts: CsvCounts;
  unknown: CsvUnknownField[];
  rows: CsvPreviewRow[];
}

export interface CsvReport {
  id: string;
  table: CsvTable;
  mode: "apply" | "failed";
  startedAt: string;
  triggeredBy: string;
  counts: Partial<CsvCounts>;
  failure: string | null;
  rows: (Omit<CsvPreviewRow, "status"> & { status: "created" | "not_imported" | "duplicate" | "error"; recordId: string | null })[];
}

/** The signed-in admin (GET /api/admin/auth/session), with what their role allows. */
export interface AdminPrincipal {
  id: string;
  email: string;
  /** Null: no role yet (an account made from an invitation link, OPS-141). */
  role: string | null;
  /** "Rootadmin", "Treasury admin"… "No role". */
  roleLabel: string;
  /** Null until set on /admin/profile. */
  displayName: string | null;
  /** "GE-000001". */
  accountId: string;
  /** Null = the browser's. */
  timeZone: string | null;
  appearance: "system" | "light" | "dark";
  hasPicture: boolean;
  /** `module.action` keys (apps/api/src/access-control/permissions.ts). */
  permissions: string[];
}

// ---- Accounts, profile (mirrors apps/api/src/accounts/accounts.contracts.ts) ----

export interface GrantRef {
  id: string;
  service: string;
  level: string | null;
  status: VocabularyEntry | null;
}

/** "GitHub / admin" in lists (Figma p16–p17), "GitHub · admin" on records and in the history. */
export const grantListLabel = (grant: Pick<GrantRef, "service" | "level">) => `${grant.service}${grant.level ? ` / ${grant.level}` : ""}`;
export const grantChipLabel = (grant: Pick<GrantRef, "service" | "level">) => `${grant.service}${grant.level ? ` · ${grant.level}` : ""}`;

export type AccountStatus = "active" | "invited" | "deactivated";

export interface Account {
  id: string;
  accountId: string;
  name: string;
  displayName: string | null;
  email: string;
  /** Null: no role yet (OPS-141). */
  role: VocabularyEntry | null;
  status: AccountStatus;
  /** OPS-144. */
  description: string | null;
  /** The account's own expertise (OPS-135). */
  expertise: ExpertiseRef[];
  permissions: GrantRef[];
  hasPicture: boolean;
  lastLoginAt: string | null;
  deactivatedAt: string | null;
  createdAt: string;
  updatedAt: string;
  pendingLink: { purpose: "invite" | "reset"; expiresAt: string } | null;
}

export interface Profile extends Account {
  timeZone: string | null;
  appearance: "system" | "light" | "dark";
  permissionKeys: string[];
}

export interface OneTimeLink {
  link: string;
  purpose: "invite" | "reset";
  expiresAt: string;
}

/** An invitation link (OPS-141); its token is never sent again once made. */
export interface Invitation {
  id: string;
  createdAt: string;
  createdBy: string | null;
  expiresAt: string;
  status: "pending" | "used" | "revoked" | "expired";
  usedAt: string | null;
  account: { id: string; name: string } | null;
  revokedAt: string | null;
}

/** How an account without a role shows. */
export const NO_ROLE_LABEL = "No role";

/** The roles (overview §3.1), in the order the admin lists them. */
export const ROLE_OPTIONS: readonly VocabularyEntry[] = [
  { key: "owner", label: "Rootadmin" },
  { key: "admin", label: "Admin" },
  { key: "treasury", label: "Treasury admin" },
  { key: "communication", label: "Communication admin" },
  { key: "moderation", label: "Moderator" },
  { key: "operations", label: "Operation admin" },
  { key: "tech", label: "Tech admin" },
  { key: "compliance", label: "Compliance" },
];

// ---- Services and access grants (mirrors apps/api/src/services/services.contracts.ts) ----

export interface Ref {
  id: string;
  name: string;
}

export interface Service {
  id: string;
  serviceNumber: number;
  name: string;
  status: VocabularyEntry | null;
  /** Tags (OPS-149). */
  categories: VocabularyEntry[];
  hostingModel: VocabularyEntry | null;
  url: string | null;
  description: string | null;
  permissions: GrantRef[];
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Grant {
  id: string;
  grantNumber: number;
  /** "Service / Account / Permission level", made by the API (OPS-138). */
  title: string;
  person: Ref | null;
  account: Ref | null;
  service: Ref;
  level: VocabularyEntry | null;
  status: VocabularyEntry | null;
  resourceScope: string | null;
  grantedOn: string | null;
  revokedOn: string | null;
  expiresOn: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ServicesOptions {
  statuses: VocabularyEntry[];
  categories: VocabularyEntry[];
  hostingModels: VocabularyEntry[];
  levels: VocabularyEntry[];
  accessStatuses: VocabularyEntry[];
  accounts: Ref[];
}

/** The user card's name: the display name, else the part of the email before "@". */
export const adminDisplayName = (admin: Pick<AdminPrincipal, "email" | "displayName">) => admin.displayName?.trim() || admin.email.split("@")[0] || admin.email;

// ---- Treasury (mirrors apps/api/src/treasury/treasury-admin.contracts.ts) ----

export type TreasuryEntryType = "donation" | "expense" | "refund" | "dispute";

export interface TreasuryEntryRow {
  id: string;
  /** Shown as `EXP-n` (see formatEntryNumber). */
  number: number;
  type: TreasuryEntryType;
  name: string;
  occurredOn: string;
  occurredAt: string | null;
  currency: string;
  /** Minor units, signed (expenses and refunds are negative). */
  grossAmount: number;
  feeAmount: number | null;
  netAmount: number | null;
  settlement: { currency: string; grossAmount: number; feeAmount: number; netAmount: number; exchangeRate: string } | null;
  cadence: string;
  recipient: { kind: "person" | "organization"; id: string; name: string } | null;
  expenseTypes: VocabularyEntry[];
  review: VocabularyEntry;
  publication: "published" | "unpublished";
  publishedAt: string | null;
  /** Visible on the public Treasury now (published, a public Stripe mode, reviewed unless unqualified ones may be public). */
  publicNow: boolean;
  source: "stripe" | "wise" | "manual";
  livemode: boolean;
  /** Sample data before go-live (marked Test publicly; purge-sample-treasury removes it). */
  sample: boolean;
  createdAt: string;
  updatedAt: string;
  /** Archived (decision 12): only in the "Archived" view. */
  archivedAt: string | null;
}

export interface TreasuryRule {
  allowed: boolean;
  reason: string | null;
}

export interface TreasuryEntry extends TreasuryEntryRow {
  externalTransactionId: string | null;
  sourceAccountId: string | null;
  reviewedAt: string | null;
  publicDescription: string | null;
  internalNote: string | null;
  importedAt: string | null;
  adjusts: { id: string; number: number } | null;
  adjustments: { id: string; number: number; type: string; grossAmount: number }[];
  permissions: {
    editInternalNote: boolean;
    /** An expense (its business fields can change); treasury.manage decides who changes them. */
    editExpense: boolean;
    publish: TreasuryRule;
    unpublish: TreasuryRule;
    /** Every status the entry can take; Qualified and Not required need a recipient (checked on save). */
    review: TreasuryRule & { options: VocabularyEntry[] };
  };
}

export interface TreasuryOptions {
  expenseTypes: VocabularyEntry[];
  reviewStatuses: VocabularyEntry[];
  currencies: string[];
  settings: { publishUnqualified: boolean; publicRecipientNames: boolean; wiseConnected: boolean };
}

export const formatEntryNumber = (number: number) => `EXP-${number}`;

// ---- Feedbacks and issues (mirrors apps/api/src/feedback/feedback.contracts.ts) ----

export type SubmissionKind = "feedback" | "issue";

export interface SubmissionTypeEntry extends VocabularyEntry {
  kind: SubmissionKind;
  description: string;
}

export interface FeedbackOptions {
  kinds: VocabularyEntry[];
  types: SubmissionTypeEntry[];
  statuses: VocabularyEntry[];
}

export interface Submission {
  id: string;
  /** "Feedback issue ID". */
  number: number;
  kind: SubmissionKind;
  body: string;
  sourcePage: string | null;
  locale: string | null;
  submittedAt: string;
  externalSubmissionId: string | null;
  translation: string | null;
  /** Unused: the client removed the bot score; never shown (the record says "Passed bot check"). */
  botScore: number | null;
  aiSignificanceScore: number | null;
  aiComment: string | null;
  /** Unused: the client removed the AI note (ADR 025); never shown. */
  aiNote: string | null;
  /** "Feedback type" or "Issue type": the visitor's picks at intake, then the admins' (OPS-20/21). */
  types: VocabularyEntry[];
  /** Null = new. */
  status: VocabularyEntry | null;
  expertise: { id: string; name: string }[];
  significanceScore: number | null;
  decisionComment: string | null;
  /** "Last edited at": the last admin edit (the submission time until then). */
  updatedAt: string;
  archivedAt: string | null;
  qualification: SubmissionQualification;
}

/** "off": the setting is off; "not_run": sent while it was off (ADR 025). */
export type QualificationStatus = "off" | "not_run" | "queued" | "running" | "done" | "failed";
export type QualificationAdvice = "keep" | "feedback" | "issue" | "discard";
export type DiscardReason = "spam" | "empty" | "abusive" | "other";

/** The AI qualification of a submission: suggestions only, each accepted (or not) by an admin. */
export interface SubmissionQualification {
  status: QualificationStatus;
  run: number | null;
  attempts: number;
  finishedAt: string | null;
  /** A code ("timeout", "invalid_reply"…), never the provider's words. */
  lastError: string | null;
  promptVersion: string | null;
  model: string | null;
  /** Pending the client: its own field and screen block (AiAdvice.tsx), removable on its own. */
  advice: QualificationAdvice | null;
  discardReason: DiscardReason | null;
  /** As many as the AI suggests, in its order; accepting one only adds it. */
  expertise: { id: string; name: string; reason: string | null }[];
  /** The AI significance score's level on the kind's scale ("Strong", "Severe"). */
  significanceLevel: string | null;
}

/** The record types that have a detail page with a history. */
export type HistoryEntityType = "person" | "organization" | "treasury_entry" | "service" | "access_grant" | "admin_user" | "cms_document" | "submission";

/** `content`: a Home or Documentation content change — the blocks removed (before) and added (after), as { id: "h2:3", label: text }. */
export type HistoryFieldKind = "text" | "email" | "url" | "number" | "date" | "datetime" | "boolean" | "select" | "relation" | "content";
export type HistoryValue = string | number | boolean | null | { key: string; label: string } | { id: string; label: string }[];

/** One changed field of a history event (old struck through → new). */
export interface HistoryChange {
  field: string;
  label: string;
  kind: HistoryFieldKind;
  privacy?: "contact" | "private_note";
  before: HistoryValue;
  after: HistoryValue;
  /** Contact details the viewer's role may not read: shown masked (s•••@example.org). */
  masked?: true;
  /** A private note: never shown, only that it changed. */
  redacted?: true;
}

export type HistoryAction =
  | "created"
  | "imported"
  | "duplicated"
  | "updated"
  | "archived"
  | "restored"
  | "deleted"
  | "comment_added"
  | "comment_edited"
  | "comment_deleted"
  | "viewed"
  // Access (on the person, the account and the service) and accounts (Delivery 2).
  | "access_granted"
  | "access_changed"
  | "access_revoked"
  | "invited"
  | "activated"
  | "link_created"
  | "link_revoked"
  | "password_changed"
  | "email_changed"
  | "deactivated"
  | "reactivated"
  | "permission_denied"
  // Archive-only (ADR 017): comments, supporting documents and profile pictures.
  | "comment_archived"
  | "comment_restored"
  | "file_archived"
  | "file_restored"
  // Home and Documentation (ADR 020).
  | "published"
  | "unpublished";

export interface HistoryItem {
  id: string;
  kind: "event" | "view";
  action: HistoryAction;
  occurredAt: string;
  /** `picture`: the account's profile picture (OPS-166); null: the letter avatar. */
  actor: { type: "admin" | "automation"; label: string; picture: { accountId: string; version: string } | null };
  changes: HistoryChange[];
  meta: {
    label?: string;
    collection?: string;
    importSource?: string;
    duplicatedFrom?: { id: string; label: string };
    body?: string;
    origin?: string;
    details?: { label: string; value: string }[];
    [key: string]: unknown;
  };
  /** An archived comment's text reaches its author only: the others get "" (ADR 017). */
  comment?: { id: string; body: string; current: string; mine: boolean; archived: boolean };
}

export interface RecordHistory {
  total: number;
  views: number;
  edits: number;
  createdBy: { label: string; at: string } | null;
  lastEditedBy: { label: string; at: string } | null;
  items: HistoryItem[];
}

export interface HistoryListItem extends HistoryItem {
  /** `title`: the record's current title (or its last known one); `exists`: false once it's deleted. */
  entity: { type: string; id: string; label: string; title: string; exists: boolean };
}

/** Home and Documentation (apps/api/src/cms/cms.contracts.ts, ADR 020). */
export type CmsState = "published" | "draft" | "unpublished" | "archived";

export interface CmsRevision {
  id: string;
  number: number;
  status: "draft" | "published";
  title: string;
  slug: string;
  expertise: string[];
  content: import("@/shared/content/types").ContentBlock[];
  summary: string | null;
  author: string;
  createdAt: string;
  publishedAt: string | null;
  publishedBy: string | null;
  restoredFrom: number | null;
}

export type CmsRevisionSummary = Omit<CmsRevision, "content" | "expertise" | "slug"> & { live: boolean; latest: boolean };

export interface CmsDocument {
  id: string;
  number: number;
  kind: "home" | "article";
  displayOrder: number;
  state: CmsState;
  hasDraft: boolean;
  firstPublishedAt: string | null;
  unpublishedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
  latest: CmsRevision;
  live: { id: string; number: number; publishedAt: string; publishedBy: string | null } | null;
  permissions: { edit: boolean; publish: boolean };
}

export interface CmsDocumentListItem {
  id: string;
  number: number;
  title: string;
  slug: string;
  state: CmsState;
  hasDraft: boolean;
  expertise: string[];
  displayOrder: number;
  firstPublishedAt: string | null;
  lastPublishedAt: string | null;
  updatedAt: string;
  createdAt: string;
  lastEditedBy: string;
}
