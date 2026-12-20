# System Architecture Document (SAD)

**React + TypeScript · NestJS / Express · MongoDB**

Version 1.0 | 7 December 2026 | Proposed baseline | Draft for review

Companion documents: [Product Requirements (PRD)](PRD.md); [Security Architecture and Threat Model (SEC)](SEC.md). SEC supersedes this document on security matters.

---

## 01 Architecture decisions

A web-only, modular monolith with separate client-side cryptography. The system is designed for personal vaults first and future collaborative workspaces. No infrastructure auto-injection, browser extension or offline vault persistence in R1.

| Decision | Rationale / constraint |
| --- | --- |
| React + TypeScript | Web interface; Vite build proposed. Decrypted state is ephemeral and intentionally minimal. |
| NestJS + Express | Confirmed backend framework and default HTTP adapter; mature ecosystem. Fastify and Rust are excluded from the initial stack. |
| MongoDB + Mongoose | Document model suits flexible encrypted records; replica set for transactions; schema validation and indexes mandatory. |
| Independent crypto package | Browser Web Crypto + reviewed Argon2id WASM; no React, NestJS or DB dependency. Dedicated worker where practical. |
| Modular monolith | One backend deployment and database initially; clear module boundaries; no microservices or Kubernetes. |
| REST + OpenAPI | Versioned ciphertext-only vault APIs; shared runtime-validated contracts; no key access through API. |
| Same-origin deployment | `vault.example.com` and `/api` via reverse proxy; separate marketing and admin origins. No third-party code in vault origin. |

### System context

Browser ⇄ HTTPS edge/reverse proxy ⇄ NestJS (Express) ⇄ MongoDB replica set. NestJS also communicates with a transactional email provider and managed infrastructure KMS. The browser alone handles user-held decryption material; the infrastructure KMS protects server-owned keys, not customer vault keys.

**Boundary invariant:** the API receives ciphertext, wrapped keys and required metadata, never plaintext vault content.

---

## 02 Components and dependencies

| Component | Responsibility |
| --- | --- |
| `apps/web` | Routing, onboarding, vault interface, masked field interactions, local search and conflict resolution. TanStack Query caches ciphertext only; no decrypted React Query cache. |
| `packages/crypto-engine` | Worker-facing key handles, KDF, AEAD, key envelopes, recovery, password generator, serialization and protocol tests. Prevent key extraction from normal UI paths. |
| `packages/contracts` | Versioned DTOs, schemas, identifiers, AAD format and errors; no crypto secrets or client runtime dependency in server imports. |
| Auth / sessions | Email verification, WebAuthn challenge verification, recovery codes, opaque sessions, step-up and revocation. |
| Workspaces / memberships | Tenant membership, role checks and scope resolution; personal owner in R1. |
| Vaults / credentials | Ciphertext CRUD, optimistic revisions, cursor pagination, deletion and atomic move operations. |
| Key envelopes / recovery | Store versioned wrapped key records and atomic replacement; no decryption functions. |
| Audit / security | Server-observed security events, rate limits, anomaly alerts and redacted logging. Do not claim local copy/reveal is observable. |
| Notifications / billing | Transactional security email; subscriptions deferred to R2. No secret values in messages. |
| Infrastructure | MongoDB connection, config, email, KMS, backups, metrics, outbox and deployment health. |

### Repository and dependency rules

pnpm workspace: `apps/web`, `apps/api`, `packages/crypto-engine`, `packages/contracts`, `packages/ui`, `packages/config`, `infrastructure/`, `docs/`.

- API modules depend on domain services and repositories; controllers only parse, authorize and delegate.
- Shared contracts must not pull the crypto engine into the API.
- Use Nest guards plus service-level object authorization, not route guards alone.

---

## 03 Storage and consistency

