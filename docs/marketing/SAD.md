# System Architecture Document (SAD): Nithly marketing platform

Version 0.6 · 31 December 2026 · **Draft for owner approval**. 0.2 adds the foundation remediation: configuration, migrations, scopes, contexts, events, erasure, contract ownership and the hosting contract. 0.3: the dashboard calls the API on its own origin (`VITE_API_ORIGIN`, `API_ORIGIN`) instead of through the dashboard host. 0.4: automation and email from businesses. 0.5: email limits changed while running, restored backups, health of sign-in email. 0.6: the safety ledger and recovery mode, one count of all email, confirmations for every workspace.

Companions: [PRD](PRD.md) (what and why), [SEC](SEC.md) (protection requirements; governs conflicts). Detailed, code-level references live with the server: `nithly-server/docs/architecture.md`, `authorization.md`, `privacy-operations.md`, `configuration.md`, `deployment.md`, `api/` and `runbooks/`. The engineering rules for both repositories are in `nithly-server/docs/engineering-standards.md`. The legacy `docs/SAD.md` describes the earlier password manager.

Statements are marked **Built**, **Planned** or **Decision needed**.

---

## 1. Context

```
 Business team (browser)                      Respondent (browser, any website)
        │ https://app…                                │ https://forms…  (or an iframe on the
        ▼                                             ▼   business's verified website)
 ┌──────────────────────┐  https://api…/api/v1    ┌───────────────────────────────┐
 │ nithly-web            │ ──────────────────────▶ │ nithly-server (one process)   │
 │ React dashboard (SPA) │  CORS, session cookie   │  API host        │ public host │
 └──────────────────────┘                          │  /api/v1/...     │ /f/:id,     │
                                                   │  (sessions)      │ assets,     │
                                                   │                  │ intake      │
                                                   └────────┬──────────────┬────────┘
                                                            │              │ email (Resend)
                                                  MongoDB replica set   Mailpit in dev/test
```

- **Two repositories** (Built): `nithly-web`, the dashboard (React 19, React Router, Vite, Tailwind, Radix, Zod); `nithly-server`, the API (NestJS 11 on Express 5, MongoDB 8 replica set, Zod contracts).
- **One API process, two host names** (Built): the API host (`API_ORIGIN`) serves the dashboard's `/api/v1` with sessions; the public host (`PUBLIC_ORIGIN`) serves hosted forms, their assets, the embed script and intake, and never reads or sets a cookie. Each refuses the other's routes.
- **The dashboard calls the API directly** (Built): on the API's own origin, `VITE_API_ORIGIN`, which each environment sets and the build requires and validates. Nothing derives it from the dashboard's host name, and no API domain is in the source. The API answers with CORS for exactly the dashboard's origin (`APP_ORIGIN`), with credentials; writes still need that exact `Origin`. The dashboard and the API are on one site (`app.nithly.com`, `api.nithly.com`), so the `SameSite=Lax` session cookie, which the API's host sets, is sent. The dashboard's host serves files only. The build puts `connect-src 'self' <VITE_API_ORIGIN>` first in `index.html`, so the page can connect to nothing else. (The API can still share the dashboard's origin, behind a host that forwards `/api`, when `API_ORIGIN` is unset.)
- **Background jobs** run in the API process (Built), switchable off per process (`JOB_RUNNER`).

## 2. Frontend architecture (nithly-web)

- **Feature modules** in `src/features/` (identity, account, workspaces, team, websites, forms, responses, contacts, campaigns, automation, reports, privacy), each with its own `api.ts`.
- **Shared code.** Routes and the application shell are in `src/app/`. Shared primitives are in `src/components/`, `hooks/`, `layouts/` and `lib/`, which never import features (lint-enforced).
- **Permission-based UI** through `can(permission)`. The server decides.
- **Routing and data:** React Router data routers. Pages load through route loaders and change data through route actions and fetchers; routes load lazily.
- **Centralised transport** (`src/api/transport.ts`, the only place that calls `fetch`; lint-enforced) validates every response against the dashboard's own contract schemas (`src/api/contracts/`).
- **Contract parity.** The server owns the contract and exports it as `contract/api-contract.json`. The dashboard keeps a copy and a parity test. There is no shared package or cross-repository build.
- **State rules:** server data comes from loaders and is never cached in browser storage. Browser state holds only interaction state. The one storage exception is the theme preference. Email searches and personal data requests send addresses in request bodies, never in the page address.
- **Feedback:** notices and errors use toasts with request IDs; dialogs show errors inline.
- **Header policy** (`deploy/security-headers.json`): a strict CSP and the other security headers, applied by every host that serves the dashboard, and by `vite preview` in tests.
- **Tests:** Vitest and Testing Library, and Playwright browser tests with axe (see §8).

