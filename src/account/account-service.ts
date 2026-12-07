/**
 * PLACEHOLDER account service: profile, preferences and security settings.
 *
 * There is no backend yet. This module stands in for it by keeping synthetic
 * account data in memory, so the Account screens behave as they will. Nothing
 * is sent or stored in the browser; a refresh resets it. The signatures
 * describe what the real implementation will take.
 *
 * Rules for the real implementation:
 * - High-risk changes (email, master password, passkeys, recovery kit and codes,
 *   closing the account) need a fresh passkey check first (SEC §04).
 * - The master password and recovery secrets never leave the browser; only
 *   rewrapped keys are sent (SEC §02-§03). Until R0 they are not handled at all.
 * - The auto-lock time is an account preference stored on the server, not in
 *   browser storage (SEC §06).
 * - Closing the account is not reported as done until the API confirms it (PRD §03).
 */
import type { AuthResult } from '@/auth/auth-service';

export const AUTO_LOCK_CHOICES = [1, 5, 15, 30] as const;
export type AutoLockMinutes = (typeof AUTO_LOCK_CHOICES)[number];
/** SEC §03 proposes 5 minutes. */
export const DEFAULT_AUTO_LOCK_MINUTES: AutoLockMinutes = 5;

export const isAutoLockMinutes = (value: unknown): value is AutoLockMinutes =>
  AUTO_LOCK_CHOICES.some((choice) => choice === value);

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
  lastActive: string;
  current: boolean;
};

export type SecurityEvent = { id: string; label: string; when: string };

export type SecuritySummary = {
  masterPasswordChanged: string;
  passkeys: readonly Passkey[];
  sessions: readonly DeviceSession[];
  recoveryKitConfirmed: string;
  recoveryCodesLeft: number;
  events: readonly SecurityEvent[];
};

export type AccountError =
  | 'passkey_cancelled'
  | 'invalid_email_code'
  | 'wrong_master_password'
  | 'last_passkey'
  | 'unavailable';

export type AccountResult<T = undefined> =
  { ok: true; value: T } | { ok: false; error: AccountError };

export type AccountService = {
  /** A fresh passkey check before a high-risk change (SEC §04). */
  confirmWithPasskey: () => Promise<AuthResult>;
  updateName: (name: string) => Promise<AccountResult>;
  /** Sends a code to the new address. The change applies once the code is confirmed. */
  requestEmailChange: (newEmail: string) => Promise<AccountResult>;
  confirmEmailChange: (newEmail: string, code: string) => Promise<AccountResult>;
  getAutoLockMinutes: () => Promise<AccountResult<AutoLockMinutes>>;
  setAutoLockMinutes: (minutes: AutoLockMinutes) => Promise<AccountResult>;
  getSecuritySummary: () => Promise<AccountResult<SecuritySummary>>;
  /** Checks the current password, rewraps under the new one, signs out other sessions. */
  changeMasterPassword: (current: string, next: string) => Promise<AccountResult>;
  addPasskey: (name: string) => Promise<AccountResult<Passkey>>;
  renamePasskey: (id: string, name: string) => Promise<AccountResult>;
  removePasskey: (id: string) => Promise<AccountResult>;
  signOutSession: (id: string) => Promise<AccountResult>;
  signOutOtherSessions: () => Promise<AccountResult>;
  /** Generates a new recovery secret locally and replaces the old envelope. */
  replaceRecoveryKit: () => Promise<AccountResult<{ recoveryKey: string }>>;
  /** New single-use sign-in codes; the old ones stop working. */
  replaceRecoveryCodes: () => Promise<AccountResult<{ codes: readonly string[] }>>;
  closeAccount: () => Promise<AccountResult>;
};

/** Synthetic values, never real secrets. */
export const SAMPLE_CURRENT_MASTER_PASSWORD = 'sample correct horse battery';
const SAMPLE_NEW_RECOVERY_KEY = 'SMPL-6P3H-W8RT-2KZN-V5CJ-9QMD-B4XF-L7GA';
const SAMPLE_RECOVERY_CODES = [
  'SMPL-7Q2K-9XWD',
  'SMPL-4HTN-6BRC',
  'SMPL-M3VJ-8PLA',
  'SMPL-2ZEY-5GKQ',
  'SMPL-W9FD-3NRT',
  'SMPL-6CXB-7JHM',
  'SMPL-K5PS-2VQE',
  'SMPL-8RLW-4DZY',
] as const;

type PlaceholderState = {
  autoLockMinutes: AutoLockMinutes;
  summary: SecuritySummary;
};

