/**
 * PLACEHOLDER authentication and vault-access service.
 *
 * There is no backend yet, and SEC §07 blocks all cryptography until the R0
 * protocol review. This module stands in for the server over the synthetic
 * account directory, so every check is account-specific: one account's
 * passkey, master password, recovery key or recovery code never opens
 * another account. Nothing is sent or stored in the browser; a refresh resets it.
 *
 * Synthetic only: master passwords must start with "sample", recovery keys and
 * codes start with "SMPL", and verification codes appear in a demo inbox.
 * Passing these checks proves nothing about production security.
 *
 * Rules for the real implementation:
 * - Account authentication is passkeys (WebAuthn) and single-use recovery codes
 *   only. No account password and no email-only way in (SEC §04).
 * - The master password and recovery key never leave the browser; only
 *   ciphertext and wrapped keys are sent (SEC §02).
 * - Errors never echo the values that were typed, and never reveal whether an
 *   email address has an account.
 */
import {
  directory,
  normaliseEmail,
  normaliseKey,
  SAMPLE_PASSWORD_PREFIX,
  syntheticKey,
  type AccountId,
} from '@/accounts/directory';
import type { Profile } from './session';

export { normaliseKey };

export type AuthError =
  | 'invalid_email_code'
  | 'expired_email_code'
  | 'resend_too_soon'
  | 'passkey_cancelled'
  | 'passkey_unsupported'
  | 'unknown_passkey'
  | 'invalid_recovery_code'
  | 'invalid_recovery_key'
  | 'wrong_master_password'
  | 'sample_password_required'
  | 'registration_expired'
  | 'recovery_expired'
  | 'session_ended'
  | 'unavailable';

export type AuthResult<T = undefined> = { ok: true; value: T } | { ok: false; error: AuthError };

/** A signed-in account and the sign-in that opened it. */
export type SignedInAccount = { accountId: AccountId; sessionId: string; profile: Profile };
export type AuthScope = { accountId: AccountId; sessionId: string };

const succeed = <T>(value: T): AuthResult<T> => ({ ok: true, value });
const done: AuthResult = { ok: true, value: undefined };
const fail = (error: AuthError): AuthResult<never> => ({ ok: false, error });

/** Verification codes expire after ten minutes; a new one can be sent after thirty seconds. */
export const EMAIL_CODE_LIFETIME_MS = 10 * 60_000;
export const RESEND_COOLDOWN_MS = 30_000;
/** A registration or recovery in progress expires after thirty minutes. */
const FLOW_LIFETIME_MS = 30 * 60_000;

/* ---------------------------------------------------------------- */
/* Test hooks                                                        */
/* ---------------------------------------------------------------- */

let clock = () => Date.now();
let injectedFailure: AuthError | undefined;

/** For tests only: moves the service's clock, to reach expiry. */
export const setAuthClock = (now: (() => number) | undefined) => {
  clock = now ?? (() => Date.now());
};

/** For tests and the demo: the next call fails with this error, e.g. 'unavailable'. */
export const failNextAuthCall = (error: AuthError | undefined) => {
  injectedFailure = error;
};

/* ---------------------------------------------------------------- */
/* Server-side state                                                 */
/* ---------------------------------------------------------------- */

type EmailCode = { code: string; issuedAt: number };
/** The demo inbox: what a real email would have said. Only the latest message per address. */
export type InboxMessage = { kind: 'code'; code: string } | { kind: 'existing-account' };

type Registration = {
  email: string;
  name: string;
  verifiedAt: number;
  passkeyName?: string;
  masterPassword?: string;
  recoveryKey?: string;
};

type Recovery = AuthScope & { startedAt: number; masterPassword?: string; recoveryKey?: string };

const emailCodes = new Map<string, EmailCode>();
const inbox = new Map<string, InboxMessage>();
const lastSent = new Map<string, number>();
const registrations = new Map<string, Registration>();
const recoveries = new Map<string, Recovery>();

