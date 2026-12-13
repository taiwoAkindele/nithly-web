# Security Architecture and Threat Model (SEC)

**Client-side cryptography · Backend security controls · Release assurance**

Version 1.0 | 7 December 2026 | Proposed baseline | Draft for review

Companion documents: [Product Requirements (PRD)](PRD.md); [System Architecture (SAD)](SAD.md). Conflicts are resolved in favour of this document until formally reviewed.

---

## 01 Security objectives and boundaries

Protect stored credentials against passive database theft and ordinary server-side access by encrypting on authorized clients. The backend must not be able to decrypt vault contents using server-held material alone. This is a proposed zero-knowledge architecture, not a proof or audit. A web application served by a compromised origin can be modified to capture plaintext and keys; no absolute protection against a malicious provider is claimed.

| Asset / boundary | Security expectation |
| --- | --- |
| Browser | Plaintext and unwrapped keys exist only while required. Browser/OS, extensions and delivered app are trusted for an unlocked session. |
| Network | TLS, strict origin rules and authenticated sessions. Ciphertext-only vault payloads. |
| API / database | Authentication, authorization, encrypted envelopes, revisions and operational metadata; no raw vault secrets or master password. |
| CI/CD and operators | Privileged trust boundary; protected release process, separated roles, monitored access. Infrastructure KMS contains server-owned keys only. |
| Email / billing providers | Minimal contact or payment metadata. Never vault contents, recovery secrets or decrypted fields. |

### Data classification

- **Restricted:** credential names, types, values, usernames, URLs, notes, tags, vault labels, private keys and recovery material. Encrypt locally; do not log or persist plaintext.
- **Sensitive operational:** email, account/tenant IDs, membership, ciphertext length, timestamps, IP and session metadata. Minimize, restrict and expire.
- **Public:** product documentation, public sharing keys (integrity-critical).

### Security design principles

Use reviewed primitives; fail closed; separate authentication from unlocking; protect both confidentiality and integrity; use least privilege; explicitly document availability and recovery limitations. Use no administrator decryption escrow. Security decisions override convenience unless independently reviewed.

---

## 02 Cryptographic protocol baseline

| Primitive | Proposed profile |
| --- | --- |
| Password KDF | Argon2id (RFC 9106): 64 MiB, t=3, p=4, 16-byte random salt, 32-byte output. Benchmark browser implementation; bound parameters and refuse unsupported profiles. |
| Key separation | HKDF-SHA-256 with versioned purpose-specific labels; independent keys for wrapping, recovery and data use. No reuse of encryption keys for authentication. |
| AEAD | AES-256-GCM with 96-bit nonce and 128-bit tag; CSPRNG fresh nonce, conservative usage cap per key and rotation. Reject tag failures. |
| Randomness | Browser `crypto.getRandomValues` / `generateKey`; Node `crypto.randomBytes` for server tokens; no `Math.random`. |
| R2 sharing | RFC 9180 HPKE with reviewed suite/library, authenticated recipient keys and sender identity binding; no custom public-key protocol. |
| Transport / identity | TLS 1.3 preferred, WebAuthn passkeys with user verification. Standard reviewed implementation. |

### Key hierarchy and custody

Master password → Argon2id → purpose-separated KEK → wrapped random 256-bit account encryption key (AEK) → wrapped independent random 256-bit vault keys → encrypted credential records. Derive purpose-specific wrapping/data keys as defined by protocol. The AEK also wraps private sharing keys in R2. Separate high-entropy recovery secret derives a recovery wrapping key for the same AEK; server stores wrapped copies only.

Proposed optional hardening is an independent high-entropy user-held account secret mixed into the unlock derivation, protecting against offline password guessing. This is a pre-implementation decision, not a silent assumption: if adopted, onboarding, device access and recovery must be revised. If omitted, explicitly accept and communicate residual offline guessing risk.

### Implementation boundary

TypeScript engine wraps Web Crypto and reviewed Argon2id WASM; key handles remain in a dedicated worker where practical. Raw material is short-lived; zeroization in JavaScript is best effort. React accesses only necessary decrypted fields. No cryptographic algorithm is implemented from scratch. [1–4]

---

## 03 Envelope, integrity and key lifecycle

### Protocol data requirements

Versioned envelope: protocolVersion, suiteId, keyVersion, nonce, ciphertext with tag, context identifiers and revision. Use canonical deterministic encoding (candidate: deterministic CBOR per RFC 8949); freeze exact schema, byte order, UTF-8 rules, length limits, labels and test vectors before implementing. IDs generated client-side before encryption. Bind envelope kind, owner/workspace/vault/record ID, revision, key version and suite to AEAD additional authenticated data as appropriate to each envelope type.

