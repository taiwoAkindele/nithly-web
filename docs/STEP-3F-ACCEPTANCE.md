# Step 3F implementation and acceptance report

December 13, 2026 · Synthetic frontend · Accepted for frontend progression

## Implementation

Every customer uses the same Nithly workspace. A stable account ID survives profile and email changes. The account directory holds synthetic sign-in methods, sessions, security activity and preferences. The lazy workspace registry creates separate stores for vaults, items, records, attachment versions, reminders and maintenance state. Alex retains the full sample workspace, Casey has a smaller one, and a new account starts with an empty Personal vault. Lock and account change unmount the keyed private providers and abort work tied to the unlocked session. [Directory](../src/accounts/directory.ts) · [Workspaces](../src/accounts/workspaces.ts) · [Session lifecycle](../src/auth/session.tsx)

People brings Trusted People, Shared by me and Shared with me into the standard app shell. The recipient shell, recipient-only unlock and sign-in, and fixed owner identity were retired. Legacy `/received` links redirect to Shared with me. Received records open through grant-scoped routes and stay out of private vaults. Universal search groups owned matches by vault and authorized received matches under Shared with me, with a combined cap of 50. It checks the appropriate source again before opening a result. Result rows display the record title, type and category. [Routes](../src/routes.tsx) · [Search](../src/layouts/global-search.tsx)

An existing invitee signs in and unlocks. A new invitee completes standard setup and returns directly to the invitation. Acceptance checks the intended verified email and invitation state and grants no records. An accepted connection lets either participant explicitly designate the other as trusted and issue a share. Declined, cancelled and expired invitations create no connection. Removing a contact ends that direction’s designation and lets the owner choose what happens to existing grants. Closing either account ends the connection and the affected access. [Invitation](../src/pages/people/InvitationPage.tsx) · [Sharing lifecycle](../src/sharing/sharing-service.ts)

Registration creates the account only after recovery kit confirmation. Re-verifying the email resumes a valid pending setup in the same browser runtime and replaces the previous attempt ID. Refresh resets the demo. Ordinary registration leads to optional onboarding and the Home getting-started card. The passkey chooser and verification inbox are simulations. Account recovery uses another passkey or a single-use recovery code and returns to the locked vault. Vault recovery stages the new password and recovery kit, then replaces both at confirmation while preserving records. An interruption before confirmation leaves the old password and kit usable. [Authentication](../src/auth/auth-service.ts) · [Registration](../src/pages/auth/signup/SignUpPages.tsx) · [Vault recovery](../src/pages/auth/unlock/UnlockPages.tsx)

Account settings group profile, sign-in and devices, vault protection, security activity, preferences and data. Locked settings expose passkeys and sessions. The account directory scopes security changes and activity to the active account. Cross-tab lock and sign-out messages contain the action and an opaque account identifier. The export flow prepares an unencrypted, non-restorable demo manifest of counts by vault and record type. Export excludes received information, record contents, vault titles and security materials. Closure requires a simulated fresh passkey check and typed email, ends the account’s sessions and sharing access, and removes its workspace and private contacts. Other accounts retain their own records and contacts. [Account](../src/pages/account/AccountPage.tsx) · [Export](../src/pages/account/ExportPage.tsx) · [Manifest](../src/account/export-manifest.ts)

## Automated regression evidence

The full suite passed **241 tests in 32 files** with `pnpm test --maxWorkers=4`. The earlier parallel browser and suite run hit the Account test’s default wait while the workspace was loading. Type checking, lint, Prettier, the production build and the Git whitespace check passed. The contrast checks used Chrome, where Axe has access to computed color and layout.

