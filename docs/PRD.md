# Product Requirements Document (PRD)

**Web-first password and credentials management SaaS**

Version 1.0 | 7 December 2026 | Proposed baseline | Draft for review

Companion documents: [System Architecture (SAD)](SAD.md) governs implementation; [Security Architecture and Threat Model (SEC)](SEC.md) governs protection requirements. Conflicts are resolved in favour of SEC until formally reviewed.

---

## 01 Product direction

**Vision:** make managing confidential information as straightforward as managing environment variables in a deployment dashboard, without requiring technical knowledge. A user can create, organize, search, reveal and copy arbitrary credentials in an encrypted vault. The experience is inspired by Render and Vercel; it is not an infrastructure injection service.

### Problem and audience

People scatter passwords, API keys, recovery codes and connection strings across notes, chats, spreadsheets and deployment dashboards. Retrieval is cumbersome, sharing is risky and conventional password managers can feel rigid. Initial users are individuals and technical professionals; agencies and small teams are the proposed next market.

| Persona | Job to be done |
| --- | --- |
| Individual | Store and quickly retrieve login credentials, Wi-Fi passwords and recovery codes. |
| Developer / founder | Organize development and production credentials by project; copy values without exposing unrelated secrets. |
| Team administrator (later) | Grant and revoke access to shared vaults, understand security events and avoid passwords in chat. |

### Goals and exclusions

- Web-first; fast key-value workflows plus optional grouped fields.
- Client-side encryption of secret names, values, notes and vault labels; account identity and operational metadata remain visible to the service.
- No browser extension, autofill, native app, CLI, offline vault persistence or deployment integration in the first release. No storage of actual payment card details as a dedicated feature.

**Success hypothesis:** users trust the product and can save or retrieve a credential in seconds.

---

## 02 Scope and priorities

P0 = required for controlled personal-vault beta; P1 = commercial web expansion after P0 approval; P2 = subsequent roadmap. Release gates apply to every phase. Pricing and target metrics are hypotheses, not committed commercial terms.

| ID / priority | Capability and acceptance outcome |
| --- | --- |
| P-01 / P0 | Account onboarding: verified email, passkey enrollment, independent master password, locally generated recovery kit and confirmation. Interrupted setup can resume or safely restart. |
| P-02 / P0 | Authenticate, lock, unlock and log out. Failed decryption reveals no plaintext. Refresh locks the vault; revocation rejects subsequent API requests. |
| P-03 / P0 | Personal workspace and vaults: create, rename, list, move or delete after confirmation; encrypted names; default vault after onboarding. |
| P-04 / P0 | Credential CRUD: simple key/value or a named group of arbitrary labeled fields; editable notes and tags; masked values by default; copy or reveal an individual field. |
| P-05 / P0 | Local search/filter across unlocked names, keys and tags. Generate passwords locally with length and character options; no generated value transmitted in plaintext. |
| P-06 / P0 | Security settings: change master password, rotate recovery key, add/revoke authenticators and sessions; recent server-observed security events. |
| P-07 / P0 | Import and encrypted export: preview and validate locally; duplicate review, explicit confirmation and a tested round-trip; no import files uploaded. |
| P-08 / P0 | Conflict detection, encrypted revisions for concurrency, safe deletion and account closure; clear retention disclosures. |
| P-09 / P1 | Team workspaces, member invitations, owner/admin/member access, verified key distribution and rotation; per-vault permissions. |
| P-10 / P1 | Individual secret sharing, expiry/revocation, security centre, encrypted user-visible history and subscriptions. |
| P-11 / P2 | Extensions, autofill, mobile/desktop, CLI and cloud integrations; each requires its own threat model. |

---

## 03 Core journeys and behaviour

### Registration and access (P-01, P-02)

Verify email → enroll passkey → choose master password → generate keys and recovery kit in browser → confirm recovery material → atomically save encrypted envelopes and initial vault. On return, authenticate with passkey, then unlock locally. A locked account can access only permitted account settings, not decrypted data. Never use email reset to recover encrypted vault contents.