## 3. Backend architecture (nithly-server)

**Layout by feature** (Built), each feature folder holding its Nest module, controllers (HTTP only), services (rules and transactions) and repositories (collections, document types and indexes):

| Layer | Folders |
| --- | --- |
| Startup and configuration | `main.ts`, `app.ts`, `config/` (validated environment) |
| Infrastructure | `database/` (connection, transactions), `common/` (errors, validation, rate limits) |
| Shared data | `core/` (users, workspaces, memberships; global) |
| Platform services | `platform/access` (the one permission check, tenant scopes), `audit`, `crypto`, `erasure` (response erasure participants), `jobs` (queue, runner, durable events), `logging`, `mail`, `public-host`, `tooling` (maintenance command runner) |
| Migrations | `database/migrations.ts` (runner, lock, history), `migrations/` (ordered migrations) |
| Features | `modules/auth`, `account`, `organizations`, `websites`, `api-keys`, `form-catalog`, `forms`, `submissions`, `hosted-forms`, `notifications`, `responses`, `personal-data`, `privacy`, `retention`, `reports`, `analytics`, `contacts`, `suppressions`, `campaign-catalog`, `campaigns`, `automation`, `messaging` |
| Operator tools | `scripts/` (migration status and apply, collection reviews and suspensions, analytics limits, cleaning recorded page addresses, email from businesses, the activation migration, domain recovery, delivery clean-up, synthetic fixtures for deployed checks) |

**Rules** (Built; each enforced by lint or a test):

- The bounded contexts are identity, websites, forms, responses, contacts, campaigns, automation, messaging, suppressions, notifications, privacy, analytics and integrations. Across contexts, a folder is used only through its `index.ts`.
- Only repositories reach collections. Tenant collections are handed out only for a **scope** issued by the access check, or a reviewed system or cross-tenant reason.
- Indexes are created by migrations.
- The module graph has no cycles (`form-catalog` and `core` exist to keep it so). Controllers require a session through `SessionGuard` and read the person through `@CurrentUser()`; permission checks are in services because they lock inside transactions. Request and response shapes are Zod contracts shared with the dashboard.

## 4. Data

One MongoDB database per deployment, under any name. The name is configuration and decides nothing else. Beside it, a very small safety ledger on another cluster holds only what is needed to notice a restored backup and put it right; it names deleted records by ID and people by keyed digests, kept 90 days. It is required wherever the database isn't on the same machine.

There are 60 collections, each owned by one repository and declared in a collection manifest, with its tenancy, personal data and erasure behaviour. A migration history and lock are added to them. The full list, fields and indexes are in `nithly-server/docs/architecture.md`.

**Migrations** (Built) run automatically at startup: validate configuration, connect, lock, apply pending, ready, serve and run jobs.

- They are ordered and recorded once.
- Concurrent starts take turns.
- A failure stops startup and reruns next time.
- Destructive migrations are separate and applied only by hand.

| Domain | Collections | Kept |
| --- | --- | --- |
| People and workspaces | users, sessions, organizations, memberships, invitations, invitation history, sign-in attempts, password and registration links | Accounts while they exist; links and attempts expire |
| Websites | websites, domains, verifications, environments | While the workspace exists; released domains stay as history |
| Integrations | API key verifiers and revocation history | Keys remain as metadata after revocation |
| Forms | forms, form versions | While the workspace exists; versions never change |
| Responses | submissions, receipts, history, conversions, consent records, team email deliveries | Responses by retention; receipts 7 days; conversions never deleted |
| Contacts | contacts, timeline, notes, tags, saved views, imports and their rows | Until deleted, or the workspace's own period; 30 days in Recently deleted; imported rows 7 days |
| Campaigns | campaigns, names, links, assets, expenses. No results: they are counted when read | While the workspace exists |
| Marketing opt-outs | A digest of workspace and address | Until the person opts in again |
| Automation | workflows, versions, the periods they were on, runs | Workflows while the workspace exists; runs 180 days, or with their response |
| Email from businesses | one record per email, stops, blocked addresses, reply addresses, daily counts, support's choices, reports applied. Addresses of respondents only as keyed digests | Emails 180 days, or with their response; stops with no period |
| Operations | jobs, job attempts, audit events, rate limits, export tickets, privacy settings | Jobs 90 days after finishing; audit 365 days; tickets 60 seconds |

