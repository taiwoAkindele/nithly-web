# Marketing product documentation

This repository is the dashboard for Nithly's marketing and customer acquisition platform. These are its current documents:

| Document | What it covers |
|---|---|
| [product-websites.md](product-websites.md) | The website journey: adding, verifying, archiving and releasing, with its states and wording |
| [product-forms.md](product-forms.md) | The form journey: building, publishing, sharing, responses, personal data and privacy settings |
| `nithly-server/docs/architecture.md` | Modules, data ownership, collections, transactions and concurrency |
| `nithly-server/docs/authorization.md` | Permissions, roles and how they are enforced |
| `nithly-server/docs/api/` | The websites, forms, responses and personal data, privacy and public forms APIs |
| `nithly-server/docs/runbooks/` | Support procedures: domains, collection approval, personal data requests, retention, notifications |
| `nithly-server/docs/privacy-operations.md` | What personal data is held, where and for how long, and how privacy operations extend to future modules |
| `nithly-server/docs/legal-responsibilities.md` | The legal and organisational decisions still open before real collection |

The API contracts are `nithly-server/packages/contracts`, mirrored in `src/marketing/contracts.ts` and checked by `src/marketing/contracts.parity.test.ts`.

## Legacy documents

`docs/PRD.md`, `docs/SAD.md`, `docs/SEC.md`, `docs/IMPLEMENTATION-PLAN.md` and the `docs/STEP-*` files describe the earlier Digital Life Vault product. They are kept as the historical baseline and are **not** requirements for the marketing product. Approved marketing PRD, SAD and SEC documents don't exist yet; until they do, the approved plans and the documents above describe the marketing product.
