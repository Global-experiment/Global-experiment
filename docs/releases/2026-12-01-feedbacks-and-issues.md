# Feedbacks and issues — December 2026

What visitors send from **Send feedback** and **Report issue** is now saved,
and the admins read and qualify it in the admin. The admin menu follows the
Desktop menu design, and leaving a page with changes you haven't submitted
now asks what to do. Cards OPS-20, OPS-21, OPS-84, OPS-145, OPS-132 and
OPS-104.

## On the website: Send feedback and Report issue (OPS-20, OPS-21)

The two forms now send what the visitor writes. Before, they were only
drafts kept in the browser.
- **Sending:** the visitor picks one or more types, writes up to 5,000
  characters and presses Send. They see "Feedback sent" or "Issue reported".
  If sending fails, the text stays, with a plain reason ("too many sends",
  "the check failed", "sending isn't available").
- **The bot check:** Cloudflare Turnstile checks that a person is sending. It
  shows nothing unless Cloudflare asks the visitor to tick a box, and
  Cloudflare is contacted only when the visitor presses Send.
- **What's kept:** the text, the types, the page it was sent from and the
  browser's language. No IP address or other identifier of the sender is
  stored.
- **Limits:** 10 sends per 15 minutes from one connection.

## In the admin: Feedbacks and issues (OPS-20, OPS-21)

**Feedbacks and issues** is in the menu, after Home.

**The list** (Figma p8) has three tabs: All submissions, Feedback and
Issues. The Archived view is behind "+1". You can search the text, sort by
newest first or by significance, and filter by type, status ("is empty" for
new ones) or feedback/issue type.

**A submission** (p9 Issue, p10 Feedback) shows three groups:
- **What was sent:** the text, when, and what the visitor picked.
- **The qualification:** Type (Feedback or Issue, which you can change),
  the feedback or issue type, Expertise (up to 10), Status (Roadmap item or
  Discarded), Significance score (0 to 10, one decimal, like 8.2) and a
  Decision comment.
- **Where it came from:** the page, the language and the submission's
  number.

One **Submit changes** saves everything at once, as one event in the
submission's History. Archive and Restore are under **More options**;
nothing is deleted. The translation, the bot score and the AI fields stay
empty until the automatic qualification comes (next on the roadmap).

**New submission** opens the website's Send feedback or Report issue form,
so an admin can send one the same way a visitor does.

## Report issue and Send feedback from the History (OPS-84)

Every event in the History, on the History page and on every record, has a
**⋮** menu with **Report issue** and **Send feedback**. It opens the
website's form with that event as the page it's about, so the submission
points back to it.

## Leaving with unsaved changes (OPS-145)

If you leave a page with changes you haven't submitted (the menu, Back, a
linked record), a window asks what to do:
- **Submit changes:** saves, then goes where you clicked. If something needs
  fixing first, you stay on the page and see what.
- **Discard changes:** leaves without saving.
- **Stay:** keeps you on the page with your changes. Esc does the same.

This works on every record and in Profile settings. Closing or reloading
the browser tab still shows the browser's own question.

## The menu and profile pictures (OPS-132)

**The menu** follows the Desktop menu design: one list of the modules that
are live, each listed once, with no "Coming soon" rows. A new module (like
Feedbacks and issues today) appears when it goes live.
- **Collapsed:** the menu is a narrow rail, and the user card shows your
  picture only.
- **Expanded:** the user card shows your picture, your name and Sign out.
- The table header no longer covers the menu's border.
- The keyboard focus outline is now fully visible on every menu row.

**Profile pictures:** an account without a photo shows a circle with the
first letter of its name, everywhere a picture appears (the menu, Accounts,
Profile settings, the History and "Created by" / "Last edited by").

## Documentation for developers (OPS-104)

The architecture overview and the roadmap describe the system as it is now,
including a new decision record on one identity for participants and admins
and one on the menu showing live modules only.

## To confirm

- **Privacy text:** it should name Cloudflare Turnstile as the bot check
  (your or the lawyers' decision).
- **Screens without a Figma design**, built like the other admin screens.
  Please confirm or send a design:
  - the New submission menu;
  - the list columns after "AI comment";
  - the "Sent as" row;
  - Archive in More options rather than an "Archived" status;
  - the unsaved-changes window;
  - the ⋮ menu on record History events.
