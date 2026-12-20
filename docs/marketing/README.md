# Marketing product documentation

This repository is the dashboard for Nithly's marketing and customer acquisition platform. These are its current documents:

| Document | What it covers |
|---|---|
| [product-websites.md](product-websites.md) | The website journey: adding, verifying, archiving and releasing, with its states and wording |
| `nithly-server/docs/architecture.md` | Modules, data ownership, collections, transactions and concurrency |
| `nithly-server/docs/authorization.md` | Permissions, roles and how they are enforced |
| `nithly-server/docs/api/websites.md` | The websites API |
| `nithly-server/docs/runbooks/domains.md` | Support procedures for domains and website limits |

The API contracts are `nithly-server/packages/contracts`, mirrored in `src/marketing/contracts.ts` and checked by `src/marketing/contracts.parity.test.ts`.

## Legacy documents

`docs/PRD.md`, `docs/SAD.md`, `docs/SEC.md`, `docs/IMPLEMENTATION-PLAN.md` and the `docs/STEP-*` files describe the earlier Digital Life Vault product. They are kept as the historical baseline and are **not** requirements for the marketing product. Approved marketing PRD, SAD and SEC documents don't exist yet; until they do, the approved plans and the documents above describe the marketing product.
