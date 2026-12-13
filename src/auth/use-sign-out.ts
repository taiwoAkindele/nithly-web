import * as React from 'react';
import { loadAuthService } from './load-auth-service';
import { useSession } from './session';

/**
 * Signs out on this device: the tab forgets the account first, then the
 * sign-in is ended on the server. A failure to reach the server never keeps
 * the tab signed in.
 */
export const useSignOut = () => {
  const { session, signOut } = useSession();
  const scope =
    session.status === 'signed-out'
      ? undefined
      : { accountId: session.accountId, sessionId: session.sessionId };
  const accountId = scope?.accountId;
  const sessionId = scope?.sessionId;

  return React.useCallback(async () => {
    signOut();
    if (!accountId || !sessionId) return;
    const authService = await loadAuthService();
    await authService.signOut({ accountId, sessionId });
  }, [accountId, sessionId, signOut]);
};
