# Security Architecture and Threat Model (SEC): Nithly marketing platform

Version 0.6 · 31 December 2026 · **Draft for owner approval**. 0.2 adds the foundation remediation controls: T20 and T25–T31. 0.3: the dashboard calls the API on its own origin; T4, T5, T7 and T9 change, and T32–T33 are new. 0.4: automation and email from businesses, T52–T60. 0.5: stops in steps, restored backups and limits, T54, T56, T58, T61 and T62. 0.6: recovery mode and the safety ledger, permission for confirmations, shared capacity and rollback: T53, T54, T61 and T63–T67.

This document governs security and privacy requirements. Where the [PRD](PRD.md) or [SAD](SAD.md) conflicts with it, this document wins until the conflict is reviewed. The legacy `docs/SEC.md` describes the earlier password manager and doesn't apply.

Each control is marked **Built** (implemented, with the test that proves it), **Planned** or **Decision needed**. Nothing here claims compliance with any law; the organisational and legal side is in `nithly-server/docs/legal-responsibilities.md`.

---

## 1. What we protect

| Asset | Sensitivity | Where |
| --- | --- | --- |
| Respondents' answers and email addresses | Personal data of the business's customers | `submissions`, `consent_records` |
| Marketing consent evidence | Personal data and legal evidence | `consent_records` |
| Team members' accounts | Personal data; credentials (password digests) | `users`, `sessions` |
| Workspace configuration | Business data; an optional privacy policy link shown publicly | `organizations`, `websites`, `forms`, `privacy_settings` |
| Conversions and counts | Business data, no personal data | `conversions` |
| Secrets | Session cookies, form-signing secret, sign-in secret, provider keys, database credentials | Environment and secret store, never in the repository |

## 2. Actors and trust boundaries

| Actor | Trusted for | Boundary |
| --- | --- | --- |
| Signed-in team member | Their own permissions in their workspaces only | Dashboard host, session cookie, permission check per request |
| Respondent / any internet client | Nothing: all input untrusted | Public host, no cookies, server-side validation and limits |
| A business's website (framing the form) | Only to frame its own forms | CSP `frame-ancestors` from verified domains |
| Nithly support | Reviewing, rejecting, suspending and restoring a workspace's collection; domain recovery | Operator scripts, audited, with reasons, against an explicit database |
| Email provider | Delivering team notifications and confirmation emails; reporting what became of them | Receives recipient address, form and website names, a link; for confirmations, the business's own text. Its reports are believed only when signed |

## 3. Threats and controls

