import { describe, expect, it } from 'vitest';
import { encryptedEnvelope } from './envelope';

const valid = {
  protocolVersion: 1,
  suiteId: 'aes-256-gcm',
  keyVersion: 1,
  nonce: 'AAAAAAAAAAAAAAAA',
  ciphertext: 'c2VjcmV0',
};

describe('encryptedEnvelope', () => {
  it('accepts a well-formed envelope', () => {
    expect(encryptedEnvelope.safeParse(valid).success).toBe(true);
  });

  it('rejects an unknown suite', () => {
    expect(encryptedEnvelope.safeParse({ ...valid, suiteId: 'aes-128-cbc' }).success).toBe(false);
  });

  it('rejects an unsupported protocol version', () => {
    expect(encryptedEnvelope.safeParse({ ...valid, protocolVersion: 2 }).success).toBe(false);
  });

  it('rejects extra fields such as plaintext', () => {
    expect(encryptedEnvelope.safeParse({ ...valid, plaintext: 'oops' }).success).toBe(false);
  });

  it('rejects a nonce of the wrong length', () => {
    expect(encryptedEnvelope.safeParse({ ...valid, nonce: 'AAAA' }).success).toBe(false);
  });
});