Timestamps are stored in UTC. Lists use indexed, workspace-scoped queries with bounded pages and date ranges.

## 5. Key flows

1. **Sign-in:** password (scrypt) or OpenID Connect with PKCE → a server session, stored as a digest, in a host-only HttpOnly cookie; 12 hours.
2. **Domain verification:** issue a TXT code → the server looks up DNS outside any transaction → commits only if nothing changed meanwhile.
3. **Publishing:** the draft at the previewed revision becomes an immutable version; the form points at it.
4. **Intake** (public host): attempt token issued with the page → answers checked against that version → one transaction writes the form, website, verified domain, workspace and privacy settings (so a concurrent close, release or support hold conflicts), stores the response, receipt, conversion, consent record and notification job → only then success.
   Server-to-server intake authenticates a website key on the public host and uses a website-scoped receipt. New responses use the current published version.
5. **Team email:** a job per response sends one email per recipient with the provider's idempotency key, re-checking permission per recipient.
6. **Export:** a single-use code (stored as a digest) → `POST /exports/download` with the code in the body → permission checked again → streamed CSV or JSON.
7. **Deletion:** one transaction runs every registered erasure participant: answers, consent, history and receipts (responses), and delivery records (notifications). It cancels waiting jobs and marks the conversion. A job already running finds the response gone and stops.
8. **Collection activation:** eligibility is one function shared by the server and the dashboard (`collectionBlockers`): a support hold first, then retention. Workspaces activate themselves; support only places or lifts holds through an audited script that dry-runs first and keeps a decision history on the workspace. Legal agreements are completed at business onboarding, outside Nithly.
9. **Retention:** hourly jobs, one per hour across servers, erase expired responses and long-deleted contacts in bounded batches, holding restricted ones.
10. **Contacts:** a stored response publishes `submission.changed` → a background job makes the contact match the response as it is now, in its own transaction. It writes to the response as a lock, so an erasure at the same moment wins and nothing is recreated. A unique index on workspace and email makes simultaneous first responses one contact. An hourly check finds any response whose contact was never made.
11. **Import:** the file becomes staged rows and is discarded → the person matches columns and sees what would happen → a job commits each row with its result, so an interruption repeats nothing.
12. **Campaign results:** a request reads the campaign's names → counts visits, conversions and timelines carrying them, through the same counting code as Reports. New or existing is marked once, in the transaction that joins a response to its contact.
13. **A workflow:** `submission.changed` → a job reads which workflows were on when the response arrived, and by which version → one run per workflow, in one transaction → one job per action. A change to the response, or pausing, stops what hasn't begun in the same way.
14. **A confirmation email:** one transaction checks everything again, counts it against every limit and records the attempt → the email goes to the provider with that record's ID as its idempotency key → the answer is recorded. No answer is recorded as unknown, never as failed. The provider's signed reports then move it on, in any order.
15. **A restored backup:** every 10 seconds servers raise a number in the database, then in the safety ledger → a database behind its ledger, or another than it knows, puts every server in recovery mode: 503, no jobs, no email → an operator's command takes away again, from the ledger, what the backup brought back: access, deleted records, opt-outs → everything starts again; email from businesses is resumed on its own.

## 6. Cross-cutting design

- **Transactions and locks:** snapshot reads, majority writes, automatic retries; documents are written as locks (revision and sequence fields) so concurrent changes conflict rather than interleave.
- **Idempotency:** creates take operation IDs; intake uses attempt tokens and receipts; jobs have unique keys; emails use provider idempotency keys.
- **Errors:** one error shape (`code`, `message`, `requestId`, optional `fields`); no input echoed; request IDs in logs.
- **Rate limits:** stored counters keyed by digests; per client, per email and per form where relevant.
- **Configuration:** validated at startup into typed sections, the same rules for every deployment. `NODE_ENV` is never read, and nothing follows from a deployment's name. Local allowances follow from addresses (loopback, container network) only.
- **Compatibility:** the dashboard and server deploy in either order. The dashboard names the contract it reads in its `Accept` header, and earlier dashboards get answers without what they can't read. Unknown permissions grant nothing.
- **Events:** work that follows an accepted outcome is a durable event on the job queue, one job per subscriber, committed with its cause.
- **Logging:** JSON lines with a fixed set of fields (codes, identifiers, route templates, numbers), correlation IDs, health and readiness endpoints. No provider is required.

