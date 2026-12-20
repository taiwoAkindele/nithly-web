# Step 3G implementation and acceptance report

December 13, 2026 · Synthetic frontend · Ready for review

## Implemented journeys

- **Plan and subscription.** Account links to a lazy page with the effective plan, scheduled change, storage usage and demo billing. The plan comparison offers Free demo with 50 MiB and Expanded storage demo with 200 MiB at USD 5 monthly or USD 50 annually. The annual difference is calculated from the catalogue. The fixture amounts and allowances are development examples. [Account](../src/pages/account/AccountPage.tsx) · [Plan page](../src/pages/account/PlanPage.tsx) · [Catalogue](../src/billing/catalogue.ts)
- **Upgrade, renewal and retry.** Checkout uses fictional methods and observable pending, failed and successful outcomes. Paid entitlement starts after successful confirmation. Interval, downgrade and cancellation changes can take effect at the paid-period boundary. Cancellation can be withdrawn before it takes effect. A simulated failed renewal or uncovered expiry leaves the Free allowance in effect. A successful explicit retry starts a new period. Payment history can produce a labelled synthetic invoice for a paid entry. [Billing service](../src/billing/billing-service.ts)
- **Account boundaries.** Subscription data, payment methods, transactions, quotes and operation receipts are scoped to independent account IDs. Quotes and confirmations check session, cancellation signal, catalogue and subscription revisions. New accounts resolve to Free. Confirmed closure removes that account’s commercial state. Scheduled changes and billing information stay outside universal search, vault export and invitation or grant logic. [Commercial store](../src/billing/commercial-store.ts) · [Closure integration](../src/account/account-service.ts)
- **Storage management.** The plan page reports current versions, retained previous versions, reservations and remaining quota. “Manage storage in Documents” links to existing tools. The upload queue provides contextual plan review when space is exhausted and keeps the current draft available for an explicit retry. [Storage display](../src/pages/account/PlanPage.tsx) · [Upload queue](../src/attachments/UploadQueue.tsx)
- **Wrong-account invitations.** The sign-out action returns the visitor to the same public invitation, offering sign-in and independent registration. Accepting still requires the intended identity after unlock. [Invitation page](../src/pages/people/InvitationPage.tsx) · [Lifecycle test](../src/pages/people/sharing-lifecycle.test.tsx)

## Storage and entitlement behaviour

The same account-scoped attachment service reports quota and admits transfers. It maintains current and previous byte totals as attachment groups change. Queued files reserve capacity when a transfer starts. A 10 MiB per-file cap and two active slots bound temporary reservations to 20 MiB. Completion checks the latest allowance, committed storage and other active reservations. Cancelling, failing, deleting an upload target or ending a scoped session releases its reservations. Rejected file-backed creation leaves no document behind. The 80% threshold is a configurable demo presentation value. [Attachment service](../src/attachments/attachment-service.ts) · [Quota calculation](../src/attachments/storage-quota.ts)

Storage-neutral and storage-reducing replacements are implemented. A replacement on a full or over-limit account can proceed only when the incoming version is no larger than the previously confirmed version that will be evicted under the existing retention rule. A smaller file still grows storage if all prior versions are retained. The service reserves the full incoming file size and rechecks the version, retention consent, sharing impact and quota at finalization. Any failure leaves the previous file and versions intact. Downgrade leaves existing data and grants available under their original authorization rules. [Replacement tests](../src/attachments/attachment-service.test.ts)

Only owned attachment bytes count toward commercial usage. Received records and pinned attachments stay in the grant-scoped projection. Existing permissions still govern retrieval, revocation and deletion. Authentication, locking, security settings, recovery, session management, basic export and closure continue to work across commercial states. [Billing and sharing integration tests](../src/billing/billing-service.test.ts) · [Account tests](../src/pages/account/account.test.tsx)

## Browser verification

