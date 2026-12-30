# Marketing product documentation

This repository is the dashboard for Nithly's marketing and customer acquisition platform. These are its current documents:

| Document | What it covers |
|---|---|
| [PRD.md](PRD.md) | Product requirements: who it's for, scope, built and planned areas, acceptance criteria (draft for owner approval) |
| [SAD.md](SAD.md) | System architecture: repositories, hosts, modules, data, key flows, deployment, testing (draft for owner approval) |
| [SEC.md](SEC.md) | Security architecture and threat model; governs conflicts (draft for owner approval) |
| [product-websites.md](product-websites.md) | The website journey: adding, verifying, archiving and releasing, with its states and wording |
| [product-forms.md](product-forms.md) | The form journey: building, publishing, sharing, responses, personal data and privacy settings |
| [product-contacts.md](product-contacts.md) | Contacts: where they come from, the list, a contact, import and export, access, deleting and erasing |
| [product-campaigns.md](product-campaigns.md) | Campaigns: states, tracking links, goals, budgets, what each number means, and access |
| [product-automation.md](product-automation.md) | Automation: workflows, confirmation emails, the history and what each status means, and access |
| [product-reports.md](product-reports.md) | Reports: what counts as a conversion, the Reports page, Home and the reporting time zone |
| [product-analytics.md](product-analytics.md) | Analytics: the tracking code, consent, the Analytics panel, traffic and where conversions came from |
| `nithly-server/docs/architecture.md` | Modules, data ownership, collections, transactions and concurrency |
| `nithly-server/docs/authorization.md` | Permissions, roles and how they are enforced |
| `nithly-server/docs/api/` | The websites, forms, responses and personal data, contacts, campaigns, automation, privacy, public forms, integrations, analytics and reports APIs |
| `nithly-server/docs/runbooks/` | Support procedures: domains, collection reviews and suspensions, personal data requests, retention, notifications, email from businesses, background jobs |
| `nithly-server/docs/privacy-operations.md` | What personal data is held, where and for how long, and how privacy operations extend to future modules |
| `nithly-server/docs/legal-responsibilities.md` | The legal and organisational decisions still open before real collection |

The API contract is owned by the server (`nithly-server/packages/contracts`, exported as `contract/api-contract.json`). This repository keeps its own schemas in `src/api/contracts/` and a copy of the exported file in `contract/`, which `src/api/contracts/contracts.parity.test.ts` compares.

Engineering rules for both repositories: `nithly-server/docs/engineering-standards.md`. Configuration and hosting: `nithly-server/docs/configuration.md` and `deployment.md`. Deployed verification: [../deployed-testing.md](../deployed-testing.md).

## Legacy documents

`docs/PRD.md`, `docs/SAD.md`, `docs/SEC.md`, `docs/IMPLEMENTATION-PLAN.md` and the `docs/STEP-*` files describe the earlier Digital Life Vault product. They are kept as the historical baseline and are **not** requirements for the marketing product. The marketing PRD, SAD and SEC above are drafts until the owner approves them.
