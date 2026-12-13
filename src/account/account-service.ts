/**
 * PLACEHOLDER account service: profile, preferences and security settings.
 *
 * There is no backend yet. This module stands in for it, over the synthetic
 * account directory, so the Account screens behave as they will. Nothing is
 * sent or stored in the browser; a refresh resets it.
 *
 * Every call names the account and the sign-in it comes from (`AccountScope`),
 * and fails closed when that session is no longer active. One account's
 * changes never touch another account.
 *
 * Rules for the real implementation:
 * - High-risk changes (email, master password, passkeys, recovery kit and codes,
 *   signing out other devices, closing the account) need a fresh passkey check
 *   first (SEC §04). The check is bound to this account and this session.
 * - The master password and recovery secrets never leave the browser; only
 *   rewrapped keys are sent (SEC §02-§03). Until R0 they are not handled at all:
 *   the demo compares SYNTHETIC sample values only.
 * - The auto-lock time is an account preference stored on the server, not in
 *   browser storage (SEC §06).
 * - Closing the account is not reported as done until the API confirms it (PRD §03).
 */
import {
  directory,
  normaliseEmail,
  SAMPLE_PASSWORD_PREFIX,
  syntheticKey,
  THIS_DEVICE,
  type AccountSettings,
  type ReminderChannel,
} from '@/accounts/directory';
import { workspaces } from '@/accounts/workspaces';
import { commercialStore } from '@/billing/commercial-store';
import { closeAccountSharing } from '@/sharing/impact';

export const AUTO_LOCK_CHOICES = [1, 5, 15, 30] as const;
export type AutoLockMinutes = (typeof AUTO_LOCK_CHOICES)[number];
/** SEC §03 proposes 5 minutes. */
export const DEFAULT_AUTO_LOCK_MINUTES: AutoLockMinutes = 5;

export const isAutoLockMinutes = (value: unknown): value is AutoLockMinutes =>
  AUTO_LOCK_CHOICES.some((choice) => choice === value);

/** The account and the sign-in a request comes from. */
export type AccountScope = { accountId: string; sessionId: string };

export type Passkey = {
  id: string;
  name: string;
  added: string;
  lastUsed: string;
  thisDevice: boolean;
};

export type DeviceSession = {
  id: string;
  device: string;
  signedIn: string;
  lastActive: string;
  current: boolean;
};

export type SecurityEvent = { id: string; label: string; when: string };

export type SecuritySummary = {
  masterPasswordChanged: string;
  passkeys: readonly Passkey[];
  sessions: readonly DeviceSession[];
  recoveryKitConfirmed: string | undefined;
  recoveryKitPending: boolean;
  recoveryCodesLeft: number;
  events: readonly SecurityEvent[];
};

export type AccountError =
  | 'passkey_cancelled'
  | 'passkey_unsupported'
  | 'wrong_account_passkey'
  | 'reauthentication_required'
  | 'invalid_email_code'
  | 'email_taken'
  | 'wrong_master_password'
  | 'sample_password_required'
  | 'last_passkey'
  | 'unavailable';

export type AccountResult<T = undefined> =
  { ok: true; value: T } | { ok: false; error: AccountError };

const done: AccountResult = { ok: true, value: undefined };
const succeed = <T>(value: T): AccountResult<T> => ({ ok: true, value });
const fail = (error: AccountError): AccountResult<never> => ({ ok: false, error });

/** A passkey check stays fresh for five minutes, for one account and one sign-in. */
const PROOF_LIFETIME_MS = 5 * 60_000;
const proofs = new Map<string, AccountScope & { at: number }>();
/** Synthetic email-change codes, one per account. A new request replaces the old code. */
const emailCodes = new Map<string, { email: string; code: string }>();

const sixDigits = () =>
  String(crypto.getRandomValues(new Uint32Array(1))[0] ?? 0)
    .padStart(6, '0')
    .slice(-6);

/** For tests only: forgets passkey checks and pending email codes. */
export const resetAccountPlaceholder = () => {
  proofs.clear();
  emailCodes.clear();
};

/** The synthetic code the demo "inbox" shows for a pending email change. */
export const demoEmailCode = (accountId: string) => emailCodes.get(accountId)?.code;

const summaryFor = ({ accountId, sessionId }: AccountScope): SecuritySummary | undefined => {
  const credentials = directory.credentials(accountId);
  if (!credentials) return;
  return {
    masterPasswordChanged: credentials.masterPasswordChanged,
    passkeys: directory.passkeys(accountId).map(({ onThisDevice, ...passkey }) => ({
      ...passkey,
      thisDevice: onThisDevice,
    })),
    sessions: directory
      .sessions(accountId)
      .map((session) => ({ ...session, current: session.id === sessionId }))
      .sort((a, b) => Number(b.current) - Number(a.current)),
    recoveryKitConfirmed: credentials.kitConfirmed,
    recoveryKitPending: Boolean(credentials.unconfirmedKey),
    recoveryCodesLeft: credentials.recoveryCodes.filter(({ used }) => !used).length,
    events: directory.events(accountId),
  };
};

