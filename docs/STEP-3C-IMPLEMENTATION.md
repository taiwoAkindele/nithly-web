# Step 3C implementation report — Document and File Library

## What is implemented

| Journey | Behaviour |
| --- | --- |
| Physical document | Save a document with a name and vault. Edit the physical location, category, issuer, reference number, issue and expiry dates, notes and tags when needed. |
| Document library | The responsive, paginated list shows the vault, category, attachment count or metadata-only status, favourite status and expiry. The existing text, category and favourite controls apply within Documents. |
| Add files to one document | Drop files or select several in one interaction. Review the selection, then start the batch. Per-file and overall progress, independent retry and cancellation remain available in the attachment panel. |
| Create documents from files | Create one document per successful file. Edit filename-based title suggestions, choose a vault once, share category and tags, and override or clear the category for individual files. Successful rows stay saved when other rows fail or are cancelled. |
| Manage attachments | Rename an attachment, make it primary, open the primary preview from the attachments header, download a sample, replace a file or remove an attachment and its versions. The first attachment is initially primary. Removing it promotes the earliest remaining attachment. |
| Preview and history | Preview controlled PDF page images, JPEG, PNG and plain text. DOCX has a download fallback. The history selector identifies the current version and opens retained versions. The default retention is three total versions. The replacement editor requires confirmation before it removes an older version, and eviction happens on successful replacement. |

The selection warning compares name, size and last-modified metadata while keeping both entries. The demo makes no claim about duplicate content. A sample batch includes a deterministic first-attempt failure to exercise recovery.

The configurable demo limits are **10 MiB per file, 20 files per batch, two simultaneous transfers and 50 MiB per workspace**. Current and retained versions count against the demo quota. Pending reservations are shown separately. Cancelled and failed attempts release reservations, and removal reclaims retained bytes.

## Architecture and lifecycle

- The document retains its existing opaque ID. The optional metadata fields live in the connected-record model. The attachment adapter keeps a separate in-memory store keyed by document ID. Every attachment has a stable ID and an ordered history with a current version ID. The primary attachment is a preference on the document's attachment group.
- An unlocked-session signal and a route signal scope attachment work. Authorization checks resolve the current parent and vault before reading a version, starting a transfer or finalizing it. Moving a document preserves its attachment group, history, favourites and reminders. Existing move policy removes links that cross the new vault boundary and flags affected packet entries. Old-scope references fail to resolve.
- The adapter observes record lifecycle updates once it has been loaded. Deleting a document or vault clears its attachment groups and invalidates their pending work. Removing an attachment preserves the parent. Deleting a packet preserves its source documents and attachments.
- The demo queue reserves quota at transfer start. Stable operation IDs keep repeated starts or finalizations within the active scope idempotent. Retrying a failed row starts a fresh attempt and reserves capacity again. A new document and its prepared attachment are published in the same synchronous mock finalization. Replacement checks the expected current version and the specific eviction consent before advancing history.
- Selected file bytes remain unopened. The adapter takes selection metadata, and preview/download surfaces use packaged synthetic bytes. Revocable object URLs are scoped to the preview or sample download. Closing, navigation, lock and sign-out release protected resources. The prototype exercises session invalidation through the existing session transitions.
- Documents remain reachable from Assets, Passwords, Personal Instructions, Emergency Packets, Home and universal search through the same record routes. The search projection continues to use approved titles, categories and tags. Original filenames, attachment bytes, reference numbers, locations and notes stay outside it. Search retains its vault grouping and existing controls.

## Provisional integration contracts

| Frontend operation | Inputs and result |
| --- | --- |
| Open an attachment scope | Bind a revocable session and view lifetime. Resolve a document by its ID and current vault. |
| Transfer | Accept a stable operation ID, an existing document reference or new document draft, selection metadata and an attempt signal. Report queued, uploading and finalizing progress. Return a document/attachment receipt or a typed recoverable error. |
| Replace | Accept the attachment ID, expected current version ID and the older version ID approved for removal when applicable. Publish the replacement and history change together. |
| List/read | Resolve the authorized parent, attachment and version. Return scoped metadata including the current and primary IDs, or an unavailable result. |
| Manage and account | Rename, set primary and remove by authorized parent and attachment ID. Provide used, reserved and available byte counts. |

