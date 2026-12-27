# Product Requirements Document (PRD): Nithly marketing platform

Version 0.1 · 22 December 2026 · **Draft for owner approval**

Companion documents: [System Architecture (SAD)](SAD.md) describes how the product is built; [Security Architecture and Threat Model (SEC)](SEC.md) sets the protection requirements and **governs any conflict** with this document. The legacy `docs/PRD.md` describes the earlier password manager and is not a requirement for this product.

Every requirement below is marked **Built** (implemented and tested), **Planned** (agreed direction, not built) or **Decision needed** (open, for the owner).

---

## 1. Product direction

Nithly is a web-first marketing and customer acquisition platform for businesses, first in Nigeria and across Africa. A business connects its websites, captures leads with forms, sees where its customers come from and which visits turn into leads, and follows up with them.

**Who it's for:** small and medium businesses and their teams: owners, marketers and the people who answer enquiries. They are not necessarily technical; setup and daily use must make sense without a developer.

**What it isn't:** Nithly is not a password manager, a CRM with sales pipelines, an email marketing suite or a landing-page builder, and doesn't claim parity with HubSpot or similar suites. Those may come later, each by separate approval.

**Principles**
1. Real working journeys before breadth: no placeholder screens or mock success.
2. Forms work on their own: a valid response is accepted without the analytics script or tracking consent.
3. The server decides: permissions, validation, counts and conversions are authoritative on the server, never claimed by a browser.
4. Privacy by default: collect only what is needed, keep it only as long as set, keep personal data out of logs, addresses and emails, and never collect real data before the business has completed its privacy setup. Legal agreements (service agreement, DPA, SLA) are completed at business onboarding, outside Nithly.
5. Accessible and light: WCAG 2.2 AA for core flows, usable on phones and slow connections.

## 2. People and roles

| Who | What they do | Status |
| --- | --- | --- |
| **Owner** | Everything in a workspace: team, websites, forms, responses, exports, personal data requests, privacy settings | Built |
| **Member** | Sees the workspace, team, websites, forms (including embed code) and conversion reports; nothing personal: no responses, exports or privacy settings | Built |
| **Administrator** | Manages websites, forms and members below owner, without ownership | Planned |
| **Respondent** | A member of the public who answers a form; never signs in | Built |
| **Nithly support** | Handles exceptions: reviews, rejections and suspensions of a workspace's collection, and domain recovery, through audited scripts only. Ordinary workspaces never need support to start | Built |

Changing a person's role and transferring ownership: Planned. Roles are workspace-wide; per-website roles: Decision needed.

## 3. The pilot outcome

An authorised business user verifies a website, publishes a form, receives a valid response, views and exports the lead, sees the server-confirmed conversion and receives a team notification.

| Step | Status |
| --- | --- |
| Sign in, create a workspace, invite the team | Built |
| Add a website and verify its domain by DNS | Built |
| Build, preview and publish a form; share it as a link or embed | Built |
| Receive a valid response, once, without the analytics script | Built |
| View, search and export responses; handle personal data requests | Built |
| Server-confirmed conversion **recorded** for each accepted production response | Built |
| Conversion **reporting**: counts by period, website, form and entry point | Built |
| Conversion **sources**: channel, campaign, landing page; first touch and converting visit | Built (real tracking waits on decisions A1–A4) |
| Team email about each new response | Built (sending switched on per deployment) |
| Real data collection | Self-service once the business confirms its retention; its onboarding contracts are completed outside Nithly before go-live |

## 4. Scope

| Area | Status | Summary |
| --- | --- | --- |
| Identity and workspaces | Built | Password and OpenID Connect sign-in, sessions, workspaces, invitations, seats, owner/member permissions |
| Websites | Built | Several websites per workspace, DNS TXT verification, production and development environments, archive and release |
| Forms | Built | Builder, draft and immutable versions, preview and test responses, hosted page, iframe embed, lifecycle |
| Intake | Built | Server validation, replay protection, spam signals, rate limits, consent evidence, conversions |
| Responses and personal data | Built | List, search, detail, spam review, CSV export, correct, restrict, withdraw consent, delete, a person's copy |
| Privacy and collection activation | Built | Workspace privacy policy link, response and analytics retention, self-service activation, support reviews and suspensions, automatic retention |
| Team notifications | Built | One email per recipient per response, without answers |
| Analytics | Built (on by default; configurable) | Consent-gated tracking script, visits, page views, sources, UTM tags, devices; usage limits; Analytics panel per website |
| Conversion reporting | Built | Counts of server-confirmed conversions by period, website, form and entry point, and where they came from (first touch or converting visit) for hosted, embedded and API forms |
| Contacts | Planned | Leads built from responses, deduplicated by email, with tags, activity and consent |
| Campaigns | Planned | Campaign records and UTM link builder |
| Automation | Planned | Acknowledgements to respondents where permitted, contact tagging |
| Integrations | Built | Scoped website API keys, server submissions and setup guidance |

