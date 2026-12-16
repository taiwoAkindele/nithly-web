# Step 3H remediation and final frontend acceptance report

December 15, 2026 · Synthetic frontend · Ready for review · Step 4 not started

## 1. Executive assessment

The approved remediation is complete for H-01 to H-06 and H-09 to H-11. H-08 is partly resolved: Reminders no longer re-derives its maintenance view on every open, but repeat opens are still 120–200 ms against the 100 ms goal. H-07 remains a deferred production dependency.

Verification found and fixed nine further defects (section 4). Across four browser engines the core journey passes. Chrome reports no automated accessibility violations in 114 combinations of state, width and theme.

Three things still limit acceptance:

- **Test runs.** The final two clean runs of the full suite are recorded in section 16. Runs made while another project's browser tests loaded the machine to 100% CPU failed with timeouts, so they are reported but not counted.
- **Manual testing.** No screen reader or physical device was available. Section 21 names the gate for each.
- **Slower devices.** Search under 4× CPU slowdown is 159–570 ms. That is a risk to the separate mobile objective, not a measured device result.

The frontend is ready for Step 3 review. It is not proof of production security: authoritative enforcement remains subject to R0, R1 and R2. [Audit](STEP-3H-AUDIT.md) · [Integration inventory](STEP-3H-INTEGRATION-INVENTORY.md)

## 2. Remediation status

| Finding | Status | What changed | Evidence |
| --- | --- | --- | --- |
| H-01 · Export test race | Resolved | The export test waits for the ready notice. The same race was found and fixed in import and in six search-palette call sites, which now wait for the palette to be ready before typing. The suite's `findBy` ceiling is 3 s; this adds no delay to passing queries. [Export test](../src/pages/account/account.test.tsx) · [Test setup](../src/test/setup.ts) | Section 16 |
| H-02 · Hover and focus contrast | Resolved | Rows with a hover background raise their secondary text to the foreground colour, using the existing `group-hover` pattern. Applied on Home, record summaries, Shared with me, vaults, getting started, packets and preparation navigation. The independent check then found the People tabs and vault item rows, also fixed, including the row's open-menu state. Existing tokens only. | Deliberate hover and focus on all 18 Home rows at 390, 1,024 and 1,440 px in both themes: no violations. Section 9 |
| H-03 · Task restoration after unlock | Resolved (tests only) | A same-account destination is remembered. Query parameters survive only for the share composer's three task shapes, and each value must be a single opaque ID. After unlock the page revalidates the contact, record, share and entry. It never picks another recipient and never turns an update into a new share. The destination is cleared on sign-out, account change, expiry and revocation. [Allowlist](../src/auth/return-to.ts) · [Session](../src/auth/session.tsx) · [Share page](../src/pages/people/SharePage.tsx) | 3 allowlist tests and 5 restore tests: valid contact, contact no longer ready, update, revoked while locked, and another account signing in. Not exercised in a browser. |
| H-04 · Notification stacking | Resolved | A new success or information notification closes earlier ones, which have already been announced. Errors are never closed by newer notifications. Closed notifications keep their exit animation, limited to the latest three. Notifications are already cleared on account change. [Toast](../src/components/ui/toast.tsx) | 4 unit tests. In Chrome at 320 and 390 px in both themes, three successive saves left exactly one notification open, inside the viewport, with no horizontal overflow |
| H-05 · Search trigger and Reminders links | Resolved | One name, “Search your records”, for the trigger, the dialog title and the input. On Home the header trigger becomes icon-only because Home has its own prominent search. The shortcut, label and focus return are unchanged. The two “All reminders” buttons became one shared link. | Overview tests; independent UI check passed |
| H-06 · Mixed lifecycles | Resolved within the approved scope | Targeted extractions only, each with tests:<br>• sharing safeguards ([safeguards](../src/sharing/safeguards.ts))<br>• received-record search ranking ([received search](../src/sharing/received-search.ts))<br>• the return-to allowlist<br>• the strict date check<br>• the shared maintenance projection<br>No new library, no rewrite and no second source of truth. Further separation follows Step 4 adapters. | Section 8 |
| H-08 · Reminders open time | Partly resolved | The maintenance view is derived once per change and shared by Home and Reminders. It belongs to the account's record service, recomputes when any input or the date changes, and is dropped on lock or account change. Completed history renders only when its section is opened. [Projection](../src/records/connected-records.tsx) | Derivation no longer appears in the profile, from about 55 ms per open. Goal not met: section 13 |
| H-09 · Zod on the Home path | Resolved | A strict calendar-date check replaces Zod's date check on the Home path. It handles leap years and month ends, rejects malformed input and uses no `Date` or time zone. Zod remains for forms and contracts. [Date check](../src/lib/calendar-date.ts) | Agrees with `z.iso.date()` exhaustively over the sample years. Home transfer −15.87 kB and one response fewer: section 11 |
| H-10 · Search status wording | Resolved | “No results”, “1 result”, “24 results”, “Showing 50 of 4,999 results”. Grouping, ranking, the cap, keyboard navigation and revalidation are unchanged. No sender names. | Owned-only, received-only, mixed and empty queries in tests and in the stress build |
| H-11 · Sharing caps | Resolved | Limits count per owning or issuing account. Receiving never uses the recipient's allowance, and receipt eviction never removes another account's receipts. History is never deleted and grants are never revoked to make room. | Boundary test fails with the old global caps restored and passes now. Production quotas: section 19 |
| H-07 · Cross-device authority | Deferred | Not simulated, as instructed | Sections 20 and 21 |

