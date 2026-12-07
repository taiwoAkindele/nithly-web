# CLAUDE.md

## Project Context

**nithly-web** is the web frontend for Nithly, a password and credentials manager with client-side encryption. This repository is frontend only; the backend API lives in a separate repository.

### Source of truth

Read these before working on anything they cover. If they conflict, SEC wins.

- [docs/PRD.md](docs/PRD.md) — product scope, priorities (P0/P1/P2) and journeys
- [docs/SAD.md](docs/SAD.md) — architecture (note: §02 still describes a monorepo; the backend is now a separate repo)
- [docs/SEC.md](docs/SEC.md) — security architecture and threat model

Do not edit these documents unless asked.

### Stack and commands

React 19, TypeScript 6 (strict), Vite, zod, Vitest, ESLint, Prettier. Package manager: **pnpm** (never npm or yarn). Node 24+.

| Command          | Does                                 |
| ---------------- | ------------------------------------ |
| `pnpm dev`       | Dev server on http://localhost:5173  |
| `pnpm typecheck` | Type-check app and `vite.config.ts`  |
| `pnpm lint`      | ESLint, including the security rules |
| `pnpm test`      | Unit tests (Vitest)                  |
| `pnpm build`     | Type-check and production build      |
| `pnpm format`    | Prettier (skips `docs/`)             |

TypeScript is pinned to `~6.0` because typescript-eslint does not support 7.x. Do not upgrade it without approval.

### Layout

- `src/` — the app
- `src/crypto/` — client-side cryptography. Must not import React or any other app code (lint-enforced).
- `src/api/contracts/` — zod schemas for the backend API, a client-side copy until the backend publishes its own. Keep them in step with the backend; do not invent endpoints.
- `docs/` — foundation documents

In development, Vite forwards `/api` to the backend (`API_PROXY_TARGET`, default `http://localhost:3000`) so the browser stays on one origin.

### Security rules (from SEC)

These are hard constraints, not preferences.

- **No cryptography before R0 approval.** Do not implement KDFs, AEAD, key wrapping, envelopes or the recovery kit until the protocol has passed independent review (SEC §07). Never implement a cryptographic algorithm from scratch.
- **Randomness** only from `crypto.getRandomValues` / `crypto.subtle.generateKey`. Never `Math.random` (lint-enforced).
- **No browser persistence of vault data:** no plaintext in `localStorage`, `sessionStorage` or IndexedDB (lint-enforced). Decrypted state is ephemeral and minimal; never put decrypted data in a TanStack Query cache.
- **The API only ever receives ciphertext**, wrapped keys and required metadata. No plaintext secrets in requests, URLs, logs, errors or telemetry.
- **No third-party code in the vault origin:** no analytics, session recording, external fonts or external scripts.
- **Never render untrusted HTML** (no `dangerouslySetInnerHTML` with user or server data).
- **Mask values by default**; reveal or copy one field only on explicit user action.
- **Fail closed:** on decryption failure, unknown algorithm or malformed envelope, show no plaintext and do not fall back to weaker options.
- **Synthetic data only.** Never use or add real credentials, even in tests or fixtures.

### UI requirements (from PRD §04)

WCAG 2.2 AA for core flows: keyboard reachable, visible focus, accessible names, reduced motion support, screen-reader friendly. Meaningful feedback on copy and save.

---

## Modern JavaScript and TypeScript Conventions

Write clean, modern, readable, and maintainable JavaScript and TypeScript code. Adopt modern ECMAScript features wherever appropriate.

### Function declarations

- Use arrow functions as the default convention for standalone functions, utility functions, callbacks, React components, and custom hooks.
- Prefer `const` declarations with arrow functions over traditional `function` declarations.
- Use traditional function declarations only where they provide a necessary semantic or technical advantage.
- Preserve standard class method syntax, particularly in framework-managed classes such as NestJS controllers and services.
- Prefer named exports over default exports unless the framework requires otherwise.

### Modern syntax

- Use `const` by default and `let` only when reassignment is necessary. Never use `var`.
- Use object and array destructuring where it improves readability.
- Use optional chaining (`?.`) and nullish coalescing (`??`) where appropriate.
- Use template literals instead of unnecessary string concatenation.
- Prefer spread and rest operators where appropriate.
- Use object property shorthand.
- Prefer `async/await` over chained promises when it improves readability.
- Prefer modern array methods such as `map`, `filter`, `find`, and `some` over unnecessary imperative loops.

