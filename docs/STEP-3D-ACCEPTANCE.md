# Step 3D acceptance report

December 12, 2026 · Synthetic frontend · Ready for review

Step 3D adds a generic email preview, simulated success and failure, and retry. Email reminders start off. The preview is available while email is off, and both simulations require opt-in. The subject and body are fixed strings. The simulation uses an in-memory preference and an unlocked session and performs no delivery.

## Browser and visual verification

The production build ran in desktop Chrome 158.0.8127.108 on Windows at **320 × 720**, **390 × 844**, and **1,440 × 900**, each in dark and light themes. The main pages and dialog panels stayed within the viewport width. The taller mobile forms scroll inside the dialog.

| Step | Result |
| --- | --- |
| 1. Home | Due items and upcoming dates share a consistent card layout. Each card shows up to eight items and links to the full Reminders view. |
| 2. Reminders | Add reminder leads the page. Complete and Snooze stay visible on each occurrence. The action menu contains rescheduling, dismissal, editing and deletion. |
| 3. Add reminder | Record search takes initial focus. Validation identifies and focuses the field requiring attention. |
| 4. Record-linked editor | Schedule type, lead time and computed reminder date remain readable from the linked record. |
| 5. Notification preferences | The in-app and email settings make consent visible. |
| 6. Email preview | Failure presents an inline error and retry. Opting out leaves a read-only preview. |

The audit found a 4.47:1 hover contrast ratio in the dark record picker, a desktop search label mismatch from the shortcut text, a duplicate desktop logo in light theme, and toasts that could cover controls in a mobile dialog. The picker now uses the stronger foreground on hover, the shortcut sits beside the search button while retaining its keyboard binding, the header hides the mobile logo at desktop widths, and relevant dialogs layer above prior toasts. At 320 px the occurrence row prioritizes its visible action labels and omits the decorative action icons to fit the full set of controls.

## Accessibility

Axe 4.14.1 reported **zero violations across 40 scans** on the production build with WCAG 2.0, 2.1 and 2.2 A/AA rule tags. The audit included viewport and dialog sizing, keyboard focus, and browser errors.

The keyboard run verified visible 2 px focus outlines, dialog entry focus and Tab containment, Escape returning to the originating control, validation focus, arrow-key menu navigation, keyboard save for record-linked creation and schedule editing, and focus after completing an occurrence. Notification results use a live status for success and a live alert for failure. The cross-tab lock listener closed an open reminder editor.

Axe marked focus checks incomplete in 20 modal scans and contrast checks incomplete in 11 scans with layered or focused content. Keyboard checks confirmed that focus stayed inside the tested dialogs and returned after dismissal. Spot checks of the theme tokens put muted text on raised panels at 5.71:1 dark and 4.97:1 light, and focus outlines on the same panels at 4.76:1 dark and 5.27:1 light. The corrected dark picker hover text measured 10.46:1. The failure and success text on the preview panel each exceeded 5:1 in both themes.

## Functional acceptance

| Scenario | Evidence |
| --- | --- |
| Passport expiry and relative reminders | A passport with a leap-day expiry supports separate on-expiry, 30-days-before and fixed schedules. An identical relative rule is rejected. Completing the reminder leaves the passport expiry in place. |
| Source date edits, removal and restoration | Moving an expiry recomputes the relative occurrence and rejects a stale action. Clearing the date pauses the schedule. Restoring a previously completed source date preserves its history. Chrome also exercised creating a linked reminder and clearing the document date through its editor. |
| Insurance renewal and attachments | Completing the due occurrence leaves the expiry and original attachment in place. Replacing the file retains version 1 alongside version 2. Updating the insurance expiry separately produces the new relative occurrence and preserves both histories. |
| Recurrence, late completion, snooze and reschedule | The January 31 monthly series advances to February 29 in a leap year. Snoozing changes when it resurfaces. Rescheduling changes that occurrence's due date. Late completion records a single completion, two skipped repeats and the next May 31 occurrence on the original cadence. Non-leap month-end clamping also passed. |
| Overlap and suggestions | A derived expiry and several same-day reminders share a row while retaining distinct occurrence actions. The renewal suggestion remains, with the redundant Set reminder prompt suppressed. |
| Emergency packet, movement and deletion | Moving a document carries its reminder and leaves an unavailable entry in the original packet. The maintenance projection exposes the packet issue. Old-vault actions fail and deleting the document removes its reminder. |
| Local midnight and timezone changes | A clock test advances through local midnight on February 29 without a focus event or reload. Chrome changed the same fixed-date reminder from Today in Lagos to Upcoming in Los Angeles at the same instant, then to Today at Los Angeles midnight and Overdue at Tokyo midnight. The saved date stayed fixed. |
| Lock and session invalidation | An aborted unlocked signal rejects saving, completing and deleting. Chrome dispatched the app's lock broadcast and verified that the open editor closed and the unlock screen replaced the protected workspace. |
| Notification opt-in and opt-out | Email starts off. Chrome changed consent by keyboard, inspected the generic preview, exercised failure and retry, and confirmed simulation controls disappear after opting out. The original automated journey covers the default-off state and explicit opt-in. |