## 3. Before and after evidence

Baseline and remediated builds were measured alternately on the same machine in one session. The baseline is a clean export of commit c83f498 (Step 3G) with the same harness.

- **Browser:** Chrome 158.0.8127.108, headless, Windows 11, at 1,440 × 900, gzip loopback server.
- **Runs:** two full runs per build. Each run has 3 cold, 3 warm and 3 constrained cold-plus-warm transfer samples. Stress search uses 8 warm-up and 50 measured runs per query; each page gets 1 first open and 10 repeats.
- **Computation benchmarks:** three runs per build.

| Measure | Baseline | Remediated |
| --- | ---: | ---: |
| Usable sign-in (Resource Timing at first render) | 157.59 kB / 4 | 157.84 kB / 4 |
| Settled sign-in | 210.14 kB / 8 | 210.39 kB / 8 |
| Cumulative through unlocked Home | 294.48 kB / 38 | **278.61 kB / 37** |
| Search “joint snapshot”, median (run 1 / run 2) | 43.0 / 33.0 ms | 40.4 / 41.8 ms |
| Search with 4,999 received matches, median | 59.5 / 46.5 ms | 57.6 / 61.7 ms |
| Search with one received match, median | 24.8 / 24.1 ms | 24.0 / 26.6 ms |
| Revocation reaching open results | 27.5 / 29.6 ms | 32.3 / 27.4 ms |
| Reminders repeat open, median | 149.8 / 159.2 ms | 119.9 / 196.6 ms |
| Account switch, scripted | 578 / 674 ms | 673 / 719 ms |

Usable and settled sign-in each grew by 0.25 kB, the size of the new search wording and safeguards. The Home reduction is Zod's chunk.

Most timing differences sit inside the run-to-run spread. The second remediated run was noisier on every page, including pages this work did not touch, and it ran an extra throttled trial. So this report claims no timing improvement or regression except where the profile shows the cause (section 13).

The audit's earlier Home baseline was 292.79 kB / 37; this session's baseline export measured 294.48 kB / 38. Only same-session pairs are compared here. Full results are in the runner output and the [runner](../bench/step-3h-run.mjs).

## 4. Defects found during remediation