## 5. Requirements and acceptance criteria (built)

### 5.1 Identity and workspaces
- People sign in with a password (or a configured OpenID Connect provider); sessions last 12 hours and end on password change.
- A person can belong to several workspaces and returns to the last one they used.
- Owners invite by email; an invitation is accepted only by the intended verified person; seats are limited per workspace.
- **Acceptance:** the access test calls every workspace route as owner, member and outsider and fails on any route not listed; cross-workspace access answers 404.

### 5.2 Websites
- A website has a name and a domain; ownership is proved by a TXT record (`_nithly-verification.<host>`) that expires after 7 days. A domain verified by one workspace can't be verified by another; support recovers it after review.
- Each website has production and development environments. Production is eligible for real responses only while the website is active and its domain verified.
- **Acceptance:** website journey and concurrency tests; DNS outcomes (found, missing, mismatch, failure) are shown in plain words.

### 5.3 Forms
- Questions: short and long text, email, phone, number, single and multiple choice; labels, help, placeholders, required or optional, length and range rules. Sensitive data (passwords, card numbers, ID numbers, health data) is discouraged in the editor.
- A draft is saved with its revision; a stale save is refused and the person's edits stay on the page. Publishing creates an immutable version from exactly the previewed draft; responses keep the version they answered.
- Forms need no privacy text to publish: a form may link a privacy policy (its own, or the workspace's), and a business may explain its privacy on its own website instead (owner decision, 2026-12-23). Marketing consent is optional, never pre-ticked and never required.
- Shared as a hosted page (works without JavaScript) or an iframe embed allowed only on the website's verified domains.
- A form's largest possible response must fit the intake size limit when it is published.
- **Acceptance:** server integration tests, and browser journeys for building, conflicts, publishing, Preview, the hosted page with and without JavaScript, and the embed (allowed and refused).

### 5.4 Intake
- A response is accepted only after its answers, receipt, conversion, consent record and notification job are stored together; a resend of the same attempt gets the same outcome and never creates a second response, conversion or email.
- Spam needs a strong signal (hidden field) or two weak ones (too fast, a burst); spam counts nothing and notifies no one. Rate limits apply per client and per form.
- **Acceptance:** replay, concurrency and spam tests; the end-to-end journey test.

### 5.5 Responses and personal data
- Production and test responses are kept apart; filters by status and period; exact email search sent in the request body, never in the address; paging with totals up to 10,000 rows.
- Spam review voids and restores conversions; corrections are checked against the question and recorded without the old value; restriction keeps a response but leaves it out of exports and emails and holds it past retention.
- CSV export: single-use, for the member who asked, formulas neutralised, restricted responses left out, at most 10,000 rows.
- Personal data: find by exact address across forms, a JSON copy, withdraw consent, delete everything after typing the address again (up to 500 records).
- Deletion erases answers, consent records, history, receipts and team email records; the conversion stays counted with nothing personal.
- **Acceptance:** server tests and browser journeys for search, review, correction, restriction, export, deletion and the personal data copy.

### 5.6 Privacy and collection activation
- Each workspace may set a privacy policy link (or one per form), and sets retention for accepted, spam and test responses (product defaults 365 / 30 / 30 days). Nithly asks for no business name or privacy email (owner decision, 2026-12-23).
- A workspace activates real responses by itself, with no contact with Nithly, once its retention is confirmed. The form must be live and the website verified. Otherwise the form shows as closed and the dashboard says what's left. Legal agreements are completed at business onboarding, outside Nithly, so the product neither asks for nor records them (owner decision, 2026-12-26); acceptances recorded before then are kept as history.
- Activation confirms Nithly's platform requirements only. It isn't legal certification or approval of the business's compliance; the business stays responsible for the accuracy of its information and its legal obligations.
- Owners set analytics retention (page views 1–396 days, default 90; visits 30–760, default 396) and, per website, whether visits are counted and whether campaign links are recorded without analytics consent.
- Manual review is the exception: support can put a workspace under review, approve or reject the review, suspend or restore it, always with a reason (reported abuse or phishing, suspicious activity, policy violations, prohibited data, support's own flag). A hold always wins over the requirements, and support approval never satisfies a missing requirement. The workspace sees its status and next steps, never the reasons or notes. There is no automatic risk detection yet.
- Expired responses are deleted hourly; restricted ones are held.
- **Acceptance:** eligibility tests (activation, each blocker, hold precedence, holds placed mid-submission, the hosted page, embed and JSON intake), support decision and migration tests, retention and analytics retention tests, website switch tests; browser checks of the Privacy page.

### 5.7 Team notifications
- Recipients are chosen per form among people who can read responses (the form's creator by default). Each gets one email naming the form and website with a link; never the answers. Permission is checked again before sending. Delivery outcomes are shown per form.
- **Acceptance:** notification tests (idempotency, retries, permission changes), and the browser journey reading the email in a test mail catcher.

### 5.8 Conversion reports
- Owners and members see counts of server-confirmed conversions: in total, by day (by month past 92 days), by website, by form and by entry point (hosted page, embed, API). Spam and tests are never counted; deleted responses stay counted.
- Periods: the last 7, 30 or 90 days, the last 12 months, or custom dates up to a year, in the workspace's reporting time zone (default Africa/Lagos, set by owners in General).
- Home shows the last 30 days.
- **Acceptance:** report tests (what counts, spam review, deletion, time zone edges and daylight saving, buckets, limits, scope), the access and tenancy tests, the end-to-end journey, Vitest for the page, and browser checks.

## 6. Planned areas

| Area | Key requirements (from the pivot proposal) |
| --- | --- |
| Analytics | Built: see [product-analytics.md](product-analytics.md) and `nithly-server/docs/api/analytics.md`. Deferred: custom events, a Nithly consent banner, country and browser, multi-touch models, rollups |
| Conversion reporting | Counts from accepted server-side responses only; first and latest touch with explicit "unknown"; spam and test excluded; reporting time zone per workspace |
| Contacts | Deduplicate only by normalised email within the workspace and environment; never by browser or device; keep provenance; never overwrite verified values or consent silently; join personal data requests and deletion |
| Campaigns | Campaign records, validated UTM links, first/latest-touch reports |
| Automation | Acknowledgement emails only where enabled and permitted; contact tagging; durable jobs with history |
| Integrations | Owners manage website- and environment-scoped API keys stored as verifiers. Server submissions use the published form and appear with source API. Archiving the website revokes its keys. The dashboard includes setup guidance. |

Detailed requirements for each are written when that area is planned for approval.

## 7. Non-functional requirements

| Requirement | Target | Status |
| --- | --- | --- |
| Accessibility | WCAG 2.2 AA for core flows and the hosted form | Automated checks pass on every core page at three sizes, light and dark; manual screen-reader pass pending |
| Devices | Usable at phone, tablet and desktop widths; no sideways scrolling | Automated check passes |
| Browsers | Current Chromium, Firefox, Safari, Edge | Chromium automated; others in the manual checklist |
| Performance | Light pages, server-side paging, bounded queries; public form script and styles small | Hosted page assets about 2 kB gzip; dashboard budgets to be set |
| Reliability | No lost or duplicated accepted responses; durable background jobs | Built and tested |
| Language | English | Other languages: Decision needed |
| Time | Stored in UTC; shown in the viewer's locale | Built, with a reporting time zone per workspace for reports |

## 8. Out of scope

Email marketing campaigns, landing-page builders, sales pipelines, AI features, heatmaps and session recordings, billing, general-purpose outbound webhooks, file uploads in forms, conditional and multi-page forms. Each needs separate approval.

## 9. Before real customers use it

Real data collection stays off until all of these are done; product development and testing with synthetic data continue meanwhile.

1. The blocking legal and organisational decisions (`nithly-server/docs/legal-responsibilities.md`, decision pack at the workspace root).
2. The manual browser checklist, and fixes for what it finds.
3. A production deployment with the approved database, secrets, HTTPS host names, proxy settings and email.
4. Each business has completed its onboarding contracts (service agreement, DPA, SLA) outside Nithly.
5. **Analytics legal decisions A1–A4** (`Nithly-analytics-decision-pack.md`): tracking consent rules, analytics in the processing agreement, the notice businesses give visitors, and arrival context without consent. Analytics and arrival context are **on by default** (owner decision, 2026-12-26), so these are decided before go-live; each can be switched off (`ANALYTICS`, `ANALYTICS_ARRIVAL_CONTEXT`) if the decisions require it.

## 10. Decisions needed

Listed with options and recommendations in `Nithly-privacy-decision-pack.md` (workspace root). Product decisions beyond privacy: the Administrator role and its permissions, per-website roles, languages, and the first analytics scope.