## 7. Deployment and environments

The provider-neutral hosting contract is `nithly-server/docs/deployment.md`.

**Built:**

- **Artifacts.** There are two artifacts: the server's production image (compiled output and production dependencies only, checked in CI), built once and promoted unchanged, and the dashboard's static files, built for each environment because the API's origin is built in. Each repository has its own CI.
- **Hosts.** The contract sets the separate HTTPS host names: dashboard, API and forms, the first two on one site. Declared proxies (`TRUST_PROXY`), the dashboard header policy and log rules are part of it too.
- **Database users.** Database users are reviewed by their effective privileges at startup.
- **Deployed verification.** A browser mode checks a running deployment with synthetic accounts, without database access ([deployed-testing.md](../deployed-testing.md)).

**Decision needed:**

- the hosting provider and regions;
- the managed database, with encryption at rest, backups and a restore procedure;
- the secret store;
- turning on live email.

| Concern | Development | A deployment |
| --- | --- | --- |
| Runtime | `docker compose up` with watch mode | The production image. API instances behind a proxy, with an optional worker (`JOB_RUNNER`) |
| Host names | `localhost` / `forms.localhost` | Separate HTTPS host names |
| TLS and proxy | none | TLS at the proxy. `TRUST_PROXY` names it. Proxy logs exclude cookies, query strings and bodies |
| Database | Local replica set | Managed replica set (Decision needed) |
| Secrets | `.env` | A secret store (Decision needed) |
| Email | Mailpit | Resend: one account, with separate keys, subdomains and limits for Nithly's own email and email from businesses. Each switched on by the owner |
| Browser tests | Isolated `e2e` compose profile | Deployed verification mode |

## 8. Testing

| Level | Tooling | Count | Scope |
| --- | --- | --- | --- |
| Unit and component | Vitest, Testing Library (web) | 260 | Pages, components, contract parity with the server's exported contract |
| Integration | Node test runner against a real replica set (server) | 312 | Every API, permissions per route, cross-tenant access, scopes and boundaries, migrations, configuration, tooling, events, erasure, concurrency, idempotency, privacy, and an end-to-end journey with a leak check |
| Browser | Playwright (Chromium) with axe (web) | 104 | Journeys at desktop size; WCAG 2.2 AA, layout and the header policy (no CSP violations) at three sizes in light and dark |
| Deployed | Playwright, `E2E_TARGET=deployed` (web) | 11 | Headers and HSTS, host separation, publishing, no-JavaScript intake, framing, counting, CSV safety, accessibility, member limits and sign-out against a running deployment |

Each repository's CI runs lint, format, typecheck, tests and the build. The server's CI also runs the contract check and the production image check, and the web's CI runs the header check. Browser tests run against an isolated stack (own database in memory, own mail catcher, synthetic secrets, no `.env`) seeded with synthetic data by a script that refuses any other database.

## 9. Planned architecture

- **Analytics (Built, off until `VISIT_ANALYTICS=on`):** a dependency-free tracking script on the public host; a plain-text batch ingest on the public host, checked against the tracking ID's verified domains; sessions and page views in their own collections with TTL expiry; attribution resolved before intake from a one-time reference made as the form was sent, checked again in the intake transaction, and kept as a snapshot without identifiers; a record of when the deployment was counting, so that reports tell days without visits from days that weren't counted. See `nithly-server/docs/api/analytics.md`.
- **Conversion reporting:** reads conversions and their acquisition snapshot; capped date ranges; indexed queries first, rollups only if measured load requires them.
- **Contacts (Built):** see `nithly-server/docs/api/contacts.md`. Custom properties would add entries to the same property list.
- **Campaigns (Built):** see `nithly-server/docs/api/campaigns.md`. New kinds of asset, such as an email, add a type to the same list.
- **Automation (Built):** `automation` decides what should happen and keeps its history; `messaging` decides whether an email may go and sends it once, knowing only which source it came from. Limits are settings in the database, read in the transaction that lets each email go. Neither uses anything but the existing job queue. New triggers and actions register themselves with the one engine. See `nithly-server/docs/api/automation.md`.

## 10. Open architecture decisions

1. Production hosting, regions and data transfers (with the legal register).
2. Decided (2026-12-31): backups 35 days at most, the ledger 90, deletions repeated from it.
3. A separate job worker process, if load or isolation needs it.
4. The analytics data model and its retention, before the analytics plan.
5. Moving queries from services into named repository methods, and splitting the largest services (refactoring, no behaviour change).
