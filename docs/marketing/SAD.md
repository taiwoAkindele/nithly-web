# System Architecture Document (SAD): Nithly marketing platform

Version 0.1 · 22 December 2026 · **Draft for owner approval**

Companions: [PRD](PRD.md) (what and why), [SEC](SEC.md) (protection requirements; governs conflicts). Detailed, code-level references live with the server: `nithly-server/docs/architecture.md`, `authorization.md`, `privacy-operations.md`, `api/` and `runbooks/`. The legacy `docs/SAD.md` describes the earlier password manager.

Statements are marked **Built**, **Planned** or **Decision needed**.

---

## 1. Context

```
 Business team (browser)                      Respondent (browser, any website)
        │ https://app…                                │ https://forms…  (or an iframe on the
        ▼                                             ▼   business's verified website)
 ┌──────────────────────┐  /api/v1 (same origin)  ┌───────────────────────────────┐
 │ nithly-web            │ ──────────────────────▶ │ nithly-server (one process)   │
 │ React dashboard (SPA) │                         │  dashboard host  │ public host │
 └──────────────────────┘                          │  /api/v1/...     │ /f/:id,     │
                                                   │  (sessions)      │ assets,     │
                                                   │                  │ intake      │
                                                   └────────┬──────────────┬────────┘
                                                            │              │ email (Resend)
                                                  MongoDB replica set   Mailpit in dev/test
```

- **Two repositories** (Built): `nithly-web`, the dashboard (React 19, React Router, Vite, Tailwind, Radix, Zod); `nithly-server`, the API (NestJS 11 on Express 5, MongoDB 8 replica set, Zod contracts).
- **One API process, two host names** (Built): the dashboard host (`APP_ORIGIN`) serves `/api/v1` with sessions; the public host (`PUBLIC_ORIGIN`) serves hosted forms, their assets, the embed script and intake, and never reads or sets a cookie. Each refuses the other's routes.
- **Same-origin dashboard** (Built in development, assumed in production): the dashboard and `/api` share one origin; Vite proxies `/api` in development, a reverse proxy in production.
- **Background jobs** run in the API process (Built), switchable off per process (`JOB_RUNNER`).

## 2. Frontend architecture (nithly-web)

- **Feature modules** in `src/marketing/` (forms, responses, websites, team, settings), shared primitives in `src/components/ui/`, the application shell and page header in `src/layouts/` and `src/marketing/application-shell.tsx`.
- **Routing and data:** React Router data routers. Pages load through route loaders and change data through route actions and fetchers; routes load lazily.
- **Typed API client** (`src/marketing/api.ts`) validates every response against the contract schemas. The contracts are a copy of the server's `packages/contracts`; a parity test fails when they differ.
- **State rules:** server data comes from loaders and is never cached in browser storage. Browser state holds only interaction state. The one storage exception is the theme preference. Email searches and personal data requests send addresses in request bodies, never in the page address.
- **Feedback:** notices and errors use toasts with request IDs; dialogs show errors inline.
- **Tests:** Vitest and Testing Library (132), and Playwright browser tests with axe (30; see §8).

## 3. Backend architecture (nithly-server)

**Layout by feature** (Built), each feature folder holding its Nest module, controllers (HTTP only), services (rules and transactions) and repositories (collections, document types and indexes):

| Layer | Folders |
| --- | --- |
| Startup and configuration | `main.ts`, `app.ts`, `config/` (validated environment) |
| Infrastructure | `database/` (connection, transactions), `common/` (errors, validation, rate limits) |
| Shared data | `core/` (users, workspaces, memberships; global) |
| Platform services | `platform/access` (the one permission check), `audit`, `jobs`, `mail`, `public-host` |
| Features | `modules/auth`, `account`, `organizations`, `websites`, `form-catalog`, `forms`, `submissions`, `hosted-forms`, `notifications`, `responses`, `personal-data`, `privacy`, `retention` |
| Operator tools | `scripts/` (collection reviews and suspensions, agreement rejections report, the activation migration, domain recovery, delivery clean-up) |

**Rules:** a repository is the only place that declares indexes on its collections; other modules use what its module exports; the module graph has no cycles (`form-catalog` and `core` exist to keep it so). Controllers require a session through `SessionGuard` and read the person through `@CurrentUser()`; permission checks are in services because they lock inside transactions. Request and response shapes are Zod contracts shared with the dashboard.

## 4. Data

One MongoDB database per environment (`nithly_marketing_dev`, `_test`, `_prod`; the server refuses a name from another environment). 27 collections, each owned by one repository; the full list, fields and indexes are in `nithly-server/docs/architecture.md`.

| Domain | Collections | Kept |
| --- | --- | --- |
| People and workspaces | users, sessions, organizations, memberships, invitations, invitation history, sign-in attempts, password and registration links | Accounts while they exist; links and attempts expire |
| Websites | websites, domains, verifications, environments | While the workspace exists; released domains stay as history |
| Forms | forms, form versions | While the workspace exists; versions never change |
| Responses | submissions, receipts, history, conversions, consent records, team email deliveries | Responses by retention; receipts 7 days; conversions never deleted |
| Operations | jobs, job attempts, audit events, rate limits, export tickets, privacy settings | Jobs 90 days after finishing; audit 365 days; tickets 60 seconds |