| Defect | Classification | Fix |
| --- | --- | --- |
| Receipt eviction could remove another account's oldest operation receipt | Correctness, Medium | Evicts only the issuing account's own receipt. [Safeguards](../src/sharing/safeguards.ts) |
| Search tests typed before the palette was ready. Two negative assertions passed vacuously. | Test reliability, Medium | Wait for the ready text, then assert |
| Import test read the vault choice before it rendered | Test reliability, Low | `findByRole` |
| A share link naming a contact who is no longer ready silently showed an empty selection | User feedback, Low | Warning notice, using the stale-update notice's pattern |
| Overview test asserted a link synchronously | Test reliability, Low | `findAllByRole` |
| Pruning closed notifications could drop every exit animation when the newest entries were errors | Correctness, Low | Keeps the latest three closed notifications; regression test |
| People tabs and vault item rows kept muted text on the hover background | Contrast, Medium (same as H-02) | Same pattern as H-02 |
| `findBy` waits of 1 s were too short for lazy routes under load | Test reliability, Low | 3 s ceiling, with no added delay |
| The browser harness pressed the search shortcut while the passkey dialog was still closing | Harness, not product | Waits until no dialog is open |

## 5. Traceability

| Requirement area | Implementation | Automated tests | Browser evidence |
| --- | --- | --- | --- |
| Passkey sign-in, unlock, lock | Auth service, session | auth-flows, account | All four engines |
| Remembered destination | return-to, session, route guards | return-to, share-restore | Not exercised |
| Unified search, owned and received | global-search, received-search | global-search, received-search, connected-journey | All four engines; stress build |
| Sharing safeguards | safeguards, sharing-service | safeguards, sharing-service | Stress build seeds 1,000 contacts and 250 shares |
| Notifications | toast | toast | Chrome at 320 and 390 px, both themes |
| Maintenance view | connected-records, use-maintenance | projections, maintenance-regression, reminders | Stress profile |
| Calendar dates | calendar-date, records model | calendar-date | Home transfer |
| Hover and focus contrast | Row components | — | Axe with deliberate hover and focus |

## 6. Cross-module journeys

| Journey | Browser | Tests |
| --- | --- | --- |
| Passkey sign-in, unlock, Home | Chrome, Edge, Firefox, WebKit at 390 and 1,440 px | auth-flows |
| Search, open a record | All four engines | global-search, connected-journey |
| Open Documents, Assets, Reminders, Instructions, Vaults, Passwords, People, Shared with me, Share information, Account, Plan, Home | All four engines | Page suites |
| Lock and unlock, ten times with 10,000 records | Chrome stress build | auth-flows |
| Revocation while a received result is open | Chrome stress build | sharing-service, sharing-journey |
| Sign out and sign in as another account; no previous data visible | Chrome stress build | auth-flows, share-restore |
| Create, link and move records; share, update, expire and revoke; invitation return; export; plan changes; attachment replacement; import | Not in a browser this step | connected-journey, sharing-lifecycle, sharing-management, account, plan, attachment-service, import |
| Resume a share task after unlock | Not in a browser | share-restore |

## 7. Account isolation and disclosure

- **Browser storage.** Only the theme key is stored. Nothing else in app code touches `localStorage`, `sessionStorage`, IndexedDB or cookies (static search; lint-enforced).
- **Broadcasts.** Cross-tab messages carry only the action and the account ID. A tab acts only on its own account. [Session](../src/auth/session.tsx)
- **URLs.** Only opaque IDs. The restored share task accepts single IDs that are 1–128 characters long. It never accepts names, emails, form contents or secrets.
- **Logs.** App code makes no console calls.
- **Account switch.** In the stress build, after switching to Casey, no Alex data was visible. Notifications and the remembered destination are cleared on account change. The maintenance projection belongs to the account's record service.

These are synthetic frontend checks, not proof of production isolation.

## 8. Architecture

The changes keep one owner for each kind of state, as listed in the inventory. The new modules are pure and small:

