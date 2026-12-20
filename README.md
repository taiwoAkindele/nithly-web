# nithly-web

Web frontend for the Nithly Digital Life Vault. The frontend currently uses synthetic data. The backend API will be built and integrated after the frontend workflows.

> **Pre-R0 scaffold.** No cryptography is implemented yet, and only synthetic data may be used until security sign-off (see [SEC §07](docs/SEC.md)).

## Marketing product

This repository now holds the dashboard for Nithly's marketing and customer acquisition platform (`src/marketing`). Its current documents are listed in [docs/marketing/README.md](docs/marketing/README.md). The documents below describe the earlier Digital Life Vault and are kept as the historical baseline, not as marketing requirements.

## Documents (legacy baseline)

- [Product Requirements (PRD)](docs/PRD.md)
- [System Architecture (SAD)](docs/SAD.md)
- [Security Architecture and Threat Model (SEC)](docs/SEC.md) — wins any conflict with the others
- [Product implementation plan](docs/IMPLEMENTATION-PLAN.md)

## Stack

React 19, TypeScript, Vite, zod, Vitest, ESLint, Prettier. Package manager: pnpm.

## Layout

| Path                 | What it is                                                                      |
| -------------------- | ------------------------------------------------------------------------------- |
| `src/`               | The app                                                                         |
| `src/crypto/`        | Client-side cryptography. Must not import React or app code (lint-enforced)     |
| `src/api/contracts/` | Schemas for the backend API; to be replaced by the backend's own once published |
| `docs/`              | Foundation documents                                                            |

## Getting started

Requires Node 24+ and pnpm 12.

```sh
pnpm install
pnpm dev            # http://localhost:5173
```

The dev server forwards `/api` to the backend so the browser stays on one origin, as in production. It defaults to `http://localhost:3000`; to change it, copy `.env.example` to `.env.local` and set `API_PROXY_TARGET`.

## Scripts

| Command          | Does                                |
| ---------------- | ----------------------------------- |
| `pnpm dev`       | Start the dev server                |
| `pnpm build`     | Type-check and build to `dist/`     |
| `pnpm preview`   | Serve the production build          |
| `pnpm typecheck` | Type-check                          |
| `pnpm test`      | Unit tests (Vitest)                 |
| `pnpm lint`      | ESLint, including the SEC/SAD rules |
| `pnpm format`    | Prettier                            |