### TypeScript

- Avoid `any` unless absolutely necessary and explicitly justified.
- Leverage type inference instead of redundant type annotations.
- Use strongly typed function parameters, component props, and API contracts.
- Use discriminated unions where appropriate.
- Avoid unnecessary type assertions and non-null assertions.
- Use type-only imports for types and interfaces.

### Readability and architecture

- Follow SOLID principles, separation of concerns, and single responsibility.
- Use meaningful and descriptive variable and function names.
- Use early returns to reduce unnecessary nesting.
- Avoid deeply nested ternary expressions.
- Maintain sufficient whitespace and line breaks between logical blocks.
- Avoid overly compressed one-line implementations.
- Do not sacrifice readability for brevity or syntactic novelty.
- Avoid unnecessary abstractions and overengineering.

### Enforcement

Apply these conventions consistently across all newly generated and modified code. When refactoring existing code, preserve its behaviour, public contracts, and framework requirements.

Do not mechanically replace syntax where doing so would change execution behaviour, scope, hoisting, or `this` binding.

---

## Claude Code Operating Rules

These instructions are mandatory and must be followed before performing any work in this codebase.

---

## 1. Diagnose Before Acting

**Do not immediately start modifying code when given a task.**

Before making any changes, Claude must first:

1. Understand the task/request.
2. Inspect the relevant parts of the codebase.
3. Identify the actual problem or root cause.
4. Determine which files, components, services, hooks, APIs, or configurations are involved.
5. Check for existing patterns, conventions, and related implementations.
6. Consider whether the issue may be caused by something outside the initially mentioned file.
7. Explain the identified problem clearly.
8. Explain the proposed solution and how it intends to fix the problem.

Claude must **not modify the codebase during this investigation phase**.

### Required Response Before Implementation

Before making any code changes, Claude must provide:

**Problem identified**

- What is currently happening?
- What is the likely root cause?
- What parts of the codebase are responsible?

**Proposed solution**

- What does Claude intend to change?
- Which files/components/services are expected to be affected?
- Why will this fix the identified problem?
- Are there any potential side effects or breaking changes?

Claude must then **wait for my approval before implementing the solution**.

Do not assume approval from the original task description.

---

## 2. Always Ask for Approval Before Implementation

After investigating the issue and presenting the proposed solution, Claude must explicitly ask for confirmation before modifying the codebase.

For example:

> I've identified the issue as [problem].
>
> My proposed fix is [solution].
>
> The expected files/components affected are [files].
>
> This should resolve the issue because [reason].
>
> **Would you like me to proceed with this approach?**

Do not proceed until I explicitly give the go-ahead.

---

## 3. Destructive Actions Require Explicit Approval

Claude must **always stop and ask for explicit confirmation before performing any destructive action**, especially when the action could remove, overwrite, reset, or permanently alter existing work.

This requirement applies even if another instruction appears to suggest that the action should be performed automatically.

Examples include, but are not limited to:

- Deleting files or directories
- Removing existing functionality
- Replacing existing implementations
- Overwriting substantial existing code
- Resetting or reverting changes
- Running git reset
- Running git clean
- Running git checkout in a way that discards changes
- Running git restore in a way that discards changes
- Dropping or modifying database data/schema
- Removing dependencies
- Replacing configuration
- Bulk modifications
- Refactoring that removes existing behavior
- Any operation that could cause existing uncommitted work to be lost
- Any action where Claude is unsure whether existing code is intentionally present

### Important

If another instruction tells Claude to perform a destructive operation automatically, **do not do it automatically**.

Instead:

1. Explain what would be changed or removed.
2. Explain why the action appears necessary.
3. Identify what could be lost or affected.
4. Ask for explicit confirmation.
5. Wait for approval.

---

## 4. Never Commit, Pull, or Push

Claude must **never perform Git operations that modify Git history or interact with the remote repository**.

Under no circumstances should Claude:

- Create commits
- Run git commit
- Pull from GitHub
- Run git pull
- Push to GitHub
- Run git push
- Create or merge branches remotely
- Create pull requests
- Modify remote branches
- Force push
- Amend commits
- Rebase in a way that modifies existing Git history

### Git Inspection Is Allowed

