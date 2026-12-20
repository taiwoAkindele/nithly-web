# First connected frontend experience

This is the synthetic-data increment of the [frontend-first delivery plan](IMPLEMENTATION-PLAN.md#frontend-first-delivery). It adds metadata-only Documents and Assets, relationships to existing credentials, universal local search, and Life Overview at the existing `/overview` URL. The Home and record workflows run in the unlocked web shell. Demo edits last for the page load. Use fabricated information.

This report records the Step 2 baseline. The [Step 3A report](STEP-3A-IMPLEMENTATION.md) describes the subsequent credential, search and move changes.

## Implementation decisions

| Decision | Behavior |
| --- | --- |
| Record model | Documents and assets use a shared draft and form. Name and vault are required, with the vault selected by default. Category, notes, and document location and expiry are optional and editable later. Existing credentials stay in the vault services and appear through a metadata adapter. [Model](../src/records/model.ts) · [Record form](../src/records/record-form.tsx) |
| Relationships | A link stores one pair of typed references. Both endpoints derive their linked-record lists from that pair. The same document can appear on several assets. The mock rejects self-links and cross-vault links, treats duplicate and reversed links as idempotent, and resolves endpoints within the current catalog. Unlinking preserves the individual records. [Record service](../src/records/record-service.ts) · [Link UI](../src/records/record-links.tsx) |
| Contextual capture | The link picker can open a new document, asset or credential form without navigating away. Back returns to the picker. A document or asset and its link are saved together. Contextual credential capture reuses the existing credential form. If the link cannot be made after credential creation, the credential is retained and the picker explains the failure. [Link UI](../src/records/record-links.tsx) · [Credential form](../src/pages/vaults/item-dialog.tsx) |
| Scope changes | Record deletion removes its links, reminders, and references in pinned and recent lists. Existing credential move/delete and vault deletion flows clean up the affected scope. Moving a credential back does not revive old links. A stale search result is checked against current mock scope before navigation. [Vault provider](../src/vault/vault-data.tsx) · [Search](../src/layouts/global-search.tsx) |
| Search lifecycle | The unlocked provider derives an in-memory catalog of names, document/asset categories, and credential field labels and tags. It excludes credential values, notes, and physical locations. One palette serves the shell and Home, with record-type filters and a 50-result display cap. Closing it drops query state. Lock and sign-out unmount the catalog and palette. [Catalog](../src/records/model.ts) · [Unlocked provider](../src/records/connected-records.tsx) |
| Expiry and reminders | An expiry belongs to its document. A user creates a reminder explicitly and may edit, complete or remove it. Home derives due and overdue items separately from future events using calendar dates. An active reminder colliding with the expiry of the same record on the same date appears in one row with both meanings visible. Completing the reminder preserves the underlying expiry. [Event projection](../src/records/model.ts) · [Reminders](../src/records/record-reminders.tsx) |
| Home and routes | Home uses live demo state for search, capture, attention, upcoming events, pins and recent detail visits. Documents, Assets, and credential details use opaque IDs. New detail and Home code load at their routes. [Life Overview](../src/pages/overview/OverviewPage.tsx) · [Record pages](../src/pages/records/RecordPages.tsx) · [Routes](../src/routes.tsx) |

## Proposed integration contracts

These are client operations to carry into backend design. Existing credential calls and URLs remain the compatibility surface. Wire formats, transport paths, protocol versions and authorization rules require review before production use.

| Operation | Proposed contract and failure behavior |
| --- | --- |
| List and get | Return authorized encrypted record envelopes, with opaque vault/record IDs, revisions and cursors as approved. Read or open a record in its current scope. Derive summaries locally after authorized decryption. |
| Create, update and delete | Create from a typed record draft with only the minimum required fields. Bind an update/delete to the expected revision. Distinguish validation failure, unavailable scope, conflict and retryable failure. Preserve stable IDs, and clean up associated links and personal state on scoped deletion. |
| Link and unlink | Accept two typed, vault-scoped references. Verify both sides on write and read. The same unordered pair represents one edge. Handle repeats idempotently. Create-and-link should commit together for an authorized new record, or report explicit partial completion for a legacy credential integration. |
| Credential and vault lifecycle | Revalidate the item's scope when it moves, remove links that belonged to the prior scope, and reject stale operations. Preserve the existing credential CRUD and import contracts. Coordinate vault deletion and relationship cleanup with the backend's transaction and idempotency design. |
| Reminder operations | Create or edit an active reminder for a record/date, complete or remove it, and reject duplicate active dates or unavailable records. Keep expiry metadata separate. Evaluate encrypted reminder data separately from any later scheduling metadata approved for background delivery. |
| Personal pins and recents | Store opaque typed references. Resolve each against the currently authorized catalog. A synced implementation would require an approved encrypted preference format, retention rules and compatibility across moves and deletion. |

## Verification

| Check | Evidence |
| --- | --- |
| Vehicle and document capture | Created a vehicle asset, created and linked a registration from its detail page, added the original's physical location, linked an existing credential, and retrieved the registration by search and its Home expiry. Tested name-only asset capture and subsequent document edits. [Journey tests](../src/pages/records/connected-journey.test.tsx) |
| One-to-many and many-to-many | Verified the property and vehicle can both refer to the insurance schedule and that unlinking one leaves the other relationship intact. Verified contextual creation of a financial-account credential, cross-vault link rejection, and removal of old-scope links and results after a credential move. [Journey tests](../src/pages/records/connected-journey.test.tsx) |
| Privacy and lifecycle | Verified passport and education retrieval by category. Tested excluding a physical location and credential value, rejecting an opened stale result, clearing the query on lock, and updating search and Home after editing or deleting a standalone document. [Journey tests](../src/pages/records/connected-journey.test.tsx) · [Search tests](../src/layouts/global-search.test.tsx) |
| Home and reminders | Verified the expiry and an explicit same-day reminder share one entry, including after pinning or visiting records. Completing the reminder clears it from active reminders. Existing password and vault flows stay covered in the regression suite. [Home tests](../src/pages/overview/overview.test.tsx) · [Vault tests](../src/pages/vaults/vault-management.test.tsx) · [Credential tests](../src/pages/vaults/items.test.tsx) |
| Browser smoke | On 12 December 2026, headless Chrome passed sign-in and unlock with synthetic data, creation of an asset and contextual document, viewing the physical location, pinning, Home expiry, local search and opening a result with Enter. Tested 1440 × 900, 390 × 844 and 320 × 720 viewports. Verified no horizontal overflow on the detail page and no mobile header collision. The mobile runs emulate viewport dimensions on a desktop host. |
| Accessibility and search baseline | Integrated axe checks exercise Home, the record lists, a record detail and link picker. An automated 5,000-item search check covers the credential projection and display cap. These checks supplement physical-device, contrast and assistive-technology review. [Shell tests](../src/layouts/app-shell.test.tsx) · [Search tests](../src/layouts/global-search.test.tsx) |
| Build and regression suite | TypeScript, ESLint, formatting and the production build passed. Vitest passed 141 tests across 19 files. The production entry is 199.55 kB gzip against the 205.47 kB provisional ceiling. Vite still reports its warning for a minified entry over 500 kB. |

## Outstanding dependencies

- The API, MongoDB schema, published contracts, authentication, authorization and recovery integration are future backend work. The mock scope checks are frontend test behavior.
- R0 protocol approval and integrated security, recovery and release verification precede real-data use. The frontend has no production encryption in this increment.
- File storage, background notification delivery and recipient grants have separate milestones. The related contracts here cover metadata, in-app dates and owner-side links.
- Performance on physical lower-memory mobile devices and assistive-technology usability remain part of the broader M03 acceptance work.