Only accept allowlisted suites and versions. KDF metadata must be bounded and authenticated where applicable; reject malformed fields, unknown algorithms, oversized ciphertext and unsafe parameter values. No fallback to weaker algorithms after decryption failure. Define a per-key AEAD usage budget, including concurrent clients and wrapping operations, based on reviewed GCM bounds; enforce rotation before exhaustion. Exact budget and nonce strategy require reviewer approval.

### Lifecycle controls

| Event | Required behaviour |
| --- | --- |
| Create / unlock | Generate keys locally; wrap under intended parent; authenticate before fetching; decrypt only with correct context. |
| Master password change | Reauthenticate, unwrap and rewrap AEK using fresh salt/KEK; compare-and-swap envelope; verify new unlock. Revoke other sessions. |
| Recovery key rotation | Generate new secret locally; replace recovery envelope atomically; invalidate old active envelope. Old stolen copies remain a risk. |
| Suspected compromise | Rotate affected AEK/vault keys and re-encrypt protected content; revoke sessions, notify user, advise rotating actual external credentials. |
| Move / delete | Re-encrypt in destination context; delete active ciphertext under retention policy. No claim of instant backup deletion. |
| Replay / rollback | Server monotonic revisions and conditional writes prevent ordinary stale updates. Local last-seen checks can detect some rollback; malicious-server rollback across new devices is not solved by AEAD. Authenticated state design is a review gate. |

---

## 04 Authentication, recovery and sharing

### Authentication and sessions

Verify email for onboarding; enroll WebAuthn passkey with user verification. Bind single-use random challenges to account, intent, RP ID and exact origin; verify signature, challenge, flags and expiration. Handle synced passkey counters according to spec; do not claim hardware identity. Encourage second passkey and generate single-use high-entropy authentication recovery codes, stored as digests on server. Recovery must be rate limited, notified, independently reviewed and must not grant vault decryption. No email-only bypass of authentication.

Opaque 256-bit random session token in Secure, HttpOnly, host-only SameSite cookie; store digest server-side. Enforce idle/absolute expiry (proposed 30 min / 24 h), rotate on authentication/privilege change, revoke on logout and security events. CSRF token plus Origin checks for state-changing operations; no broad CORS. Fresh passkey verification for high-risk account actions. [5–6]

### Vault unlock and recovery

Separate local master password from account authentication. Proposed 5-minute inactivity lock and lock on refresh/logout, broadcast lock across tabs, invalidate worker key handles and discard late crypto responses. Recovery kit contains independent random 256-bit recovery secret and checksum, generated locally and confirmed by user. Account authentication recovery and vault recovery are separate. Once both authentication and vault recovery material are available, rewrap AEK with new master password. No support override. Loss of all decryption material means permanent vault loss.

### Collaboration (R2; not enabled at beta)

Invitation acceptance establishes a connection after verification of the intended account. Access to selected information requires an explicit grant issued by the source account. Trusted-person designations and grants are directional. Selective access and shared vault membership require their own scope and lifecycle checks under R2. Recipient identity and grant scope are verified independently of subscription status.

Use verified recipient public keys, out-of-band fingerprint verification or independently reviewed transparency mechanism; a server-controlled directory alone is insufficient. Encrypt a vault key per authorized member; individual secret share gets independent key. Access removal blocks API immediately and rotates vault key before future writes; re-encrypt existing contents as required. Old ciphertext, copied keys and revealed secrets cannot be revoked. Rotate underlying credentials at source. Temporary links require independent threat model for URL leakage, expiry and redemption races. [7]

---

## 05 Threat register and controls

Severity is proposed pre-control impact. Owners: CE = client engineering, BE = backend engineering, OPS = infrastructure, SR = security reviewer. Residual risks must be accepted in writing; high/critical findings block release.

| Threat / impact | Control, residual risk and owner |
| --- | --- |
| T01 Database theft / Critical | Client AEAD, strong KDF, optional account secret. Offline guessing and metadata exposure remain. CE/SR. |
| T02 Malicious backend / Critical | No vault keys; verified sharing keys; revision checks. Server can delete, withhold or replay records. BE/SR. |
| T03 XSS or malicious build / Critical | Strict CSP, trusted rendering, no third-party scripts, signed/reviewed releases, protected CI. Compromised origin may steal plaintext. CE/OPS. |
| T04 Cross-tenant access / Critical | Scope every query and envelope; deny by default, membership checks, negative integration tests. BE. |
| T05 Session theft / High | Secure cookie, CSRF, short expiry, step-up, revocation. Stolen live sessions may access ciphertext. BE. |
| T06 Weak password / High | Local strength guidance, Argon2id, account secret decision; no silent KDF downgrade. CE/SR. |
| T07 Nonce reuse / Critical | Reviewed nonce strategy and key usage cap; test concurrency and rotation. CE/SR. |
| T08 Recovery abuse / Critical | Independent recovery secrets, authentication controls and atomic rewrap; no support escrow. CE/BE. |
| T09 Key substitution / Critical | Verified identity-to-public-key binding before R2. Residual directory/endpoint risk. CE/SR. |
| T10 Rollback/tamper / High | AEAD context, revisions, authenticated state plan. Cross-device malicious-server rollback remains unresolved. CE/BE/SR. |
| T11 Endpoint malware / Critical | Minimize plaintext and time unlocked; educate user. Cannot protect a fully compromised endpoint. CE. |
| T12 Loss / DoS / High | Backups, restore tests, rate limits, bounded inputs, recovery kit. No recovery if all user keys lost. OPS/BE. |

