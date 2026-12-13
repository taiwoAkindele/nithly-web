/**
 * PLACEHOLDER account directory: the synthetic stand-in for the server's accounts.
 *
 * Every customer, including a person who joined through an invitation, has an
 * independent account here (PRD, decision of 2026-12-13). An account is
 * identified by an opaque, stable ID, never by its email, which can change.
 *
 * This holds what the server would hold about an account: profile, sign-in
 * methods, sessions, preferences and security activity. Private vault data
 * lives in that account's own workspace (src/accounts/workspaces.ts), never here.
 *
 * Credentials are deterministic SYNTHETIC fixtures that demonstrate account
 * boundaries, not security strength. Demo master passwords must start with
 * "sample", so a real password is never typed into the demo. Nothing is hashed,
 * encrypted, sent or written to browser storage; a reload resets everything.
 */
import type { Profile } from '@/auth/session';

export type AccountId = string;
export type AccountStatus = 'active' | 'closed';

export type Passkey = {
  id: string;
  name: string;
  added: string;
  lastUsed: string;
  /** A passkey on this demo device can be chosen in the simulated passkey prompt. */
  onThisDevice: boolean;
};

export type DeviceSession = {
  id: string;
  device: string;
  signedIn: string;
  lastActive: string;
};

export type SecurityEvent = { id: string; label: string; when: string };

export type ReminderChannel = 'off' | 'email';

export type AccountSettings = {
  autoLockMinutes: number;
  reminderChannel: ReminderChannel;
  /** The optional welcome and the Home "Get started" card. */
  gettingStarted: 'offered' | 'dismissed';
};

type RecoveryCode = { code: string; used: boolean };

type Credentials = {
  /** SYNTHETIC. Always starts with "sample". */
  masterPassword: string;
  masterPasswordChanged: string;
  /** The recovery key that works now. */
  recoveryKey: string;
  /** When the working kit was confirmed, if it was. */
  kitConfirmed?: string;
  /** A new key after vault recovery or replacement, waiting for the customer to confirm it. */
  unconfirmedKey?: string;
  recoveryCodes: RecoveryCode[];
};

type AccountRecord = {
  id: AccountId;
  profile: Profile;
  status: AccountStatus;
  credentials: Credentials;
  passkeys: Passkey[];
  sessions: DeviceSession[];
  events: SecurityEvent[];
  settings: AccountSettings;
};

/** Opaque IDs for the two sample accounts. */
export const ALEX_ACCOUNT_ID = 'acct-3f9c2a71';
export const CASEY_ACCOUNT_ID = 'acct-8b14d6e0';

export const THIS_DEVICE = 'This browser';

/** Synthetic sample credentials, documented on the demo screens. Never real secrets. */
export const sampleCredentials = {
  [ALEX_ACCOUNT_ID]: {
    masterPassword: 'sample correct horse battery',
    recoveryKey: 'SMPL-4K7Q-R2VD-9XTN-B6MH-3JWC-Z8PF-Q5LE',
    recoveryCodes: [
      'SMPL-7Q2K-9XWD',
      'SMPL-4HTN-6BRC',
      'SMPL-M3VJ-8PLA',
      'SMPL-2ZEY-5GKQ',
      'SMPL-W9FD-3NRT',
      'SMPL-6CXB-7JHM',
      'SMPL-K5PS-2VQE',
      'SMPL-8RLW-4DZY',
    ],
  },
  [CASEY_ACCOUNT_ID]: {
    masterPassword: 'sample casey river lantern',
    recoveryKey: 'SMPL-C8MW-2TQF-7HKD-L4XN-9BVR-P3JS-6YGE',
    recoveryCodes: [
      'SMPL-C2RT-8KWQ',
      'SMPL-C5NM-3HXD',
      'SMPL-C9LV-6BPA',
      'SMPL-C4GZ-7EJS',
      'SMPL-C7YF-2QRN',
      'SMPL-C3WK-5TMC',
      'SMPL-C6PD-9VLH',
      'SMPL-C8XB-4ZJR',
    ],
  },
} as const;

/** Demo master passwords start with this word, so nobody types a real one. */
export const SAMPLE_PASSWORD_PREFIX = 'sample';

export const normaliseEmail = (email: string) => email.trim().toLowerCase();

