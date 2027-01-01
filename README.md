# nithly-web

The dashboard for Nithly's marketing and customer acquisition platform. It talks to the API in the separate `nithly-server` repository.

## Marketing product

The current documents are listed in [docs/marketing/README.md](docs/marketing/README.md). The engineering rules for both repositories are in one place, `nithly-server/docs/engineering-standards.md`. The documents below describe the earlier Digital Life Vault. They are kept as the historical baseline, not as marketing requirements.

## Documents (legacy baseline)

- [Product Requirements (PRD)](docs/PRD.md)
- [System Architecture (SAD)](docs/SAD.md)
- [Security Architecture and Threat Model (SEC)](docs/SEC.md) — wins any conflict with the others
- [Product implementation plan](docs/IMPLEMENTATION-PLAN.md)

## Stack

React 19, React Router, TypeScript, Vite, Tailwind CSS, Radix UI, Zod, Vitest, Playwright, ESLint, Prettier. Package manager: pnpm.

## Layout

| Path                                                        | What it is                                                                                                                                          |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/`                                                  | Routes, the application shell and layouts                                                                                                           |
| `src/features/<feature>/`                                   | One folder per feature (identity, account, workspaces, team, websites, forms, responses, privacy): pages, components and that feature's `api.ts`    |
| `src/api/`                                                  | `transport.ts` (the only place that calls `fetch`; lint-enforced), downloads, and `contracts/` (the dashboard's own copy of the API schemas)        |
| `src/components/`, `src/hooks/`, `src/layouts/`, `src/lib/` | Shared UI primitives and helpers. They never import features or `src/app` (lint-enforced). `lib/permissions.ts` has `can()` for permission-based UI |
| `contract/api-contract.json`                                | The server's exported contract, compared with `src/api/contracts` by the parity test                                                                |
| `deploy/security-headers.json`                              | The header and cache policy every host serving the dashboard applies                                                                                |
| `e2e/`                                                      | Browser tests: `journeys/`, `layout.e2e.ts`, and `deployed/` (the deployed verification mode)                                                       |
| `docs/marketing/`                                           | The marketing PRD, SAD and SEC and the product journeys                                                                                             |

## Getting started

Requires Node 24+ and pnpm 12.

```sh
pnpm install
pnpm dev            # http://localhost:5173
```

The dashboard calls the backend directly, on `VITE_API_ORIGIN`, as in production. Copy `.env.example` to `.env.local`: it sets `http://localhost:3000`. The dev server and every build stop with a clear message if it is missing or invalid. The backend's `API_ORIGIN` must be the same value, and its `APP_ORIGIN` `http://localhost:5173`.

## Scripts

| Command                    | Does                                                                     |
| -------------------------- | ------------------------------------------------------------------------ |
| `pnpm dev`                 | Start the dev server                                                     |
| `pnpm build`               | Type-check and build to `dist/`                                          |
| `pnpm preview`             | Serve the production build                                               |
| `pnpm typecheck`           | Type-check                                                               |
| `pnpm test`                | Unit tests (Vitest)                                                      |
| `pnpm test:e2e`            | Browser tests (Playwright), below                                        |
| `pnpm lint`                | ESLint, including the SEC/SAD rules                                      |
| `pnpm headers:check <url>` | Compare a served dashboard's headers with `deploy/security-headers.json` |
| `pnpm format`              | Prettier                                                                 |

## Browser tests

`pnpm test:e2e` runs the end-to-end tests in `e2e/` with Playwright and axe:

- **Journeys** at desktop size: sign-in, building and publishing a form (with a save conflict and the unsaved-changes prompt), Preview, Share, the hosted form with and without JavaScript, the embed on the verified site and refused elsewhere, responses (search, spam review, correction, restriction, CSV export, deletion), the team email, personal data, privacy settings and what members see.
- **Campaign visitors** (`visitors/`) in Chromium, Firefox and WebKit, at desktop and phone sizes: a campaign link through a redirect, consent kept across pages, answers through the embedded form, the hosted form and the API, refusal, withdrawal, a later direct visit, repeats and spam reviews, then the campaign's numbers, goal, report, contacts and export. The test plays the business's website through a local proxy (`publisher.ts`). These are engines and emulated screens. They aren't Safari on an iPhone, Chrome on an Android phone, or the browsers inside WhatsApp, Instagram and Facebook: check those by hand before relying on them. Run one browser with `--project=webkit-phone`.
- **Accessibility and layout** of every core page at desktop, tablet and phone sizes, in light and dark mode: WCAG 2.2 AA checks by axe and no sideways scrolling.

It needs Docker and `../nithly-server` beside this repository. It starts an **isolated** stack from that repository's compose file (profile `e2e`): its own MongoDB in memory, its own Mailpit (port 8026), its own API on port 3100 with synthetic secrets and no `.env`, so it never touches the development database or a real email provider. The dashboard runs on port 5180, beside a development server on 5173. The stack is seeded with synthetic people and a workspace, and removed when the run ends; set `E2E_KEEP_STACK=1` to keep it between runs while working on tests. Reports and traces go to `e2e/.state/`, which is never committed. Each run clears the results of the one before, so what failed is also copied to `e2e/.state/failures/<time>`, for the last 10 failed runs. Open one with `pnpm exec playwright show-trace <path to trace.zip>`.

The first run downloads the browsers once: `pnpm exec playwright install chromium firefox webkit`.

Every page in the layout suite is also checked against the header policy: no Content Security Policy violation is allowed.

**Deployed mode.** `E2E_TARGET=deployed` runs a smaller suite against a running deployment, as a user would. It checks the target first, signs in only to synthetic accounts, never resets anything, and cleans up only its own records. See [docs/deployed-testing.md](docs/deployed-testing.md).

## API contract

The server owns the API contract and exports it as `nithly-server/contract/api-contract.json`. This repository keeps its own schemas in `src/api/contracts/` and a copy of that file in `contract/`. The parity test fails when they differ. After a server contract change:

1. Copy the file into `contract/`.
2. Update `src/api/contracts/` until `pnpm test` passes.

The repositories share no package and build independently.

## Deployment

`pnpm build` produces static files in `dist/` for one environment: the API's origin, `VITE_API_ORIGIN`, is built in, and `index.html` limits connections to it. The host serving them must:

- serve `index.html` for paths other than `/assets/` and `/api/`;
- apply `deploy/security-headers.json`;
- forward nothing: the browser calls the API itself.

The full hosting contract is `nithly-server/docs/deployment.md`. CI (`.github/workflows/checks.yml`) runs lint, format, typecheck, unit tests, the build and the header check.