const sixDigits = () =>
  String(crypto.getRandomValues(new Uint32Array(1))[0] ?? 0)
    .padStart(6, '0')
    .slice(-6);

const isSamplePassword = (value: string) =>
  value.trim().toLowerCase().startsWith(SAMPLE_PASSWORD_PREFIX);

/** For tests only: forgets codes, inbox, registrations and recoveries in progress. */
export const resetAuthPlaceholder = () => {
  emailCodes.clear();
  inbox.clear();
  lastSent.clear();
  registrations.clear();
  recoveries.clear();
  injectedFailure = undefined;
  clock = () => Date.now();
};

/** The demo inbox's latest message for an address. Shown only on the screen that sent it. */
export const demoInbox = (email: string): InboxMessage | undefined =>
  inbox.get(normaliseEmail(email));

/** Runs a call, unless a failure was injected. Every call resolves asynchronously, like a request. */
const call = async <T>(run: () => AuthResult<T>): Promise<AuthResult<T>> => {
  await Promise.resolve();
  if (injectedFailure) {
    const error = injectedFailure;
    injectedFailure = undefined;
    return fail(error);
  }
  return run();
};

const inScope = ({ accountId, sessionId }: AuthScope) =>
  directory.sessionActive(accountId, sessionId);

const signedIn = (accountId: AccountId): AuthResult<SignedInAccount> => {
  const profile = directory.profile(accountId);
  const sessionId = profile ? directory.startSession(accountId) : undefined;
  if (!profile || !sessionId) return fail('unavailable');
  return succeed({ accountId, sessionId, profile });
};

const fresh = (since: number, lifetime: number) => clock() - since < lifetime;

/* ---------------------------------------------------------------- */
/* Service                                                           */
/* ---------------------------------------------------------------- */

