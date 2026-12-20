# Step 3F — Authentication, Onboarding, Recovery and Security

**Revised implementation plan, approved with refinements · December 13, 2026**

Step 3F completes the synthetic account and security experience. It covers registration, sign-in, unlocking, onboarding, account and vault recovery, the recovery kit, passkeys, sessions, security preferences and activity, export and account closure.

This revision adds the account identity decision of December 13. Every customer, including an invited trusted person, has their own independent Nithly account and uses the same workspace. Owner and recipient are roles within a relationship, not account types. Step 3F therefore starts by making the synthetic data account-scoped and retiring the separate recipient workspace. The rest of the security journeys are then built on that foundation.

Everything stays synthetic and in memory. This frontend demonstrates the approved account and sharing behavior. [Implementation and acceptance report](STEP-3F-ACCEPTANCE.md) · [PRD](PRD.md) · [SAD](SAD.md) · [SEC](SEC.md) · [M02](IMPLEMENTATION-PLAN.md#m02--secure-personal-vault) · [M06](IMPLEMENTATION-PLAN.md#m06--narrow-trusted-selective-sharing) · [Step 3E addendum §7](STEP-3E-ACCEPTANCE.md#7-owner-and-recipient-account-model) · [Repository guidance](../CLAUDE.md)

**Approved** marks a requirement taken from the PRD, SAD, SEC, the implementation plan or one of your decisions. **Proposed** marks my design choice or assumption, for you to review.

## Part A — Independent accounts

### A1. Current architectural limitations

The baseline run passed **202 tests in 30 files**.

| Limitation | Where | Effect |
| --- | --- | --- |
| **One global owner workspace** | Vaults, items, records (with reminders), attachments, reminder dismissals, reminder notification preference and account security state are each module-level singletons. [vault-service.ts](../src/vault/vault-service.ts) · [item-service.ts](../src/vault/item-service.ts) · [record-service.ts](../src/records/record-service.ts) · [attachment-service.ts](../src/attachments/attachment-service.ts) · [use-maintenance.ts](../src/reminders/use-maintenance.ts) · [notification-preferences.ts](../src/reminders/notification-preferences.ts) · [account-service.ts](../src/account/account-service.ts) | There is exactly one set of private data. A second account would see the first account's records, or registering would have to overwrite them. |
| **Hard-coded owner identity** | `ownerId = 'demo-owner'` and `scopeIsOwner` in [model.ts](../src/sharing/model.ts) and [sharing-service.ts](../src/sharing/sharing-service.ts). Contacts, invitations and shares have no issuing-account field. | Authorization is "is this the one owner?", not "does this account own this contact or share?". |
| **Recipients are a different kind of account** | `recipientId` on the session, `signInDemoRecipient`, the `/received/*` routes with `RecipientShell` and `RecipientUnlock`, and `RequireSession recipient`. [session.tsx](../src/auth/session.tsx) · [route-guards.tsx](../src/auth/route-guards.tsx) · [ReceivedPages.tsx](../src/pages/people/ReceivedPages.tsx) · [routes.tsx](../src/routes.tsx) | A recipient has no vaults, cannot share, and lands unlocked without a passkey or master password. The owner's Shared with me tab is a placeholder. |
| **Recipient identity comes from sharing** | `recipients` and `recipientByEmail` in the sharing service invent recipient IDs per invitation. `demoAccount(email)` signs in whoever the email maps to. [InvitationPage.tsx](../src/pages/people/InvitationPage.tsx) | Accounts don't exist independently of invitations, and there's no registration path for an invitee. |
| **Sources are read from the global store** | The sharing service snapshots and liveness checks read `recordService` and `attachmentService` directly. The impact registry in [impact.ts](../src/sharing/impact.ts) registers one global lookup. | A share can't name which account's records it came from. |
| **Search is either/or** | `GlobalSearchProvider` searches owned records in the owner shell and received records in the recipient shell. [global-search.tsx](../src/layouts/global-search.tsx) | There's no single palette with both sources. |

**What already supports the change.** Every sharing call already takes an explicit `Actor` with an abort signal. Snapshots are immutable and are read only through grant checks. Locking unmounts every private provider. Received information never enters owner providers.

### A2. Proposed independent account model

**Accounts (Proposed).** A synthetic account directory stands in for the server's users table and is separate from any workspace. Each account has:

- an opaque `accountId`, a verified email, a display name and a status (active or closed)
- its own passkeys, sessions, recovery kit and codes status, auto-lock, reminder channel, onboarding state and activity
- its own workspace: vaults, credentials and notes, documents and attachments, assets, instructions, packets, reminders and reminder dismissals

**Relationships.** The synthetic sharing service keeps contacts, invitations, connections, designations and grants separately.

| Concept | Owned by | Grants access? |
| --- | --- | --- |
| Contact | The account that added it. Private to that account. | No |
| Invitation | Issued by the contact's owner to the contact's email. Opaque ID, 7-day expiry. | No |
| Connection | Links two accounts when the intended recipient accepts an invitation. | No |
| Trusted-person designation | Controlled by the account that designates the other participant in an accepted connection. | No |
| Share | Issued by one account to a trusted person. Holds immutable snapshots. | Yes, to exactly the selected snapshots and file versions |

Trust is directional. After Casey accepts Alex's invitation, Casey may use the existing connection to designate Alex and explicitly share a selection. Either participant can remove their own designation and choose whether to revoke its grants. A declined, cancelled or expired invitation creates no connection. Closing either account ends the connection.

**Sample accounts (Proposed, D10).**

- **Alex Morgan** (`alex@example.com`) keeps today's full sample workspace.
- **Casey Rivera** (`casey@example.com`) has a small workspace of one vault and a few records. Casey has already accepted an invitation from Alex, and has one active share to Alex.
- **Sam Morgan** and **Jordan Lee** have no account. They exist only as Alex's contacts, so an invitee can register.
- Any account registered during the session is added to the directory with an empty Personal vault.

### A3. Account-scoped synthetic data strategy

**Workspace registry (Proposed, D6).** Each store becomes a factory, and a registry holds one workspace per account.

```text
workspaces.of(accountId) → { vaults, items, records, attachments, maintenance, preferences, security }
```

- **Creation:** workspaces are created lazily. Alex's and Casey's come from fixtures. A registered account's starts as an empty Personal vault.
- **Registration and closure:** registering adds a workspace and never resets another one. Closing an account deletes only that account's workspace.
- **How the UI reaches it:** a `WorkspaceProvider` inside the unlocked shell takes the session's `accountId` and supplies `useWorkspace()`. It is keyed by `accountId`, so changing account remounts every private provider. UI code no longer imports a store singleton. Only the provider can name an account's workspace, and only for the signed-in account.
- **Sharing service:** this is the one cross-account component, standing in for the server. It reads an issuing account's workspace only inside its own grant-checked operations. It never returns that workspace.
- **Impact checks:** the record, attachment and vault mutation boundaries pass their own `accountId` with the targets, so a check sees only that account's shares.

**Device-level settings stay device-level.** The theme remains the single approved `localStorage` key. Nothing account-scoped goes into browser storage.

### A4. Unified authentication and application experience

**Session (Proposed).** The session becomes `{ status, accountId, profile }` for signed-in states. `recipientId`, `signInDemoRecipient` and the `recipient` guard flag are removed. There is one locked state, one unlocked state and one route guard per state.

**Sign-in (Proposed, D12).** The simulated passkey prompt (D4) shows a list of sample passkeys, like a browser's passkey chooser: Alex, Casey and any accounts registered in this session. Choosing one signs in to that account. The master-password unlock and every recovery path then work the same way for every account.

**One workspace.** Every account gets the same shell, navigation and destinations.

| Destination | Change |
| --- | --- |
| People › Trusted People | Lists only the signed-in account's own contacts. |
| People › Shared by me | Lists only shares this account issued. |
| People › Shared with me | Replaces the placeholder with the received list now in `ReceivedPage`. |
| Received records | Move from `/received/:shareId/:entryId` to `/people/shared-with-me/:shareId/:entryId`. |
| Old `/received*` URLs | Redirect to `/people/shared-with-me` without carrying IDs (D13). |
| Home | The sharing attention item covers both directions: a recipient issue for my shares, or a pending invitation for me. |

### A5. Invitation and registration journeys

The invitation link stays a public route, `/demo/invitation/:inviteId`, standing in for the emailed link. The landing names the sender and states that accepting shares nothing until information is chosen. It offers:

- **Sign in to respond:** for someone with an account. Passkey prompt, then unlock, then back to the invitation.
- **Create an account:** the standard registration, with the invited email prefilled and editable, and every mandatory security step. Then back to the invitation.

**Keeping the context (Proposed).** The pending invitation ID is held in session memory, never in storage. The ID is already in the emailed link's URL, and nothing else is added. It survives registration, sign-in, unlocking and the mandatory setup steps, then opens the acceptance screen inside the workspace. Optional onboarding comes after the invitation is answered, never before. The kept ID is dropped on sign-out, on account change and once answered.

**Accepting (Proposed, D11).**

- **Intended account:** the account's verified email must match the invitation's email, after normalization.
- **Wrong account:** sees one generic message: "This invitation was sent to a different account. Sign out and sign in with the account it was sent to." It doesn't show the intended address.
- **Explicit action:** both Accept and Decline are explicit. Acceptance creates the connection and opens Shared with me, preserving any earlier shares.
- **Repeats and stale invitations:** a repeated accept returns the same result. Expired, cancelled and superseded invitations show the existing unavailable state.

**A person connected to several customers.** Casey can accept invitations from Alex and from a newly registered account. That is one account, two relationships, and both senders appear in Shared with me.

**Existing addresses during registration.** These follow the anti-enumeration design in section 5. An invited person who already has an account is told on the invitation landing to sign in. Registration never confirms whether an account exists.

### A6. Required changes to existing Step 3E functionality

| Step 3E element | Change |
| --- | --- |
| `ownerId`, `scopeIsOwner`, owner-only checks | Replaced by ownership checks: `contact.ownerAccountId`, `share.issuerAccountId` and `share.recipientAccountId` against `actor.accountId`. |
| `recipients`, `recipientByEmail`, `demoAccount` | Replaced by the account directory and relationships. Readiness and "verification required" become per-relationship states, keeping the generation check that suspends shares. |
| Snapshot reads | Read from `workspaces.of(share.issuerAccountId)`, inside the service only. |
| `RecipientShell`, `RecipientUnlock`, `/received*`, demo recipient form | Removed. `ReceivedPage` and `ReceivedRecordPage` move under People and keep their rendering, revalidation and generic unavailable state. |
| Contact removal (revoke by default) | Unchanged. Removing a contact never touches the recipient's account. |
| Revoke, expiry, move, delete, versions, stale confirmations | Unchanged in behaviour. Every test is adapted to explicit accounts, with no assertion weakened. |
| `withdrawOwnerSharing` on closure | Becomes `closeAccount(accountId)`. It ends shares issued by and to that account, cancels its invitations and removes its contacts and relationships. |
| Universal search | One palette per account, covered in A7. |

This removes existing behaviour and rewrites Step 3E tests, which counts as a destructive change under the repository rules. Approving this plan approves those removals. I'll list every removed export and every adapted test in the checkpoint report.

### A7. Ownership and authorization boundaries

| Data | Readable by | Enforced in |
| --- | --- | --- |
| Vaults, records, attachments, reminders, preferences, security state | The owning account, only when unlocked | The workspace registry, reachable only through the session's `accountId` |
| Contacts, invitations issued, Shared by me | The issuing account | Sharing service ownership checks |
| Invitation landing | Anyone holding the link: sender name and status only | Sharing service |
| Accepting or declining an invitation | The account whose verified email matches | Sharing service |
| Shared with me entries, snapshots, file versions | The recipient account of a live share | Sharing service grant checks, revalidated on every open |

**Universal search (Approved, unchanged rules).** One palette for the signed-in account:

- **Owned records:** grouped by vault, from the workspace.
- **Received records:** one Shared with me group, from the sharing service.
- **Rows:** title, type icon and secondary label. No sender, and no filters.
- **Ranking:** both sources use the same ranking function and are merged by score under a shared 50-result cap (D14). The two projections are built separately and joined only for display.
- **Opening a result:** revalidates against its own source.

**Isolation rules.**

- No account can name another account's workspace.
- Locking or signing out unmounts the keyed providers.
- Switching account remounts everything, and the session keeps no previous account's path, invitation or draft.
- Owned and received data never share a store, cache or route.

### A8. Affected services, components and routes

- **New:**
  - `src/accounts/directory.ts`: accounts, emails, status, passkey list.
  - `src/accounts/workspaces.ts`: the registry and factories wiring.
  - `src/accounts/workspace-provider.tsx`: `useWorkspace()`.
  - `src/accounts/fixtures.ts`: Alex, Casey, and the contacts with no account.
- **Factories:**
  - `vault-service`, `item-service` and `record-service` become factories, with reminders inside records.
  - `attachment-service` is already a factory.
  - `use-maintenance` dismissals and `notification-preferences` move into the workspace.
  - `account-service` state moves into the workspace's security section.
- **Call sites moved off singletons:**
  - **`recordService` (18 files):** global search; the instruction and packet pages; the record pages, form, delete, links and summary; the reminder commands, actions and maintenance hooks; `connected-records`, `vault-data` and the attachment service.
  - **Other stores:** `vault-data`, `use-attachment-scope`, the auto-lock and Account pages.
  - **Tests:** 9 test files.
- **Sharing:** `model.ts`, `sharing-service.ts`, `impact.ts`, `use-sharing.ts`, `snapshots.ts`. Contacts, invitations, relationships and shares gain account fields.
- **Session and routes:** `session.tsx`, `route-guards.tsx` and `routes.tsx`. Recipient routes are removed, Shared with me records are added under People, and `/received*` redirects.
- **People:**
  - `PeoplePage.tsx`: the Shared with me list.
  - `ReceivedPages.tsx`: the list and record views reused under People, with the shell and unlock removed.
  - `InvitationPage.tsx`: sign in or create an account, keep the context, accept.
- **Search:** `global-search.tsx` gets one palette with two sources.
- **Home:** `OverviewPage.tsx` gets attention for both directions.

### A9. Migration from the fixed demo-owner structure

Each stage keeps the full suite green before the next starts.

1. **Factories behind the existing exports.** Convert the stores to factories. Add the directory and registry. Temporarily point the existing singleton exports at Alex's workspace. Behaviour and tests stay unchanged.
2. **Session identity and the provider.** Add `accountId` to the session and add `WorkspaceProvider`. Move call sites to `useWorkspace()` file by file, then delete the transitional singletons.
3. **Sharing ownership.** Add the account fields, ownership and recipient checks, and relationships. Replace `ownerId`, `recipients` and `demoAccount`. Adapt the Step 3E service tests to two explicit accounts.
4. **One workspace for every account.** Add the passkey chooser and remove `recipientId`, the recipient routes and the shells. Move Shared with me into People, build the unified search and add the `/received*` redirects. Adapt the Step 3E UI journeys.
5. **Invitation journeys.** Sign in or register from the invitation, carry the context through, then accept.

### A10. Additional acceptance scenarios and regression tests

| ID | Scenario | Passes when |
| --- | --- | --- |
| O | Invitee without an account | From the invitation, registers with mandatory setup, returns to the invitation, accepts, sees an empty Personal vault and an empty Shared with me. Receives a later share without creating any record. |
| P | Invitee with an account | Casey signs in from a new invitation, unlocks, accepts, and keeps their own vault and existing received shares. No duplicate account is created. |
| Q | Wrong account | A different signed-in account sees the generic message and can't accept. Nothing about the intended account is shown. |
| R | Both directions | Casey owns records, shares one with Alex and receives one from Alex. Each sees the other's share only under Shared with me, never in Vaults. |
| S | Account switching | After Alex signs out and Casey signs in, no Alex record title, search result, contact, path, draft or preview is present. The reverse also holds. |
| T | Lifecycle independence | Each of these leaves the other account's own vaults, records, kit and sessions unchanged: removing Casey as Alex's contact, revoking one share, changing Alex's master password, replacing Alex's kit, and closing Alex's account. |
| U | Several senders | Two accounts invite and share with Casey. Casey has one account and sees both. |
| V | Registration isolation | Registering a new account leaves Alex's and Casey's workspaces exactly as they were. |
| W | Directional trust | After Casey accepts Alex, neither account gets access automatically. Casey can explicitly designate Alex and share using the existing connection. |

**Regression tests.** Every Step 3E service and UI scenario reruns against explicit accounts:

- contacts and invitations
- selection, review and confirmation
- updates
- revoke and expiry
- versions, move and delete
- verification
- stale confirmations
- references from other accounts

New tests cover ownership and recipient checks, the workspace registry's isolation, the keyed provider remount, and unified search. The search tests check both groups, no sender, a shared cap and revalidation per source.

### A11. Performance implications

- **Entry chunk:** the directory and session change are small. Removing the recipient shell and routes saves a little.
- **Workspace size:** each workspace is created lazily. Only the signed-in account's workspace is built at unlock, plus Casey's small one if a share needs it. Unlocking Alex should therefore cost the same as today.
- **Unified search:** the Shared with me source needs the sharing service in the palette. I'll load it when the palette first opens, not with the shell, so Home's cost doesn't grow. This is one real chunk, not artificial splitting.
- **Measurements:** palette open time, results with both groups, and the 5,000-entry received-search stress case, again in both the development and production builds where seeding allows.
- **Budget:** entry stays at or below 164.36 kB gzip, under the 205.47 kB ceiling. I'll re-measure transfer through sign-in and through unlocked Home against 226.27 kB and 279.17 kB.

### A12. Outstanding production dependencies (account identity)

- Server-issued account IDs, a unique verified email, and a server-side account lifecycle.
- Invitation tokens with expiry and single use, bound to the intended verified identity. This includes an approved policy for accepting with a different address or alias (not supported in this demo).
- Contacts, invitations, relationships and grants stored server-side and scoped by owner account, with an authorization matrix and negative cross-account tests (SEC T04).
- R2 verified recipient key binding before any share can carry real encrypted content, with recipient keys wrapped by each account's own account key.
- The entitlement service, so accepting and retrieving shared information needs no subscription (Step 3G/M07).
- Account closure that withdraws hosted grants and handles relationships held by other accounts.

### A13. Proposed revisions to approved documents (for separate approval)

I won't edit the PRD, SAD or SEC without your instruction. These are the sections affected and the wording I propose:

- **PRD §02 (P-09, P-10) and §03 Team collaboration.** Add: "Every participant, including an invited trusted person, holds an independent Nithly account. Owner and recipient are roles within a relationship. Accepting an invitation creates a relationship and grants no access; access comes only from explicit shares." The P1 team workspace text stays for M08 and later. It is not used for trusted sharing.
- **SAD §03 Storage.**
  - Add `contacts`, `invitations`, `relationships` and `grants` collections, each scoped by an owner account ID.
  - Grants carry issuer and recipient account IDs, snapshot envelopes and expiry.
  - Make clear that `workspaces/memberships` roles aren't used for trusted sharing.
- **SAD §04 API.** Note that grant and invitation endpoints are pending the M06 contracts. Acceptance must be bound to the authenticated account.
- **SEC §04 Collaboration.** Clarify that trusted sharing encrypts each share's snapshot for the verified recipient account's key. It does not encrypt a vault key per member. Each account keeps its own account key and recovery material, and sharing never grants access to another account's vault keys.
- **IMPLEMENTATION-PLAN M06.** Update "One account, both directions" to say an invitee registers their own account through the standard journey. Record that Step 3F completed the frontend items from the Step 3E addendum §7. I can make this edit once you approve the plan, because the implementation plan isn't one of the protected documents.

## Part B — Authentication, recovery and security journeys

### B1. Existing functionality and reusable components

| Area | What already works | Files |
| --- | --- | --- |
| Session | Signed out, locked and unlocked states held only in memory, so a refresh signs out. Lock and sign-out are broadcast to other tabs, with the action name only. An abort signal ends unlocked work. | [session.tsx](../src/auth/session.tsx) |
| Auth placeholder | Passkey sign-in, a separate master-password unlock, recovery codes, and a recovery key that restores the vault only. Errors never echo typed values. | [auth-service.ts](../src/auth/auth-service.ts) |
| Registration | Seven steps from email to done. A memory-only draft, no sensitive URLs, and later steps redirect to the start. | [SignUpPages.tsx](../src/pages/auth/signup/SignUpPages.tsx) |
| Sign-in recovery | "Can't sign in?" offers another passkey or a recovery code, with one message for a wrong email or code. After a code, the user is offered a new passkey. | [SignInPages.tsx](../src/pages/auth/signin/SignInPages.tsx) |
| Unlock and vault recovery | Unlock names the account. "Forgot master password?" leads from the key to a new password, a new kit and confirmation. | [UnlockPages.tsx](../src/pages/auth/unlock/UnlockPages.tsx) · [recovery-kit.tsx](../src/pages/auth/recovery-kit.tsx) |
| Account | Profile, preferences, security, events and closure dialogs, with a passkey check for high-risk changes. A last-passkey guard. Auto-lock at 1, 5, 15 or 30 minutes. Locked settings. | [AccountPage.tsx](../src/pages/account/AccountPage.tsx) · [security-dialogs.tsx](../src/pages/account/security-dialogs.tsx) |
| Shared parts | `AuthScreen`, `PrototypeNotice`, `BusyButton`, `FormError`, `ActionDialog`, `SettingsCard`, `SettingRow` and toasts that survive lock or sign-out. | [form-parts.tsx](../src/pages/auth/form-parts.tsx) · [dialog-frame.tsx](../src/pages/account/dialog-frame.tsx) |

### B2. Implementation gaps

| Gap | Detail |
| --- | --- |
| **Failure states** | The placeholder never cancels, fails an unlock or expires a code. |
| **Registration** | No anti-enumeration, no expiry, no resend cooldown, no resume. The vault is set up before the kit is confirmed, which is the wrong commit point under PRD P-01. |
| **Onboarding** | None exists. |
| **Lost everything** | Losing every passkey and code is unexplained. |
| **Vault recovery** | An interruption after the password changes isn't tracked. |
| **Kit file** | The kit download isn't labelled synthetic. |
| **Deep links** | A deep link opened while locked is lost after unlocking. |
| **Session endings** | The current session can't expire or be revoked. |
| **Devices** | Signing out all other devices has no confirmation or passkey check. |
| **Activity** | Static and unlabelled. |
| **Export** | None exists. |
| **Closure** | Promises retention timings that are only proposals, and misses received information and invitations. |
| **Bundle** | Sign-up and recovery screens load with sign-in. |
| **Routes file** | Mis-encoded text in [routes.tsx](../src/routes.tsx), visible as "Loading your workspaceâ€¦". |
| **Benchmark harness** | Lives only in my scratchpad. |

### B3. Approved security architecture requirements

| Concept | Approved model | Source |
| --- | --- | --- |
| Account identity | Verified email, unique once normalized. | PRD P-01 · SAD §03 |
| Account authentication | WebAuthn passkeys with user verification. No account password, and no email-only way in. | SEC §02, §04 · decision of 2026-12-07 |
| Sign-in fallback | A second passkey, or single-use recovery codes. Rate limited and notified. Grants no vault decryption. | SEC §04 · PRD §03 |
| Sessions | An HttpOnly cookie session. Idle and absolute expiry are proposed at 30 minutes and 24 hours. Rotated, revoked on logout and security events. A passkey check for high-risk actions. | SEC §04 |
| Vault unlock | A local master password. A proposed 5-minute inactivity lock, lock on refresh and logout, broadcast across tabs, and late results discarded. | SEC §04 · PRD P-02 |
| Locked access | Only the permitted account settings. | PRD §03 |
| Vault and key recovery | The recovery kit, after signing in. A new master password, then the used kit replaced. No support override. Losing all decryption material loses the vault. | SEC §04 · PRD §03 |
| Credential changes | Reauthentication. Changing the master password signs out other sessions. A rotated kit invalidates the old one. | SEC §03 |
| Export | Encrypted by default. Never a silent plaintext export. | PRD P-07, §03 |
| Closure | Fresh authentication and disclosed retention. Not reported complete until confirmed. | PRD P-08, §03 |
| Activity | Server-observed. Browser-only events aren't presented as verified. | PRD P-06 · SEC §06 |
| Independent accounts | Every customer, including invitees, has their own account. Roles belong to relationships. | Your decision of 2026-12-13 |

### B4. Outstanding decisions

**Open in the approved documents.** These block production, not this step:

- the account-secret policy
- the recovery procedure
- commit points
- export format and encryption
- session lifetimes
- retention
- recipient export policy
- accepting invitations with an alias

The UI won't invent answers.

**Decisions for you.** D6 and D7 are replaced, and D10–D15 are new.

| # | Decision | Recommendation |
| --- | --- | --- |
| D1 | What a new account starts with | **An empty Personal vault in its own workspace.** No other account is reset. |
| D2 | What the demo export downloads | **A manifest only:** counts by vault and type, labelled synthetic and unencrypted, no record contents, can't be restored. |
| D3 | Retention wording in closure | **Say what happens without promising 30 or 90 days.** These are SEC §06 proposals. |
| D4 | Passkey simulation | **A labelled "Simulated passkey prompt"** with Continue, Cancel and "This device can't use passkeys". |
| D5 | Wrong master password | **One documented failing sample**, "wrong sample password". No typed password kept to compare against. |
| D6 | Account-scoped data | **A workspace registry with factories and a `WorkspaceProvider` keyed by `accountId`** (A3), migrated in stages (A9). |
| D7 | Recipient experience | **Retire the recipient workspace.** Every account uses the same shell, and Shared with me moves into People (A4). |
| D8 | Security alert preferences | **An information row, no toggles.** |
| D9 | Benchmark harness | **`bench/`** holds the Node script (DevTools protocol, no new dependency) and README. **`src/bench/dataset.ts`** holds the deterministic generator. You commit them. |
| D10 | Sample accounts | **Alex keeps the full workspace. Casey gets a small one with one share each way already accepted.** Sam and Jordan have no account. |
| D11 | Intended-account check | **The verified email must match the invitation's email.** A wrong account gets a generic message. |
| D12 | Choosing an account at sign-in | **The simulated passkey prompt lists sample passkeys**, the way a browser does. |
| D13 | Old `/received*` links | **Redirect to `/people/shared-with-me`** without carrying IDs. |
| D14 | Unified search order | **One ranked list over both sources with a shared 50-result cap.** Vault groups come first, then Shared with me. |
| D15 | Approved document revisions | **Edit IMPLEMENTATION-PLAN M06 after this plan is approved.** The PRD, SAD and SEC wording in A13 waits for your explicit go-ahead. |

### B5. Registration and sign-in

**Registration.** The steps are email, verify, passkey, master password, recovery kit, confirm, done. Then the invitation, if one is waiting, and then the optional welcome.

- **Commit point (Proposed).** Until the kit is confirmed, nothing about the vault is committed. `prepareVault` issues the synthetic kit, then `completeSetup` creates the account's directory entry and its empty Personal vault at confirmation.
- **Resume (Proposed).** A verified email with a registered passkey is a pending setup, kept in memory. Re-entering the email or signing in with that passkey returns to "Choose your master password". A refresh clears it.
- **Existing account (Approved: SEC §06).** Shows the same "Check your email" screen. A demo note says the real service would send that person a sign-in reminder, and the code can't succeed. Nothing confirms an account exists.
- **Duplicate submissions.** Operation IDs make retries return the first result. Late results after leaving the flow are ignored.

**Sign-in states**, through the prompt (D4, D12):

| State | Message and next step |
| --- | --- |
| Cancelled | "Sign-in was cancelled." Try again. |
| Device can't use passkeys | "Use a passkey on another device" or "Can't sign in?". |
| Unavailable | The existing retry message. |
| Session ended | "Your session ended. Sign in again." Names no account. |
| Closed account | One generic failure message. |

**Can't sign in?** Gets a third choice, "I've lost every passkey and recovery code". It explains that Nithly can't restore sign-in by email or through support, and suggests checking other devices and saved codes. There is no bypass.

### B6. Account verification

| State | Behaviour |
| --- | --- |
| Correct | Any 6 digits except the samples below. |
| Incorrect | Sample `000001`. |
| Expired | Sample `000000`, plus a 10-minute clock in tests. |
| Resend | Allowed after a 30-second cooldown, announced politely. The old code stops working. |
| Change email | Keeps the name. |
| Leave | Back to sign in. |

No email is sent, and no token or OTP is generated. Production rate limits, uniform responses and owner alerts are listed in B15.

### B7. Passkeys

Add, rename and remove go through the prompt. Each passkey shows when it was added and last used, and "This device". Passkeys belong to one account.

The copy explains three things:

- passkeys sign you in but don't unlock the vault
- keep two
- removing a passkey doesn't change your master password or kit

**Guards.** The last passkey can't be removed (Approved). Removing this device's passkey asks for an extra confirmation. A second-passkey suggestion appears in onboarding and in Account, and never blocks anything.

### B8. Vault unlocking

The unlock screen covers:

- who is signed in, and that the vault is locked on this device
- the master password
- a wrong-password failure (D5)
- "Forgot master password?"
- locked settings
- sign out

**Requested destination (Proposed).** Owner paths and Shared with me paths reached while locked are kept in session memory and opened after unlocking. The page then revalidates, so content that is gone or revoked shows the generic unavailable state. The kept path is dropped on sign-out, on account change and when the session ends. A kept invitation takes priority.

### B9. First-time onboarding

**Mandatory (Approved, P-01).** Passkey, master password and kit confirmation.

**Optional (Proposed).** A `/welcome` page in the unlocked shell, offering four first actions that use the existing create flows:

- save a password
- add a document
- record an asset
- write an instruction

It also has two short facts: how sign-in, unlocking and recovery differ, and that adding a trusted person shares nothing.

**Skip** goes to Home, which shows one dismissible "Get started" card until the first record is saved or the card is dismissed. Dismissal is stored in the account's workspace preferences. For an invitee, the welcome appears after the invitation is answered, and Shared with me is linked from it. Creating a record is never required. There are no scores, tours or overlays.

### B10. Account and vault recovery

| | Account recovery | Vault recovery |
| --- | --- | --- |
| **Restores** | Sign-in only | Decryption of this account's vaults |
| **Uses** | Another passkey or a recovery code | This account's kit, after signing in |
| **Ends at** | Unlock, with the vault still locked | Unlocked, with a new password and a new kit |
| **If everything is lost** | No other way in, said plainly | The vault can't be recovered, by you or Nithly |

Each account's recovery material is its own. Recovering one account never touches another.

**Vault recovery handling.**

- **Invalid key:** gives a generic message and changes nothing.
- **Interrupted after the password changes:** the account records the kit as unconfirmed. The next unlock asks for confirmation before the workspace opens.
- **Interrupted before:** changes nothing.
- **Reset:** there is no destructive reset.

### B11. Recovery kit

Account shows two rows: the kit status and Replace (with a passkey check), and recovery codes with Make new codes. The replacement copy explains the old kit stops working, and that any copy taken earlier could have been used until now.

The downloaded file and the on-screen kit gain the header "SYNTHETIC DEMO — this kit cannot recover any real account or vault." Nothing is logged or persisted.

### B12. Sessions and devices

**Sessions.** Each account has its own session service: this device plus representative fixtures, with approximate times and no locations. The current session's signals, requested path and invitation context belong to that account.

**Devices dialog.**

- Signing out one device asks for confirmation.
- "Sign out all other devices" needs a passkey check and confirmation.
- This device signs out through the normal Sign out.

**Ending the current session.** Expiry and revocation sign the user out, not just lock, with the B5 message. They are triggered by fault injection or the labelled "Simulate this session ending" control. Ending one account's session doesn't affect another account. Lifetimes appear as "proposed" text, not as settings.

### B13. Security preferences and activity

**Preferences, all per account.**

- **Auto-lock:** unchanged.
- **Manual lock:** an explanation is added.
- **Security alerts:** an information row (D8).
- **Reminder notifications:** unchanged.
- **Theme:** stays per device.

**Activity.** Each account records its own synthetic events:

- sign-in
- failed sign-in or unlock (time only)
- passkey changes
- master password changed
- kit or codes replaced
- vault recovery
- device signed out
- preference changes
- email changed
- export prepared
- invitation accepted

Events carry no titles, values, codes, keys or invitation IDs. Account shows the latest ten with "Show all", a link to People for sharing activity, and the line "Sample activity. Not an audit log."

### B14. Data export and account closure

**Export.** A lazy route at `/account/export`.

1. **Select:** this account's own vaults, plus attachments.
2. **Review:** what is included and excluded. Received information is excluded, as are security activity and recovery materials. The review also covers protection ("Exports will be encrypted. The format is under security review. This demo file is not encrypted and contains no record contents.") and the user's responsibilities.
3. **Prepare:** progress, with Cancel.
4. **Complete:** download the manifest (D2).
5. **Failure:** with Retry.

Lock, sign-out, the session ending or leaving the page aborts preparation through the account's signal. Export doesn't depend on a plan.

**Closure.** A larger dialog.

1. **Export first:** a link to export.
2. **What ends:**
   - this account's vaults and every record type are deleted
   - its contacts and pending invitations are removed
   - shares it issued stop working
   - information shared with it is no longer available to it, while the senders keep their own records
   - its sessions end
   - its kit and codes stop working
3. **Confirm:** a passkey check, then typing the email.

One short list separates three actions:

| Action | Effect |
| --- | --- |
| Lock | Signed in, vault closed |
| Sign out | Session ended |
| Close account | Deleted |

There is no grace period, and retention wording follows D3.

**In the demo, closure:**

- marks the account as closed in the directory
- deletes only that account's workspace
- calls `closeAccount(accountId)` in the sharing service
- leaves every other account's vaults, records and contacts untouched

A test checks the last point (Scenario T). For other accounts, their shares to the closed account show as ended. Their contact entry for that person remains, because it's their private data.

### B15. Production dependencies

- **Approvals and policies:**
  - R0 protocol approval
  - the account-secret decision
  - commit points
  - KDF and device benchmarks
- **Authentication and verification:**
  - real WebAuthn with server challenge verification
  - real email verification with rate limits, uniform responses and owner alerts
- **Recovery codes:** server-stored digests, rate limiting and notification.
- **Sessions:**
  - HttpOnly sessions with server-enforced expiry
  - rotation and revocation, with CSRF and Origin checks
  - step-up freshness rules
- **Activity:** trusted server events with retention and tamper resistance.
- **Export:** the encrypted format, packaging, restore and recipient export policy.
- **Closure:** authoritative deletion, backup expiry and hosted grant withdrawal, under an approved retention policy.
- **Account identity and relationships:** see A12.
- **Release gates:** independent security review and the SEC §07 gates.

## Part C — Delivery

### C1. Checkpoints

Each checkpoint ends with the full suite, typecheck, lint and format check passing, and a short report.

1. **Independent accounts.** Migration stages A9.1–A9.3: factories, registry, directory, the session's `accountId`, the provider, and sharing ownership. Includes the routes-file encoding fix and the benchmark harness.
2. **One workspace for every account.** A9.4–A9.5: the passkey prompt and chooser, removing the recipient shell, Shared with me in People, unified search, redirects and the invitation journeys.
3. **Registration, verification, sign-in, unlock and onboarding.** The commit point, resume, existing addresses, failure states, the requested destination, the welcome page and the Home card. Also lazy-loading the auth routes.
4. **Recovery.** Account recovery dead-end copy, vault recovery interruption, kit status and labelling, and codes.
5. **Account.** The restructured page (B16), passkeys, devices and session ending, preferences, activity, export and closure.
6. **Verification.**
   - Automated checks: the full suite, typecheck, lint, format, build and whitespace.
   - Browser checks: Scenarios A–W in production-build Chrome, and Axe at 320, 390 and 1,440 px in both themes.
   - Keyboard checks.
   - Measurements: sign-in, unlock, setup, recovery and search timings; the committed benchmarks; bundle and transfer.
   - The acceptance report.

### C2. Navigation and design (B16)

Account stays one page with six cards.

| Card | Contents |
| --- | --- |
| Profile | Name and email. |
| Sign-in and devices | Passkeys, recovery codes, devices. |
| Vault protection | Master password, recovery kit, auto-lock. |
| Security activity | The latest events. |
| Preferences | Theme, reminder notifications, alert information. |
| Your data | Export, sign out, close account. |

Export gets its own route. Locked settings keep only sign-in and devices. People keeps its three tabs, now real for every account.

The design reuses `AuthScreen`, `SettingsCard`, `SettingRow`, `ActionDialog`, the existing alerts and both themes. There are no new visual patterns. The copy avoids "session token", "envelope" and "WebAuthn". Every new screen gets checked at 320 px.

### C3. Proposed synthetic service interfaces

None of these are HTTP contracts, and `src/api/contracts` is unchanged. All use discriminated results, operation IDs for retryable writes, the account's session signal and fault injection for tests.

| Service | Contract (Proposed) |
| --- | --- |
| `accounts/directory` | `find(accountId)`, `passkeysForChooser()`, `register(pending)` (at commit), `close(accountId)`. |
| `accounts/workspaces` | `of(accountId)` returns that account's stores, and `remove(accountId)`. Used only by `WorkspaceProvider` and the sharing service. |
| `registration-service` | `start(email, name, op)` returns the same pending result for new and existing addresses. Also `verify(code)`, `resend()`, `registerPasskey()`, `prepareVault()`, `completeSetup(op)` and `resume(email)`. |
| `auth-service` | Passkey sign-in through the prompt, returning `{ accountId, profile }` or cancelled, unsupported, unavailable or failed. Recovery-code sign-in. `unlockVault`. Vault recovery split into `verifyRecoveryKey`, `replaceMasterPassword` and `confirmNewKit`. |
| `passkey-prompt` | A UI adapter for the simulated prompt and chooser. Replaceable by WebAuthn later. |
| `session-service` (per account) | `list()`, `signOutDevice(id, op)`, `signOutOthers(op)` and `simulateEnd(reason)`. |
| `account-service` (per account) | The existing methods, plus onboarding state, kit status and activity. |
| `export-service` | `plan(vaultIds, attachments)`, `prepare(plan, signal, onProgress)` and `cancel()`. |
| `sharing-service` | The existing operations with owner and recipient checks by `accountId`, plus `respond(actor, inviteId, accept)` with an email match, `relationships(actor)` and `closeAccount(accountId)`. |

### C4. Session and privacy boundaries

| Event | Behaviour |
| --- | --- |
| Lock | Unmounts the shell and the keyed workspace providers (records, search, previews, composer, export, received views). Aborts the signal, drops late results and broadcasts. Keeps the requested path and invitation. |
| Sign-out, expiry, revocation or closure | Everything lock does, then clears the path, the invitation, and registration and recovery drafts. Broadcasts sign-out. |
| Account change | A new `accountId` remounts every provider. Nothing from the previous account is kept. |
| Interruptions | Only service-side pending state survives, until reload. Nothing goes to storage or the URL. |

**Tests (Proposed).** Lock during an export, a preview, open search, the composer, a received record and mid-recovery. Also switch account with each of those open. Each checks that no protected text remains and that late results are dropped.

**What doesn't change.** Search can't mount outside the unlocked shell and never indexes security data.

### C5. Affected files (summary)

- **New:**
  - `src/accounts/*`
  - `src/auth/registration-service.ts`, `session-service.ts`, `passkey-prompt.tsx`
  - `src/account/export-service.ts`
  - `src/pages/onboarding/WelcomePage.tsx`
  - `src/pages/account/ExportPage.tsx`, `activity.tsx`
  - `bench/`, `src/bench/dataset.ts`
  - tests
  - `docs/STEP-3F-ACCEPTANCE.md`
- **Changed:**
  - the stores and call sites listed in A8
  - `src/auth/*`, `src/pages/auth/**`
  - `src/account/*`, `src/pages/account/*`
  - `src/pages/people/*`, `src/sharing/*`
  - `src/layouts/app-shell.tsx`, `global-search.tsx`
  - `src/pages/overview/OverviewPage.tsx`, `src/routes.tsx`
  - the Step 3E and auth tests adapted to explicit accounts
  - `docs/IMPLEMENTATION-PLAN.md` (M06 wording, D15)
- **Removed:** `RecipientShell`, `RecipientUnlock`, the `/received*` routes, `signInDemoRecipient`, `recipientId`, `ownerId`, `demoAccount` and the demo recipient form.
- **Not changed:** PRD, SAD, SEC (pending A13), `src/crypto`, `src/api/contracts`, dependencies and the performance budget.

### C6. Performance strategy

- **Entry chunk:** only sign-in and unlock stay in it. Sign-up, Can't sign in, recovery code, new passkey and vault recovery become one lazy chunk per flow. Welcome and export are lazy.
- **Search:** the Shared with me search source loads when the palette first opens (A11).
- **Workspaces:** each is built lazily, per account.
- **Dependencies:** none added.
- **Budget:** the entry chunk stays at or below 164.36 kB gzip against the 205.47 kB ceiling. I'll re-measure cold load through sign-in and cumulative transfer through unlocked Home, with request counts, against 226.27 kB and 279.17 kB.
- **Benchmarks:** the committed harness runs search and maintenance with the deterministic dataset, using the Step 3D protocol.
- **Timings:** prompt to unlock screen, unlock to Home, each setup and recovery step, invitation to acceptance, account switching, export preparation, and the unified palette with both groups.
- **Received search:** the large-set concern stays tracked for production-build testing and the Step 3H audit.

### C7. Acceptance criteria

| Scenario | Passes when |
| --- | --- |
| A Registration | A new account completes verification, passkey, master password and kit confirmation, optionally the welcome, then saves a first record in its own empty Personal vault. No other account changes. An existing address sees the same screens. An interrupted setup resumes. |
| B Returning | Choose a passkey, unlock, and reach the requested authorized page or Home. |
| C Failures | Cancelled or unsupported passkey, wrong password, incorrect or expired code, resend cooldown, an unavailable service and duplicate submits each give a clear next step and reveal no account details. |
| D Account recovery | A code or another passkey leads to the unlock screen with the vault locked. The lost-everything state offers no bypass. |
| E Vault recovery | Valid, invalid and interrupted attempts behave as in B10. Records stay intact. |
| F Recovery kit | Prepare, view, download (labelled synthetic), confirm and replace, with the consequences explained. |
| G Passkeys | Add, rename and remove. The last passkey is guarded. Removing this device's passkey is confirmed. |
| H Sessions | Review devices, sign out one, sign out the others with a passkey check. Expiry and revocation sign out with a clear message. |
| I Locking | Manual and inactivity locks clear records, previews, search, the composer, export and received views, and drop late results. |
| J Sharing regression | Every Step 3E safeguard passes between independent accounts: snapshots, versions, revoke, expiry, removal, updates and stale confirmations. |
| K Export | Select, review, progress, cancel, fail and retry, then complete. Lock aborts preparation. Received information is excluded. |
| L Closure | Passkey check and typed email. Only that account's data and sessions end, and other accounts are untouched. |
| M Interruptions | Registration, invitation, recovery, export and sensitive dialogs interrupted by navigation, lock, sign-out or account switch end in a safe, predictable state. |
| N Responsive and accessible | Every major journey works at 320, 390 and 1,440 px in both themes, with no Axe violations. Keyboard, focus, labels, status messages and dialogs are checked. |
| O–W | As in A10: invitee registration, existing-account acceptance, wrong account, both directions, account switching, lifecycle independence, several senders, registration isolation and directional trust. |

These are synthetic demonstrations. They are not evidence of production security.