| Collection | Key fields and constraints |
| --- | --- |
| `users` / `authenticators` | Unique normalized email; authenticator credential ID unique, userId, public key, counter and metadata. Never store master password. |
| `sessions` / `recovery_codes` | Digest of random token/code, userId, expiresAt, consumedAt, revokedAt; unique digest, TTL cleanup; enforce expiry in queries. |
| `workspaces` / `memberships` | workspaceId, userId, role, status; unique (workspaceId, userId). Personal ownership invariant. |
| `vaults` | workspaceId, vaultId, encrypted label, activeKeyVersion, revision; unique scoped ID. |
| `credentials` | workspaceId, vaultId, credentialId, envelope, revision, timestamps; scoped unique ID; index (workspaceId, vaultId, updatedAt, _id). |
| `account` / `recovery` / `vault_key_envelopes` | Owner or recipient, key purpose/version, wrapped bytes, KDF metadata where relevant; unique scoped version and recipient; never plaintext. |
| `audit_events` / `outbox` | Event type, actor, resource ID, time, result, request ID; append-only application role; delivery state separately tracked. |
| `sharing_keys` / `shared_secrets` | R2: verified public keys, wrapped private keys, per-recipient envelopes and expiry; no plaintext. |

### Account ownership and selective sharing

Each customer owns an independent account and private workspace, including customers who register through an invitation. An accepted connection links two account identities. Each trusted-person designation belongs to the account that creates it. Received information is a grant-scoped view of records that remain owned by the issuer. Shared vault membership has a separate authorization model. Authorization for invitation acceptance and received information is available across subscription tiers.

### Data lifecycle

- Opaque UUIDs generated before encryption bind records to their context.
- Every query scopes tenant and resource; ignore client-supplied owner claims.
- Mongo transactions cover account setup, envelope replacement, moves and membership/key-version transitions.
- Compare-and-swap on revision prevents lost updates; 409 returns current revision.
- Use idempotency keys for retryable writes; reject reused key with different request.
- Hard deletion of active data follows approved retention policy; backups expire separately.
- No plaintext server search or indexing.

---

## 04 API and operational design

| API family (v1) | Contract / failure semantics |
| --- | --- |
| `POST /auth/…` | Email verify, WebAuthn options/verify, recovery, logout; challenges single-use, bound to intent, expiry and origin. |
| `GET /session`; `DELETE /sessions/:id` | Current session and revocation; recent authentication for privileged changes. |
| `POST /account/setup`; `PUT /account/envelopes` | Atomic initialization and versioned rewrap; idempotent retry and optimistic revision. |
| `GET/POST /workspaces/:w/vaults` | Scoped list/create; encrypted labels and key envelopes. |
| `GET/POST /workspaces/:w/vaults/:v/credentials` | Cursor-paginated ciphertext list and create; bounded envelope size. |
| `PATCH/DELETE /…/credentials/:id` | Expected revision, ciphertext update or confirmed delete; 409 on stale revision. Move is a dedicated atomic operation. |
| `GET /…/key-envelopes`; `GET /audit` | Only authorized envelopes and metadata. No plaintext event data. |

All endpoints validate schema, size, algorithm IDs and authorization. Use consistent 400/401/403/404/409/429 responses; avoid cross-tenant existence leaks. No sensitive values in URLs, traces or errors. Client fetches encrypted envelopes after authentication; worker decrypts only after unlock. If session expires or user locks during a pending operation, cancel or discard the late result.

### Deployment and resilience

Separate dev/staging/prod accounts and databases; protected build pipeline, immutable artifacts, private DB networking, TLS, least-privileged service roles, encrypted backups and rollback procedures. Proposed initial targets: RPO ≤ 24h, RTO ≤ 4h, 99.9% monthly availability after beta. Monitor request latency, failed auth, resource saturation and backup freshness; no payload tracing. Use Mongo-backed sessions and outbox initially; add Redis only when demonstrated need exists.

### Delivery and acceptance

- **R0:** threat model, protocol, dependency review and synthetic prototype.
- **R1:** account and crypto engine → personal vault → portability and security settings → independent audit and beta.
- **R2:** verified sharing and billing.

**CI gates:** lint, typecheck, unit/integration/E2E, crypto test vectors, authorization matrix, dependency scanning, restore drill and migration tests.

No production data before approval. Hosting, final libraries and capacity plan remain open; SEC supersedes this document on security matters.