const initialState = (): PlaceholderState => ({
  autoLockMinutes: DEFAULT_AUTO_LOCK_MINUTES,
  summary: {
    masterPasswordChanged: 'last month',
    passkeys: [
      { id: 'pk-1', name: 'This laptop', added: '3 days ago', lastUsed: 'Today', thisDevice: true },
      {
        id: 'pk-2',
        name: 'Phone',
        added: '2 months ago',
        lastUsed: 'Last week',
        thisDevice: false,
      },
    ],
    sessions: [
      { id: 's-1', device: 'Firefox on Windows', lastActive: 'Now', current: true },
      { id: 's-2', device: 'Safari on iPhone', lastActive: '2 hours ago', current: false },
      { id: 's-3', device: 'Chrome on macOS', lastActive: 'Yesterday', current: false },
    ],
    recoveryKitConfirmed: '12 October',
    recoveryCodesLeft: 7,
    events: [
      { id: 'e1', label: 'Signed in, new browser', when: 'Today' },
      { id: 'e2', label: 'Passkey added', when: '3 days ago' },
      { id: 'e3', label: 'Recovery code used', when: '2 weeks ago' },
      { id: 'e4', label: 'Master password changed', when: 'Last month' },
      { id: 'e5', label: 'Account created', when: '3 months ago' },
    ],
  },
});

let state = initialState();

/** For tests only: puts the sample account back as it started. */
export const resetAccountPlaceholder = () => {
  state = initialState();
};

const done: AccountResult = { ok: true, value: undefined };
const succeed = <T>(value: T): AccountResult<T> => ({ ok: true, value });
const fail = (error: AccountError): AccountResult<never> => ({ ok: false, error });

const record = (label: string) => {
  const event = { id: crypto.randomUUID(), label, when: 'Just now' };
  state.summary = { ...state.summary, events: [event, ...state.summary.events] };
};

export const accountService: AccountService = {
  confirmWithPasskey: async () => ({ ok: true, value: undefined }),

  updateName: async () => done,

  requestEmailChange: async () => done,

  confirmEmailChange: async (_newEmail, code) => {
    if (!/^\d{6}$/.test(code.trim())) return fail('invalid_email_code');
    record('Email changed');
    return done;
  },

  getAutoLockMinutes: async () => succeed(state.autoLockMinutes),

  setAutoLockMinutes: async (minutes) => {
    state.autoLockMinutes = minutes;
    return done;
  },

  getSecuritySummary: async () => succeed(state.summary),

  changeMasterPassword: async (current) => {
    if (current !== SAMPLE_CURRENT_MASTER_PASSWORD) return fail('wrong_master_password');
    state.summary = {
      ...state.summary,
      masterPasswordChanged: 'just now',
      sessions: state.summary.sessions.filter((session) => session.current),
    };
    record('Master password changed');
    return done;
  },

  addPasskey: async (name) => {
    const passkey: Passkey = {
      id: crypto.randomUUID(),
      name,
      added: 'Just now',
      lastUsed: 'Not yet',
      thisDevice: false,
    };
    state.summary = { ...state.summary, passkeys: [...state.summary.passkeys, passkey] };
    record('Passkey added');
    return succeed(passkey);
  },

  renamePasskey: async (id, name) => {
    state.summary = {
      ...state.summary,
      passkeys: state.summary.passkeys.map((passkey) =>
        passkey.id === id ? { ...passkey, name } : passkey,
      ),
    };
    return done;
  },

  removePasskey: async (id) => {
    if (state.summary.passkeys.length <= 1) return fail('last_passkey');
    state.summary = {
      ...state.summary,
      passkeys: state.summary.passkeys.filter((passkey) => passkey.id !== id),
    };
    record('Passkey removed');
    return done;
  },

  signOutSession: async (id) => {
    state.summary = {
      ...state.summary,
      sessions: state.summary.sessions.filter((session) => session.id !== id || session.current),
    };
    record('Signed out a device');
    return done;
  },

  signOutOtherSessions: async () => {
    state.summary = {
      ...state.summary,
      sessions: state.summary.sessions.filter((session) => session.current),
    };
    record('Signed out all other devices');
    return done;
  },

  replaceRecoveryKit: async () => {
    state.summary = { ...state.summary, recoveryKitConfirmed: 'today' };
    record('Recovery kit replaced');
    return succeed({ recoveryKey: SAMPLE_NEW_RECOVERY_KEY });
  },

  replaceRecoveryCodes: async () => {
    state.summary = { ...state.summary, recoveryCodesLeft: SAMPLE_RECOVERY_CODES.length };
    record('New recovery codes made');
    return succeed({ codes: SAMPLE_RECOVERY_CODES });
  },

  closeAccount: async () => done,
};
