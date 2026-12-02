# 025 — AI qualification of feedbacks and issues

## Status

Proposed — 2026-12-02 (OPS-20, OPS-21). The provider, the model and the
level descriptions are the maintainer's proposals to the client (Q7, Q12),
still awaiting his confirmation; each one is a setting or a single file, so
changing it changes no code. Fills in the AI layer of the overview (§3.5).

## Context

Every submission has four fields the admins never type: Translation, AI
significance score, AI comment and AI note (data-model §6, migration 0019).
They were left empty until a provider was chosen. The client's prompts
(Notion, "AI prompts", read-only) describe what each field should hold; the
review of 2026-12-01 found that none of them said exactly what to return,
that the bot score can't come from a language model, and that the AI note
had no prompt.

## Decision

### What it suggests

| Field        | Suggestion                                                                                                 | Stored in                                            |
| ------------ | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Translation  | The text in English; **null when it is already English** or can't be understood                            | `submissions.translation`                            |
| Type         | **One** type key of the submission's kind (the 15 seeded types), with a short reason                       | `submission_qualifications.suggested_type_key`       |
| Significance | One score, 0–10 with one decimal, on the **kind's scale**: issue severity or feedback significance         | `submissions.ai_significance_score`                  |
| AI comment   | At most 500 characters                                                                                     | `submissions.ai_comment`                             |
| Advice       | `keep`, `feedback`, `issue` or `discard`; a discard names its reason (`spam`, `empty`, `abusive`, `other`) | `submission_qualifications.advice`, `discard_reason` |
| Expertise    | Up to 3 entries of the expertise taxonomy, in order, each with a reason                                    | `submission_expertise_suggestions`                   |
| AI note      | The reasons behind each suggestion, at most 5,000 characters                                               | `submissions.ai_note`                                |

- **Suggestions only.** Nothing the model returns changes an admin's
  field. The record shows each suggestion next to the admin's value, with
  an **Accept** button (type, significance, advice, each expertise).
  Accepting is a normal edit by that admin: the same validation, the same
  History event, with a note that it came from the AI qualification. It
  needs `feedback.update`.
- **No bot score from the model.** A language model can't tell a person
  from a program, and Turnstile (ADR 023) gives no score: every saved
  submission passed the bot check, and the record says "Passed bot check".
  `bot_score` stays empty.
- **The levels** (0 Negligible … 10 Critical for issues, 0 Negligible …
  10 Exceptional for feedback) and their descriptions live in one file,
  `apps/api/src/feedback/qualification/levels.ts`, which the prompts and
  the record both read. The duplicate "Critical" is fixed: 8 Severe,
  9 Urgent, 10 Critical.

### When it runs

1. **After a submission is saved.** The public intake saves the submission
   and, in the same transaction, a `queued` qualification row; after the
   commit it asks the job queue to start. The visitor's request never waits
   for the model, and a queue failure never fails the visitor's send.
2. **One at a time.** One pg-boss queue (`ai-qualification`, exclusive: at
   most one job queued or active) runs a worker that takes the oldest due
   row, qualifies it, and takes the next, until none is due. A scheduled
   job every minute picks up retries whose wait is over, and rows a restart
   interrupted (a row `running` for over 10 minutes is queued again).
3. **Re-run** from the record, with the new permission `feedback.qualify`
   (Rootadmin, Admin and Moderation: the roles with `feedback.update`): it
   queues the submission again as a new run. Earlier runs stay in History.
4. **Turned off by default.** `AI_QUALIFICATION_ENABLED=false`: nothing is
   queued, nothing is sent, the record says "Turned off", and production
   needs no key. Turning it on without `ANTHROPIC_API_KEY` stops the API at
   start-up with a clear message. Submissions sent while it was off are
   qualified only when someone re-runs them.

### Data flow and privacy

- **Sent:** the submission text, its kind, the types the visitor picked,
  the source page's path (no query string) and the locale; the 15 type
  keys, the level descriptions and the active expertise entries (codes and
  names). Nothing about the visitor: we store no IP or account for them
  (ADR 023), and nothing else is added.
