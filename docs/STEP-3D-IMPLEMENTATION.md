# Step 3D implementation report — Reminders and maintenance

For the follow-up implementation, test evidence and current readiness, see the [Step 3D acceptance report](STEP-3D-ACCEPTANCE.md).

## What is implemented

| Journey | Behaviour |
| --- | --- |
| Add a reminder | Add a reminder from a record, or from Reminders by searching for the associated record. Choose a fixed date with an optional note. A fixed reminder can repeat weekly, monthly, quarterly, yearly or at a custom interval of 1–52 weeks or 1–24 months. |
| Follow a record date | On a document with an expiry date, or an asset or instruction with a review date, a reminder can follow that date with a lead time of up to 365 days or 12 months. Editing the record date moves the reminder. Clearing it pauses the schedule until the date returns. |
| Act on an occurrence | Complete, dismiss, snooze to a later day, reschedule one occurrence, edit the schedule, or delete the occurrence or the whole schedule. Completing a repeating schedule advances it to the next future occurrence, and the history records how many occurrences were skipped. |
| Reminders view | `/reminders` groups attention rows into Overdue, Today, Upcoming (the next 30 days) and Later. Paused schedules, maintenance suggestions and a collapsed list of completed and dismissed occurrences follow. Each list shows 15 rows per page. The view is in the sidebar after Assets. |
| Maintenance suggestions | Local, dismissible prompts for documents nearing or past expiry, records due for review, emergency packets with unavailable members, and credentials with password-health findings. A date suggestion offers to add a reminder when none covers the date. Dismissals last until the page reloads. |
| Home | Needs attention shows overdue and today's rows. Upcoming shows later rows. Both read the same maintenance view as Reminders, so repeating, date-linked and snoozed reminders appear on Home. Paused schedules don't. A reminder on the same day as an expiry or review keeps the existing combined row and its "Reminder set" line. Each section links to Reminders. |
| Notification preferences | `/account/reminder-notifications`, reachable from Reminders and from Account › Preferences. In-app reminders are always on. Email reminders are off by default and require an explicit opt-in. The page states that an email would say only that a reminder is due, never record names, dates or notes. |

## Architecture and lifecycle

- `src/reminders/` holds the date and recurrence rules (`schedule.ts`), commands (`commands.ts`), the maintenance projection shared by Home and Reminders (`maintenance.ts`, `use-maintenance.ts`), and the editor and action components.
- Reminders remain in the connected-record state. Optional fields extend a reminder with its timing, the next occurrence, a revision, one pending occurrence change (snooze or reschedule) and its history. Reminders without these fields behave as one-time reminders.
- `recordService.replaceReminder(previous, next)` is the single write path, replacing `completeReminder` and `deleteReminder`. A write checks that the reminder being replaced is still the live one, so an edit started from stale state fails with a message to reopen.
- Commands require the unlocked-session signal and a resolvable record. Moving a record carries its reminders. Deleting a record or vault removes them, as before.
- Calendar dates are date-only strings computed in UTC, with no timezone conversion. Month arithmetic clamps to the last day of shorter months (31 January plus one month is 28 or 29 February).
- The `/reminders` and notification preferences routes load independently of the initial JavaScript entry.

## Provisional integration contracts

The notification preference sits in an in-memory store and sends nothing. Background delivery still needs the Reminder and Notification Privacy Specification ([implementation plan](IMPLEMENTATION-PLAN.md#m05--proactive-maintenance-and-reminders)), plus durable jobs, provider adapters and the metadata budget in the [gap analysis](DIGITAL-LIFE-GAP-ANALYSIS.md). That budget covers the opaque schedule ID, next eligible send time, channel and consent, with record titles, dates and notes kept encrypted.

## Automated verification

`pnpm test --maxWorkers=2` passed **168 tests across 25 files** in **148.75 seconds**, including the Step 2, 3A, 3B and 3C regressions. The suite previously passed 161 tests across 23 files.

`pnpm typecheck`, `pnpm lint`, `pnpm format:check`, the Vite production build and `git diff --check` passed.

- The [schedule tests](../src/reminders/schedule.test.ts) cover month-end clamping, one-time completion and history, a monthly series catching up past missed occurrences, date-linked reminders following and pausing with the record date, and snooze limits.
- The [reminders journeys](../src/pages/reminders/reminders.test.tsx) cover a reminder due today on Home, opening Reminders from the sidebar, completing the reminder into history, and opting in to email reminders.
- The sidebar test now expects the Reminders entry. The record, preparation and attachment journeys passed unchanged against the new reminder UI.

The production entry is **205.29 kB gzip**, up from **204.90 kB** at Step 3C and **0.18 kB** below the **205.47 kB** ceiling. Vite still emits its existing minified chunk size warning.

## Limitations and readiness

Reminders, dismissals and the notification preference are in-memory demo state and reset on refresh. No email or background notification is sent. Snooze and reschedule apply to one occurrence. Dates carry no timezone, so the timezone and daylight-saving cases in M05 remain open until delivery exists.

This step has no browser, viewport, axe or performance evidence yet. The 320 px, 390 px and 1,440 px layouts in both themes, keyboard paths and a warm benchmark of the maintenance view need the same checks Step 3C ran. Step 3D is ready for review once those checks pass.