| # | Threat | Control | Status and proof |
| --- | --- | --- | --- |
| T1 | A member of one workspace reads or changes another's data | Every request checks session, membership and permission in one access service. Workspace data is reached only through scoped collections, which add the workspace to every query and refuse another one. A scope comes only from that check, or from a reviewed system or cross-tenant reason, never from an ID a caller sends. Outsiders get 404 | Built. `access.test` calls every workspace route as owner, member and outsider. `tenancy.test` tries every route and identifier across workspaces, and checks that scoped collections refuse another workspace. `architecture.test` checks the reviewed scope issuers |
| T2 | A member sees personal data | Members hold no permission that shows personal data. Responses, exports, personal data and privacy settings need an owner's or administrator's permissions; contacts need access given to that person (T41) | Built. Permission table tests; browser journeys "members see forms but nothing personal" and "a member sees contacts only once someone gives them access" |
| T3 | A removed member or a role change races a write | Writes lock the membership inside the transaction | Built. "a role change or removal committed during a write is honoured" |
| T4 | Session theft or fixation | Server sessions stored as digests; the cookie is set by the API's host only: host-only, HttpOnly, SameSite=Lax, `__Host-` prefixed and Secure over HTTPS; 12-hour lifetime; all sessions revoked on password change. Configuration requires the API and the dashboard to use the same protocol | Built. Password and session tests; `direct-api.test` (cookie attributes); deployed browser check (the cookie is on the API's host only) |
| T5 | Cross-site request forgery | Dashboard writes require the dashboard's exact `Origin`. Hosted and embedded intake requires the public origin. API-key submissions refuse any Origin header and authenticate on the cookieless public host. The session cookie is `SameSite=Lax`. | Public boundary tests; `direct-api.test`; `api-submissions.test` |
| T6 | Signed-out probing of inputs | `SessionGuard` runs before validation: signed-out requests get 401 and learn nothing about their input | Built. Route tests |
| T25 | A new route left open by mistake | Authentication is default-deny: the guard covers every route, and a route opts out only with `@Public('<reason>')`. The public routes are a reviewed list | Built. `routes.test` fails when the public routes differ from the list |
| T7 | Dashboard cookies sent to or read by public pages | Separate host names; the public host strips cookies and can't set any; configuration refuses a forms host name shared with the dashboard or the API | Built. Public boundary tests; `config.test`; browser checks for no cookies on the form host |
| T8 | Clickjacking or framing by an unrelated site | Public responses forbid framing; a form page allows only its website's verified domains (HTTPS only in production) | Built. Hosted form tests; browser journey refusing the embed on another site |
| T9 | Script injection through form content or answers | Nothing typed by a business or respondent is rendered as markup. The public pages have a strict CSP (`default-src 'none'`, scripts from self). The dashboard has its own policy (`deploy/security-headers.json`): scripts and frames from self only, connections over HTTPS only, no objects or base URI, and `frame-ancestors 'none'`. The build narrows connections to self and the configured API (`connect-src 'self' <VITE_API_ORIGIN>`, first in `index.html`), and the browser enforces both | Built. Hosted form escaping tests; axe and journey runs. Every dashboard page in the layout suite fails on any CSP violation; `pnpm headers:check` compares a deployment with the policy |
| T10 | Spam and abusive volume on public intake | Body limit sized to the largest valid response; rate limits per client and per form; honeypot and timing signals; spam stored briefly, counted nowhere | Built. Submission and boundary tests. Before collection opens to every business: a ceiling per form over all addresses, and more signals (Planned). A challenge only for risky attempts, if those prove too little. See `nithly-server/docs/spam-protection.md` |
| T11 | Duplicate or forged responses and conversions | Signed attempt tokens (24 hours); replay receipts; one transaction for response, receipt, conversion, consent and job; conversions only from accepted server-side outcomes | Built. Replay and concurrency tests; journey test |
| T12 | Real data collected before the business is ready, or after it's flagged | One eligibility rule (`collectionBlockers`) enforced inside the intake transaction, on the hosted page and in the dashboard: no support hold, retention confirmed, on a verified website (legal agreements are completed at business onboarding, outside Nithly). Holds win over requirements; support approval never satisfies a requirement; nothing a workspace saves lifts a hold | Built. Eligibility and precedence tests; a hold placed mid-submission; the same refusal on the form post, embed post and JSON intake |
| T13 | Spreadsheet formula injection in exports | Every cell quoted; cells starting with `=`, `+`, `-`, `@` (after any spaces), tab or carriage return prefixed with `'` | Built. CSV tests; browser journey checks a corrected `=` answer |
| T14 | Export links leaked through logs, history or referrers | Single-use codes, 60 seconds, bound to the member, stored as digests, sent in a POST body, never in an address | Built. Export tests; browser check that no address carries a code |
| T15 | Personal data in logs, errors, addresses, job data, audit details or emails | Logs have a fixed set of fields (codes, identifiers, route templates, numbers). Anything that doesn't look like a code is replaced when written, and request logs never hold paths with values, query strings, bodies, cookies or addresses; errors never echo input; addresses only in request bodies; jobs, audit and deliveries hold identifiers and counts; team emails carry no answers | Built. End-to-end journey leak sweep across all of these; browser check of the email in the test mail catcher |
| T16 | Personal data kept too long | Per-workspace retention; hourly deletion; restricted responses held; receipts, tickets, jobs and audit expire | Built. Retention tests |
| T17 | Incomplete deletion | One deletion path for requests and retention: answers, consent, history, receipts and team email records erased; waiting emails cancelled; conversions kept without personal data | Built. Deletion tests; journey test. Backups and copies already sent are outside it (§5) |
| T18 | A page post refused by the browser's own origin rules | Public pages use `Referrer-Policy: same-origin` (`no-referrer` makes browsers send `Origin: null`, which the origin check must refuse) | Built. Found by the browser tests; boundary test asserts the header |
| T19 | Support misuse of production data | Only audited scripts with dry runs; manual work only by ticket with owner approval | Built for the scripts. Who may hold production access, and how it's reviewed: Decision needed |
| T20 | A process or tool pointed at the wrong database | Every maintenance command prints its target, starts no server or jobs, and sends no email. It is a dry run unless given `--apply`, and `--apply` needs `--confirm <database name>`. Tools refuse a database with pending migrations. The browser-test seed refuses anything but its own test database. Nothing depends on a deployment's name, so a mislabelled deployment gets no different rules | Built. `tooling.test`, `config.test` |
| T21 | Secrets in code or logs | Secrets only in the environment; synthetic values in tests; `.env` ignored by Git. Configuration errors name variables, never values. Startup failures are reported without addresses or credentials | Built. `config.test`, `startup.test`. Production secret store: Decision needed |
| T22 | Vulnerable or malicious dependencies | pnpm with a frozen lockfile and supply-chain policy check; no new dependency without approval. The production image holds production dependencies only | Built. CI checks the image. `pnpm audit --prod` runs in both repositories' CI as a report, not yet blocking |
| T23 | Abuse by a workspace that activated itself (phishing, spam, prohibited data) | Reports and support judgement lead to a review or suspension that takes effect at once, audited with a reason code; the workspace sees only its status. No automatic risk detection exists yet | Built (manual flags). Automatic signals: Planned |
| T24 | Activation mistaken for legal approval | The dashboard and documents say activation confirms Nithly's platform requirements only, not the business's compliance | Built |
| T26 | Spoofed forwarded headers (host, client address, correlation ID) | Forwarded headers are believed only from proxies named in `TRUST_PROXY` (addresses, ranges or an exact hop count; "everyone" is refused). A host that is neither origin gets nothing, and an internal host name grants nothing | Built. `http.test`, `config.test` |
| T27 | Plain HTTP or an unverified database connection in a deployment | Origins must use HTTPS unless loopback. The forms host must use HTTPS unless it is a local name. MongoDB must use TLS with certificate checks unless every host is on this machine or its container network. These are technical facts, never labels | Built. `config.test` |
| T28 | Over-privileged database user | At startup the server reviews the user's effective privileges and warns when they exceed its own database: no authentication, other databases, user or cluster administration | Built (warning). Production database users: Decision needed |
| T29 | Deleted personal data recreated by queued or running work | One erasure registry that every module keeping response data joins, run in the deletion transaction. Waiting jobs are cancelled, and running ones find the response gone and stop | Built. `personal-data.test` (coverage of every manifest collection, forced re-run), `notifications.test` (deletion during a running email) |
| T30 | Deployed checks touching real data | The deployed browser mode checks its target (readiness, header policy, the synthetic workspace and roles, a verified website) before signing in. It uses only accounts on reserved test domains, never resets or bypasses anything, and deletes only its own run's records. The fixture tool accepts only reserved addresses and needs `--apply --confirm` | Built. Run against a local stack; `tooling.test` |
| T32 | A permissive CORS policy lets another site read dashboard data with a member's cookie | CORS only when the API has its own origin (`API_ORIGIN`), only on the API's host, and only for the exact `APP_ORIGIN`: no wildcard, no reflected origin, no `null`, no suffix or scheme variants. Other origins get no CORS header and a 403 preflight; `Vary: Origin` keeps caches apart. Only `Content-Type` and the dashboard's methods are allowed. The forms host never answers with CORS. CORS grants reading only (T5) | Built. `direct-api.test`; deployed browser check |
| T33 | A preview or misconfigured dashboard build talks to the wrong API, such as a preview to production | `VITE_API_ORIGIN` is required and validated before any build (an origin only, HTTPS except on loopback). A Vercel preview build aimed at the production dashboard's sibling API stops. Even so, the production API answers only the production dashboard's origin (T32), and the cookie is never sent from another site (T4) | Built. `api-origin.test`; `vercel-config.test` (no API in `vercel.json`) |
| T31 | A failed or concurrent migration corrupts the schema | A leased lock, an ordered history, nothing applied twice, failures recorded and retried, not ready until applied. Destructive migrations are never automatic | Built. `migrations.test` |