/** Groups of letters and digits, compared without spaces, dashes or case. */
export const normaliseKey = (value: string): string =>
  value.replace(/[^a-z0-9]/gi, '').toUpperCase();

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Synthetic key-shaped text, from the browser's CSPRNG. Labelled SMPL: it protects nothing. */
export const syntheticKey = (groups: number) => {
  const bytes = crypto.getRandomValues(new Uint8Array(groups * 4));
  const characters = [...bytes].map((byte) => ALPHABET[byte % ALPHABET.length] ?? 'A');
  const chunks = Array.from({ length: groups }, (_, index) =>
    characters.slice(index * 4, index * 4 + 4).join(''),
  );
  return ['SMPL', ...chunks].join('-');
};

const defaultSettings = (): AccountSettings => ({
  autoLockMinutes: 5,
  reminderChannel: 'off',
  gettingStarted: 'dismissed',
});

const event = (label: string, when: string): SecurityEvent => ({
  id: crypto.randomUUID(),
  label,
  when,
});

const sampleAccounts = (): AccountRecord[] => {
  const alex = sampleCredentials[ALEX_ACCOUNT_ID];
  const casey = sampleCredentials[CASEY_ACCOUNT_ID];
  return [
    {
      id: ALEX_ACCOUNT_ID,
      profile: { name: 'Alex Morgan', email: 'alex@example.com' },
      status: 'active',
      credentials: {
        masterPassword: alex.masterPassword,
        masterPasswordChanged: 'last month',
        recoveryKey: alex.recoveryKey,
        kitConfirmed: '12 October',
        // One code was used two weeks ago.
        recoveryCodes: alex.recoveryCodes.map((code, index) => ({ code, used: index === 0 })),
      },
      passkeys: [
        {
          id: 'pk-alex-1',
          name: 'This laptop',
          added: '3 days ago',
          lastUsed: 'Today',
          onThisDevice: true,
        },
        {
          id: 'pk-alex-2',
          name: 'Phone',
          added: '2 months ago',
          lastUsed: 'Last week',
          onThisDevice: false,
        },
      ],
      sessions: [
        {
          id: 's-alex-2',
          device: 'Safari on iPhone',
          signedIn: '5 days ago',
          lastActive: '2 hours ago',
        },
        {
          id: 's-alex-3',
          device: 'Chrome on macOS',
          signedIn: '2 weeks ago',
          lastActive: 'Yesterday',
        },
      ],
      events: [
        event('Signed in on a new browser', 'Today'),
        event('Passkey added', '3 days ago'),
        event('Recovery code used', '2 weeks ago'),
        event('Master password changed', 'Last month'),
        event('Account created', '3 months ago'),
      ],
      settings: defaultSettings(),
    },
    {
      id: CASEY_ACCOUNT_ID,
      profile: { name: 'Casey Rivera', email: 'casey@example.com' },
      status: 'active',
      credentials: {
        masterPassword: casey.masterPassword,
        masterPasswordChanged: '6 months ago',
        recoveryKey: casey.recoveryKey,
        kitConfirmed: '2 March',
        recoveryCodes: casey.recoveryCodes.map((code) => ({ code, used: false })),
      },
      passkeys: [
        {
          id: 'pk-casey-1',
          name: 'Work laptop',
          added: '6 months ago',
          lastUsed: 'Yesterday',
          onThisDevice: true,
        },
      ],
      sessions: [
        {
          id: 's-casey-2',
          device: 'Firefox on Android',
          signedIn: '1 week ago',
          lastActive: '3 days ago',
        },
      ],
      events: [event('Invitation accepted', 'Last week'), event('Account created', '6 months ago')],
      settings: defaultSettings(),
    },
  ];
};

