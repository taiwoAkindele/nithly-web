import * as React from 'react';
import { Outlet } from 'react-router';

/**
 * What sign-up has collected so far. Memory only: the name, email and recovery key
 * never go in the URL or browser storage, so a refresh starts sign-up again.
 * Resuming an interrupted sign-up (PRD P-01) needs the backend.
 */
type SignUpDraft = {
  name?: string;
  email?: string;
  emailVerified: boolean;
  passkeyCreated: boolean;
  recoveryKey?: string;
  kitConfirmed: boolean;
};

type SignUpFlowValue = {
  draft: SignUpDraft;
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

  const update = React.useCallback((changes: Partial<SignUpDraft>) => {
    setDraft((current) => ({ ...current, ...changes }));
  }, []);

  const value = React.useMemo(() => ({ draft, update }), [draft, update]);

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