Additional threats for server submission:

| # | Threat | Control | Evidence |
| --- | --- | --- | --- |
| T34 | Leaked key or cross-website use | Verifier storage, one-time display, single website, uniform authentication failures, two rate limits, permanent revocation and audit history | `api-keys.test`, `api-submissions.test` |
| T35 | Replayed or abusive server submissions | Scoped idempotency with payload comparison, transaction-time collection and website checks, review and per-key limits | `api-submissions.test` |
| T36 | Consent evidence uses wording the person did not see | The published version is required when asserting opt-in. A stale version is refused and the published wording is recorded. | `api-submissions.test` |
| T37 | Visitors tracked without consent | The script sends and stores nothing before `granted`; Global Privacy Control and automated browsers count as no consent; withdrawal clears the tracking identifiers, the queue and the in-memory arrival note; deleting past visits is the separate `nithly('forget')`, with a restricted random deletion key (digest-only on the server, one visitor and environment, expiring with the visits, used once) that works after withdrawal and can't identify or link visits | `tracker.test`, `analytics.test`; web `analytics.e2e` |
| T38 | Forged or flooded analytics events | Origin checked against the tracking ID's verified domains; per-client batch limits; per-environment daily quotas; a uniform empty 204; refusals counted per reason. The impact is limited to analytics: forms never pass through ingest | `analytics.test`, `public-boundary.test` |
| T39 | Personal data in analytics (addresses, tags, referrers) | Normalised on the server: path only, identifying segments replaced, email- and phone-like tags dropped, referrer domain only; no IP address, user agent, form value or page content stored | `analytics.test` (canaries) |
| T40 | Attribution that breaks intake or links another website's visit | Resolved before the transaction, at most 250 ms, failure means none; visit references looked up only within the submission's own workspace and website; snapshots without references; never creates or counts a conversion | `attribution.test` |
| T41 | Contact data reaches people who shouldn't see it | Eight contact permissions checked on every route; members start with none and nobody's access grew when contacts arrived; one can grant only what one has; responses authorised separately, and their references withheld without that permission | `access.test`, `contacts.test`; web `contacts.e2e` |
| T42 | Someone erased is recreated by queued work or an import | The job and the erasure write the same documents, so they conflict and the job finds nothing; erasure removes staged import rows | `contacts.test` (forced races), `contact-imports.test` |
| T43 | A person who opted out is written to again | The opt-out is a digest kept apart from the contact; imports, forms and new contacts can't lift it; only a member who confirms it with the person can, with a note and an audit event | `contacts.test`, `contact-imports.test` |
| T44 | A form answer replaces what the team knows, or merges two people | Matching by exact email only; a person's value is never replaced, a different answer is a suggestion; every value keeps where it came from | `contacts.test` |
| T45 | A hostile CSV | Size, row, column and cell limits; an own parser with no evaluation; every value validated; formulas neutralised in exports and in the skipped-rows file; one import at a time | `contact-imports.test` |
| T46 | Contact searches leak through addresses or storage | Search text and addresses only in request bodies; the dashboard keeps them in memory only and forgets them on sign-out | web `contacts.test`, `contacts.e2e` |
| T47 | Someone sees budgets or costs they shouldn't | Four campaign permissions; money is left out of every answer and file without `campaigns.budget.read`, and checked again when a file is downloaded; members start with none | `campaigns.test`, `access.test` |
| T48 | Reports reveal campaigns to people without access | The raw name stays; a campaign's ID and name are given only with `campaigns.read`, and filtering by one is refused | `campaign-results.test`, `campaigns.e2e` |
| T49 | A count left after an erasure points back to the person | The conversion's response reference is replaced with a random one and its times are rounded | `campaign-results.test` |
| T50 | A tracking link leads somewhere harmful or carries personal details | Only `https` pages on the workspace's own verified domains, or its published forms; tags and addresses holding an email or phone number are refused; QR codes are drawn in the browser | `campaigns.test` |
| T51 | A response is tied to someone's browsing | Correcting conversion rates after a spam review needs to know which visit a response was sent in. That is one record of two references (`visit_outcomes`), scoped to the workspace, in no API, export or log, and deleted with the response, the visit, or the visitor's own deletion. **Accepted remaining risk:** someone who can read the whole database can follow it. It isn't described as anonymous; database access is what protects it | `visit-outcomes.test`, `personal-data.test` |
| T52 | A form is used to flood someone with confirmations | One per form, two per workspace and three in all for one address in 24 hours; bursts per form and key wait; daily limits per workspace and for everyone, counted in the transaction that lets each go | `customer-email.test` (also under concurrency) |
| T53 | Confirmations carry phishing or spam | Plain text with no answers in it; web addresses refused in the text; one link, to the workspace's own verified `https` pages; the business named; a sender's name always "via Nithly", and none that passes for somebody else; a new workspace's lower limit; a hold that applies at once | `customer-email.test`, `messaging-rules.test` |
| T54 | One business's bad sending harms every business, and sign-in | Stops go as far as needed: one workflow, then the workspace, then everyone, on counts that work at low volume. Everyone is counted without what is already stopped, until the account itself is in danger. Every email takes its place in one count, sign-in first; email from businesses also stops when sign-in email is refused. Starting again needs support, with what was found. Separate keys, subdomains and limits. **One provider account is shared, so this lowers the risk and doesn't remove it** (§5) | `messaging-rules.test`, `email-operations.test`, `customer-email.test` |
| T55 | A stolen API key makes Nithly email strangers | The text can't be changed by the key; the limits of T52; revoking the key stops its waiting emails | `customer-email.test` |
| T56 | Someone is emailed twice, after a crash, a retry or a restore | One record per response and action, whose ID is the provider's idempotency key; no attempt later than 23 hours; unknown outcomes never sent again; after a restore, nothing from before it is sent | `customer-email.test`; `email-drill.mjs` with killed servers and a real backup |
| T57 | An email goes to the wrong person after a correction, or replies do | The address is compared with the one the email began with, and a retry stops if it differs. A reply address counts only while it is confirmed and, for a member's own, while they are a member | `customer-email.test` |
| T58 | Forged or repeated provider reports | The official Svix library checks the signature over the raw body with a five-minute window; each report applied once; a report never creates a record | `messaging-rules.test`, `customer-email.test` |
| T59 | Addresses learned from email records | Keyed digests under a secret kept outside the database; history shows statuses and codes; searching by address needs access to responses | `customer-email.test`, `automation.test` |
| T60 | A stop link used against someone, or opened by a scanner | It is signed, names nobody, covers one business, and opening it changes nothing. Whoever has the email can use it, as with any such link | `customer-email.test` |
| T61 | A restored backup brings back removed members, revoked keys and what was turned off, and sends again | A number in the database is compared with one in a ledger on another cluster, never with a clock. A database that went back answers 503 everywhere and sends nothing until an operator's command has taken away again what the ledger remembers. Every session ends. Without a full ledger, nothing the backup says about access is believed: keys, passwords and everyone but owners lose access. **Not noticed:** a backup less than about 20 seconds old, with every server stopped (§5) | `recovery.test`, `email-drill.mjs` |
| T62 | A limit is raised without anyone knowing, or can't be lowered in time | Every limit is changed while servers run, within fixed bounds, with who, when and why kept; no screen or API does it | `email-operations.test`, `tooling.test` |
| T63 | Someone who didn't ask gets a confirmation | An unticked box, or the integration's explicit field; checked in the job, and skipped without it. For an API form, the business answers for its own box, which Nithly can't see | `customer-email.test`, the browser journey |
| T64 | A held business starts again with a new workflow, form or workspace | A held workflow holds others on its form and lowers the workspace's limit; the first email of another workspace of the same owner waits for support. Nothing else of the owner's is stopped | `email-operations.test` |
| T65 | An earlier release, put back, sends without the newer safeguards | Its settings are left paused, and the real ones are where it doesn't look | `rollback-drill.mjs`, with the two earlier releases |
| T66 | The ledger leaks who asked to stop | Digests under a key kept outside both databases; its own database user; deleted after 90 days. Whoever has the key and the ledger can test an address they know | `recovery.test` |
| T67 | An outage or a wrong address of the ledger stops the product | An unreachable ledger stops nothing but a newly started server's email from businesses. A ledger of another deployment does stop it, on purpose, and one command undoes that | `recovery.test` |

