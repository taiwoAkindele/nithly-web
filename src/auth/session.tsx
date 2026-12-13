import * as React from 'react';

/**
 * Who is signed in, and whether the vault is unlocked.
 *
 * Signing in (passkey or recovery code) and unlocking (master password) are
 * separate steps (SEC §03). This state lives in memory only: it is never
 * written to browser storage, so a refresh signs out and locks (PRD P-02).
 * Once the backend exists, sign-in will come from its session cookie instead.
 *
 * Lock and sign-out are broadcast to the app's other tabs, which do the same
 * (SEC §03). The message carries only the action, never account data.
 */
export type Profile = { name: string; email: string };

export type Session =
  | { status: 'signed-out' }
  | {
      status: 'locked';
      profile: Profile;
      recipientId?: string;
      /** Set after signing in with a recovery code, until a new passkey is added or skipped. */
      recoveryCodesLeft?: number;
    }
  | { status: 'unlocked'; profile: Profile; recipientId?: string };

type SessionContextValue = {
  session: Session;
  getUnlockedSignal: () => AbortSignal | undefined;
  signIn: (profile: Profile) => void;
  signInDemoRecipient: (id: string, profile: Profile) => void;
  /** Signed in with a recovery code: the next screen offers to add a passkey. */
  signInWithRecoveryCode: (profile: Profile, recoveryCodesLeft: number) => void;
  /** The new-passkey prompt after a recovery code is finished. */
  finishRecoverySignIn: () => void;
  /** After the name or email is changed in Account. */
  updateProfile: (changes: Partial<Profile>) => void;
  unlock: () => void;
  lock: () => void;
  signOut: () => void;
};

const SessionContext = React.createContext<SessionContextValue | null>(null);

const signedOut: Session = { status: 'signed-out' };

const CHANNEL_NAME = 'nithly-session';
type SessionBroadcast = 'lock' | 'sign-out';

const isSessionBroadcast = (value: unknown): value is SessionBroadcast =>
  value === 'lock' || value === 'sign-out';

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
  const [initialWork] = React.useState(() =>
    initialSession.status === 'unlocked' ? new AbortController() : undefined,
  );
  const unlockedWork = React.useRef(initialWork);
  const canUnlock = React.useRef(initialSession.status !== 'signed-out');
  const channelRef = React.useRef<BroadcastChannel | null>(null);
  const getUnlockedSignal = React.useCallback(() => unlockedWork.current?.signal, []);
  const endUnlockedWork = React.useCallback(() => {
    const current = unlockedWork.current;
    unlockedWork.current = undefined;
    current?.abort();
  }, []);

  React.useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;

    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (event: MessageEvent<unknown>) => {
      if (!isSessionBroadcast(event.data)) return;
      const message = event.data;
      if (message === 'sign-out') canUnlock.current = false;
      endUnlockedWork();
      setSession((current) => (message === 'lock' ? locked(current) : signedOut));
    };
    channelRef.current = channel;

    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, [endUnlockedWork]);

  const broadcast = React.useCallback((message: SessionBroadcast) => {
    channelRef.current?.postMessage(message);
  }, []);

  const signIn = React.useCallback(
    (profile: Profile) => {
      endUnlockedWork();
      canUnlock.current = true;
      setSession({ status: 'locked', profile });
    },
    [endUnlockedWork],
  );

  const signInDemoRecipient = React.useCallback(
    (recipientId: string, profile: Profile) => {
      endUnlockedWork();
      canUnlock.current = true;
      unlockedWork.current = new AbortController();
      setSession({ status: 'unlocked', recipientId, profile });
    },
    [endUnlockedWork],
  );

  const signInWithRecoveryCode = React.useCallback(
    (profile: Profile, recoveryCodesLeft: number) => {
      endUnlockedWork();
      canUnlock.current = true;
      setSession({ status: 'locked', profile, recoveryCodesLeft });
    },
    [endUnlockedWork],
  );

  const finishRecoverySignIn = React.useCallback(() => {
    setSession((current) =>
      current.status === 'locked' ? { status: 'locked', profile: current.profile } : current,
    );
  }, []);

  const updateProfile = React.useCallback((changes: Partial<Profile>) => {
    setSession((current) =>
      current.status === 'signed-out'
        ? current
        : { ...current, profile: { ...current.profile, ...changes } },
    );
  }, []);

  const unlock = React.useCallback(() => {
    if (!canUnlock.current) return;
    unlockedWork.current ??= new AbortController();
    setSession((current) =>
      current.status === 'signed-out'
        ? current
        : {
            status: 'unlocked',
            profile: current.profile,
            ...(current.recipientId ? { recipientId: current.recipientId } : {}),
          },
    );
  }, []);

  const lock = React.useCallback(() => {
    endUnlockedWork();
    setSession(locked);
    broadcast('lock');
  }, [broadcast, endUnlockedWork]);

  const signOut = React.useCallback(() => {
    canUnlock.current = false;
    endUnlockedWork();
    setSession(signedOut);
    broadcast('sign-out');
  }, [broadcast, endUnlockedWork]);

  const value = React.useMemo(
    () => ({
      session,
      getUnlockedSignal,
      signIn,
      signInDemoRecipient,
      signInWithRecoveryCode,
      finishRecoverySignIn,
      updateProfile,
      unlock,
      lock,
      signOut,
    }),
    [
      session,
      getUnlockedSignal,
      signIn,
      signInDemoRecipient,
      signInWithRecoveryCode,
      finishRecoverySignIn,
      updateProfile,
      unlock,
      lock,
      signOut,
    ],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
};

export const useSession = (): SessionContextValue => {
  const context = React.useContext(SessionContext);
  if (!context) throw new Error('useSession must be used inside SessionProvider');
  return context;
};

/** The signed-in profile. Only for screens behind a signed-in route guard. */
export const useProfile = (): Profile => {
  const { session } = useSession();
  if (session.status === 'signed-out') throw new Error('useProfile needs a signed-in session');
  return session.profile;
};