export const authService = {
  /**
   * Sends a code to prove the address belongs to the person registering. The
   * answer is the same whether or not the address has an account: an existing
   * account's owner gets a "you already have an account" email instead.
   * A new code replaces the previous one.
   */
  requestEmailCode: (email: string) =>
    call(() => {
      const address = normaliseEmail(email);
      const previous = lastSent.get(address);
      if (previous !== undefined && fresh(previous, RESEND_COOLDOWN_MS)) {
        return fail('resend_too_soon');
      }
      lastSent.set(address, clock());

      if (directory.accountForEmail(address)) {
        emailCodes.delete(address);
        inbox.set(address, { kind: 'existing-account' });
        return done;
      }
      const code = sixDigits();
      emailCodes.set(address, { code, issuedAt: clock() });
      inbox.set(address, { kind: 'code', code });
      return done;
    }),

  /** Checks the latest code before creating or resuming a pending registration. */
  verifyEmailCode: (email: string, name: string, code: string) =>
    call(() => {
      const address = normaliseEmail(email);
      const pending = emailCodes.get(address);
      if (!pending || pending.code !== code.trim()) return fail('invalid_email_code');
      if (!fresh(pending.issuedAt, EMAIL_CODE_LIFETIME_MS)) return fail('expired_email_code');
      emailCodes.delete(address);

      const previous = [...registrations].find(
        ([, registration]) => registration.email === address,
      );
      if (previous) registrations.delete(previous[0]);
      const saved = previous?.[1];
      const resumable = saved && fresh(saved.verifiedAt, FLOW_LIFETIME_MS) ? saved : undefined;
      const registrationId = crypto.randomUUID();
      const registration = { ...resumable, email: address, name, verifiedAt: clock() };
      registrations.set(registrationId, registration);
      return succeed({
        registrationId,
        passkeyCreated: Boolean(registration.passkeyName),
        recoveryKey: registration.recoveryKey,
      });
    }),

  /** Registers a (simulated) passkey for the account being created. */
  createPasskey: (registrationId: string, passkeyName = 'This device') =>
    call(() => {
      const registration = registrations.get(registrationId);
      if (!registration || !fresh(registration.verifiedAt, FLOW_LIFETIME_MS)) {
        return fail('registration_expired');
      }
      registration.passkeyName = passkeyName;
      return done;
    }),

  /**
   * Stands in for generating keys and wrapping them under the master password and
   * a new recovery secret. Nothing is created yet: the account is created only
   * once the recovery kit is confirmed.
   */
  setUpVault: (registrationId: string, masterPassword: string) =>
    call(() => {
      const registration = registrations.get(registrationId);
      if (!registration?.passkeyName || !fresh(registration.verifiedAt, FLOW_LIFETIME_MS)) {
        return fail('registration_expired');
      }
      if (!isSamplePassword(masterPassword)) return fail('sample_password_required');
      const recoveryKey = syntheticKey(7);
      registration.masterPassword = masterPassword;
      registration.recoveryKey = recoveryKey;
      return succeed({ recoveryKey });
    }),

  /** The commit point: the kit is confirmed, so the account is created and signed in. */
  completeRegistration: (registrationId: string) =>
    call(() => {
      const registration = registrations.get(registrationId);
      const { masterPassword, recoveryKey, passkeyName } = registration ?? {};
      if (
        !registration ||
        !masterPassword ||
        !recoveryKey ||
        !passkeyName ||
        !fresh(registration.verifiedAt, FLOW_LIFETIME_MS)
      ) {
        return fail('registration_expired');
      }
      // The address may have been taken while this registration was in progress.
      if (directory.accountForEmail(registration.email)) return fail('registration_expired');
      registrations.delete(registrationId);
      const accountId = directory.register({
        profile: { name: registration.name, email: registration.email },
        masterPassword,
        recoveryKey,
        passkeyName,
      });
      return signedIn(accountId);
    }),

  /** Signs in the account the chosen passkey belongs to. */
  signInWithPasskey: (passkeyId: string) =>
    call(() => {
      const accountId = directory.accountForPasskey(passkeyId);
      if (!accountId) return fail('unknown_passkey');
      directory.record(accountId, 'Signed in with a passkey');
      return signedIn(accountId);
    }),

  /**
   * Signs in with one of the account's own single-use codes. The same answer for
   * an unknown address, a wrong code and a used code.
   */
  signInWithRecoveryCode: (email: string, code: string) =>
    call(() => {
      const accountId = directory.accountForEmail(email);
      const credentials = accountId ? directory.credentials(accountId) : undefined;
      const typed = normaliseKey(code);
      const match = credentials?.recoveryCodes.find(
        (candidate) => !candidate.used && normaliseKey(candidate.code) === typed,
      );
      if (!accountId || !match) {
        // The owner sees the attempt; the person typing gets the same answer either way.
        if (accountId) directory.record(accountId, 'Recovery code not accepted');
        return fail('invalid_recovery_code');
      }

      directory.update(accountId, (account) => ({
        ...account,
        credentials: {
          ...account.credentials,
          recoveryCodes: account.credentials.recoveryCodes.map((candidate) =>
            candidate === match ? { ...candidate, used: true } : candidate,
          ),
        },
      }));
      directory.record(accountId, 'Recovery code used');
      const result = signedIn(accountId);
      if (!result.ok) return result;
      const codesLeft =
        directory.credentials(accountId)?.recoveryCodes.filter(({ used }) => !used).length ?? 0;
      return succeed({ ...result.value, codesLeft });
    }),

  /** Adds a passkey on this device to the signed-in account. */
  addPasskey: (scope: AuthScope, name = 'This device') =>
    call(() => {
      if (!inScope(scope)) return fail('session_ended');
      directory.update(scope.accountId, (account) => ({
        ...account,
        passkeys: [
          ...account.passkeys,
          {
            id: crypto.randomUUID(),
            name,
            added: 'Just now',
            lastUsed: 'Just now',
            onThisDevice: true,
          },
        ],
      }));
      directory.record(scope.accountId, 'Passkey added');
      return done;
    }),

  /** Checks this account's master password. Never another account's. */
  unlockVault: (scope: AuthScope, masterPassword: string) =>
    call(() => {
      if (!inScope(scope)) return fail('session_ended');
      const credentials = directory.credentials(scope.accountId);
      if (!credentials || credentials.masterPassword !== masterPassword) {
        directory.record(scope.accountId, 'Unlock failed');
        return fail('wrong_master_password');
      }
      return done;
    }),

  /**
   * Checks the recovery key against this account's kit. Starts a recovery, but
   * changes nothing yet. Restores the vault, not sign-in.
   */
  verifyRecoveryKey: (scope: AuthScope, recoveryKey: string) =>
    call(() => {
      if (!inScope(scope)) return fail('session_ended');
      const credentials = directory.credentials(scope.accountId);
      const typed = normaliseKey(recoveryKey);
      if (!credentials?.recoveryKey || normaliseKey(credentials.recoveryKey) !== typed) {
        directory.record(scope.accountId, 'Recovery key not accepted');
        return fail('invalid_recovery_key');
      }
      const recoveryId = crypto.randomUUID();
      recoveries.set(recoveryId, { ...scope, startedAt: clock() });
      return succeed({ recoveryId });
    }),

  /**
   * Prepares the new master password and a new recovery kit. Still nothing is
   * changed: the old master password and kit keep working until the new kit is
   * confirmed, so an interruption never leaves the account without one.
   */
  prepareNewMasterPassword: (scope: AuthScope, recoveryId: string, masterPassword: string) =>
    call(() => {
      const recovery = recoveries.get(recoveryId);
      if (!inScope(scope)) return fail('session_ended');
      if (
        !recovery ||
        recovery.accountId !== scope.accountId ||
        recovery.sessionId !== scope.sessionId ||
        !fresh(recovery.startedAt, FLOW_LIFETIME_MS)
      ) {
        return fail('recovery_expired');
      }
      if (!isSamplePassword(masterPassword)) return fail('sample_password_required');
      recovery.masterPassword = masterPassword;
      recovery.recoveryKey = syntheticKey(7);
      return succeed({ recoveryKey: recovery.recoveryKey });
    }),

  /**
   * The commit point: the new kit is confirmed. The new master password and kit
   * replace the old ones together, and the account's other devices are signed out.
   */
  completeRecovery: (scope: AuthScope, recoveryId: string) =>
    call(() => {
      const recovery = recoveries.get(recoveryId);
      if (!inScope(scope)) return fail('session_ended');
      const { masterPassword, recoveryKey } = recovery ?? {};
      if (
        !recovery ||
        recovery.accountId !== scope.accountId ||
        recovery.sessionId !== scope.sessionId ||
        !masterPassword ||
        !recoveryKey ||
        !fresh(recovery.startedAt, FLOW_LIFETIME_MS)
      ) {
        return fail('recovery_expired');
      }
      recoveries.delete(recoveryId);
      directory.update(scope.accountId, (account) => {
        const credentials = { ...account.credentials };
        // A kit replacement started from Account is superseded by this one.
        delete credentials.unconfirmedKey;
        return {
          ...account,
          credentials: {
            ...credentials,
            masterPassword,
            masterPasswordChanged: 'just now',
            recoveryKey,
            kitConfirmed: 'today',
          },
          sessions: account.sessions.filter((session) => session.id === scope.sessionId),
        };
      });
      directory.record(scope.accountId, 'Master password reset with the recovery kit');
      return done;
    }),

  /** Ends this sign-in on the server. */
  signOut: (scope: AuthScope) =>
    call(() => {
      directory.endSession(scope.accountId, scope.sessionId);
      return done;
    }),
};

export type AuthService = typeof authService;