| Coverage | Evidence |
| --- | --- |
| Account setup and authentication | Independent registration and first record, resuming after re-verification, stale attempt rejection, existing-address response, account-specific master passwords and recovery material, one-use codes, superseded verification and expired pending registration. [Authentication service](../src/auth/auth-service.test.ts) · [Auth journeys](../src/pages/auth/auth-flows.test.tsx) |
| Recovery and sensitive actions | Previous kit remains usable until confirmation, replacement invalidates the previous kit, session-bound recovery, and session-bound fresh passkey checks. [Authentication service](../src/auth/auth-service.test.ts) · [Account journeys](../src/pages/account/account.test.tsx) |
| Invitations and directional trust | Both entry paths, wrong-account rejection, acceptance without record access, two senders sharing with one existing account, explicit sharing in the reverse direction, and closed-account isolation. [Invitation lifecycle](../src/pages/people/sharing-lifecycle.test.tsx) · [Sharing service](../src/sharing/sharing-service.test.ts) |
| Sharing safeguards | Grant-scoped reads, stable snapshots, exact attachment versions, stale operations, revocation, expiry and lost access after record moves. [Sharing service](../src/sharing/sharing-service.test.ts) |
| Export and sessions | Manifest contents, cancellation and retry, device actions, manual and inactivity lock, and simulated current-session termination. [Account journeys](../src/pages/account/account.test.tsx) · [Manifest](../src/account/export-manifest.test.ts) |
| Unified search | Shared cap, independent groups, keyboard navigation, and opening a received result with its type and category visible. Browser verification caught a sender label introduced during migration. The search projection and result row now omit it, and the test covers the approved presentation. [Search tests](../src/layouts/global-search.test.tsx) |

## Browser verification

The production build ran in headless Chrome 158.0.8127.108 on Windows. Axe 4.14.1 reported zero violations across **150 scans** using WCAG 2.0, 2.1 and 2.2 A/AA rule tags. The matrix covered 24 full-page states and the active account closure dialog at 320 × 720, 390 × 844 and 1,440 × 900, each in light and dark themes. The scans found no horizontal overflow or dialog clipping. The browser reported no console errors or uncaught exceptions. The viewports were emulated.

| Journey | Observed result |
| --- | --- |
| Returning customer and search | Alex chose his passkey and unlocked Home. Searching a term present in both sources returned an owned passport under Personal and a received licence under Shared with me. The Down Arrow and Enter opened the grant-scoped licence. |
| Registration and invitation | A new invitee registered and returned directly to the intended invitation. Acceptance opened Shared with me. A separate registration reached Welcome, and skipping it showed Get started on Home. |
| Export and locking | Review led to preparation. Cancelling returned to review, and preparing again completed. Locking during a later preparation aborted the export and removed the unlocked content. |
| Vault recovery | The lost-kit screen explained the available options. Alex verified the kit, chose a new password, saved the replacement kit and confirmed it. The vault reopened at the previously requested export page. |
| Session termination and lost sign-in methods | The devices dialog’s simulation ended the current session and showed a sign-out message. The lost-everything disclosure explained the limits of restoring sign-in. |
| Cross-tab isolation | Alex locked two tabs sharing his account scope. Signing out Alex also signed out both of his tabs. Casey stayed unlocked in a third tab through both actions. |
| Account closure | A passkey check opened confirmation. Submitting an empty confirmation moved focus to the email field. After closing Casey’s synthetic account, Alex could sign in and find his own passport. The export link in the dialog now has an underline and the rescan found no violations on the active dialog. |

## Approved product documentation

