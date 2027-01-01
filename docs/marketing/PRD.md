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
| **Member** | Sees the workspace, team, websites, forms (including embed code) and conversion reports. No responses, exports or privacy settings. Contacts, campaigns and automation only when given access | Built |
| **Administrator** | Everything except permanent erasure, privacy settings and choosing administrators, which stay with owners | Built |
| **Respondent** | A member of the public who answers a form; never signs in | Built |
| **Nithly support** | Handles exceptions: reviews, rejections and suspensions of a workspace's collection, and domain recovery, through audited scripts only. Ordinary workspaces never need support to start | Built |

Contact access is set for each person, separately from their role: view, create, edit, assign, import, export, delete and settings. Campaign access is set the same way: view, manage, view budgets and change budgets. So is automation access: view, edit and turn on. Transferring ownership: Planned. Roles are workspace-wide; per-website roles: Decision needed.

## 3. The pilot outcome

An authorised business user verifies a website, publishes a form, receives a valid response, views and exports the lead, sees the server-confirmed conversion and receives a team notification.

| Step | Status |
| --- | --- |
| Sign in, create a workspace, invite the team | Built |
| Add a website and verify its domain by DNS | Built |
| Build, preview and publish a form; share it as a link or embed | Built |
| Receive a valid response, once, without the analytics script | Built |
| View, search and export responses; handle personal data requests | Built |
| Server-confirmed conversion **recorded** for each accepted response | Built |
| Conversion **reporting**: counts by period, website, form and entry point | Built |
| Conversion **sources**: channel, campaign, landing page; first touch and converting visit | Built (real tracking waits on decisions A1–A4) |
| Team email about each new response | Built (sending switched on per deployment) |
| Real data collection | Self-service once the business confirms its retention; its onboarding contracts are completed outside Nithly before go-live |

## 4. Scope

| Area | Status | Summary |
| --- | --- | --- |
| Identity and workspaces | Built | Password and OpenID Connect sign-in, sessions, workspaces, invitations, seats, owner, administrator and member roles, contact access per person |
| Websites | Built | Several websites per workspace, DNS TXT verification, archive and release |
| Forms | Built | Builder, draft and immutable versions, preview, contact mapping, hosted page, iframe embed, lifecycle |
| Intake | Built | Server validation, replay protection, spam signals, rate limits, consent evidence, conversions |
| Responses and personal data | Built | List, search, detail, spam review, CSV export, correct, restrict, withdraw consent, delete, a person's copy |
| Privacy and collection activation | Built | Workspace privacy policy link, response, contact and analytics retention, self-service activation, support reviews and suspensions, automatic retention |
| Team notifications | Built | One email per recipient per response, without answers |
| Analytics | Built (off until switched on for the deployment; off for customers until Releases B and C are validated) | Consent-gated tracking script, visits, page views, sources, UTM tags, devices; usage limits; Analytics panel per website |
| Conversion reporting | Built | Counts of server-confirmed conversions by period, website, form and entry point, and where they came from (first touch or converting visit) for embedded and API forms; a form's own page shows "No source" |
| Contacts | Built | One contact per email, from forms, by hand or a CSV; search, filters, saved views, bulk changes, owners, tags, notes, timeline, sources, marketing preference, import and export |
| Campaigns | Built | Campaigns with states, goals and budgets; tracking links with QR codes; results by channel, link and form; the contacts each brought; older links brought in by name |
| Automation | Built (confirmation emails for every workspace, once Nithly starts sending) | Workflows that tag the contact and email a confirmation when a form is sent; versions, history, delivery status, tests, reply addresses |
| Integrations | Built | Scoped website API keys, server submissions and setup guidance |

## 5. Requirements and acceptance criteria (built)

### 5.1 Identity and workspaces
- People sign in with a password (or a configured OpenID Connect provider); sessions last 12 hours and end on password change.
- A person can belong to several workspaces and returns to the last one they used.
- Owners invite by email; an invitation is accepted only by the intended verified person; seats are limited per workspace.
- **Acceptance:** the access test calls every workspace route as owner, administrator, member and outsider and fails on any route not listed; cross-workspace access answers 404.