const createDirectory = () => {
  let accounts = new Map<AccountId, AccountRecord>();
  const listeners = new Set<() => void>();
  let revision = 0;

  const load = () => {
    accounts = new Map(sampleAccounts().map((account) => [account.id, account]));
  };
  load();

  const publish = () => {
    revision++;
    for (const listener of listeners) listener();
  };

  const active = (id: AccountId | undefined) => {
    const account = id ? accounts.get(id) : undefined;
    return account?.status === 'active' ? account : undefined;
  };

  const update = (id: AccountId, change: (account: AccountRecord) => AccountRecord) => {
    const account = active(id);
    if (!account) return false;
    accounts.set(id, change(account));
    publish();
    return true;
  };

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    snapshot: () => revision,

    /** For tests only: the two sample accounts, as they started. */
    reset: () => {
      load();
      publish();
    },

    isActive: (id: AccountId | undefined) => Boolean(active(id)),
    profile: (id: AccountId | undefined): Profile | undefined => {
      const account = active(id);
      return account ? { ...account.profile } : undefined;
    },
    /** Server-side lookup by verified email. Never shown to another account. */
    accountForEmail: (email: string) =>
      [...accounts.values()].find(
        (account) =>
          account.status === 'active' &&
          normaliseEmail(account.profile.email) === normaliseEmail(email),
      )?.id,

    /** The passkeys the simulated passkey prompt can offer on this demo device. */
    passkeyChoices: () =>
      [...accounts.values()]
        .filter((account) => account.status === 'active')
        .flatMap((account) =>
          account.passkeys
            .filter((passkey) => passkey.onThisDevice)
            .map((passkey) => ({
              passkeyId: passkey.id,
              accountId: account.id,
              passkeyName: passkey.name,
              name: account.profile.name,
              email: account.profile.email,
            })),
        ),
    accountForPasskey: (passkeyId: string) =>
      [...accounts.values()].find(
        (account) =>
          account.status === 'active' &&
          account.passkeys.some((passkey) => passkey.id === passkeyId),
      )?.id,

    credentials: (id: AccountId) => active(id)?.credentials,
    passkeys: (id: AccountId) => active(id)?.passkeys ?? [],
    sessions: (id: AccountId) => active(id)?.sessions ?? [],
    events: (id: AccountId) => active(id)?.events ?? [],
    settings: (id: AccountId | undefined) => active(id)?.settings,

    update,
    record: (id: AccountId, label: string) =>
      update(id, (account) => ({
        ...account,
        events: [event(label, 'Just now'), ...account.events].slice(0, 50),
      })),

    /** A sign-in starts a session for this browser. */
    startSession: (id: AccountId) => {
      const session: DeviceSession = {
        id: crypto.randomUUID(),
        device: THIS_DEVICE,
        signedIn: 'Just now',
        lastActive: 'Now',
      };
      return update(id, (account) => ({ ...account, sessions: [session, ...account.sessions] }))
        ? session.id
        : undefined;
    },
    sessionActive: (id: AccountId | undefined, sessionId: string | undefined) =>
      Boolean(sessionId && active(id)?.sessions.some((session) => session.id === sessionId)),
    endSession: (id: AccountId, sessionId: string) =>
      update(id, (account) => ({
        ...account,
        sessions: account.sessions.filter((session) => session.id !== sessionId),
      })),

    register: (input: {
      profile: Profile;
      masterPassword: string;
      recoveryKey: string;
      passkeyName: string;
    }): AccountId => {
      const id = `acct-${crypto.randomUUID()}`;
      accounts.set(id, {
        id,
        profile: { ...input.profile, email: normaliseEmail(input.profile.email) },
        status: 'active',
        credentials: {
          masterPassword: input.masterPassword,
          masterPasswordChanged: 'just now',
          recoveryKey: input.recoveryKey,
          kitConfirmed: 'today',
          recoveryCodes: Array.from({ length: 8 }, () => ({ code: syntheticKey(2), used: false })),
        },
        passkeys: [
          {
            id: crypto.randomUUID(),
            name: input.passkeyName,
            added: 'Just now',
            lastUsed: 'Just now',
            onThisDevice: true,
          },
        ],
        sessions: [],
        events: [event('Account created', 'Just now')],
        settings: { ...defaultSettings(), gettingStarted: 'offered' },
      });
      publish();
      return id;
    },

    /** Closes one account. Every other account is untouched. */
    close: (id: AccountId) => {
      const account = active(id);
      if (!account) return false;
      accounts.set(id, {
        ...account,
        status: 'closed',
        passkeys: [],
        sessions: [],
        credentials: { ...account.credentials, recoveryCodes: [], recoveryKey: '' },
      });
      publish();
      return true;
    },
  };
};

export const directory = createDirectory();
export type Directory = typeof directory;