## 4. Controls by area

### Identity and sessions (Built)
Passwords hashed with scrypt (N=32768, r=8, p=3) and compared in constant time; sign-in rate limited per address and per client; registration and reset links single-use and expiring; OpenID Connect with PKCE where configured; invitations accepted only by the intended verified person.

### Authorization (Built)
One permission check (`AccessService.require`), deny by default, 404 outside the workspace and 403 inside without permission; writes re-check under lock; background jobs re-check permission at execution time (team emails).

### Public host and intake (Built)
Host routing by name, with forwarded headers trusted only from configured proxies; cookies stripped; per-page CSP; JSON and form bodies capped at 128 KB, sized so every published form's largest response fits even in four-byte characters; attempt tokens signed with a dedicated secret.

### Personal data and privacy (Built)
No privacy text required before publishing; a privacy policy link is optional and shown only when set (owner decision, 2026-12-23: each business explains its privacy where it chooses); marketing consent optional, unticked, with its exact wording and version kept; tracking consent kept separate (analytics built, on by default; decisions A1–A4 before go-live); find, copy, correct, restrict, withdraw consent and delete; restriction excludes exports and emails; corrections record who and when, not the old value.

### Logging and audit (Built)
JSON log events with a fixed set of fields, correlation IDs (kept from trusted proxies only), health and readiness endpoints; audit events for every privileged change, with details limited to labels and counts and kept 365 days; no personal data in either.

