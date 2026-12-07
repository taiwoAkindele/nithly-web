import { z } from 'zod';

/**
 * PROVISIONAL: the exact wire format (SEC §03, candidate deterministic CBOR),
 * allowlisted suites, length limits and AAD layout are open R0 decisions.
 * Do not treat this schema as the approved protocol.
 */
export const PROTOCOL_VERSION = 1 as const;

/** Allowlisted AEAD suites. Anything else is rejected; there is no fallback. */
export const SUPPORTED_SUITES = ['aes-256-gcm'] as const;

/** Upper bound for a single encrypted record, pending the approved limit. */
export const MAX_CIPHERTEXT_BYTES = 64 * 1024;

const base64url = z.string().regex(/^[A-Za-z0-9_-]*$/, 'must be base64url without padding');

export const encryptedEnvelope = z
  .object({
    protocolVersion: z.literal(PROTOCOL_VERSION),
    suiteId: z.enum(SUPPORTED_SUITES),
    keyVersion: z.int().min(1),
    /** 96-bit nonce, base64url (16 chars). */
    nonce: base64url.length(16),
    /** Ciphertext including the 128-bit tag, base64url. */
    ciphertext: base64url.min(1).max(Math.ceil((MAX_CIPHERTEXT_BYTES * 4) / 3)),
  })
  .strict();

export type EncryptedEnvelope = z.infer<typeof encryptedEnvelope>;
