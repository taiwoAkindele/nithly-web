import * as React from 'react';
import { directory } from '@/accounts/directory';

/**
 * Who is signed in, and whether their vault is unlocked.
 *
 * Every account is independent (decision of 2026-12-13): the session names the
 * account by its opaque ID and the sign-in by its session ID. Signing in
 * (passkey or recovery code) and unlocking (master password) are separate
 * steps (SEC §03). This state lives in memory only: it is never written to
 * browser storage, so a refresh signs out and locks (PRD P-02).
 *
 * Lock and sign-out are broadcast to the app's other tabs. A message carries
 * only the action and the opaque account ID, never account data, so a tab
 * signed in to a different account ignores it.
 *
 * The session also follows the account directory (the server stand-in): when
 * this sign-in is ended elsewhere, or the account is closed, the tab signs out
 * at once and says why.
 *
 * Two small things are remembered for the current sign-in only, in memory: the
 * page the person was opening when the vault locked, and an invitation they
 * are responding to. Both are dropped on sign-out and on account change.
 */
export type Profile = { name: string; email: string };

/** Why the last session ended, when it wasn't the person's choice. */
export type SessionNotice = 'session-ended' | 'account-closed';

export type Session =
  | {
      status: 'signed-out';
      notice?: SessionNotice;
    }
  | {
      status: 'locked';
      accountId: string;
      sessionId: string;
      profile: Profile;
      /** Set after signing in with a recovery code, until a new passkey is added or skipped. */
      recoveryCodesLeft?: number;
    }
  | { status: 'unlocked'; accountId: string; sessionId: string; profile: Profile };

export type SignedInSession = Exclude<Session, { status: 'signed-out' }>;

type SessionContextValue = {
  session: Session;
  getUnlockedSignal: () => AbortSignal | undefined;
  signIn: (
    account: { accountId: string; sessionId: string; profile: Profile },
    recoveryCodesLeft?: number,
  ) => void;
  /** The new-passkey prompt after a recovery code is finished. */
  finishRecoverySignIn: () => void;
  /** After the name or email is changed in Account. The account ID never changes. */
  updateProfile: (changes: Partial<Profile>) => void;
  unlock: () => void;
  lock: () => void;
  signOut: (notice?: SessionNotice) => void;
  /** An invitation being answered, kept through sign-in, registration and unlock. */
  invitationId: string | undefined;
  setInvitationId: (id: string | undefined) => void;
  /** The page to open after unlocking. */
  returnTo: string | undefined;
  setReturnTo: (path: string | undefined) => void;
};

const SessionContext = React.createContext<SessionContextValue | null>(null);

const signedOut: Session = { status: 'signed-out' };

const CHANNEL_NAME = 'nithly-session';
type SessionBroadcast = { type: 'lock' | 'sign-out'; account: string };

const isSessionBroadcast = (value: unknown): value is SessionBroadcast => {
  if (typeof value !== 'object' || value === null) return false;
  const { type, account } = value as Record<string, unknown>;
  return (type === 'lock' || type === 'sign-out') && typeof account === 'string';
};

const locked = (current: Session): Session =>
  current.status === 'unlocked' ? { ...current, status: 'locked' } : current;