- `safeguards`: counting rules;
- `received-search`: ranking over a fresh, revalidated index;
- `return-to`: allowlist;
- `calendar-date`: strict parser;
- `createProjections`: latest value per input set, owned by the record provider.

No new dependency, framework or state library was added. The sharing service is still large. Splitting it further is left to Step 4, where server contracts will define the boundaries.

## 9. Accessibility

Automated checks ran in Chrome with Axe at 320, 390, 768, 1,024 and 1,440 px in both themes:

- **Coverage.** Ten states (Home, Documents, Reminders, Instructions, Vaults, People, Shared with me, Share composer, Account, Plan) plus the search dialog with results, using the WCAG 2.0, 2.1 and 2.2 A and AA tags.
- **Violations.** None in 114 runs.
- **Incomplete results, reviewed by hand:**
  - **Layered contrast.** Computed by compositing every background: the share composer is at least 4.97:1 in light and 6.89:1 in dark; search results at least 10.62:1.
  - **Keyboard hints.** Symbols only.
  - **`aria-hidden-focus`.** Radix's focus guards; containment was verified separately.
- **Hover and focus contrast.** Every Home row at 390, 1,024 and 1,440 px in both themes: no violations. The People tabs and vault item rows were fixed after this scan. Computed with the pointer over them, an inactive People tab reads 14.9:1 in light and 14.24:1 in dark, and a vault row's summary text 15.72:1 and 13.09:1.
- **Keyboard.** Thirty Tab presses on Home: every stop showed a focus indicator. Search and Add document keep focus inside while open and return it to their trigger.
  - One Add document stop showed no indicator: the calendar button inside Chrome's own date input. Browser chrome; needs a manual check.
- **Target size.**
  - Record links on Reminders are 20 px tall and pass through the spacing exception, with at least 88 px of clearance.
  - Share composer checkboxes are 16 px inside labels of 292 × 60 px that toggle them.
- **Reflow and text size.**
  - At 320 px, which is what 400% zoom of a 1,280 px window gives, nothing overflows.
  - 200% text at 1,440 px: no overflow.
  - 200% text at 390 px: the header logo, action-button rows and Account activity dates overflow. This is not a 1.4.4 or 1.4.10 failure, but it is a usability issue for large-text phone users (section 19).
- **Not performed:** screen readers, Windows high contrast, reduced-motion review and physical devices.

Automated scans do not establish WCAG 2.2 AA conformance.

## 10. Cross-browser

| Engine | Version | Journey at 390 and 1,440 px | Axe on sign-in and Home |
| --- | --- | --- | --- |
| Chrome | 158.0.8127.108 | Pass | No violations |
| Edge | 159.0.4402.55 | Pass | No violations |
| Firefox | 127.0 | Pass | No violations |
| WebKit | 27.2, Playwright build on Windows | Pass | No violations |

The first run failed the search step in Firefox and once in Edge. Cause: the harness pressed the shortcut while the passkey dialog was still closing, and the app correctly ignores shortcuts while another dialog is open. The harness now waits for the dialog to close, and both engines pass.

WebKit on Windows is not Safari, and Firefox 127 is an older installed release. Emulated widths are not devices. [Browser runner](../bench/step-3h-browsers.mjs)

## 11. Loading

- **Cold:** see section 3. The entry is 145.65 kB with `gzip -9` plus a 0.48 kB runtime, under the 205.47 kB ceiling, with no extra chunk splitting.
- **Warm, repeat visit:** one network response of 0.64 kB. Usable sign-in median 83 ms on the baseline and 115 ms remediated; unlock to Home 108 and 133 ms. These come from six samples each, with overlapping ranges.
- **Inter font.** It is the 48.27 kB difference between usable and settled sign-in. It is self-hosted, as the vault origin requires, and typography was not changed. Subsetting it is listed for Step 4 build work.

## 12. Constrained network and CPU

