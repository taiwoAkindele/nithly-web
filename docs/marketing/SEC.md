# Security Architecture and Threat Model (SEC): Nithly marketing platform

Version 0.1 · 22 December 2026 · **Draft for owner approval**

This document governs security and privacy requirements. Where the [PRD](PRD.md) or [SAD](SAD.md) conflicts with it, this document wins until the conflict is reviewed. The legacy `docs/SEC.md` describes the earlier password manager and doesn't apply.

Each control is marked **Built** (implemented, with the test that proves it), **Planned** or **Decision needed**. Nothing here claims compliance with any law; the organisational and legal side is in `nithly-server/docs/legal-responsibilities.md`.

---

## 1. What we protect

| Asset | Sensitivity | Where |
| --- | --- | --- |
| Respondents' answers and email addresses | Personal data of the business's customers | `submissions`, `consent_records` |
| Marketing consent evidence | Personal data and legal evidence | `consent_records` |
| Team members' accounts | Personal data; credentials (password digests) | `users`, `sessions` |
| Workspace configuration | Business data; privacy contact shown publicly | `organizations`, `websites`, `forms`, `privacy_settings` |
| Conversions and counts | Business data, no personal data | `conversions` |
| Secrets | Session cookies, form-signing secret, sign-in secret, provider keys, database credentials | Environment and secret store, never in the repository |

## 2. Actors and trust boundaries

| Actor | Trusted for | Boundary |
| --- | --- | --- |
| Signed-in team member | Their own permissions in their workspaces only | Dashboard host, session cookie, permission check per request |
| Respondent / any internet client | Nothing: all input untrusted | Public host, no cookies, server-side validation and limits |
| A business's website (framing the form) | Only to frame its own forms | CSP `frame-ancestors` from verified domains |
| Nithly support | Reviewing, rejecting, suspending and restoring a workspace's collection; domain recovery | Operator scripts, audited, with reasons, against an explicit database |
| Email provider | Delivering minimal notifications | Receives recipient address, form and website names, a link |

## 3. Threats and controls

| # | Threat | Control | Status and proof |
| --- | --- | --- | --- |
| T1 | A member of one workspace reads or changes another's data | Every request checks session, membership and permission in one access service; queries are scoped by workspace; outsiders get 404 | Built. `access.test` calls every workspace route as owner, member and outsider; cross-workspace tests in each module |
| T2 | A member sees personal data | Members hold `forms.read` only; responses, exports, personal data and privacy settings need owner permissions | Built. Permission table tests; browser journey "members see forms but nothing personal" |
| T3 | A removed member or a role change races a write | Writes lock the membership inside the transaction | Built. "a role change or removal committed during a write is honoured" |
| T4 | Session theft or fixation | Server sessions stored as digests; host-only, HttpOnly, SameSite=Lax, `__Host-` prefixed and Secure over HTTPS; 12-hour lifetime; all sessions revoked on password change | Built. Password and session tests |
| T5 | Cross-site request forgery | Every dashboard write must carry the dashboard's exact `Origin`; the public host accepts writes only from its own origin | Built. Public boundary tests; browser journeys |
| T6 | Signed-out probing of inputs | `SessionGuard` runs before validation: signed-out requests get 401 and learn nothing about their input | Built. Route tests |
| T7 | Dashboard cookies sent to or read by public pages | Separate host names; the public host strips cookies and can't set any; configuration refuses a shared host name | Built. Public boundary tests; browser checks for no cookies on the form host |
| T8 | Clickjacking or framing by an unrelated site | Public responses forbid framing; a form page allows only its website's verified domains (HTTPS only in production) | Built. Hosted form tests; browser journey refusing the embed on another site |
| T9 | Script injection through form content or answers | Nothing typed by a business or respondent is rendered as markup; strict CSP on public pages (`default-src 'none'`, scripts from self) | Built. Hosted form escaping tests; axe and journey runs |
| T10 | Spam and abusive volume on public intake | Body limit sized to the largest valid response; rate limits per client and per form; honeypot and timing signals; spam stored briefly, counted nowhere | Built. Submission and boundary tests. A managed challenge (such as a CAPTCHA) if abuse appears: Planned |
| T11 | Duplicate or forged responses and conversions | Signed attempt tokens (24 hours); replay receipts; one transaction for response, receipt, conversion, consent and job; conversions only from accepted server-side outcomes | Built. Replay and concurrency tests; journey test |
| T12 | Real data collected before the business is ready, or after it's flagged | One eligibility rule (`collectionBlockers`) enforced inside the intake transaction, on the hosted page and in the dashboard: no support hold, Nithly's agreements accepted by an owner with a verified email, privacy details and retention complete, on a verified website. Holds win over requirements; support approval never satisfies a requirement; nothing a workspace saves lifts a hold | Built. Eligibility and precedence tests; a hold placed mid-submission; the same refusal on the form post, embed post and JSON intake |
| T13 | Spreadsheet formula injection in exports | Every cell quoted; cells starting with `=`, `+`, `-`, `@` (after any spaces), tab or carriage return prefixed with `'` | Built. CSV tests; browser journey checks a corrected `=` answer |
| T14 | Export links leaked through logs, history or referrers | Single-use codes, 60 seconds, bound to the member, stored as digests, sent in a POST body, never in an address | Built. Export tests; browser check that no address carries a code |
| T15 | Personal data in logs, errors, addresses, job data, audit details or emails | Logs carry request IDs and short codes only; errors never echo input; addresses only in request bodies; jobs, audit and deliveries hold identifiers and counts; team emails carry no answers | Built. End-to-end journey leak sweep across all of these; browser check of the email in the test mail catcher |
| T16 | Personal data kept too long | Per-workspace retention; hourly deletion; restricted responses held; receipts, tickets, jobs and audit expire | Built. Retention tests |
| T17 | Incomplete deletion | One deletion path for requests and retention: answers, consent, history, receipts and team email records erased; waiting emails cancelled; conversions kept without personal data | Built. Deletion tests; journey test. Backups and copies already sent are outside it (§5) |
| T18 | A page post refused by the browser's own origin rules | Public pages use `Referrer-Policy: same-origin` (`no-referrer` makes browsers send `Origin: null`, which the origin check must refuse) | Built. Found by the browser tests; boundary test asserts the header |
| T19 | Support misuse of production data | Only audited scripts with dry runs; manual work only by ticket with owner approval | Built for the scripts. Who may hold production access, and how it's reviewed: Decision needed |
| T20 | A process pointed at the wrong database | Startup refuses a database name from another environment; the browser-test seed refuses anything but its own test database | Built. Foundation test |
| T21 | Secrets in code or logs | Secrets only in the environment; synthetic values in tests; `.env` ignored by Git | Built. Production secret store: Decision needed |
| T22 | Vulnerable or malicious dependencies | pnpm with a lockfile and supply-chain policy check; no new dependency without approval | Built. Automated dependency audits in CI: Planned |
| T23 | Abuse by a workspace that activated itself (phishing, spam, prohibited data) | Reports and support judgement lead to a review or suspension that takes effect at once, audited with a reason code; the workspace sees only its status. No automatic risk detection exists yet | Built (manual flags). Automatic signals: Planned |
| T24 | Activation mistaken for legal approval | The dashboard and documents say activation confirms Nithly's platform requirements only, not the business's compliance | Built |