export const SessionProvider = ({
  children,
  initialSession = signedOut,
}: {
  children: React.ReactNode;
  /** For tests only. */
  initialSession?: Session;
}) => {
  const [session, setSession] = React.useState<Session>(initialSession);
  const [invitationId, setInvitationId] = React.useState<string>();
  const [initialWork] = React.useState(() =>
    initialSession.status === 'unlocked' ? new AbortController() : undefined,
  );
  const unlockedWork = React.useRef(initialWork);
  const sessionRef = React.useRef(session);
  React.useLayoutEffect(() => {
    sessionRef.current = session;
  }, [session]);
  // Bound to the account that was locked: another account never receives it.
  const [remembered, setRemembered] = React.useState<{ accountId: string; path: string }>();
  const setReturnTo = React.useCallback((path: string | undefined) => {
    const current = sessionRef.current;
    setRemembered(
      path === undefined || current.status === 'signed-out'
        ? undefined
        : { accountId: current.accountId, path },
    );
  }, []);
  const returnTo =
    remembered && session.status !== 'signed-out' && remembered.accountId === session.accountId
      ? remembered.path
      : undefined;
  const channelRef = React.useRef<BroadcastChannel | null>(null);
  const getUnlockedSignal = React.useCallback(() => unlockedWork.current?.signal, []);
  const endUnlockedWork = React.useCallback(() => {
    const current = unlockedWork.current;
    unlockedWork.current = undefined;
    current?.abort();
  }, []);

  const forgetAccountContext = React.useCallback(() => {
    setInvitationId(undefined);
    setRemembered(undefined);
  }, []);

  React.useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;

    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (event: MessageEvent<unknown>) => {
      if (!isSessionBroadcast(event.data)) return;
      const { type, account } = event.data;
      const current = sessionRef.current;
      // Another account's lock or sign-out is not this tab's business.
      if (current.status === 'signed-out' || current.accountId !== account) return;
      endUnlockedWork();
      if (type === 'sign-out') {
        forgetAccountContext();
        sessionRef.current = signedOut;
      }
      setSession((latest) => (type === 'lock' ? locked(latest) : signedOut));
    };
    channelRef.current = channel;

    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, [endUnlockedWork, forgetAccountContext]);

  const broadcast = React.useCallback((type: SessionBroadcast['type']) => {
    const current = sessionRef.current;
    if (current.status === 'signed-out') return;
    channelRef.current?.postMessage({
      type,
      account: current.accountId,
    } satisfies SessionBroadcast);
  }, []);

  const signIn = React.useCallback<SessionContextValue['signIn']>(
    ({ accountId, sessionId, profile }, recoveryCodesLeft) => {
      endUnlockedWork();
      const previous = sessionRef.current;
      if (previous.status !== 'signed-out' && previous.accountId !== accountId) {
        forgetAccountContext();
      }
      setRemembered(undefined);
      const next: Session = {
        status: 'locked',
        accountId,
        sessionId,
        profile,
        ...(recoveryCodesLeft === undefined ? {} : { recoveryCodesLeft }),
      };
      // Updated now, so an unlock in the same step finds this account.
      sessionRef.current = next;
      setSession(next);
    },
    [endUnlockedWork, forgetAccountContext],
  );

  const finishRecoverySignIn = React.useCallback(() => {
    setSession((current) => {
      if (current.status !== 'locked') return current;
      const { status, accountId, sessionId, profile } = current;
      return { status, accountId, sessionId, profile };
    });
  }, []);

  const updateProfile = React.useCallback((changes: Partial<Profile>) => {
    setSession((current) =>
      current.status === 'signed-out'
        ? current
        : { ...current, profile: { ...current.profile, ...changes } },
    );
  }, []);

  const unlock = React.useCallback(() => {
    if (sessionRef.current.status === 'signed-out') return;
    unlockedWork.current ??= new AbortController();
    setSession((current) =>
      current.status === 'signed-out'
        ? current
        : {
            status: 'unlocked',
            accountId: current.accountId,
            sessionId: current.sessionId,
            profile: current.profile,
          },
    );
  }, []);

  const lock = React.useCallback(() => {
    endUnlockedWork();
    broadcast('lock');
    setSession(locked);
  }, [broadcast, endUnlockedWork]);

  const signOut = React.useCallback(
    (notice?: SessionNotice) => {
      endUnlockedWork();
      broadcast('sign-out');
      forgetAccountContext();
      const next: Session = notice ? { status: 'signed-out', notice } : signedOut;
      // Updated now, so an unlock racing this sign-out finds no session to open.
      sessionRef.current = next;
      setSession(next);
    },
    [broadcast, endUnlockedWork, forgetAccountContext],
  );

  // The server ended this sign-in (signed out elsewhere, password changed, account closed).
  React.useEffect(() => {
    const check = () => {
      const current = sessionRef.current;
      if (current.status === 'signed-out') return;
      if (directory.sessionActive(current.accountId, current.sessionId)) return;
      signOut(directory.isActive(current.accountId) ? 'session-ended' : 'account-closed');
    };
    check();
    return directory.subscribe(check);
  }, [session, signOut]);

  const value = React.useMemo(
    () => ({
      session,
      getUnlockedSignal,
      signIn,
      finishRecoverySignIn,
      updateProfile,
      unlock,
      lock,
      signOut,
      invitationId,
      setInvitationId,
      returnTo,
      setReturnTo,
    }),
    [
      session,
      getUnlockedSignal,
      signIn,
      finishRecoverySignIn,
      updateProfile,
      unlock,
      lock,
      signOut,
      invitationId,
      returnTo,
      setReturnTo,
    ],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
};

export const useSession = (): SessionContextValue => {
  const context = React.useContext(SessionContext);
  if (!context) throw new Error('useSession must be used inside SessionProvider');
  return context;
};

/** The signed-in account. Only for screens behind a signed-in route guard. */
export const useSignedIn = (): SignedInSession => {
  const { session } = useSession();
  if (session.status === 'signed-out') throw new Error('useSignedIn needs a signed-in session');
  return session;
};

/** The signed-in profile. Only for screens behind a signed-in route guard. */
export const useProfile = (): Profile => useSignedIn().profile;