Every Nithly customer has an independent account. An invitee signs in to an existing account or completes standard account setup and returns to the invitation. Customers can accept trusted-person invitations and retrieve information explicitly shared with them, including authorized attachments, without a paid subscription.

### Daily credential workflow (P-03 to P-05)

Choose a workspace and vault; add a single key/value or named group; optionally generate a password, add tags or notes; save encrypted data. Show a clear save state. List credentials in a compact, searchable view, with masked values. Reveal or copy one field without revealing the entire vault; re-mask when locked or leaving the view. Use keyboard-accessible controls, meaningful copy feedback and a single-step add flow where feasible.

### Editing, deletion and conflicts (P-04, P-08)

Edits use the current revision and are rejected on stale updates. The UI offers reload or compare/resolve locally, never silently overwrites. Moving a record re-encrypts it under the destination vault key. Deletion requires a clear confirmation; account deletion requires fresh authentication. Display retention and backup expiry before deletion. No irreversible action may claim completion before the API confirms it.

### Recovery and data portability (P-06, P-07)

A second passkey or single-use authentication recovery code can restore account authentication, but not unlock vaults. The separately held vault recovery key can restore decryption after authentication. The user creates a new master password, confirms successful unlock and replaces compromised recovery material. Export is encrypted by default; import is parsed locally and malformed or oversized input is rejected. Never use silent plaintext exports.

### Trusted People and selective sharing (P1)

Accepting an invitation establishes a connection. Either participant can explicitly designate the other as a trusted person using that connection. The account that makes a designation controls it. Access requires a separate explicit share, and each share authorizes only the selected information. Shared vault membership follows the team collaboration journey.

### Team collaboration (P1)

Invite a verified account, choose vault and role, verify the recipient key, then encrypt the vault key for the member. Removal blocks subsequent requests and triggers key rotation; communicate that previously viewed or copied credentials cannot be recalled. Temporary links are a separate feature with an explicit expiry and recipient-risk warning.

**UX principle:** the security model must be understandable without teaching cryptography to users.

---

## 04 Quality, metrics and release gates

| Area | Proposed measurable acceptance target |
| --- | --- |
| Usability | At least 8 of 10 representative testers independently create and retrieve a credential; median retrieval within 10 seconds after unlock. |
| Accessibility | WCAG 2.2 AA target for core flows; keyboard navigation, visible focus, accessible names, reduced motion and screen-reader tests. |
| Performance | On agreed reference desktop, local search over 5,000 items p95 < 200 ms after unlock; API p95 < 400 ms at 50 concurrent active users (excluding network/KDF). Validate on lower-end mobile browsers. |
| Reliability | Proposed 99.9% monthly service availability after beta; no silent data loss. Restore test demonstrates RPO ≤ 24h and RTO ≤ 4h. |
| Privacy | No plaintext secrets or raw vault keys in API, logs, telemetry, error reporting or browser persistence. No third-party scripts in vault origin. |
| Security | Independent crypto design review and penetration test; all critical/high findings resolved; cross-tenant, recovery, lock, tamper and restore tests pass. |

### Release sequence

- **R0:** protocol and threat-model approval; prototype with synthetic data.
- **R1:** secure personal vault and invite-only beta (P0).
- **R2:** team sharing and paid web plans (P1) after a separate security review.
- **R3:** other clients and integrations (P2).

Use privacy-preserving metrics: activation completion, aggregate successful saves, retention, support and recovery failure rates; never capture secret names or values.

### Decisions and ownership

Founder/product owner approves priorities, audience, pricing and UX. Engineering lead owns architecture and acceptance tests; independent security reviewer approves cryptographic design and launch gates.

**Open decisions:** account secret policy, exact authentication recovery flow, hosting region, retention policy, billing model, and final product name.

**No real secrets before security sign-off.**