### Infrastructure (Decision needed)
TLS everywhere; database encryption at rest and encrypted backups; backup retention and the handling of deleted responses after a restore; production secret store; network rules; monitoring that records no personal data.

## 5. Residual risks

| Risk | Mitigation now | Next step |
| --- | --- | --- |
| Deleted responses remain in backups until they expire | Documented in the retention runbook; deletions re-applied after a restore from the audit log | Backup retention and restore procedure (decision pack) |
| Copies already exported or emailed can't be recalled | Exports single-use and audited; emails carry no answers | Customer guidance in the personal data runbook |
| Spam beyond the current signals | Rate limits and signals; spam isolated | The steps in `nithly-server/docs/spam-protection.md`, starting with proof of client addresses behind the real proxy |
| No production deployment has been security-tested | Local tests only | Pre-launch review of the deployed stack, including TLS, proxy logging and secrets |
| All email shares one Resend account: its quota, suppression list and suspension reach sign-in email too (owner decision, 30 December 2026) | Capacity kept for sign-in, protection in steps, separate keys and subdomains, health checks for both | Move a stream to another account by configuration when volume or risk calls for it |
| Resend's policy requires opt-in, approves no use cases, and says nothing of platforms sending for many businesses | Only people who ticked the box are emailed; complaints and bounces are stopped early | Ask Resend the factual questions in the hardening report; another provider is a configuration and one transport away |
| Gmail doesn't report complaints | Bounces and other providers' complaints are counted | Watch Google Postmaster Tools for the sending domain |
| What was decided in the last 10 to 20 seconds before a database is lost may not be in the ledger. If the ledger is lost too, who asked to stop can't be recovered | Without a complete ledger, email stays off until a person has compared the lists and accepted what can't be known | Point-in-time backups shorten the gap |
| Erasures, consents withdrawn and website changes since a backup are listed after a restore, not repeated by the software | The recovery report names each workspace and record | Rehearse on the real database service; keep the ledger longer than backups |
| Someone held can come back with another account and address | A new workspace's lower limit, and the account-wide stops | Watch the related-workspace holds |
| Accessibility beyond automated checks | Automated WCAG 2.2 AA checks pass | Manual screen-reader and keyboard pass (checklist) |
| Team email delivery records left from before deletion covered them | A clean-up script exists, dry run by default | Run only with owner approval |
| The dashboard CSP allows inline `<style>` elements (`style-src-elem 'unsafe-inline'`), which a dialog's scroll lock (Radix, react-remove-scroll-bar) needs | Scripts stay `'self'` only; no inline script is allowed; styles can't run code | Remove when the dependency stops injecting styles, or use a nonce once a server renders the page |
| A delivery record written in the moment between a response's deletion check and its write | The job re-checks the response before sending; a running job finds it gone | The orphan clean-up script covers any leftover |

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