The local production build ran in Chrome 158.0.8127.108 on Windows. Axe ran **72 scans** across 12 states at **320 × 720, 390 × 844 and 1,440 × 900** in both themes, using WCAG 2.0, 2.1 and 2.2 A/AA rule tags. The scanned states included plan and annual comparison, upgrade review, payment failure, paid history, past due, expired, quota feedback, contextual plan dialog, downgrade review, over-limit plan and cancellation review. Axe reported zero violations, the width checks found zero instances of horizontal overflow, and Chrome reported zero runtime errors.

Direct checks of the computed plan colors measured heading contrast at 17.12:1 in dark mode and 16.86:1 in light mode. The default upgrade action measured 5.27:1 in both themes.

| Journey | Observed result |
| --- | --- |
| Plans and checkout | Keyboard selected annual terms and focus entered the upgrade review. A failed payment retained Free, then a successful retry activated Expanded storage. History displayed pending, failed and paid states. The invoice download action generated a payload labelled as a synthetic demonstration. |
| Billing lifecycle | A demo payment method could be changed. An interval change took effect at renewal. Failed renewal changed the effective allowance to Free, retry restored paid storage, and expiry restored Free. Withdrawal and completion of a scheduled cancellation both worked. |
| Contextual upgrade and downgrade | Six 10 MiB uploads filled Free storage after five successful transfers. Checkout in the contextual dialog kept the sixth file in the queue. Escape restored focus to Review plans and explicit retry succeeded. After downgrade, the same account still showed 60 MiB on a 50 MiB allowance and could open an existing document. |
| Essential access and sharing | Export completed on an expired account. A sender over their allowance shared an existing attachment version. A recipient on Free opened the received record and its download action returned sample bytes, with 0 B counted toward the recipient’s owned storage. |
| Wrong-account return and free onboarding | The wrong account could not accept. Signing out opened the same public invitation with both choices. A new invitee registered, accepted the original invitation and opened their independent Free plan with empty owned storage. The existing-account sign-in and unlock path is also covered by the expanded regression test. |

## Acceptance evidence by scenario

The full regression suite passed **254 tests in 34 files** with `pnpm test --maxWorkers=4`. Type checking, ESLint, Prettier, the production build and whitespace validation passed. Account loading assertions remain intact. The suite and browser verification ran independently as specified in the approval.

| Scenario | Evidence |
| --- | --- |
| A–D. Free account, free invitee, upgrade and failed checkout | Chrome verified the invitee’s initial Free plan, authorized attachment retrieval, paid checkout, failed payment and explicit retry. Automated tests cover checkout cancellation, a visible pending entry and quote replay. [Plan journeys](../src/pages/account/plan.test.tsx) · [Billing service tests](../src/billing/billing-service.test.ts) |
| E–G. Limits, reservations and downgrade | The production browser reached the Free cap, upgraded without losing the existing upload draft, retried, then downgraded and kept all six files. Service tests cover two competing reservations, revised allowance at finalization, cancellation, failure, deletion, retained versions and storage-neutral replacement. [Attachment tests](../src/attachments/attachment-service.test.ts) |
| H–I. Cancellation, expiry and failed renewal | Chrome exercised scheduling, withdrawal, cancellation at the billing boundary, expiry, failed renewal and paid retry. Service tests verify date calculations, an idempotent renewal across multiple refreshes, failed settlement and independent account allowances. [Billing service tests](../src/billing/billing-service.test.ts) |
| J–L. Essential security, sharing and account isolation | Free-state regression coverage includes unlock, recovery, lock, passkeys, devices, kits, sharing revocation, export and closure. Chrome also exported after expiry and shared while over quota. Service tests verify another account cannot use a quote or open an invoice and that the Free recipient’s storage stays unchanged after authorized file retrieval. [Account tests](../src/pages/account/account.test.tsx) · [Auth tests](../src/pages/auth/auth-flows.test.tsx) · [Billing service tests](../src/billing/billing-service.test.ts) |
| M–O. History, interrupted checkout and closure | Chrome checked the invoice payload and billing statuses. Service tests cover abort, active-session revocation, stale and duplicate requests, and closure while checkout is pending. Pending results cannot recreate the closed account’s status. [Billing service tests](../src/billing/billing-service.test.ts) |
| P. Accessibility and responsive behaviour | Production scans cover the viewport and theme matrix. Browser checks exercised keyboard interval selection, focus on checkout review, Escape and focus restoration on returning to the upload flow, pending and failure announcements and user-visible payment validation. |