DevTools emulation: 150 ms round trip, 1.6 Mbps down, 750 kbps up, CPU 4× slower. Medians of six samples per build:

| Measure | Baseline | Remediated |
| --- | ---: | ---: |
| Cold, usable sign-in | 3,034 ms | 2,667 ms |
| Cold, unlock to Home | 2,685 ms | 2,159 ms |
| Warm, usable sign-in | 634 ms | 596 ms |
| Warm, unlock to Home | 901 ms | 743 ms |

The cold Home path saves one response and about 16 kB, which accounts for part of the difference. Ranges overlap: cold usable sign-in ran 2,647–3,921 ms on the baseline and 2,294–4,012 ms remediated. Emulation is not a phone.

## 13. Reminders

The profile before remediation, in an unminified stress build with 2,000 reminders, attributed about 55 ms per open to deriving the maintenance view. After the change, the derivation does not appear in the profile. The rest of each open is roughly:

| Cost | Per open |
| --- | ---: |
| React render | 36 ms |
| Commit | 25 ms |
| Heading focus forcing layout | 18 ms |
| Native style and layout | 80 ms |

That is for about 1,130 elements: four groups of up to 15 rows, each with its reminder actions. A trial that skipped layout for off-screen groups (`content-visibility`) cut the forced layout from 53 to 12 ms but did not change open times, so it was reverted.

Repeat-open medians were 120–197 ms remediated against 150–159 ms on the baseline. First opens were 215–242 ms against 202–375 ms. The 100 ms goal is not met. Reaching it needs a product decision: fewer rows per page, or rendering the later groups after the first paint.

## 14. Search under stress

5,000 owned and 5,000 received records:

| Query | Status shown | Median | p95 | Max |
| --- | --- | ---: | ---: | ---: |
| joint snapshot | 21 results | 40.4–41.8 ms | 45.1–76.1 ms | 83.6 ms |
| audit received policy | Showing 50 of 4,999 results | 57.6–61.7 ms | 66.2–108.9 ms | 113.5 ms |
| revocation beacon | 1 result | 24.0–26.6 ms | 27.2–47.4 ms | 51.1 ms |

The 200 ms desktop target is met. The mobile objective is tracked separately. Under 4× CPU slowdown (30 runs, one session), medians were 462, 570 and 159 ms, with p95 of 600, 1,075 and 300 ms. The capped received query does all its work on every keystroke. Section 19 lists the decision.

## 15. Benchmarks

The computation benchmarks ([bench/run.mjs](../bench/run.mjs)) were run three times per build, with medians across runs:

| Benchmark | Baseline | Remediated |
| --- | --- | --- |
| Search over the 5,000-item catalogue | 1.2–1.3 ms | 1.2–1.3 ms |
| Maintenance derivation | 26.2–32.0 ms | 28.1–30.3 ms |
| Entitlement resolution | 1.5–1.9 ms | 1.75–2.7 ms |
| Quota evaluation | 0.2 ms | 0.2 ms |
| Transfers | 81.3–82.1 ms | 81.2–81.75 ms |

No benchmark moved beyond run-to-run spread. Seeding the stress build took about 600 ms longer (3.5–3.8 s against 4.3–4.5 s), consistent with per-account counting scanning existing items; this happens only in the benchmark build.

The stress build differs from production in three ways, all applied to a temporary copy at build time:

- the seed runs before render;
- the synthetic upload delay is zero;
- the 200-item safeguard is raised to 2,000.

Nothing in `src` imports the seed or reads a flag for it. [Benchmark notes](../bench/README.md)

## 16. Tests

| Run | Conditions | Result |
| --- | --- | --- |
| Before the final fixes | Machine idle | 279 of 279 passed |
| Two runs | Another project's Playwright tests and Next.js server running; CPU at 100% | Failed with test timeouts and test workers that couldn't start: 6 and then 5 failures (the second run also spanned a sleep) |
| Two runs after the wait ceiling | Same outside load; files edited during the first run | 23 and 7 failures, all timeouts, worker start-up or lazy headings. No behavioural assertion failed. The new notification test passes alone. |
| Final run 1 | See below | Pending |
| Final run 2 | See below | Pending |

