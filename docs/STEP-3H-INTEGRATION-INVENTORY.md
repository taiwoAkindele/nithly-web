# Step 3H integration-readiness inventory

December 14, 2026 · Final for Step 3 review · Input to Step 4

Every service below runs in browser memory with synthetic fixtures. This inventory records what each service does today and who owns its state. It also lists what a production replacement must provide and which decisions stay open. It does not choose endpoints, schemas, cryptographic protocols or recovery procedures. Those belong to Step 4 and the independent security reviews (R0–R2). The intended server remains NestJS with the Express adapter and MongoDB, subject to authoritative architecture review. [Architecture decisions](SAD.md#01-architecture-decisions) · [Security gates](SEC.md#07-verification-and-release-decisions) · [Contract modules](../src/api/contracts/index.ts)

## Conventions that apply to every service

- **Scope.** Every call is bound to an authenticated account ID and, where it touches private data, to the current session. Unlocked work also carries the session's abort signal. Account IDs are stable and never an email address.
- **Results.** Services return `{ ok: true, value }` or `{ ok: false, error }` with a short error code. User-facing wording lives with the page, never in the service.
- **Cancellation.** Locking, signing out, ending a session or changing account aborts the unlocked signal. In-flight work checks it before committing, so a late result never reaches another account or a locked screen.
- **Idempotency.** Synthetic commits that create something take an operation ID. The sharing service keeps per-account receipts, and replaying the same ID with the same inputs returns the original result.
- **Ownership.** Each kind of state has exactly one owner, listed below. Pages read projections and never keep a second copy of grants, storage or entitlements.

## Inventory at a glance

| Service | Canonical state it owns | Scope | Production replacement | Gate |
| --- | --- | --- | --- | --- |
| Account directory and registration | Accounts, profiles, authenticators, session IDs, recovery fixtures, preferences | Account | Identity service and account lifecycle | R0, R1 |
| Passkeys, sign-in and sessions | Browser session state, lock state, unlocked signal | Session, tab | WebAuthn ceremonies, session tokens, server invalidation | R1 |
| Unlock and recovery | Synthetic unlock check, recovery attempts | Account, session | Reviewed key derivation, recovery and kit protocol | R0 |
| Workspace registry and vaults | Per-account workspace, vault list | Account | Tenant and vault ownership, encrypted labels | R0, R1 |
| Items, password review and import | Credentials and secure notes | Account, vault | Encrypted item envelopes with revisions | R0 |
| Records, links, pins and recents | Documents, assets, instructions, packets, links | Account, vault | Encrypted record envelopes, relationship invariants | R0 |
| Reminders and maintenance | Reminders, history, dismissals; derived maintenance view | Account | Schedules, occurrence identity, delivery outbox | R1 |
| Attachments and storage | File metadata, versions, reservations, quota usage | Account, document | Encrypted object storage, admission and leases | R0, R2 |
| Trusted People and invitations | Contacts, invitations, connections, readiness | Owner account | Invitation issuance and verified identity | R1, R2 |
| Sharing and received views | Shares, entries, snapshots, receipts | Issuer and recipient accounts | Encrypted grants, per-read authorization | R2 |
| Commercial store and billing | Plans, subscriptions, payment fixtures, history | Account | Payment provider, signed events, entitlements | Commercial gates |
| Account settings and activity | Profile changes, step-up proofs, activity fixtures | Account, session | Signed settings, append-only audit events | R1 |
| Export and closure | Export manifest, closure orchestration | Account, session | Encrypted export envelope, idempotent closure | R0, legal retention |

## Services

### Account directory and registration

- **Responsibilities.** It holds independent accounts and their profiles, authenticators, sessions, recovery fixtures and preferences. Registration verifies a synthetic email code, stages setup and creates the account only after the recovery kit is confirmed. [Directory](../src/accounts/directory.ts) · [Auth service](../src/auth/auth-service.ts)
- **Scope.** By account ID. Email is a normalized lookup key, never an identifier.
- **Inputs and outputs.** Profile, verification code, synthetic passkey name and master password go in; a stable account ID and session ID come out.
- **Canonical state.** The directory. Other services read profiles through it and keep no copies.
- **Lifecycle.** Registration runs unverified → verified → staged → created. Codes can expire or be superseded. Accounts move from active to closed.
- **Errors.** `invalid_email_code`, `expired_email_code`, `resend_too_soon`, `registration_expired`, `email_taken`.
- **Cancellation.** Resuming registration needs current verification and invalidates the previous attempt.
- **Idempotency.** Creation after kit confirmation must survive retries without creating a second account.
- **Dependencies.** Auth service, workspace registry (one workspace per new account), commercial store (new accounts resolve to Free).
- **Tests.** [Auth service](../src/auth/auth-service.test.ts) · [Auth journeys](../src/pages/auth/auth-flows.test.tsx)
- **Production replacement.** An identity service with verified address ownership, uniqueness, rate limits and an authoritative commit.
- **Open decisions.** Registration attempt IDs, verification code policy, retention of unfinished registrations and continuing an invitation through registration.

### Passkeys, sign-in and sessions

- **Responsibilities.** A simulated passkey prompt picks a synthetic authenticator. Sign-in creates a locked session; unlock makes it unlocked. The session provider owns the unlocked abort signal and the remembered task destination. [Passkey prompt](../src/auth/passkey-prompt.tsx) · [Session](../src/auth/session.tsx) · [Route guards](../src/auth/route-guards.tsx)
- **Scope.** One tab's session, bound to one account. Cross-tab broadcasts carry only the action and an opaque account scope.
- **Inputs and outputs.** The input is a passkey choice; the output is a session (`signed-out`, `locked` or `unlocked`).
- **Canonical state.** The directory owns session validity. The tab only mirrors it.
- **Lifecycle.** Signed out → locked → unlocked → locked or signed out. Revocation, closure or another tab's sign-out moves the tab to signed out with a notice.
- **Remembered destination (Step 3H).** A locked workspace page is remembered for the same account only. Query parameters survive only for allowlisted share tasks, where they must be well-formed opaque references. The page revalidates everything after unlock. The destination is cleared on sign-out, account change, expiry and revocation. [Allowlist](../src/auth/return-to.ts)
- **Errors.** `passkey_cancelled`, `passkey_unsupported`, `unknown_passkey`, `wrong_account_passkey`, `reauthentication_required`.
- **Cancellation.** Every transition aborts the unlocked signal.
- **Dependencies.** Directory, auth service.
- **Tests.** [Account tests](../src/pages/account/account.test.tsx) · [Restore tests](../src/pages/people/share-restore.test.tsx)
- **Production replacement.** Verified WebAuthn challenges, session tokens with server invalidation, device targeting and cross-tab event handling.
- **Open decisions.** Token lifetime and refresh, step-up freshness, account-switch semantics with several signed-in accounts.

### Unlock, account recovery, vault recovery and recovery kit

- **Responsibilities.** It checks the active account's synthetic master password. Recovery codes are one-use sign-in credentials that lead to a locked vault. Vault recovery stages replacement material and commits after kit confirmation. [Auth service](../src/auth/auth-service.ts) · [Security dialogs](../src/pages/account/security-dialogs.tsx)
- **Scope.** By account and session.
- **Errors.** `wrong_master_password`, `invalid_recovery_code`, `invalid_recovery_key`, `recovery_expired`, `sample_password_required`.
- **Cancellation and idempotency.** A session end or failed step invalidates pending recovery. A recovery commit must be atomic and safe to retry.
- **Tests.** [Auth journeys](../src/pages/auth/auth-flows.test.tsx)
- **Production replacement.** The R0-reviewed key derivation, local key handles, recovery-code issue and consume rules, and kit commit and rollback. No cryptography is implemented before R0 (SEC §07).
- **Open decisions.** All recovery protocol details. They are deliberately left out of Step 3.

### Workspace registry and vaults

- **Responsibilities.** It lazily maps each account ID to that account's private services. The workspace provider mounts it under the unlocked shell. The vault service creates, renames and deletes vaults, never deletes the last one, and cleans up items and records. [Registry](../src/accounts/workspaces.ts) · [Provider](../src/accounts/workspace-provider.tsx) · [Vault service](../src/vault/vault-service.ts)
- **Scope.** By account. Only the workspace provider (for the signed-in account) and the sharing service (inside grant-checked operations) may ask the registry for a workspace.
- **Errors.** `not_found`, `last_vault`, `unavailable`.
- **Dependencies.** Items, records, attachments and dismissals live inside each workspace.
- **Tests.** [Vault lifecycle](../src/pages/vaults/vault-management.test.tsx)
- **Production replacement.** Tenant-scoped vault ownership with encrypted labels, key, version and permission metadata, scoped paging and atomic tenant-scoped deletion.

### Credentials, secure notes, password review and import

- **Responsibilities.** It creates, edits, moves and deletes synthetic credentials and notes. Values are masked by default. Password review derives findings from authorized local fields. Import parses CSV, XLSX and env files locally and applies reviewed changes. [Items](../src/vault/item-service.ts) · [Password health](../src/vault/password-health.ts) · [Import](../src/pages/import/ImportPage.tsx)
- **Scope.** By account and vault.
- **Errors.** `not_found`, `unavailable`.
- **Idempotency.** Moves need transactional ownership; imports need a duplicate policy.
- **Tests.** [Item journeys](../src/pages/vaults/items.test.tsx) · [Import tests](../src/pages/import/import.test.tsx)
- **Production replacement.** Encrypted item envelopes with revision checks and retry keys. The client and server must agree how work divides for encrypted mutations.

### Records, links, pins and recents

- **Responsibilities.** It owns typed records (documents, assets, instructions, packets), links between them, personal pins and recents. Writes validate references and dates. Calendar dates use a strict parser with no time-zone dependence. Deleting a parent cleans up dependants and requires the matching sharing impact. [Records](../src/records/record-service.ts) · [Model](../src/records/model.ts) · [Date check](../src/lib/calendar-date.ts)
- **Scope.** By account and vault. Cross-vault links are refused.
- **Errors.** `invalid`, `unavailable`, `different_vault`, `invalid_member`, `sharing_changed`, `duplicate_reminder`.
- **Dependencies.** Vaults and items (catalog), sharing impact (deletion and move).
- **Tests.** [Connected journeys](../src/pages/records/connected-journey.test.tsx) · [Preparation](../src/pages/preparation/preparation.test.tsx) · [Calendar dates](../src/lib/calendar-date.test.ts)
- **Production replacement.** Revisioned record envelopes and relationship invariants. Creating and linking must be atomic, and move, delete and cascade need clear scope.

### Reminders and maintenance

- **Responsibilities.** The record service owns reminders, history and dismissals. Commands and schedule helpers normalize dates, recurrence and occurrence actions. The maintenance view is derived. From Step 3H, the pages of one unlocked session share a single derived view. It belongs to that account's record service and is recomputed whenever any input changes: records, reminders, catalog, password findings, dismissals or the date. Locking or changing account drops it. [Commands](../src/reminders/commands.ts) · [Maintenance](../src/reminders/maintenance.ts) · [Shared projection](../src/records/connected-records.tsx)
- **Scope.** By account.
- **Tests.** [Maintenance regression](../src/reminders/maintenance-regression.test.ts) · [Projections](../src/records/projections.test.ts)
- **Production replacement.** Occurrence identities, race-safe schedule mutations, a delivery outbox with consent, and a defined split between encrypted data and delivery metadata.
- **Open decisions.** Time zones for delivery, what metadata a notification may carry, and the server-side derived view versus a client derivation.

### Attachments and storage

- **Responsibilities.** It owns document-bound transfers, versions and retention, and storage quota. Admission reserves bytes, and finalizing rechecks ownership, sharing impact and the effective allowance. [Service](../src/attachments/attachment-service.ts) · [Quota](../src/attachments/storage-quota.ts) · [Upload queue](../src/attachments/UploadQueue.tsx)
- **Scope.** By account and document. Received files are read through grants and never count toward the recipient's storage.
- **Errors.** `unavailable`, `cancelled`, `unsupported`, `too_large`, `empty`, `quota`, `transfer`, `conflict`, `retention`, `invalid`.
- **Cancellation.** The abort signal releases reservations, and a failed transfer leaves the previous version intact.
- **Tests.** [Attachment tests](../src/attachments/attachment-service.test.ts)
- **Production replacement.** Encrypted objects and manifests, upload admission with reservation leases, integrity checks and retry, scoped download authorization, and atomic binding to documents.
- **Open decisions.** Which source is authoritative for usage, orphan cleanup, and the lease length.

### Trusted People and invitations

- **Responsibilities.** It owns owner-scoped contacts, invitations and the connections between independent accounts. An opaque public reference leads to a checked, signed-in actor. Acceptance checks the current invitation and intended identity. Trust is directional. [Sharing service](../src/sharing/sharing-service.ts)
- **Synthetic safeguards (Step 3H).** Limits count per owning or issuing account: contacts, pending invitations and shares still in effect, plus per-account operation receipts. History is never deleted to make room, and one account can never use up another's room. These are demo safeguards, not commercial limits. [Safeguards](../src/sharing/safeguards.ts)
- **Errors.** `unavailable`, `invalid`, `conflict`, `duplicate`, `verification`, `review`, `capacity`.
- **Tests.** [Sharing service](../src/sharing/sharing-service.test.ts) · [Safeguards](../src/sharing/safeguards.test.ts) · [Invitation journeys](../src/pages/people/sharing-lifecycle.test.tsx)
- **Production replacement.** Invitation issuance and delivery, verified intended identity across email changes, and expiry and idempotent resend or consume.
- **Open decisions.** Production quotas, how long contact and invitation history is retained, and relationship privacy.

### Sharing and received views

- **Responsibilities.** The owner reviews explicit fields and exact versions. Issue, update and revoke use the checked actor, the reviewed draft and the expected grant revision. Recipient reads, search and file access recheck account, status, expiry and retention on every read. Disclosures are stored as snapshots. Ranking received records for search is a pure function, and the caller passes a fresh, revalidated received index. [Sharing service](../src/sharing/sharing-service.ts) · [Received search](../src/sharing/received-search.ts) · [Received pages](../src/pages/people/ReceivedPages.tsx)
- **Scope.** The issuer's account for writes and the recipient's account for reads.
- **Idempotency.** Operation IDs with per-account receipts.
- **Tests.** [Sharing service](../src/sharing/sharing-service.test.ts) · [Received search](../src/sharing/received-search.test.ts) · [Sharing journeys](../src/pages/people/sharing-journey.test.tsx)
- **Production replacement.** R2-reviewed recipient key binding, encrypted disclosure snapshots, and server authority for revision, expiry and revocation. Every object read and download needs authorization, plus cache invalidation and audit metadata.

### Commercial store, entitlements and payments

- **Responsibilities.** It keeps a synthetic plan catalogue and account-scoped subscription state separate from workspace authorization. Quotes, operation IDs, revisions, scope and abort checks guard commits. Attachment admission reads the current allowance. [Billing service](../src/billing/billing-service.ts) · [Commercial store](../src/billing/commercial-store.ts)
- **Errors.** `unavailable`, `cancelled`, `stale`, `invalid`, `payment_failed`.
- **Tests.** [Billing tests](../src/billing/billing-service.test.ts) · [Plan journeys](../src/pages/account/plan.test.tsx)
- **Production replacement.** A payment provider with signed event reconciliation, billing idempotency and an authoritative entitlement revision.
- **Open decisions.** Plans, prices, regions, tax and invoices, refunds and billing retention. Security, recovery, export and received access stay free in every state.

### Account settings, preferences and activity

- **Responsibilities.** Profile and preference changes bound to the active account and session. Sensitive actions use a short-lived simulated proof. The activity list shows synthetic labels. The theme is a separate local preference, the only one stored in the browser. [Settings service](../src/account/account-service.ts) · [Theme](../src/lib/theme.ts)
- **Tests.** [Account tests](../src/pages/account/account.test.tsx)
- **Production replacement.** Signed settings changes with real step-up freshness, and append-only redacted security events that keep server-observed events apart from local behaviour.

### Export and closure

- **Responsibilities.** Export prepares a counts-only synthetic manifest for chosen owned vaults. Leaving the page, locking or signing out aborts it. Confirmed closure withdraws the account's shares, disposes of workspace files and pending jobs, closes the directory account and removes commercial state. [Export page](../src/pages/account/ExportPage.tsx) · [Manifest](../src/account/export-manifest.ts) · [Closure](../src/account/account-service.ts)
- **Tests.** [Account tests](../src/pages/account/account.test.tsx)
- **Production replacement.** A reviewed, encrypted, restorable export format with integrity checks, and idempotent closure with defined cancellation and commit points, backup handling and legally approved retention.

## Components that depend on synthetic details

These reach fixture behaviour directly. They will be the hardest parts to connect, so each needs a small adapter first.

| Component | Synthetic detail it uses | Proposed boundary |
| --- | --- | --- |
| [Sign-up pages](../src/pages/auth/signup/SignUpPages.tsx), [profile dialogs](../src/pages/account/profile-dialogs.tsx) | The demo inbox shows the verification code on screen | Hide the inbox behind a development-only adapter; production shows only "check your email". |
| [Passkey prompt](../src/auth/passkey-prompt-dialog.tsx) | Lists synthetic authenticators from the directory | Replace with the WebAuthn ceremony behind the existing `requestPasskey` function. |
| [Export page](../src/pages/account/ExportPage.tsx) | A module-level failure flag for testing | Move failure injection into the export service adapter. |
| [Plan page](../src/pages/account/PlanPage.tsx) | Simulated payment confirmation and outcomes | Keep the page on quotes and results; the provider redirect or element becomes an adapter. |
| [Reminder notifications](../src/pages/account/ReminderNotificationsPage.tsx) | Simulated email delivery | Replace with a delivery preview from the outbox service. |
| [Attachment fixtures](../src/attachments/fixtures.ts) | Sample bytes and simulated transfer steps | The transfer scope already isolates them; swap the transport behind it. |
| [Workspace registry](../src/accounts/workspaces.ts), [sharing impact](../src/sharing/impact.ts) | Shared in-memory singletons that coordinate deletes and sharing impact | Keep their current callers. Server responses must return the sharing impact so the client never assumes it. |

## Recommended integration order

1. **Identity, sessions and vault ownership.** Shared error, revision and idempotency rules come first. R0 key and recovery behaviour must be approved before any synthetic unlock or envelope code is replaced.
2. **Encrypted records, links and attachments.** Define admission, leases, revision checks, cancellation and atomic mutations before connecting the uploader.
3. **Reminders and delivery metadata.** Settle activity sources and preferences.
4. **Invitations, recipient binding and grants (R2).** Do this before enabling real sharing or downloads.
5. **Export, restore and closure.** Integrate across every provisioned resource, and verify replay, revocation and failure across devices.
6. **Subscriptions and entitlements.** Connect only once billing and retention decisions have owners and approved terms.

Cross-device authority (deferred finding H-07) runs through all six steps. Revocation, deletion, device sessions, grant reads and retained downloads each need server-enforcement tests tied to R0–R2.
