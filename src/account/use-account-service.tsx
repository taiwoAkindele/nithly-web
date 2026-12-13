import * as React from 'react';
import { useSignedIn } from '@/auth/session';
import { accountServiceFor, type AccountService } from './account-service';

/** The ID of a fresh passkey check, for the high-risk changes inside a check. */
const ProofContext = React.createContext<string | undefined>(undefined);

/** Supplies a passkey check's ID to the account actions it confirmed. */
export const PasskeyProofProvider = ProofContext.Provider;

/**
 * The account service for the signed-in account and this sign-in. The service
 * itself checks both on every call; this hook only binds them.
 */
export const useAccountService = (): AccountService => {
  const { accountId, sessionId } = useSignedIn();
  const proof = React.useContext(ProofContext);
  return React.useMemo(
    () => accountServiceFor({ accountId, sessionId }, proof),
    [accountId, sessionId, proof],
  );
};