### 5.2 Websites
- A website has a name and a domain; ownership is proved by a TXT record (`_nithly-verification.<host>`) that expires after 7 days. A domain verified by one workspace can't be verified by another; support recovers it after review.
- A website takes responses only while it is active and its domain is verified. There are no test environments (owner decision, 2026-12-29).
- **Acceptance:** website journey and concurrency tests; DNS outcomes (found, missing, mismatch, failure) are shown in plain words.

### 5.3 Forms
- Questions: short and long text, email, phone, number, single and multiple choice; labels, help, placeholders, required or optional, length and range rules. Sensitive data (passwords, card numbers, ID numbers, health data) is discouraged in the editor.
- A draft is saved with its revision; a stale save is refused and the person's edits stay on the page. Publishing creates an immutable version from exactly the previewed draft; responses keep the version they answered.
- Forms need no privacy text to publish: a form may link a privacy policy (its own, or the workspace's), and a business may explain its privacy on its own website instead (owner decision, 2026-12-23). Marketing consent is optional, never pre-ticked and never required.
- Shared as a hosted page (works without JavaScript) or an iframe embed allowed only on the website's verified domains.
- A form's largest possible response must fit the intake size limit when it is published.
- **Acceptance:** server integration tests, and browser journeys for building, conflicts, publishing, the live preview, the hosted page with and without JavaScript, and the embed (allowed and refused).

### 5.4 Intake
- A response is accepted only after its answers, receipt, conversion, consent record and notification job are stored together; a resend of the same attempt gets the same outcome and never creates a second response, conversion or email.
- Spam needs a strong signal (hidden field) or two weak ones (too fast, a burst); spam counts nothing and notifies no one. Rate limits apply per client and per form.
- **Acceptance:** replay, concurrency and spam tests; the end-to-end journey test.

### 5.5 Responses and personal data
- Filters by status and period; exact email search sent in the request body, never in the address; paging with totals up to 10,000 rows.
- Spam review voids and restores conversions; corrections are checked against the question and recorded without the old value; restriction keeps a response but leaves it out of exports and emails and holds it past retention.
- CSV export: single-use, for the member who asked, formulas neutralised, restricted responses left out, at most 10,000 rows.
- Personal data: find by exact address across forms, a JSON copy, withdraw consent, delete everything after typing the address again (up to 500 records).
- Deletion erases answers, consent records, history, receipts and team email records; the conversion stays counted with nothing personal.
- **Acceptance:** server tests and browser journeys for search, review, correction, restriction, export, deletion and the personal data copy.

### 5.6 Privacy and collection activation
- Each workspace may set a privacy policy link (or one per form), and sets retention for accepted and spam responses (product defaults 365 / 30 days) and, if it wants, for contacts without activity. Nithly asks for no business name or privacy email (owner decision, 2026-12-23).
- A workspace activates real responses by itself, with no contact with Nithly, once its retention is confirmed. The form must be live and the website verified. Otherwise the form shows as closed and the dashboard says what's left. Legal agreements are completed at business onboarding, outside Nithly, so the product neither asks for nor records them (owner decision, 2026-12-26); acceptances recorded before then are kept as history.
- Activation confirms Nithly's platform requirements only. It isn't legal certification or approval of the business's compliance; the business stays responsible for the accuracy of its information and its legal obligations.
- Owners set analytics retention (page views 1–396 days, default 90; visits 30–760, default 396) and, per website, whether visits are counted. A response has a source only when it was sent in a visit whose visitor accepted analytics.
- Manual review is the exception: support can put a workspace under review, approve or reject the review, suspend or restore it, always with a reason (reported abuse or phishing, suspicious activity, policy violations, prohibited data, support's own flag). A hold always wins over the requirements, and support approval never satisfies a missing requirement. The workspace sees its status and next steps, never the reasons or notes. There is no automatic risk detection yet.
- Expired responses are deleted hourly; restricted ones are held.
- **Acceptance:** eligibility tests (activation, each blocker, hold precedence, holds placed mid-submission, the hosted page, embed and JSON intake), support decision and migration tests, retention and analytics retention tests, website switch tests; browser checks of the Privacy page.

### 5.7 Team notifications
- Recipients are chosen per form among people who can read responses (the form's creator by default). Each gets one email naming the form and website with a link; never the answers. Permission is checked again before sending. Delivery outcomes are shown per form.
- **Acceptance:** notification tests (idempotency, retries, permission changes), and the browser journey reading the email in a test mail catcher.

### 5.8 Conversion reports
- Owners and members see counts of server-confirmed conversions: in total, by day (by month past 92 days), by website, by form and by entry point (hosted page, embed, API). Spam is never counted; deleted responses stay counted.
- Periods: the last 7, 30 or 90 days, the last 12 months, or custom dates up to a year, in the workspace's reporting time zone (default Africa/Lagos, set by owners in General).
- Home shows the last 30 days.
- **Acceptance:** report tests (what counts, spam review, deletion, time zone edges and daylight saving, buckets, limits, scope), the access and tenancy tests, the end-to-end journey, Vitest for the page, and browser checks.

### 5.9 Contacts
- A contact is a person the business is in touch with: one per email address in a workspace, never merged by phone, name, browser or device. A contact without an email is allowed. It is separate from the responses, which stay the record of what was sent.
- Hosted, embedded and API responses make or update a contact in the background, after the response is stored. A form says which questions fill which details; labels are never read to guess.
- A value a person entered or imported is never replaced by a response: a different answer appears as a suggestion. Every value shows where it came from.
- The list has search, filters, sorting, columns, saved views and bulk changes. Search text never appears in the address. The page shows details, sources, marketing preference and a timeline with notes.
- Import takes a CSV of up to 10,000 rows, shows what will happen before it runs, never adds the same address twice and never lifts an opt-out. Export neutralises formulas and leaves restricted contacts out.
- Deleting a contact keeps it for 30 days in Recently deleted and keeps its responses. Erasing personal data removes the person's contact, notes and responses for good.
- An opt-out outlives the response, the contact and an erasure, as a digest.
- Contacts are kept until deleted unless the workspace sets a period. Response, contact and analytics retention are independent.
- **Acceptance:** server tests for matching, order, concurrency, precedence, spam review, erasure races, imports and permissions; the browser journey; accessibility at three sizes. Details: [product-contacts.md](product-contacts.md).

### 5.10 Campaigns
- A campaign has an aim, owner, dates, goals, tracking links, assets and a budget. Its results are counted from recorded visits and responses, by the campaign name (`utm_campaign`) its links carry. A name belongs to one campaign.
- Its state follows its dates in the workspace's time zone and never decides what counts.
- The conversion rate is the share of different tracked visits in which someone sent an accepted response, and follows spam reviews. Reports and Campaigns show the same number. Where records don't cover a period, they say from when they do; a missing number is never shown as nought.
- A contact is new once, for the response that made it, however many arrive at the same moment. Where the past can't tell, it says unknown.
- Goals credit the converting visit within the campaign's own dates, past activity included.
- Budgets, spending and costs are shown and exported only for people with budget access. The workspace currency is chosen once; none is assumed.
- Consent stays with the business: campaigns follow each website's analytics settings.
- After an erasure, counts stay with nothing that could be tied to the person.
- **Acceptance:** server tests for matching, counting, concurrency, states, money, permissions, erasure and the history job; dashboard tests; the browser journey; accessibility at three sizes in light and dark. Details: [product-campaigns.md](product-campaigns.md).

### 5.11 Automation
- A workflow belongs to one form. An accepted response to it, from the hosted page, an embed or the API, starts one run, by the version that was on when the response arrived. Spam starts nothing until it is reviewed.
- It can add tags to the contact and send one plain-text confirmation. Each action succeeds, fails and is retried on its own.
- Pausing and archiving stop what hasn't begun for good. Nothing from a paused period runs later.
- One response is confirmed at most once, whatever is repeated, however servers stop, and after a restored backup. When Nithly can't know whether an email went, it says so and doesn't send again.
- Every email names the business, says why it came and can be stopped. A stop covers that business only and changes no marketing consent.
- Limits per person, form, API key, workspace and for everyone; sending stops by itself on a few complaints or bounces: first the workflow, then the workspace, then everyone. Support can limit, hold or stop at once, without a deployment, and every such decision is audited.
- A confirmation goes only to a person who asked for it, with an unticked box on the form or through the integration. Without it the response counts as usual and no email is sent. It isn't marketing consent.
- After a restored backup nothing runs, forms and the API included, until an operator has put back what was taken away since: deletions, opt-outs, access. A deletion is only ever confirmed once it would survive that. Where that can't be known, access is cut back and email stays off until people have checked.
- Tagging contacts works on its own: it needs no email to be set up or allowed.
- Confirmation emails are for every workspace, without approval one by one. They can be written, published and turned on before Nithly sends any; the page then says so. Sending starts once, by one audited command.
- The business chooses the sender's name, always shown "via Nithly". Names that pass for somebody else are refused.
- Every published version can be read.
- The history shows what happened and what to do about it, and holds no address, answer or message. It shows no opening or completion rates.
- **Acceptance:** server tests for which responses count, versions, pausing, concurrency, retries, limits, abuse, reports, stops, erasure, restore and permissions; drills with killed servers and a real backup; dashboard tests; the browser journey; accessibility at three sizes in light and dark. Details: [product-automation.md](product-automation.md).

## 6. Planned areas

| Area | Key requirements (from the pivot proposal) |
| --- | --- |
| Analytics | Built: see [product-analytics.md](product-analytics.md) and `nithly-server/docs/api/analytics.md`. Deferred: custom events, a Nithly consent banner, country and browser, multi-touch models, rollups |
| Conversion reporting | Counts from accepted server-side responses only; first and latest touch with explicit "unknown"; spam excluded; reporting time zone per workspace |
| Contacts, later | Custom properties, merging two contacts, more sources |
| Campaigns, later | Sending messages, ad account spend, short links, comparing campaigns, cost per qualified lead |
| Automation, later | Conditions, delays, steps in order, other triggers and actions, answers in the email, one design per business |
| Integrations | Owners manage website-scoped API keys stored as verifiers. Server submissions use the published form and appear with source API. Archiving the website revokes its keys. The dashboard includes setup guidance. |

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
5. **Analytics legal decisions A1–A4** (`Nithly-analytics-decision-pack.md`): tracking consent rules, analytics in the processing agreement, and the notice businesses give visitors. Analytics is **off for customers** until Releases B and C are validated (owner decision, 2027-01-01, replacing "on by default" of 2026-12-26), and these are decided before it is switched on (`VISIT_ANALYTICS`). Arrival context without consent (A4) is no longer recorded (owner decision, 2026-12-31).
6. **Confirmation emails**, before the first real one (`nithly-server/docs/runbooks/customer-email.md`):
   - the opt-in box seen on a published form and in each API customer's own form (Resend requires opt-in, and approves no use cases);
   - the safety ledger, on a cluster of its own;
   - the sending subdomain with SPF, DKIM and DMARC, its own key, and the reports endpoint, tried in staging;
   - the restore drill on the real database service;
   - alerts on `/api/v1/health/email`, `/account-email` and `/recovery`, and somebody who gets them;
   - limits that suit the plan. On the free plan, up to 45 a day for all businesses together, after sign-in (40 with security email) and team notifications (15).

## 10. Decisions needed

Listed with options and recommendations in `Nithly-privacy-decision-pack.md` (workspace root). Product decisions beyond privacy: per-website roles, languages, and the first analytics scope.
