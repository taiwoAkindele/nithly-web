# AGENTS.md: nithly-web

Instructions for coding agents working in this repository: the dashboard for Nithly's marketing platform (React 19, React Router, Vite, Tailwind CSS, Radix UI, Zod, strict TypeScript ~6.0).

- **Rules.** The engineering rules are in `nithly-server/docs/engineering-standards.md`, the one canonical list for both repositories. Its §8 covers this repository. Follow it, and keep the check named for each rule passing. This file doesn't repeat it.
- **Context.** Product and security context is in [docs/marketing/](docs/marketing/README.md) (PRD, SAD, SEC; SEC governs conflicts). The workspace-level `AGENTS.md` and `CLAUDE.md` hold the full project instructions when this repository sits in the Nithly workspace.
- **Legacy documents.** `docs/PRD.md`, `SAD.md`, `SEC.md` and `STEP-*` describe the earlier product and are not marketing requirements.

## Owner rules

- Investigate first, propose, and wait for approval before changing code. Approval covers only the scope described.
- Make no user-experience or visual change without approval.
- Destructive or high-impact actions need their own approval.
- No Git write operations: no commit, push, branch, stash or reset. Read-only inspection is fine.
- Use pnpm only. Add or upgrade no dependency without approval.
- Use synthetic data only. Never put secrets or personal data in code, tests, logs, fixtures or browser storage.

## Commands

| Command                       | Does                                                                                     |
| ----------------------------- | ---------------------------------------------------------------------------------------- |
| `pnpm typecheck`, `pnpm lint` | Type-check, and ESLint (including the layer rules and the `fetch` ban outside transport) |
| `pnpm test`                   | Vitest, including the contract parity test against `contract/api-contract.json`          |
| `pnpm build`                  | Type-check and build                                                                     |
| `pnpm test:e2e`               | Browser tests against an isolated stack from `../nithly-server` (Docker)                 |
| `pnpm headers:check <url>`    | Compare a served dashboard with `deploy/security-headers.json`                           |
| `pnpm format`                 | Prettier. Use it narrowly                                                                |

The deployed verification mode is documented in [docs/deployed-testing.md](docs/deployed-testing.md).