---

## 06 Hardening and incident response

### Browser and application

- Strict nonce/hash CSP, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'none'`, HSTS, restrictive permissions policy and referrer policy; validate WASM policy. Trusted Types where supported. Never render untrusted HTML.
- No third-party analytics, recording tools, external fonts/scripts or plaintext localStorage/sessionStorage/IndexedDB. `Cache-Control: no-store` on sensitive responses. Worker isolation is not protection from hostile same-origin JavaScript.
- Mask by default; copy only on user action; clipboard clearing is best effort and cannot erase clipboard history. Never log request bodies, decrypted values, tokens, recovery codes or key material.

### Backend and deployment

- Validate request types/size, prevent NoSQL injection, rate-limit per account/IP/operation, enforce authorization in domain services, prevent enumeration. Sessions checked on every protected request; TTL indexes are cleanup only.
- Separate marketing/vault/admin origins and cookies; protected branches, mandatory phishing-resistant privileged MFA, independent release approvals, pinned dependencies, SBOM and scanning. Private DB network, KMS for server secrets, least privilege, encrypted backups.
- Audit server-observed auth, recovery, key-envelope, membership and administrative events using IDs only; append-only application permissions and restricted external retention. Do not represent browser-only reveal/copy events as independently verified.

### Incident handling

Detect → contain → preserve redacted evidence → assess scope → revoke sessions/rotate infrastructure keys → repair and independently review → notify affected users and regulators where required → monitor recovery.

For malicious frontend delivery, assume unlocked vaults may have been exposed; advise external credential rotation. Preserve evidence without collecting plaintext. Publish clear security contact and disclosure process. Test recovery from clean builds and backups; never use real secrets in staging.

### Privacy and retention

Proposed retention: short-lived challenges, expired sessions removed promptly, security events 90 days and encrypted backups 30 days, subject to business/legal review. Define deletion and incident notification requirements for launch jurisdictions; no compliance certification is claimed.

---

## 07 Verification and release decisions

| Gate | Required evidence |
| --- | --- |
| Protocol approval | Independent review of key hierarchy, KDF/nonce limits, deterministic encoding, recovery, sharing and rollback assumptions; approved library versions. |
| Crypto correctness | Standard test vectors, property/fuzz tests, wrong-key/tag/context rejection, malformed envelopes, rotation and lock-race tests across supported browsers. |
| Security integration | Authorization matrix, enumeration, CSRF/XSS, rate limits, replay, session revocation, recovery abuse, stale revision and multi-tab tests. |
| Leakage checks | Synthetic secrets absent from API payloads in plaintext, logs, crash reports, persistence, telemetry and build artifacts. |
| Operations | Restore drill, protected deployment and rollback, incident tabletop, external penetration test; all critical/high findings resolved. |
| Release control | Only synthetic data before sign-off; R1 personal beta after acceptance; separate review before R2 sharing or payments. |

### Open decisions — block production as applicable

Approve the independent account secret policy, authentication recovery procedure, deterministic wire format, KDF benchmarks, AEAD usage limits, library selection, malicious-server rollback treatment, verified public-key distribution (R2), retention and hosting region. Owner: engineering lead with independent security reviewer; product owner accepts residual risk. No claim of completed audit or implemented control.

---

## Standards and implementation references

1. RFC 9106 — Argon2: <https://www.rfc-editor.org/rfc/rfc9106>
2. OWASP Cryptographic Storage: <https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html>
3. MDN Web Crypto API: <https://developer.mozilla.org/en-US/docs/Web/API/Web_Crypto_API>
4. RFC 5869 (HKDF), RFC 8949 (CBOR): <https://www.rfc-editor.org/>
5. NIST SP 800-63B-4: <https://pages.nist.gov/800-63-4/sp800-63b.html>
6. OWASP Session Management: <https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html>
7. RFC 9180 — HPKE: <https://www.rfc-editor.org/rfc/rfc9180>