The Step 3G brief approved the product wording below. The PRD, SAD, SEC and M06 now record independent accounts, the invitation paths, directional trust, entitlement-free acceptance and retrieval, and the separate authorization for shared vault membership. [M06](IMPLEMENTATION-PLAN.md#m06--narrow-trusted-selective-sharing)

| Document | Approved product direction |
| --- | --- |
| [PRD §02 and §03](PRD.md#03-core-journeys-and-behaviour) | “Every Nithly customer has an independent account. An invitee can sign in to an existing account or create one through standard setup. Accepting an invitation and retrieving authorized shared information are available without a paid subscription. Either participant can explicitly designate the other as a trusted person after acceptance. Each share requires a separate choice by its owner.” Add this to the selective sharing journey and keep team vault membership under team collaboration. |
| [SAD §03](SAD.md#03-storage-and-consistency) | “Private workspaces belong to independent accounts. An accepted connection links two account identities. Each trusted-person designation belongs to the account that creates it. Received records use a grant-scoped projection while remaining owned by the issuer. Shared vault membership has a separate authorization model.” Add this before the storage lifecycle and leave schema proposals for architecture review. |
| [SEC §04](SEC.md#04-authentication-recovery-and-sharing) | “Invitation acceptance establishes a connection after verification of the intended account. Access to selected records requires an explicit grant issued by the source account. Trusted-person designations and grants are directional. Selective access and shared vault membership require their own scope and lifecycle checks under R2.” Add this to Collaboration before the production mechanisms. |

Production work requires approved account and invitation contracts, verified email delivery and abuse controls, WebAuthn and server sessions, reviewed setup and recovery transitions, server-side tenant authorization, versioned grant enforcement and recipient key binding. It also requires trusted activity events, an encrypted export and restore format, authoritative closure and retention policy, and the entitlement rules for future paid capabilities. R0, R1 and R2 remain release gates. [Production dependencies](STEP-3F-PLAN.md#b15-production-dependencies)

## Performance

| Measurement | Step 3F | Approved baseline |
| --- | ---: | ---: |
| Vite entry JavaScript, gzip | 147.34 kB | 164.36 kB target, 205.47 kB ceiling |
| Cold transfer through sign-in | 160.30 kB across 6 responses | ~226.27 kB |
| Cumulative transfer through unlocked Home | 289.36 kB across 37 responses | ~279.17 kB |

Transfer is the compressed HTTP response size including headers in Chrome with cache disabled, using a gzip loopback server. The smaller entry reduces cold sign-in transfer. Cumulative Home transfer rose 10.19 kB, or 3.6%. Dynamic route chunks and fixture assets contribute to the cumulative cost. This capture represents the local browser and network. [Benchmark instructions](../bench/README.md)

The repository’s Chrome harness measures computation on deterministic data with 8 warm-up and 50 measured runs. Search over 5,000 records, with a 50-result cap, measured **0.30 ms median, 0.60 ms p95 and 1.20 ms max**. Maintenance with 5,000 records and 2,000 reminders measured **8.35 ms median, 14.60 ms p95 and 17.50 ms max**. The harness loads the app’s functions through Vite and measures the computation apart from rendering. [Harness](../bench/run.mjs) · [Dataset](../src/bench/dataset.ts)

| Rendered interaction | Local observation |
| --- | ---: |
| Open passkey chooser, then choose Alex and reach unlock | 383 ms to open, then 96 ms to unlock screen |
| Submit unlock and render Home | 243 ms on the main run, 195 ms for Alex and 206 ms for Casey in the account-isolation run |
| Switch from Alex’s signed-out tab to Casey’s Home | 126 ms from starting the new passkey flow |
| Search until owned and received results appear | 30 ms |
| Registration actions from sending the code through kit confirmation | 26–48 ms per action across two registrations |
| Vault recovery from key check through kit confirmation | 35–50 ms per action |
| Accept invitation and render Shared with me | 58 ms |
| Prepare export | 633 ms, including the demo’s 600 ms progress interval |

Each rendered figure comes from one or two scripted observations and includes the page update. Unlock-to-Home includes initial workspace creation where applicable. The browser run measures that combined interaction. The timings use synthetic authentication and local fixtures. The unified search observation used two matching records. Large received collections remain a separate performance check.

## Acceptance status

Step 3F is accepted for synthetic frontend progression. The verification covers synthetic fixtures in one browser runtime and emulated Windows Chrome viewports. Physical-device, cross-browser and assistive-technology checks remain open. The Step 3G plan tracks the wrong-account invitation handoff and Account test investigation, plus the Home transfer and large received-search measurements that carry into the Step 3H audit. [Step 3G plan](STEP-3G-PLAN.md)