Timestamps are stored in UTC. Lists use indexed, workspace-scoped queries with bounded pages and date ranges.

## 5. Key flows

1. **Sign-in:** password (scrypt) or OpenID Connect with PKCE → a server session, stored as a digest, in a host-only HttpOnly cookie; 12 hours.
2. **Domain verification:** issue a TXT code → the server looks up DNS outside any transaction → commits only if nothing changed meanwhile.
3. **Publishing:** the draft at the previewed revision becomes an immutable version; the form points at it.
4. **Intake** (public host): attempt token issued with the page → answers checked against that version → one transaction writes the form, website, verified domain, workspace and privacy settings (so a concurrent close, release or support hold conflicts), stores the response, receipt, conversion, consent record and notification job → only then success.
5. **Team email:** a job per response sends one email per recipient with the provider's idempotency key, re-checking permission per recipient.
6. **Export:** a single-use code (stored as a digest) → `POST /exports/download` with the code in the body → permission checked again → streamed CSV or JSON.
7. **Deletion:** one transaction erases a response's answers, consent, history, receipts and delivery records, cancels waiting jobs and marks the conversion.
8. **Collection activation:** eligibility is one function shared by the server and the dashboard (`collectionBlockers`): a support hold first, then the agreements, then the privacy details. Workspaces activate themselves; support only places or lifts holds through an audited script that dry-runs first and keeps a decision history on the workspace. New agreement versions are configuration; they never remove eligibility.
9. **Retention:** an hourly job, one per hour across servers, erases expired responses in bounded batches, holding restricted ones.

## 6. Cross-cutting design

- **Transactions and locks:** snapshot reads, majority writes, automatic retries; documents are written as locks (revision and sequence fields) so concurrent changes conflict rather than interleave.
- **Idempotency:** creates take operation IDs; intake uses attempt tokens and receipts; jobs have unique keys; emails use provider idempotency keys.
- **Errors:** one error shape (`code`, `message`, `requestId`, optional `fields`); no input echoed; request IDs in logs.
- **Rate limits:** stored counters keyed by digests; per client, per email and per form where relevant.
- **Configuration:** validated at startup; public host, form secret, job runner, email and audit retention are explicit settings.

## 7. Deployment and environments

Built and tested locally only; production deployment is **Decision needed**.

| Concern | Current | For production (proposed) |
| --- | --- | --- |
| Runtime | Docker image, last Dockerfile stage | Same image; one or more API instances behind a reverse proxy |
| Host names | `localhost` / `forms.localhost` | Separate HTTPS host names for the dashboard and forms |
| TLS and proxy | none | TLS at the proxy; `TRUST_PROXY` set to it; proxy logs exclude cookies and sign-in callback queries, and never record request bodies |
| Database | Local replica set | Managed replica set with encryption at rest, backups and a restore procedure (retention: Decision needed) |
| Secrets | `.env` (development) | A managed secret store |
| Email | Mailpit (development and tests) | Resend with a verified sender; switched on by the owner |
| Development | `docker compose up` with watch mode | — |
| Browser tests | Isolated `e2e` compose profile | — |

## 8. Testing

| Level | Tooling | Count | Scope |
| --- | --- | --- | --- |
| Unit and component | Vitest, Testing Library (web) | 132 | Pages, components, contracts parity |
| Integration | Node test runner against a real replica set (server) | 87 | Every API, permissions per route, concurrency, idempotency, privacy, an end-to-end journey with a leak check |
| Browser | Playwright (Chromium) with axe (web) | 30 | Journeys at desktop size; WCAG 2.2 AA and layout at three sizes in light and dark |

Browser tests run against an isolated stack (own database in memory, own mail catcher, synthetic secrets, no `.env`) seeded with synthetic data by a script that refuses any other database.

## 9. Planned architecture

- **Analytics:** a separate, dependency-free tracking script served from the public host; a batch ingest endpoint on the public host with consent state, bounded payloads and allowlisted fields; events and sessions in their own collections, scoped to website and environment, with their own retention.
- **Conversion reporting:** reads conversions and their acquisition snapshot; capped date ranges; indexed queries first, rollups only if measured load requires them.
- **Contacts:** a contacts module owning contacts, fields, tags and activity; linked from responses by normalised email within workspace and environment; joins the personal data operations.
- **Campaigns, automation, API keys:** their own modules; automation reuses the job queue; API keys stored as verifiers with scopes.

## 10. Open architecture decisions

1. Production hosting, regions and data transfers (with the legal register).
2. Backup retention and the restore procedure for deleted responses.
3. A separate job worker process, if load or isolation needs it.
4. The analytics data model and its retention, before the analytics plan.
5. Moving queries from services into named repository methods, and splitting the largest services (refactoring, no behaviour change).
