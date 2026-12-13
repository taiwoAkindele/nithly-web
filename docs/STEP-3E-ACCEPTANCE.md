# Step 3E acceptance report

December 12, 2026 · Synthetic frontend · Ready for review

Step 3E adds Trusted People and selective sharing to the People destination: private contacts, simulated invitations, a share composer with a recipient-format review, Shared by me, and a separate recipient workspace with Shared with me. Shares are immutable snapshots of explicitly selected records, fields and attachment versions. Contacts, invitations, grants and snapshots live in memory for the demo runtime only. There is no cryptography, no new HTTP endpoint and no browser persistence. [Plan](STEP-3E-PLAN.md) · [M06](IMPLEMENTATION-PLAN.md#m06--narrow-trusted-selective-sharing)

## Browser and visual verification

The production build ran in headless Chrome 158.0.8127.108 on Windows at **320 × 720**, **390 × 844** and **1,440 × 900**, each in dark and light themes. A script drove the app over the DevTools protocol. The viewports were emulated; no physical device was tested. Chrome logged no console errors or exceptions. The page width and every open dialog stayed within the viewport at every size.

| Step | Result |
| --- | --- |
| 1. Owner sign-in and unlock | Placeholder passkey and master password lead to Home. |
| 2. Add trusted person | The contact appears with an Invite action. No access is granted. |
| 3. Create demo invitation | The review dialog states that acceptance shares nothing and no email is sent. The invitation link uses an opaque ID. |
| 4. Invitation handoff | The landing names the sender. The intended account signs in through the labelled demo form and accepts. Shared with me is empty after acceptance. |
| 5. Share across searches | The owner signs back in, which keeps the demo state, and selects the passport and the hatchback from two different searches. The count reads 2 selected and focus moves to the Review sharing heading. Confirming leads to Shared by me. |
| 6. Recipient retrieval and search | The recipient opens the passport through a grant-scoped route. Searching "hatch" shows a single Shared with me group. |
| 7. Route separation | Opening `/vaults` as the recipient redirects to `/received`. The recipient shell has no owner navigation. |
| 8. Lock | Locking replaces the open record with the recipient unlock screen. The record title is no longer in the page. |
| 9. Revocation | The labelled Revoke access confirmation ends the share, and Shared by me shows it as revoked. |
| 10. Home attention | After a simulated verification change, Home shows Sharing needs attention with a link to People. |
| 11. Revoked URL | The recipient's previously opened record URL shows the generic Shared information unavailable state. The withdrawn title is not shown. |

## Accessibility

Axe 4.14.1 ran **108 scans** on the production build with WCAG 2.0, 2.1 and 2.2 A/AA rule tags: 18 states × 3 viewports × 2 themes. The states were Trusted People (empty and pending), the Add trusted person and Create demo invitation dialogs, both invitation landings, the composer with two selections, the review, Shared by me (active and revoked), the Revoke access dialog, the recipient list (empty and populated), the recipient record, recipient search, the recipient lock screen, Home with the sharing alert and a revoked record URL.

The first run found **two contrast failures** in reused components, in 9 of the 108 scans:

- **Selected picker rows, light theme:** secondary text measured 4.40:1 on the selected-row background. The row style came from the committed link picker, which Step 3E reuses in the share composer.
- **Highlighted search result, both themes:** the secondary line measured 4.47:1 dark and 4.40:1 light. The same result row serves owner search, which very likely had the same failure. Step 3D's scans probably didn't catch it because no result was highlighted.

Both now switch to the foreground colour on hover, selection or highlight, as the Step 3D reminder picker does. The corrected text measures **10.46:1** dark and **15.72:1** light. The rerun reported **zero violations across all 108 scans**. [Record choice](../src/records/record-choice.tsx) · [Search](../src/layouts/global-search.tsx)

Axe marked `aria-hidden-focus` incomplete in 24 modal scans and `color-contrast` incomplete in 15 scans with layered content, the same categories as Step 3D. The keyboard checks covered three pages:

- **Trusted People, Share composer and recipient Shared with me:** every Tab stop showed a 2 px focus outline.
- **Review:** the heading took focus on entry.
- **Revoke access dialog:** Escape returned focus to the button that opened it.

## Functional acceptance

| Scenario | Evidence |
| --- | --- |
| A–B. Contacts and invitations | Contacts exist independently of access. The tests cover pending, resent, cancelled, declined, accepted and expired invitations. Resending replaces the previous ID. A repeated successful accept returns the same result, while wrong-account accepts and retries after a final state are rejected. The browser journey and a UI test exercise the handoff, including an unknown email and the wrong demo account. |
| C. Single attachment version | Only the selected retained version is readable. Other versions and the original filename are absent from the recipient projection. |
| D. Asset with private links | Notes, tags, location and linked records are excluded. A reference number appears only when selected. |
| E. Records across searches | The UI journey and the browser run keep selections while the search changes, then share both records. |
| F. Packet members | Packet purpose and instruction text require review. Only explicitly selected eligible members appear, credentials are ineligible, and an independently granted member stays reachable after the packet is deleted. |
| G. Snapshot stability and updates | Source edits and later packet membership leave the issued snapshot unchanged and flag the change to the owner. An update re-validates before replacing the earlier scope, keeps unrelated entries, and cannot extend expiry. |
| H. Revoke and expire | Revoking with a stale revision is rejected. Revocation leaves the source record in the owner's vault. The recipient archive shows only sender and status. A share expiring while its record is open replaces the page with the unavailable state in the UI. |
| I. Exact versions and replacement | Replacement and removal require confirmation of the affected shares. A replacement queued before another grant is rejected. The authorized version stays readable until it is evicted or removed, after which the other shared fields remain. |
| J. Move and delete | Moving a record suspends its grant. Deleting a vault ends access to its records and preserves a grant from another vault, so the owner sees the share as partial. |
| K. Verification and cross-account references | A verification change suspends grants and blocks new previews. Restoring readiness requires an explicit reissue. Owner, other-recipient, guessed and private-ID references all resolve to nothing. Reusing an operation ID with different input, a past expiry and a forged preview are rejected. |
| L. Lock, sign-out and account switching | An aborted session signal clears recipient reads and search. In the UI, locking hides the open record and signing out returns to sign-in. The owner is redirected away from recipient routes, and the recipient away from owner routes. |

[Service tests](../src/sharing/sharing-service.test.ts) · [Selection journey](../src/pages/people/sharing-journey.test.tsx) · [Lifecycle journeys](../src/pages/people/sharing-lifecycle.test.tsx)

## Tests and checks

The suite has **194 tests in 29 files**. The retained Step 3D baseline was 168 tests (173 minus the five temporary ones). Three consecutive full runs passed. Typecheck, lint, the Prettier check and the production build all pass.

Two existing tests failed intermittently under full-suite load: the import template test and the shell's open-a-vault test. In both, the page heading also renders while vaults are still loading, and the test looked up a control synchronously after finding the heading. Both now wait for the loaded control, as the neighbouring tests do. No application code changed for these.

## Performance

The workloads ran under Vitest on Node 24 on the development machine, with 8 warm-up iterations and 50 measured (5 and 40 for the sharing workloads). The figures cover computation only; rendering, selection and attachment interaction were not timed.

| Workload | Step 3E | Step 3D |
| --- | ---: | ---: |
| Search, 5,000 records, p95 | 0.8–3.6 ms across 7 runs | 1.8 ms |
| Maintenance, 5,000 records and 2,000 reminders, median | 26.4–32.0 ms across 7 runs | — |
| Maintenance, p95 | 33.3–58.2 ms across 7 runs | 30.8 ms |

Step 3E doesn't change the search or maintenance code. The medians are consistent from run to run, while p95 varies widely, so the spread looks like machine variance rather than a regression. Physical-device timing is still needed to confirm parity with 30.8 ms.

Sharing workload: one recipient holding 5,000 entries across 100 shares of 50 records each.

| Operation | Median | p95 |
| --- | ---: | ---: |
| Preview and issue a 50-record share | 1.49 ms | 3.67 ms |
| Recipient search index | 5.58 ms | 7.68 ms |
| Recipient list projection | 11.83 ms | 18.57 ms |
| Resolve one received record | 0.03 ms | 0.07 ms |
| Received search, 50-result cap | 1.93 ms | 2.63 ms |
| Owner's Shared by me projection | 11.38 ms | 16.95 ms |
| Sharing impact for 5,000 records | 5.58 ms | 6.18 ms |

## Bundle and transfer

The production entry is **164.36 kB gzip**, up 1.17 kB from Step 3D's 163.19 kB. The **205.47 kB** ceiling is unchanged, with **41.11 kB** of room left. The uncompressed entry is 522.45 kB, so Vite still reports its existing chunk warning. The People, composer, invitation and recipient routes load on demand. The sharing service loads with the unlocked shell, because the existing record, attachment and vault mutation boundaries check sharing impact.

The captures follow the Step 3D method:

- Chrome with the cache disabled, on a loopback HTTP server.
- The server gzips HTML, CSS, JavaScript and SVG and serves WOFF2 as-is.
- HTTP response bytes include headers.

| Path | Step 3D, compressed bodies / HTTP response bytes | Step 3E, compressed bodies / HTTP response bytes |
| --- | ---: | ---: |
| Cold load through usable sign-in | 224.07 / 225.92 kB across 9 responses | **224.55 / 226.20 kB** across 8 responses |
| Cumulative cold load through unlocked Home | 272.22 / 278.69 kB across 30 responses | **273.14 / 279.62 kB** across 30 responses |

Headless Chrome made one fewer request on the sign-in path than the Step 3D capture. Higher-latency and mobile network behaviour still needs device testing.

## Open items

- **Decisions:** the plan's Section 8 decisions were approved at acceptance review. See the [addendum](#addendum--acceptance-refinements).
- **Production dependencies:** production identity, recipient encryption, key distribution, revocation enforcement and retention depend on R2 approval and backend contracts.

## Addendum — acceptance refinements

December 13, 2026 · Synthetic frontend · Ready for review

This addendum responds to the Step 3E acceptance review. It covers the refinements, the approved decisions and a fresh round of verification. Everything below is synthetic and frontend-only. Passing authorization tests in this demo is not evidence of production security.

### 1. Refinements completed

- **Contact removal:** the dialog now names each affected recipient and record and offers two labelled, described choices. **Remove contact and revoke access** is selected by default. The confirmation becomes stale if the affected access changes while the dialog is open. The result is announced in every case. Shares kept after removal are marked **Removed from Trusted People** in Shared by me.
- **Shared updated information:** the result message says whether the earlier version was replaced or kept. A stale confirmation returns to selection, so the owner must make a new preview.
- **Vault sharing:** the remaining prototype vault-membership data and misleading copy are removed (section 6).
- **Plain language:** sharing screens no longer use "snapshot", "authorized", "grants" or "hosted access".
- **Long shares:** Shared by me lists the first five records of a share and offers **Show all N records**. This cut the stress-scenario render time by about 60% (section 10).
- **Test reliability:** the Account tests now wait for their settings rows before using them, which fixes a load-related failure seen in the baseline run.

### 2. Approved product decisions reconciled

| Decision | Status |
| --- | --- |
| Seven-day invitation expiry | Already implemented. |
| Optional share expiry with displayed timezone | Already implemented. The browser run confirmed the timezone appears in the review. |
| Explicit selection of reference numbers and physical locations | Already implemented, per document. Assets have neither field. |
| Sensitive fields unselected by default | Already implemented. The owner's preview masks them until deliberately revealed. |
| Notes and tags excluded | Already implemented and covered by a test. |
| Attachment versions unselected by default | Already implemented. The browser run confirmed "0 selected" until the owner chooses. |
| Explicit contact-removal choices | Implemented, then refined (section 4). |
| Explicit choices when sharing updated information | Implemented, then refined (section 5). |
| Remove obsolete vault-sharing functionality | Partly done in Step 3E. Completed here (section 6). |
| Credentials and secure notes excluded | Already implemented. They are ineligible in the composer and absent from every recipient projection. |
| Universal search without sender labels | Already implemented (section 3). |

No approved decision conflicted with the implementation. One earlier plan text did: it proposed keeping access by default on contact removal. The [plan](STEP-3E-PLAN.md#8-decisions) and the [implementation plan](IMPLEMENTATION-PLAN.md#m06--narrow-trusted-selective-sharing) now record the approved decisions.

### 3. Universal search

Accepted as implemented. Owned records are grouped by vault, and received records sit in a single Shared with me group. Rows show the title, type icon and type/category label, with no sender name and no filter controls. The search icon stays in the input. Ranking, keyboard navigation and the 50-result cap are unchanged. Opening a result revalidates access, and revoked or expired entries leave the results. The browser run confirmed the Shared with me group, rows without sender names and no filter controls. The sender still appears on the Shared with me page and on each shared record.

### 4. Contact removal

| Check | Evidence |
| --- | --- |
| Remove and revoke (default) | Two UI tests and the browser run show the option selected by default. Access ends and the result is announced. An unrelated grant to another recipient stays available. |
| Remove contact only | A UI test and the browser run show access kept and the share labelled in Shared by me, where it can still be revoked. |
| Pending invitations | Both choices cancel them, which a service test covers. |
| Stale confirmation | A UI test shares another record while the dialog is open. Confirming then shows "The access affected by this removal changed" and the updated list, and nothing is removed until the owner confirms again. A service test rejects a stale token. |
| Recipient after removal | In the browser, the recipient's list is empty and a previously opened URL shows the generic unavailable state without the record title. |

### 5. Sharing updated information

Replace is the default, and both options show the earlier version in the review. A UI test covers both choices:

- **Keep both versions available:** the recipient can open the earlier and the updated version.
- **Replace the earlier version:** the earlier record becomes unavailable, while an unrelated record in the same share stays available.

The two changes commit together in one synchronous step of the in-memory model. A failed or stale replacement leaves the earlier grant intact, which service and UI tests cover. Expiry can't be extended through an update. Each update is a new share, so the earlier share stays in Shared by me as history. Nothing shares future revisions automatically.

### 6. Obsolete vault-sharing functionality

Step 3E had already removed the member list, role picker, "Shared with N" vault labels and credential-move messages. This refinement removes the rest:

- **Unused fixtures:** `sampleMembers`, `MemberRole` and `SampleMember`.
- **Vault field:** `sharedWith` on vaults, which nothing displayed. It isn't part of the API contracts.
- **Copy:** the profile dialog's "people you share vaults with" now reads "people you share information with".

A search for vault-membership, role, permission and collaboration wording found nothing else. The browser run confirmed the Vaults screen shows no membership or sharing labels. Private vault management is unchanged, and its 8 tests pass.

### 7. Owner and recipient account model

**Current synthetic limitations.**

- **Fixed identities:** the owner is the constant `demo-owner`. A recipient session carries a `recipientId`, and route guards send it to a separate `/received` workspace without the owner's vaults.
- **One owner:** contacts and shares have no owner field, because the demo has a single owner. The service decides roles by comparing actor IDs, and it refuses recipient reads from the owner ID.
- **Owner's Shared with me tab:** this shows a placeholder.

**Does this prevent the approved future experience?** No. The service already takes an explicit actor on every call and checks identities rather than screens. The assumptions are confined to the demo identity and routing layer, so no rewrite is needed now.

**Changes needed at integration:**

1. **Account identity:** use the authenticated account ID as the actor and drop the constant owner ID.
2. **Ownership checks:** give contacts and shares an owner account ID, and replace `scopeIsOwner` with an ownership check.
3. **Received access:** allow any account to read grants addressed to it, including one that also owns vaults.
4. **Navigation:** mount Shared with me inside the main shell, replacing the owner placeholder, and retire the separate recipient route guards.
5. **Search:** in one palette, keep owned groups and the Shared with me group from separate authorized sources.

**Keeping owned and received information apart.** Received information comes only from grant projections. It never enters the owner's vaults, record catalog, links, reminders or mutation paths, and it stays out of browser storage, URLs, broadcasts and logs. Opening a received reference always re-resolves it against the signed-in account. Different account owners stay strictly isolated, and consolidating navigation must not weaken these checks.

### 8. Selective disclosure and attachment-version protection

**Selective disclosure.**

- **No access from relationships:** a new contact or an accepted invitation grants nothing, which service, UI and browser checks cover.
- **Nothing extra included:** a share leaves out notes, tags, unselected location and reference fields, linked records, unselected attachments and versions, original filenames and vault IDs. Service tests check these leak markers and the vault ID.
- **Preview matches retrieval:** a new service test compares the owner's preview field by field with what the recipient retrieves, for a document with both private fields and a file version, an asset and a reviewed instruction. Both match.
- **Review before sharing text:** instruction text and packet purposes need a deliberate review before sharing.
- **Credentials:** credentials are ineligible.
- **Snapshots stay fixed:** source edits, new links and packet membership changes don't widen an issued share.

**Attachment versions.**

- **Confirmation:** replacing or removing a shared version names the affected shares and needs confirmation. The owner can cancel.
- **Stale confirmations:** a confirmation goes stale if a share changes while an upload is queued, which a test covers.
- **What the recipient keeps:** the shared version stays readable until it's evicted or removed. The other shared fields stay.
- **New versions start private:** a new test confirms a replacement version is not shared automatically.

The configurable synthetic retention of three versions is unchanged.

### 9. Regression coverage and the five temporary tests

- **Where they are:** the five temporary Step 3D acceptance tests were not lost. During Step 3E they were restored as [maintenance-regression.test.ts](../src/reminders/maintenance-regression.test.ts), but the earlier report didn't say so. Its "168 retained plus 26 new" was really 168 retained, 5 restored and 21 new sharing tests.
- **Why "temporary":** Step 3D wrote them for its acceptance run and summarized their measurements in its report. The originals were never committed, so I can't diff them against the restored file.

| Test | Original purpose | Covered elsewhere? |
| --- | --- | --- |
| Refreshes today at local midnight without a focus event | Local midnight scenario | No. |
| Merges distinct schedules into a passport event and pauses and restores a relative reminder | Passport expiry and source date edits | Partly, by schedule tests. |
| Keeps the recurrence anchor through snooze, reschedule and late completion | Recurrence and late completion | Partly, by schedule tests. |
| Carries reminders on move, flags unavailable packet entries and rejects invalidated actions | Packet, move and deletion | No. |
| Preserves insurance reminder history through independent renewal and file replacement | Insurance renewal with attachments | No. |

Three of the five scenarios have no other coverage, so the file stays as permanent regression coverage. Nothing needed restoring.

**Final count: 202 tests in 30 files.** That's 168 retained Step 3D tests, 5 restored, 21 from Step 3E and 8 added here:

- **Service tests (2):** a stale removal with kept access still manageable, and the preview matching retrieval.
- **UI journeys (6):** both removal choices, a stale removal, both update choices, a stale update and the long-share toggle.

A further assertion covers private replacement versions. No assertion was weakened and no timeout raised. The baseline run before these changes failed one Account test under load, the same failure pattern Step 3E fixed in two sibling tests. Seven Account tests now wait for their row first.

### 10. Browser interaction measurements

These timings were taken in headless Chrome 158.0.8127.108 on the development host, emulating 1,440 × 900 with no throttling. Each one runs from the user action to the resulting DOM plus two animation frames, measured inside the page.

**Ordinary use, production build.** Sample data, two recipients, a 70-byte PNG attachment.

| Interaction | Runs | Median | p95 |
| --- | ---: | ---: | ---: |
| Open share composer | 3 | 55.8 ms | 97.8 ms |
| Search records in composer | 6 | 30.2 ms | 32.3 ms |
| Select a record (selection kept across searches) | 6 | 30.0 ms | 31.0 ms |
| Open the recipient-format review | 3 | 29.3 ms | 30.6 ms |
| Confirm share | 3 | 76.3 ms | 88.7 ms |
| Open Shared by me | 5 | 29.9 ms | 30.2 ms |
| Open Shared with me | 5 | 30.7 ms | 32.4 ms |
| Open a received record | 5 | 31.1 ms | 31.8 ms |
| Load an attachment preview | 5 | 74.4 ms | 135.8 ms |
| Revoke access (confirm to updated list, including dialog close) | 1 | 196.6 ms | — |
| Recipient view after expiry (expiry instant to unavailable state) | 1 | 43 ms | — |

**Large-collection stress, development build.** Data was seeded through the app's own services, with every measured action going through the UI:

- 1,250 credentials and 3,500 documents, assets and instructions
- 100 shares of 50 records to one recipient
- a further 50-record share built from 10 searches

The figures include React development overhead.

| Interaction | Runs | Median | p95 |
| --- | ---: | ---: | ---: |
| Open share composer | 3 | 130.5 ms | 201.7 ms |
| Search records in composer | 10 | 69.5 ms | 120.3 ms |
| Select a record (50 across 10 searches, all kept) | 50 | 45.8 ms | 103.7 ms |
| Open the review of 50 records | 1 | 116.5 ms | — |
| Confirm a 50-record share | 1 | 182.1 ms | — |
| Open Shared by me, 101 shares | 5 | 211.1 ms | 229.9 ms |
| Revoke access, 101 shares | 1 | 267.8 ms | — |
| Open Shared with me, 5,050 entries | 5 | 114.9 ms | 177.4 ms |
| Open a received record | 5 | 52.3 ms | 78.6 ms |
| Received search, 5,000 entries, 50 shown | 5 | 304.3 ms | 313.5 ms |
| Owner universal search over the same catalog, for comparison | 5 | 176.8 ms | 323.7 ms |
| Recipient view after the owner revokes | 5 | 29.8 ms | 31.9 ms |

**Shared by me fix.** Before the long-share change, Shared by me took 583 ms median and revocation 641 ms. Each of the 12 visible shares rendered all 50 records, about 6,000 elements. Listing five records per share brought them to 211 ms and 268 ms.

**Received search.** Its computation takes **4.65 ms median / 14.5 ms p95** across 5,000 entries. Owner search over the same catalog takes a similar time in this development UI, so the rest is development-build palette rendering, not received-search work. Its development-build p95 is above the 200 ms target. A production-build check with a large received set still needs a way to seed data in the production build.

**Run-to-run variation.** The two stress runs differed by up to 2× on unchanged screens: the composer opened at 84 ms in one and 131 ms in the other. Treat single-run stress figures as directional.

### 11. Search and maintenance benchmarks

These follow the Step 3C/3D protocol in Chrome on the development host: 8 warm-ups, 50 measured runs and a 50-result cap. The dataset has 5,000 mixed records in two vaults (1,250 credentials, 1,250 documents, 1,250 assets, 1,000 instructions and 250 packets) and 2,000 reminders around a fixed date.

| Benchmark | Step 3E, 7 runs | Step 3D |
| --- | ---: | ---: |
| Search, median | 0.70–1.40 ms | 0.60 ms |
| Search, p95 | 1.2–2.3 ms | 1.80 ms |
| Maintenance, median | 16.4–25.6 ms | 21.95 ms |
| Maintenance, p95 | 22.0–46.8 ms | 30.80 ms |

`searchRecords`, `recordCatalog` and `maintenanceView` are unchanged since the Step 3D commit; the only diff is an optional type field. The Step 3D harness and dataset weren't kept, so I rebuilt them from its description. The rebuilt data projects 4,895 attention rows and 2,120 suggestions, against Step 3D's 3,841 and 3,521, so the figures are comparable in method but not like-for-like.

- **Search:** stays far inside the 200 ms target.
- **Maintenance medians:** these match Step 3D.
- **Maintenance p95:** this exceeded 30.8 ms in 6 of 7 runs, varying 2× between runs with identical code and data.

Because the code is unchanged, this is not a Step 3E regression. But it doesn't establish parity with 30.8 ms either. Committing the benchmark harness and dataset would make future comparisons exact.

### 12. Bundle and transfer

The production entry is **164.36 kB gzip**, unchanged and within the **205.47 kB** ceiling with 41.11 kB to spare. The budget was not changed. The method follows Step 3D: Chrome with the cache disabled, a loopback server gzipping HTML, CSS, JavaScript and SVG, and response bytes including headers.

| Path | Step 3E report | Final, first run (3 runs) |
| --- | ---: | ---: |
| Cold load through usable sign-in | 226.20 kB, 8 responses | **226.27 kB**, 8 responses (225.57 kB, 7 on repeat) |
| Cumulative cold load through unlocked Home | 279.62 kB, 30 responses | **279.17 kB**, 30 responses (278.48 kB, 29 on repeat) |

Repeat runs in the same browser skip the favicon request. Sign-in loads no sharing code. Unlocked Home loads only the small sharing-impact registry. People, the composer, invitations, recipient routes, previews and sharing management all stay lazy-loaded.

### 13. Automated checks

| Check | Result |
| --- | --- |
| Full test suite | **202 passed in 30 files**, 0 failed, on two consecutive runs. |
| Typecheck | Passed. |
| ESLint | Passed. |
| Prettier check | Passed. |
| Production build | Passed. Vite's existing chunk-size warning remains. |
| Git whitespace check | Passed for tracked changes and new files. |

The jsdom suite still prints its existing canvas warning.

### 14. Accessibility and responsive verification

**Axe.** Axe 4.14.1 ran **84 scans** of the production build with WCAG 2.0, 2.1 and 2.2 A/AA tags: 14 states × 320, 390 and 1,440 px × dark and light. **There were zero violations.** The states:

- **Owner composer:** with selections, versions and a private field; its review; the update composer and its review.
- **People pages:** Trusted People; both removal-dialog choices; Shared by me after removal; the Revoke access dialog.
- **Recipient:** the list, a record, an attachment preview and search.
- **Vaults.**

No page overflowed horizontally and no dialog left the viewport. Axe marked `aria-hidden-focus` incomplete in 30 modal scans and `color-contrast` incomplete in 8 layered scans, the same categories as before.

**Keyboard.**

- **Removal dialog:** focus enters on the selected option and Tab stays inside the dialog. Every stop shows a 2 px outline, the arrow keys switch options, and Escape returns focus to Remove contact.
- **Revoke dialog:** Escape returns focus to its trigger. After confirming, the trigger has gone, so focus moves to the page heading, and the result is announced through the toast live region.
- **Composer:** the Tab order runs through People navigation, recipient, search and record choices. The selected count is a live status.

The 320 px screenshots of the removal dialog and Shared by me read cleanly.

**Limits.** These are automated checks of the tested states in emulated viewports in one browser. They are not proof of full WCAG 2.2 AA compliance. Screen-reader testing (NVDA, JAWS, VoiceOver, TalkBack), physical devices, other browser engines, zoom and reflow at 400%, and manual contrast review of the incomplete Axe items are still outstanding.

### 15. Session and authorization boundaries

All of these checks passed.

**In the browser:**

- **Recipient lock:** hides open information.
- **Account switching:** works through sign-out and the demo invitation.
- **Expiry:** an open record expired within about 43 ms of its expiry instant.
- **Revocation:** the owner's revocation reached an open recipient record within about 30 ms.
- **Opened URLs:** a previously opened URL shows the generic unavailable state after access ends.

**In existing tests:**

- **Lock and sign-out:** owner lock and sign-out, and an aborted session signal clearing recipient reads and search.
- **Readiness changes:** verification changes suspend access.
- **Move, delete and stale references:** record moves and deletions, version removal, stale previews, and owner, cross-recipient, guessed and private-ID references.

**No new storage:** this work adds no browser storage, URLs, broadcasts, logs or telemetry carrying sharing data.

### 16. Known limitations

- **Demo state:** state lives in memory and resets on reload. Recipients use a separate demo workspace (section 7).
- **Browser coverage:** measured in one browser on one development host with emulated viewports and no throttling. Mobile, higher-latency networks and physical devices are untested.
- **Stress figures:** these come from the development build and vary between runs. The received-search p95 there is above 200 ms.
- **Benchmark baseline:** the rebuilt benchmark dataset doesn't match Step 3D's exactly.
- **Packet policy:** a packet-specific policy for credentials and secure notes is still needed before they could ever be shared.

### 17. Production security and operational dependencies

These are unchanged:

- independent R2 approval
- authoritative backend contracts
- verified recipient identity-to-key binding, recipient encryption, key distribution and rotation
- server-enforced revocation and expiry, and the revocation window for issued downloads
- hosted retention and encrypted file-sharing policy
- operational support

Real invitation delivery and recipient verification are not implemented. Nor are credential sharing, future-revision grants, shared family vaults, emergency access or inheritance.

### Readiness for Step 3F

Step 3E is ready for final review. Two things remain:

- **Your decision:** whether the maintenance p95 variation and the development-build received-search p95 are acceptable for this synthetic stage.
- **Production work:** the dependencies in section 17.

Step 3F, Authentication, Onboarding, Recovery and Security, has not been started and waits for Step 3E acceptance.
