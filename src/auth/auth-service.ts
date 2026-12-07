/**
 * PLACEHOLDER authentication and vault-access service.
 *
 * There is no backend yet, and SEC §07 blocks all cryptography until the R0
 * protocol review. Every function here is a stand-in that resolves locally:
 * nothing is checked, stored or sent. The signatures describe what the real
 * implementation will take, so the screens will not change when it lands.
 *
 * Rules for the real implementation:
 * - Account authentication is passkeys (WebAuthn) and single-use recovery codes
 *   only. No account password and no email-only way in (SEC §04).
 * - The master password and recovery key never leave the browser; only
 *   ciphertext and wrapped keys are sent (SEC §02).
 * - Errors never echo the values that were typed.
 */

export type AuthError =
  | 'invalid_email_code'
  | 'passkey_cancelled'
  | 'invalid_recovery_code'
  | 'invalid_recovery_key'
  | 'unavailable';

export type AuthResult<T = undefined> = { ok: true; value: T } | { ok: false; error: AuthError };

/** Synthetic sample values. Never real credentials. */
export const SAMPLE_ACCOUNT_EMAIL = 'alex@example.com';
export const SAMPLE_ACCOUNT_NAME = 'Alex Morgan';
export const SAMPLE_RECOVERY_KEY = 'SMPL-4K7Q-R2VD-9XTN-B6MH-3JWC-Z8PF-Q5LE';
export const SAMPLE_REPLACEMENT_RECOVERY_KEY = 'SMPL-8N2W-T6KA-H3YP-5DQX-M7RG-C4VB-J9FS';
const SAMPLE_RECOVERY_CODES_LEFT = 7;

/** Groups of letters and digits, compared without spaces, dashes or case. */
export const normaliseKey = (value: string): string =>
  value.replace(/[^a-z0-9]/gi, '').toUpperCase();

export type AuthService = {
  /** Sends a one-time code to the address to prove it belongs to the user. */
  requestEmailCode: (email: string) => Promise<AuthResult>;
  verifyEmailCode: (email: string, code: string) => Promise<AuthResult>;
  /** Registers a WebAuthn passkey for the account being created. */
  createPasskey: () => Promise<AuthResult>;
  /**
   * Generates keys locally, wraps them under the master password and a new
   * recovery secret, and saves the encrypted envelopes. Returns the recovery key
   * for the user to save.
   */
  setUpVault: (masterPassword: string) => Promise<AuthResult<{ recoveryKey: string }>>;
  signInWithPasskey: () => Promise<AuthResult<{ email: string; name: string }>>;
  signInWithRecoveryCode: (
    email: string,
    code: string,
  ) => Promise<AuthResult<{ email: string; name: string; codesLeft: number }>>;
  /** Adds a passkey on this device to an account that is already signed in. */
  addPasskey: () => Promise<AuthResult>;
  unlockVault: (masterPassword: string) => Promise<AuthResult>;
  /** Checks the recovery key can unwrap the account key. Restores the vault, not sign-in. */
  verifyRecoveryKey: (recoveryKey: string) => Promise<AuthResult>;
  /** Rewraps the account key under a new master password and replaces the used recovery kit. */
  replaceMasterPassword: (masterPassword: string) => Promise<AuthResult<{ recoveryKey: string }>>;
  signOut: () => Promise<AuthResult>;
};

const succeed = <T>(value: T): AuthResult<T> => ({ ok: true, value });
const done: AuthResult = { ok: true, value: undefined };
const fail = (error: AuthError): AuthResult<never> => ({ ok: false, error });

export const authService: AuthService = {
  requestEmailCode: async () => done,
  verifyEmailCode: async (_email, code) =>
    /^\d{6}$/.test(code.trim()) ? done : fail('invalid_email_code'),
  createPasskey: async () => done,
  setUpVault: async () => succeed({ recoveryKey: SAMPLE_RECOVERY_KEY }),
  signInWithPasskey: async () =>
    succeed({ email: SAMPLE_ACCOUNT_EMAIL, name: SAMPLE_ACCOUNT_NAME }),
  signInWithRecoveryCode: async (email, code) =>
    normaliseKey(code).length === 12
      ? succeed({ email, name: SAMPLE_ACCOUNT_NAME, codesLeft: SAMPLE_RECOVERY_CODES_LEFT })
      : fail('invalid_recovery_code'),
  addPasskey: async () => done,
  unlockVault: async () => done,
  verifyRecoveryKey: async (recoveryKey) =>
    normaliseKey(recoveryKey) === normaliseKey(SAMPLE_RECOVERY_KEY)
      ? done
      : fail('invalid_recovery_key'),
  replaceMasterPassword: async () => succeed({ recoveryKey: SAMPLE_REPLACEMENT_RECOVERY_KEY }),
  signOut: async () => done,
};