[Schedule tests](../src/reminders/schedule.test.ts) · [Reminders journeys](../src/pages/reminders/reminders.test.tsx)

## Bundle and transfer

The production entry is **163.19 kB gzip**, down from **205.29 kB**. The **205.47 kB** ceiling is unchanged, with **42.28 kB** of remaining space. The uncompressed entry is approximately **518 kB**, so Vite still reports its existing chunk warning.

The unlocked shell, Vaults, People and the locked and unlocked Account routes now load on demand. Notification preferences use the shared settings layout without loading the full Account route. Home's record date field no longer brings in reminder actions and the reminder editor. The production graph still shares React, routing, tokens and the active screen's UI primitives. The catalog is built in the unlocked shell. Home brings in the existing credential and record forms when it opens. The maintenance projection runs on Home and Reminders.

The traffic captures use Chrome with the cache disabled on a loopback HTTP server. That server gzips HTML, CSS, JavaScript and SVG and serves WOFF2 as-is. The totals include document, requests for scripts and styles, logos, favicons and the active font subset. HTTP response bytes include headers. The separate Vite entry figures use Vite's own gzip settings.

| Path | Before, compressed bodies / HTTP response bytes | Final, compressed bodies / HTTP response bytes |
| --- | ---: | ---: |
| Cold load through usable sign-in | 265.43 / 267.07 kB across 8 responses | **224.07 / 225.92 kB** across 9 responses |
| Cumulative cold load through unlocked Home | 278.28 / 280.80 kB across 12 responses | **272.22 / 278.69 kB** across 30 responses |

The full path transfers 2.11 kB fewer bytes including headers. The lazy routes increase the request count, so higher-latency and mobile network behavior still needs device testing.

## Performance

| Computational benchmark | Before, median / p95 | Final, median / p95 |
| --- | ---: | ---: |
| Search, 5,000 mixed records and a 50-result cap | 0.85 / 1.50 ms | **0.60 / 1.80 ms** |
| Maintenance, same 5,000 records and 2,000 reminders | 25.85 / 50.50 ms | **21.95 / 30.80 ms** |

The search rerun uses the established Step 3C protocol of eight warm-ups, 50 measured queries and the 50-result cap. It remains within the 200 ms desktop target. The maintenance dataset uses two synthetic vaults with 1,250 credentials, 1,250 documents, 1,250 assets, 1,000 instructions and 250 packets. It includes weekly, monthly, date-linked and one-time reminders, completion history, unavailable packet entries, and review and expiry dates around a fixed date. It projects 3,841 attention rows, 3,521 suggestions, 400 history entries and 44 paused schedules. The view now associates date suggestions with their rows directly, groups rows in one pass and avoids unnecessary date work for fixed schedules. These timings exclude catalog setup, browser rendering, navigation and network.

The separate UI stress run seeded the mixed dataset through the demo adapters and then opened the actual development screens in Chrome at 1,440 px. It measured from a warm navigation or action to the resulting DOM and two animation frames, with no throttling. Ten measured navigations followed two warm-ups. Home rendered **16** maintenance rows after the cap, down from **3,844** in the uncapped view. On the final run, Home navigation measured **132.5 ms median / 298 ms p95** and Reminders measured **509 ms median / 730 ms p95**. One Snooze interaction measured **409 ms** to open and **694 ms** to submit and paint the result. The uncapped run observed **3,600.5 ms median / 4,160 ms p95** on Home and overlapped another browser check, so its timings are directional. These stress timings include React development overhead and browser work.

## Regression and readiness

- During acceptance, the suite passed **173 tests across 26 files** in **138.21 seconds** with two Vitest workers, including five temporary acceptance tests and the existing Step 2, 3A, 3B and 3C tests. The working tree now retains the original test files, with the measurements summarized here.
- Typechecking, ESLint, the Prettier check, the production build and the Git whitespace check passed.
- The jsdom suite prints its existing canvas warning during automated accessibility checks. The browser Axe runs used Chrome's rendering engine.

The workspace, preferences, and notification outcomes remain synthetic and reset on refresh. The browser evidence covers desktop Chrome with emulated viewport sizes. Physical devices, other browser engines and live assistive-technology testing are outside this run. Automated Axe results and the limited manual contrast checks describe the tested states. The mixed-workspace UI stress run still shows perceptible interaction latency in the development build. There is no production delivery, background job, timezone-aware dispatch or backend integration to verify.

Step 3D is ready for review. Step 3E remains gated on Step 3D acceptance.