## Performance

Production transfer uses compressed HTTP response bytes on a gzip loopback server in Chrome with cache disabled. The entry size uses Vite’s gzip report. Each browser timing is a local scripted observation and includes the displayed result, including synthetic payment or upload delays where applicable.

| Build or transfer | Step 3F baseline | Step 3G |
| --- | ---: | ---: |
| Initial JavaScript, gzip | 147.34 kB | 147.46 kB |
| Cold transfer through usable sign-in | 160.30 kB / 6 responses | 160.46 kB / 6 responses |
| Cumulative transfer through unlocked Home | 289.36 kB / 37 responses | 290.99 kB / 38 responses |

The provisional JavaScript ceiling remains 205.47 kB gzip. Plan management, checkout, billing history and invoice generation load together in the 6.11 kB gzip lazy Plan page chunk. The cumulatively loaded Home path rose 1.63 kB and one response from Step 3F. Carry the transfer increase into the Step 3H audit.

| Rendered interaction | Local time |
| --- | ---: |
| Open Plan and subscription from Account | 149 ms |
| Upgrade confirmation, including a 500 ms synthetic payment | 537 ms |
| Payment failure and explicit retry, each | 529 ms and 544 ms |
| Set a new billing interval | 29 ms |
| Apply downgrade and render over-limit state | 42 ms |
| Six uploads under the Free quota, including simulated transfers | 3.58 s |
| Contextual upgrade through explicit upload retry | 1.84 s |

The committed Chrome harness uses eight warm-up and fifty measured runs. Computation figures are separate from browser rendering. The reservation workload uses the real attachment service and includes browser timers.

| Benchmark | Median | p95 | Max |
| --- | ---: | ---: | ---: |
| Search over 5,000 records, 50-result cap | 0.70 ms | 1.50 ms | 1.90 ms |
| Maintenance over 5,000 records and 2,000 reminders | 19.05 ms | 35.10 ms | 44.90 ms |
| 10,000 entitlement resolutions | 1.50 ms | 1.70 ms | 1.80 ms |
| 10,000 storage snapshots and admission checks | 0.10 ms | 0.20 ms | 0.20 ms |
| Four upload requests with two transfer slots | 82.90 ms | 85.70 ms | 90.00 ms |

In the reservation trial, three files completed against a 100-byte limit. The peak active reservation was 60 bytes, 90 bytes committed and no reservations remained at settlement. Re-running the original Step 3F harness on the same machine returned 1.70 ms search p95 and 28.20 ms maintenance p95. Both runs were slower than the recorded Step 3F reference of 0.60 ms and 14.60 ms. The search and maintenance workloads are unchanged. The runs record timing variability and leave physical-device parity open. [Benchmark instructions](../bench/README.md)

## Production decisions and Step 3H handoff

Production still requires approved plan packaging, billing intervals, tax and invoicing rules, provider integration and event reconciliation, backend entitlement and reservation enforcement, funded storage and egress, retention and backup policy, refunds and late-payment policy. R0–R2 and the M07 commercial gates remain in effect. The approved Step 3F product wording has been recorded in the PRD, SAD and SEC. [M07](IMPLEMENTATION-PLAN.md#m07--commercial-digital-life-vault-readiness) · [Step 3F acceptance](STEP-3F-ACCEPTANCE.md)

The Step 3H backlog includes cumulative Home transfers and request counts, large production-build received search, and physical-device, broader cross-browser and assistive-technology checks. Step 3H depends on review and acceptance of Step 3G. [Step 3G plan](STEP-3G-PLAN.md)