Static checks on the final source:

- typecheck passes;
- lint passes with no warnings;
- Prettier reports every file formatted;
- `git diff --check` reports no whitespace problems;
- production build passes.

## 17. Documentation

- **Audit:** H-08 to H-11 and the performance section ([audit](STEP-3H-AUDIT.md)).
- **Integration inventory:** finalized ([inventory](STEP-3H-INTEGRATION-INVENTORY.md)).
- **Bench README:** the transfer, constrained, stress, profiling and browser runners.
- **Code comments:** the safeguards and allowlist modules carry their rules.

PRD, SAD and SEC are unchanged, and no approved security requirement changed.

## 18. Integration inventory

The [integration inventory](STEP-3H-INTEGRATION-INVENTORY.md) is the reviewable deliverable. For each of the thirteen services it records:

- responsibilities, scope, and inputs and outputs;
- canonical state, lifecycle and errors;
- cancellation and idempotency;
- dependencies and tests;
- production replacement, open decisions and security gates.

It also lists the components that depend on synthetic details, each with a proposed boundary, and the recommended integration order. It defines no endpoints, schemas, cryptographic protocols or recovery procedures.

## 19. Unresolved decisions

| Decision | Impact | Owner | Milestone |
| --- | --- | --- | --- |
| Production quotas for contacts, pending invitations, active shares and retained history | Synthetic caps of 200 are not commercial limits | Product and backend | Step 4 contracts |
| Reminders page shape: rows per page, or progressive rendering of later groups | 100 ms goal not met (H-08) | Product and frontend | Before Step 4 UI integration |
| Search on slower devices: debounce, incremental filtering or a server-side received index | 4× CPU medians up to 570 ms | Frontend and backend | Step 4, with the received-grant design under R2 |
| Large-text layout on phones: wrapping for header and action rows | Horizontal scroll at 200% text at 390 px | Frontend | Pre-release accessibility pass |
| Inter font subsetting | 48 kB on sign-in | Frontend build | Step 4 |

## 20. Deferred requirements

These remain outside Step 3:

- H-07: authoritative cross-device state;
- backend and real authentication;
- WebAuthn and cryptography (R0);
- payments, and notification delivery;
- family features and emergency access.

None was simulated as complete.

## 21. Gates

| Gate | Status | Risk if skipped |
| --- | --- | --- |
| Screen reader pass (NVDA or JAWS and VoiceOver) on core flows | Not performed: none available | Announcements and dialog behaviour unverified by users of assistive technology |
| Physical iOS Safari and Android Chrome | Not performed | Touch, viewport and font behaviour unverified |
| Safari on macOS | Not performed: WebKit build only | Engine differences in dialogs and date inputs |
| Two clean full-suite runs | Section 16 | Timing-sensitive regressions |
| R0, R1 and R2 security reviews | Pending, by design | No real cryptography or enforcement exists |
| H-07 server enforcement tests | Step 4 | Revocation and deletion across devices |

## 22. Recommended Step 4 order

The order is set out in the [integration inventory](STEP-3H-INTEGRATION-INVENTORY.md#recommended-integration-order):

1. identity, sessions and vault ownership, with R0 before any unlock or envelope work;
2. encrypted records, links and attachments;
3. reminders and delivery metadata;
4. invitations and grants under R2;
5. export, restore and closure;
6. subscriptions.

H-07's server enforcement tests run through every step.

## 23. Readiness

The Step 3 frontend is ready for review as a synthetic product, subject to:

- the final clean test runs in section 16;
- the open decisions in section 19;
- the gates in section 21.

Step 4 has not begun and waits for acceptance of this report.
