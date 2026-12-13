import * as React from 'react';
import { Outlet } from 'react-router';
import type { SignedInAccount } from '@/auth/auth-service';

/**
 * What sign-up has collected so far. Memory only: the name, email and recovery key
 * never go in the URL or browser storage, so a refresh starts sign-up again.
 * The account is created only when the recovery kit is confirmed; until then
 * there is nothing to sign in to. Re-verifying the email lets an unfinished setup
 * resume during this demo runtime. Resuming after a refresh needs the backend.
 */
type SignUpDraft = {
  name?: string;
  email?: string;
  /** The server's ID for this sign-up, once the email is verified. */
  registrationId?: string | undefined;
  emailVerified: boolean;
  passkeyCreated: boolean;
  recoveryKey?: string;
  kitConfirmed: boolean;
  /** The account, once created. */
  account?: SignedInAccount;
};

type SignUpFlowValue = {
  draft: SignUpDraft;
  start: (details: { name: string; email: string }) => void;
  update: (changes: Partial<SignUpDraft>) => void;
};

const emptyDraft: SignUpDraft = {
  emailVerified: false,
  passkeyCreated: false,
  kitConfirmed: false,
};

const SignUpFlowContext = React.createContext<SignUpFlowValue | null>(null);

/** Layout route for /signup: holds the draft for every step under it. */
export const SignUpFlow = () => {
  const [draft, setDraft] = React.useState<SignUpDraft>(emptyDraft);

  const start = React.useCallback((details: { name: string; email: string }) => {
    setDraft({ ...emptyDraft, ...details });
  }, []);

  const update = React.useCallback((changes: Partial<SignUpDraft>) => {
    setDraft((current) => ({ ...current, ...changes }));
  }, []);

  const value = React.useMemo(() => ({ draft, start, update }), [draft, start, update]);

  return (
    <SignUpFlowContext.Provider value={value}>
      <Outlet />
    </SignUpFlowContext.Provider>
  );
};

export const useSignUpFlow = (): SignUpFlowValue => {
  const context = React.useContext(SignUpFlowContext);
  if (!context) throw new Error('useSignUpFlow must be used inside SignUpFlow');
  return context;
};