These contracts describe the mock adapter. The reviewed production file protocol still needs authoritative API schemas, server-side authorization, reservation and reconciliation semantics, protected manifests, retention policy and storage operations.

## Browser and performance evidence

- Chrome completed batch creation with a transient failure and retry, then opened a document and added another attachment through drag-and-drop. It replaced the primary attachment, opened a retained version and downloaded the **786-byte** synthetic PDF. A lock during a subsequent batch removed the protected upload and preview UI.
- The catalogue, batch queue, document detail and PDF preview fit at **320 px**, **390 px** and **1,440 px** in dark and light themes. Keyboard controls exercised included opening the queue, attachment actions, preview, dismissal and locking. Axe found **zero violations** across the four tested surfaces at 390 px and 1,440 px in both themes. Browser scans ran after theme transitions settled.
- The warm search benchmark used **5,000 mixed records**, eight warm-ups, 50 measured queries and the existing 50-result cap. The final Chrome run measured **1.2 ms median / 2.4 ms p95** on the development host. The same host measured **2.5 ms p95** at the pre-change baseline. These measurements cover search evaluation and grouping. They exclude UI rendering, unlock and network time.
- During the simulated batch and retry in the same run, the browser recorded **166 animation frames**, with a maximum frame gap of **50 ms** and zero gaps above 50 ms. This is a smoke measurement for the small demo batch.
- The final production entry is **204.90 kB gzip**, up from **204.22 kB** at baseline and **0.57 kB** below the **205.47 kB** ceiling. Vite still emits its existing minified chunk size warning.
- The document routes, transfer queue, attachment panel, preview and fixture bytes load independently of the initial JavaScript entry. The library displays 25 document rows per page, the detail view displays 12 attachment rows per page, and the preview renders one version at a time.

## Regression investigation

- **Import form readiness.** Before implementation, the refusal test found the `Import items` heading while vaults were still loading. The loading screen and the interactive screen share that heading, so the synchronous lookup could run before **Read file** rendered. The test now awaits that specific control. Its interaction and assertions are unchanged. The focused rerun passed in **906 ms**.
- **Credential journey timeout.** Before implementation, the contextual credential creation and move test exceeded its existing five-second timeout by 39 ms during the concurrent validation run. The same baseline passed all 152 tests with two Vitest workers. The failure supplied a timeout rather than a failed application assertion. The credential journey retains its original assertions and timeout and passed the focused rerun in **4.02 s**.
- **Sign-up transition.** The first Step 3C regression run caught a defect in session invalidation: the signup completion handler signs in and unlocks in the same event, and the new unlock guard initially used the previous render's status. The guard now observes the sign-in transition synchronously. The original sign-up journey passed the focused rerun in **3.13 s**.

## Automated verification

`pnpm test --maxWorkers=2` passed **161 tests across 23 files** in **125.57 seconds**. This includes the original Step 2, 3A and 3B regressions and nine new attachment and document tests.

`pnpm lint`, `pnpm format:check`, typechecking and the Vite production build passed. `git diff --check` passed.

- The [attachment service tests](../src/attachments/attachment-service.test.ts) cover concurrency, quota and reservation reclamation, partial success, cancellation, idempotent retry, format and size limits, retention consent, stale replacements, primary fallback, vault scope, moves, lock invalidation and search privacy.
- The [document library journeys](../src/pages/documents/document-library.test.tsx) cover a physical-only certificate, batch creation with category overrides, duplicate-selection feedback, primary-file management, fallback preview, linked and packet retrieval, version history, deletion and preview cleanup on lock.

## Limitations and readiness

The results describe a page-load demo workspace, with storage and progress calculated from selected metadata. The download and preview display controlled specimens. Refresh resets demo state. Demo quotas, format choices and retention settings are configurable prototype assumptions. Production attachment encryption, storage, remote transfers, indexing and recipient access remain outside the current implementation.

Responsive testing used simulated viewports in desktop Chrome. Physical-device performance, cross-browser verification and production session expiry need their respective device, browser and backend integration checks. Step 3C is ready for review. Step 3D remains a separate approval checkpoint.