## 4. Controls by area

### Identity and sessions (Built)
Passwords hashed with scrypt (N=32768, r=8, p=3) and compared in constant time; sign-in rate limited per address and per client; registration and reset links single-use and expiring; OpenID Connect with PKCE where configured; invitations accepted only by the intended verified person.

### Authorization (Built)
One permission check (`AccessService.require`), deny by default, 404 outside the workspace and 403 inside without permission; writes re-check under lock; background jobs re-check permission at execution time (team emails).

### Public host and intake (Built)
Host routing by name, with forwarded headers trusted only from configured proxies; cookies stripped; per-page CSP; JSON and form bodies capped at 128 KB, sized so every published form's largest response fits even in four-byte characters; attempt tokens signed with a dedicated secret.

### Personal data and privacy (Built)
Purpose, lawful basis and notice required before publishing; marketing consent optional, unticked, with its exact wording and version kept; tracking consent kept separate (analytics Planned); find, copy, correct, restrict, withdraw consent and delete; restriction excludes exports and emails; corrections record who and when, not the old value.

### Logging and audit (Built)
JSON log events with request IDs and short codes; audit events for every privileged change, with details limited to labels and counts and kept 365 days; no personal data in either.

### Infrastructure (Decision needed)
TLS everywhere; database encryption at rest and encrypted backups; backup retention and the handling of deleted responses after a restore; production secret store; network rules; monitoring that records no personal data.

## 5. Residual risks

| Risk | Mitigation now | Next step |
| --- | --- | --- |
| Deleted responses remain in backups until they expire | Documented in the retention runbook; deletions re-applied after a restore from the audit log | Backup retention and restore procedure (decision pack) |
| Copies already exported or emailed can't be recalled | Exports single-use and audited; emails carry no answers | Customer guidance in the personal data runbook |
| Spam beyond the current signals | Rate limits and signals; spam isolated | Add a managed challenge if pilot data shows abuse |
| No production deployment has been security-tested | Local tests only | Pre-launch review of the deployed stack, including TLS, proxy logging and secrets |
| Accessibility beyond automated checks | Automated WCAG 2.2 AA checks pass | Manual screen-reader and keyboard pass (checklist) |
| Team email delivery records left from before deletion covered them | A clean-up script exists, dry run by default | Run only with owner approval |

## 6. Security findings and their resolution

| Found | Finding | Resolution |
| --- | --- | --- |
| Step 9 review | Team email delivery records survived response deletion | Deleted with the response; clean-up script for older records (not run) |
| Step 9 review | Export codes in the web address | Moved into a POST body |
| Step 9 review | Formulas after leading spaces not neutralised | Neutralised |
| Body-limit check | A valid response in four-byte characters could exceed the intake limit | Size budget raised to 12 bytes per character |
| Browser tests | Hosted-page posts sent `Origin: null` and were refused | Public referrer policy set to `same-origin` |
| Browser tests | A refused save replaced the person's unsaved edits | The page keeps its edits after a refusal |

## 7. Decisions needed

Support access rules, production secret store, backup retention and restore, hosting region and transfers, incident response, and the remaining legal items: see the privacy decision pack (`Nithly-privacy-decision-pack.md`, workspace root) and `nithly-server/docs/legal-responsibilities.md`.
