import * as React from 'react';

/**
 * Who is signed in, and whether the vault is unlocked.
 *
 * Signing in (passkey or recovery code) and unlocking (master password) are
 * separate steps (SEC §03). This state lives in memory only: it is never
 * written to browser storage, so a refresh signs out and locks (PRD P-02).
 * Once the backend exists, sign-in will come from its session cookie instead.
 */
export type Session =
  | { status: 'signed-out' }
  | {
      status: 'locked';
      email: string;
      /** Set after signing in with a recovery code, until a new passkey is added or skipped. */
      recoveryCodesLeft?: number;
    }
  | { status: 'unlocked'; email: string };

type SessionContextValue = {
  session: Session;
  signIn: (email: string) => void;
  /** Signed in with a recovery code: the next screen offers to add a passkey. */
  signInWithRecoveryCode: (email: string, recoveryCodesLeft: number) => void;
  /** The new-passkey prompt after a recovery code is finished. */
  finishRecoverySignIn: () => void;
  unlock: () => void;
  lock: () => void;
  signOut: () => void;
};

const SessionContext = React.createContext<SessionContextValue | null>(null);

const signedOut: Session = { status: 'signed-out' };

export const SessionProvider = ({
  children,
  initialSession = signedOut,
}: {
  children: React.ReactNode;
  /** For tests only. */
  initialSession?: Session;
}) => {
  const [session, setSession] = React.useState<Session>(initialSession);

  const signIn = React.useCallback((email: string) => {
    setSession({ status: 'locked', email });
  }, []);

  const signInWithRecoveryCode = React.useCallback((email: string, recoveryCodesLeft: number) => {
    setSession({ status: 'locked', email, recoveryCodesLeft });
  }, []);

  const finishRecoverySignIn = React.useCallback(() => {
    setSession((current) =>
      current.status === 'locked' ? { status: 'locked', email: current.email } : current,
    );
  }, []);

  const unlock = React.useCallback(() => {
    setSession((current) =>
      current.status === 'signed-out' ? current : { status: 'unlocked', email: current.email },
    );
  }, []);

  const lock = React.useCallback(() => {
    setSession((current) =>
      current.status === 'unlocked' ? { status: 'locked', email: current.email } : current,
    );
  }, []);

  const signOut = React.useCallback(() => setSession(signedOut), []);

  const value = React.useMemo(
    () => ({
      session,
      signIn,
      signInWithRecoveryCode,
      finishRecoverySignIn,
      unlock,
      lock,
      signOut,
    }),
    [session, signIn, signInWithRecoveryCode, finishRecoverySignIn, unlock, lock, signOut],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
};

export const useSession = (): SessionContextValue => {
  const context = React.useContext(SessionContext);
  if (!context) throw new Error('useSession must be used inside SessionProvider');
  return context;
};