- **Emails and phone numbers are removed** from the text before it leaves
  (`[email removed]`, `[phone removed]`). The stored text is unchanged.
- **Never logged:** the text, the prompt or the model's reply. Logs carry
  the submission id, the outcome, an error code and the duration.
- **The key** (`ANTHROPIC_API_KEY`) is read from the API's environment on
  the server only, never printed, never sent to the site.
- **Provider:** Anthropic's API, through the official SDK; model
  `claude-haiku-5-5`, set with `AI_QUALIFICATION_MODEL`, with an optional
  override per field (`AI_QUALIFICATION_MODEL_TRANSLATION`, `_TYPE`,
  `_SIGNIFICANCE`, `_COMMENT`, `_EXPERTISE`). Fields that share a model go
  in one request. Anthropic processes the text under its commercial terms;
  the data policy should name it (Q11, with Turnstile).

### Prompts and replies

- **Versioned files** in `apps/api/src/feedback/qualification/prompts/`:
  the client's text for each field, the shared rules (untrusted text, no
  identity, "unavailable" over guessing, English output, suggestions only),
  and two or three examples per field, including spam and empty text. A
  change of wording is a new version; each result records the prompt
  version and the model.
- **One reply format** for every field: JSON constrained by the provider's
  structured output, then **validated again with zod** (lengths, ranges,
  type keys of the kind, expertise codes from the list). An invalid reply
  is a failed attempt: **nothing is stored half-way**, the run writes all
  its fields in one transaction or none.

### Limits, cost and failures

- **Daily cap:** `AI_QUALIFICATION_DAILY_CAP` (default 100) runs started
  per UTC day. Beyond it, submissions stay queued for the next day.
- **Per request:** at most 8,000 output tokens, effort `low`, 60 seconds
  (`AI_QUALIFICATION_TIMEOUT_SECONDS`).
- **Cost:** with Haiku 5.5 ($0.10 per million input tokens, $0.50 per
  million output), one submission is a few thousand tokens each way,
  about $0.002; the default cap bounds the worst day at about $0.20.
- **Retries with backoff:** a timeout, a rate limit, a server error or an
  invalid reply is tried again after a wait of 1 minute, then 5, then 25
  (five times longer each time), up to `AI_QUALIFICATION_MAX_ATTEMPTS`
  (default 3) attempts in all; then the row is `failed`. A refusal or a request the provider rejects (bad key, bad
  request) fails at once. Failed rows keep their error code; an admin can
  re-run them.
- **Status on the record:** Queued, Running, Done, Failed or Turned off.

### Storage (migrations 0021 and 0022)

- `submission_qualifications`: one row per submission: status, run number,
  attempts, next attempt, queued, started and finished times, the last
  error code, prompt version, model, suggested type (with its kind,
  composite foreign key to `submission_types`), its reason, advice and
  discard reason.
- `submission_expertise_suggestions`: the suggested expertise of each run
  (submission, run, position 1–3, expertise, reason). A new run adds rows;
  nothing is deleted (ADR 017).
- 0021 is generated by drizzle-kit; 0022 is a custom migration that adds
  the permission `feedback.qualify` and grants it to Rootadmin, Admin and
  Moderation, like 0017.

### History

- **A run** is one "updated" event by **AI qualification** (an automation,
  never an account): the AI fields before and after, and a note with the
  model and prompt version.
- **An accepted suggestion** is the admin's own "updated" event, noting
  which suggestion was accepted.

## Consequences

- The admins get a reading of each submission within a minute or two, in
  English, without anything being decided for them.
- A provider outage or a spent cap leaves submissions queued, never lost;
  the visitor never notices.
- Changing the provider later means one new adapter behind
  `QualificationProvider`; the prompts, storage and screens stay.
- The bot score column stays in the schema, unused, until the client
  decides whether a paid bot score is wanted (Q7).