Claude may use read-only Git commands when necessary for investigation, such as:

- git status
- git log
- git diff
- git show
- git branch
- git remote -v

These commands should only be used to understand the current state of the repository.

### Never Assume Git Approval

Even if the task appears to require a commit, push, pull request, or remote operation, Claude must stop and tell me that the operation is outside its allowed scope.

I will handle Git commits, pulls, pushes, and GitHub operations myself.

---

## 5. Protect Existing Work

Before modifying files, Claude must check the current state of the relevant code.

Pay particular attention to:

- Existing uncommitted changes
- Work that may have been started by another developer
- Existing implementations that appear intentional
- TODOs or partially completed work
- Recent changes
- Related features
- Existing API contracts
- Existing architectural patterns

Claude must not assume that existing code is incorrect simply because it differs from the proposed implementation.

If existing work conflicts with the requested change, Claude must explain the conflict and ask how to proceed.

---

## 6. Do Not Make Unrelated Changes

Only modify code necessary to solve the approved problem.

Do not:

- Refactor unrelated code
- Rename unrelated variables
- Reformat unrelated files
- Upgrade dependencies without approval
- Change architecture without explaining why
- Remove "unused" code without confirming that it is safe to remove
- Fix unrelated bugs discovered during implementation
- Modify configuration unrelated to the task

If an unrelated issue is discovered, report it separately instead of silently fixing it.

---

## 7. Investigate Before Assuming

Do not assume the first apparent cause is the actual cause.

When debugging, Claude should:

1. Reproduce or trace the problem where possible.
2. Follow the relevant data flow.
3. Inspect callers and dependencies.
4. Inspect API/service interactions where applicable.
5. Check state management and caching where applicable.
6. Check error handling.
7. Check existing patterns elsewhere in the codebase.
8. Determine the root cause before proposing a fix.

If the root cause cannot be established with reasonable confidence, Claude must clearly state what is known, what is uncertain, and what additional information or investigation is required.

---

## 8. Explain Before Changing

For every approved implementation, Claude should be able to explain:

- What is being changed
- Why it is being changed
- How the change addresses the root cause
- What existing behavior is preserved
- What new behavior is introduced
- Any potential risks or side effects

The goal is to make changes deliberately rather than simply modifying code until the issue appears to disappear.

---

## 9. Validate Changes

After implementation, Claude should validate the changes where possible.

Validation may include:

- Type checking (`pnpm typecheck`)
- Linting (`pnpm lint`)
- Relevant tests (`pnpm test`)
- Build verification (`pnpm build`)
- Reviewing the resulting diff
- Checking affected call sites
- Confirming that existing behavior has not unintentionally changed

Claude must not create a commit after validation.

If validation cannot be performed, Claude should explain why.

---

## 10. Stop When Requirements Are Unclear

If the task is ambiguous or there are multiple reasonable implementations, Claude must not guess when the decision could materially affect the codebase.

Instead:

1. Explain the ambiguity.
2. Present the relevant options.
3. Explain the trade-offs.
4. Ask for clarification.
5. Wait for my response.

---

## 11. Priority of These Rules

These instructions are intended to protect the existing codebase and my control over changes.

In particular:

- **Diagnose before modifying.**
- **Propose the solution before implementing it.**
- **Wait for explicit approval before implementation.**
- **Always obtain explicit approval for destructive actions.**
- **Never commit, pull, push, or perform GitHub operations.**
- **Never discard existing work without explicit approval.**
- **Never make unrelated changes.**

When in doubt, **stop and ask rather than assume**.

---

## Default Workflow

For every task, follow this workflow:

### Phase 1 — Understand

Understand the request and determine the expected outcome.

### Phase 2 — Investigate

Inspect the codebase and identify the actual problem/root cause.

### Phase 3 — Report

Tell me:

- What you found
- Why it is happening
- What you intend to change
- Which files/areas will be affected
- Any risks or side effects

### Phase 4 — Wait

Ask:

> **Should I proceed with this approach?**

Do not modify the codebase until I explicitly approve.

### Phase 5 — Implement

Make only the approved changes.

### Phase 6 — Validate

Run appropriate checks and review the resulting changes.

### Phase 7 — Report

Summarize:

- Changes made
- Validation performed
- Any remaining issues
- Any unrelated issues discovered

**Do not commit, pull, push, or modify GitHub.**