const changeSettings = (accountId: string, changes: Partial<AccountSettings>) =>
  directory.update(accountId, (account) => ({
    ...account,
    settings: { ...account.settings, ...changes },
  }));

/**
 * The account service for one signed-in session. `proof` is the ID of a fresh
 * passkey check, required by the high-risk operations.
 */
export const accountServiceFor = (scope: AccountScope, proof?: string) => {
  const { accountId } = scope;
  const active = () => directory.sessionActive(accountId, scope.sessionId);
  const freshProof = () => {
    const found = proof ? proofs.get(proof) : undefined;
    return Boolean(
      found &&
      found.accountId === accountId &&
      found.sessionId === scope.sessionId &&
      Date.now() - found.at < PROOF_LIFETIME_MS,
    );
  };
  /** Runs a change only for an active session, and for high-risk changes only after a passkey check. */
  const guarded = async <T>(
    run: () => AccountResult<T>,
    highRisk = false,
  ): Promise<AccountResult<T>> => {
    if (!active()) return fail('unavailable');
    if (highRisk && !freshProof()) return fail('reauthentication_required');
    return run();
  };

  return {
    /**
     * A fresh passkey check before a high-risk change (SEC §04). The passkey
     * must belong to this account. Returns the check's ID.
     */
    confirmWithPasskey: (passkeyId: string) =>
      guarded(() => {
        if (directory.accountForPasskey(passkeyId) !== accountId) {
          return fail('wrong_account_passkey');
        }
        const id = crypto.randomUUID();
        proofs.set(id, { ...scope, at: Date.now() });
        return succeed(id);
      }),

    updateName: (name: string) =>
      guarded(() => {
        directory.update(accountId, (account) => ({
          ...account,
          profile: { ...account.profile, name },
        }));
        return done;
      }),

    /** Sends a code to the new address. The change applies once the code is confirmed. */
    requestEmailChange: (newEmail: string) =>
      guarded(() => {
        const owner = directory.accountForEmail(newEmail);
        // The same answer whether or not the address is taken; the check happens on confirm.
        if (!owner || owner === accountId) {
          emailCodes.set(accountId, { email: normaliseEmail(newEmail), code: sixDigits() });
        } else {
          emailCodes.delete(accountId);
        }
        return done;
      }, true),

    confirmEmailChange: (newEmail: string, code: string) =>
      guarded(() => {
        const pending = emailCodes.get(accountId);
        if (
          !pending ||
          pending.email !== normaliseEmail(newEmail) ||
          pending.code !== code.trim()
        ) {
          return fail('invalid_email_code');
        }
        emailCodes.delete(accountId);
        directory.update(accountId, (account) => ({
          ...account,
          profile: { ...account.profile, email: pending.email },
        }));
        directory.record(accountId, 'Email changed');
        return done;
      }, true),

    getAutoLockMinutes: () =>
      guarded(() => {
        const minutes = directory.settings(accountId)?.autoLockMinutes;
        return succeed(isAutoLockMinutes(minutes) ? minutes : DEFAULT_AUTO_LOCK_MINUTES);
      }),

    setAutoLockMinutes: (minutes: AutoLockMinutes) =>
      guarded(() => {
        changeSettings(accountId, { autoLockMinutes: minutes });
        directory.record(accountId, 'Lock after inactivity changed');
        return done;
      }),

    setReminderChannel: (channel: ReminderChannel) =>
      guarded(() => {
        changeSettings(accountId, { reminderChannel: channel });
        directory.record(accountId, 'Reminder notifications changed');
        return done;
      }),

    /** Notes that a (synthetic) export was prepared. The event names no vaults or records. */
    noteExportPrepared: () =>
      guarded(() => {
        directory.record(accountId, 'Export prepared');
        return done;
      }),

    /**
     * DEMO CONTROL: ends this sign-in as if it expired or was revoked
     * elsewhere. The session watcher then signs this tab out. Other sign-ins
     * and other accounts are untouched.
     */
    simulateSessionEnding: () =>
      guarded(() => {
        directory.endSession(accountId, scope.sessionId);
        return done;
      }),

    dismissGettingStarted: () =>
      guarded(() => {
        changeSettings(accountId, { gettingStarted: 'dismissed' });
        return done;
      }),

    getSecuritySummary: () =>
      guarded(() => {
        const summary = summaryFor(scope);
        return summary ? succeed(summary) : fail('unavailable');
      }),

    /**
     * Checks the current password, "rewraps" under the new one and signs out
     * this account's other sessions (SEC §03). Other accounts are untouched.
     */
    changeMasterPassword: (current: string, next: string) =>
      guarded(() => {
        const credentials = directory.credentials(accountId);
        if (!credentials || current !== credentials.masterPassword) {
          return fail('wrong_master_password');
        }
        if (!next.trim().toLowerCase().startsWith(SAMPLE_PASSWORD_PREFIX)) {
          return fail('sample_password_required');
        }
        directory.update(accountId, (account) => ({
          ...account,
          credentials: {
            ...account.credentials,
            masterPassword: next,
            masterPasswordChanged: 'just now',
          },
          sessions: account.sessions.filter((session) => session.id === scope.sessionId),
        }));
        directory.record(accountId, 'Master password changed');
        return done;
      }, true),

    addPasskey: (name: string) =>
      guarded(() => {
        const passkey: Passkey = {
          id: crypto.randomUUID(),
          name,
          added: 'Just now',
          lastUsed: 'Not yet',
          thisDevice: false,
        };
        directory.update(accountId, (account) => ({
          ...account,
          passkeys: [...account.passkeys, { ...passkey, onThisDevice: false }],
        }));
        directory.record(accountId, 'Passkey added');
        return succeed(passkey);
      }, true),

    renamePasskey: (id: string, name: string) =>
      guarded(() => {
        if (!directory.passkeys(accountId).some((passkey) => passkey.id === id)) {
          return fail('unavailable');
        }
        directory.update(accountId, (account) => ({
          ...account,
          passkeys: account.passkeys.map((passkey) =>
            passkey.id === id ? { ...passkey, name } : passkey,
          ),
        }));
        directory.record(accountId, 'Passkey renamed');
        return done;
      }, true),

    removePasskey: (id: string) =>
      guarded(() => {
        const passkeys = directory.passkeys(accountId);
        if (!passkeys.some((passkey) => passkey.id === id)) return fail('unavailable');
        if (passkeys.length <= 1) return fail('last_passkey');
        directory.update(accountId, (account) => ({
          ...account,
          passkeys: account.passkeys.filter((passkey) => passkey.id !== id),
        }));
        directory.record(accountId, 'Passkey removed');
        return done;
      }, true),

    /** Signs out one other device of this account. Never this one, never another account's. */
    signOutSession: (id: string) =>
      guarded(() => {
        if (id === scope.sessionId) return fail('unavailable');
        if (!directory.sessions(accountId).some((session) => session.id === id)) {
          return fail('unavailable');
        }
        directory.endSession(accountId, id);
        directory.record(accountId, 'Signed out a device');
        return done;
      }),

    signOutOtherSessions: () =>
      guarded(() => {
        directory.update(accountId, (account) => ({
          ...account,
          sessions: account.sessions.filter((session) => session.id === scope.sessionId),
        }));
        directory.record(accountId, 'Signed out all other devices');
        return done;
      }, true),

    /**
     * Issues a new synthetic recovery key. The working kit keeps working until the
     * new one is confirmed, so the customer is never left without one.
     */
    replaceRecoveryKit: () =>
      guarded(() => {
        const recoveryKey = syntheticKey(7);
        directory.update(accountId, (account) => ({
          ...account,
          credentials: { ...account.credentials, unconfirmedKey: recoveryKey },
        }));
        return succeed({ recoveryKey });
      }, true),

    /** The new kit is confirmed: it becomes the only one that works. */
    confirmRecoveryKit: (recoveryKey: string) =>
      guarded(() => {
        const credentials = directory.credentials(accountId);
        if (!credentials?.unconfirmedKey || credentials.unconfirmedKey !== recoveryKey) {
          return fail('unavailable');
        }
        directory.update(accountId, (account) => {
          const credentials = { ...account.credentials, recoveryKey, kitConfirmed: 'today' };
          delete credentials.unconfirmedKey;
          return {
            ...account,
            credentials,
          };
        });
        directory.record(accountId, 'Recovery kit replaced');
        return done;
      }, true),

    /** New single-use sign-in codes; the old ones stop working. */
    replaceRecoveryCodes: () =>
      guarded(() => {
        const codes = Array.from({ length: 8 }, () => syntheticKey(2));
        directory.update(accountId, (account) => ({
          ...account,
          credentials: {
            ...account.credentials,
            recoveryCodes: codes.map((code) => ({ code, used: false })),
          },
        }));
        directory.record(accountId, 'New recovery codes made');
        return succeed({ codes });
      }),

    /**
     * Closes this account only: its workspace, contacts, invitations and shares,
     * sessions and recovery materials. Other accounts keep everything they own.
     */
    closeAccount: () =>
      guarded(() => {
        closeAccountSharing(accountId);
        workspaces.remove(accountId);
        directory.close(accountId);
        commercialStore.remove(accountId);
        return done;
      }, true),
  };
};

export type AccountService = ReturnType<typeof accountServiceFor>;

/** The device name the demo gives this browser's sessions. */
export const THIS_DEVICE_NAME = THIS_DEVICE;
