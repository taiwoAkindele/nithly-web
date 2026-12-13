import * as React from 'react';
import { useSession } from '@/auth/session';
import type { Actor } from './model';
import { sharingService } from './sharing-service';

/** The signed-in, unlocked account as the sharing service's actor. */
export const useSharingActor = (): Actor | undefined => {
  const { session, getUnlockedSignal } = useSession();
  const signal = getUnlockedSignal();
  return React.useMemo(() => {
    if (session.status !== 'unlocked' || !signal || signal.aborted) return;
    return {
      id: session.accountId,
      sessionId: session.sessionId,
      profile: session.profile,
      signal,
    };
  }, [session, signal]);
};

export const useSharingChanges = () => {
  const value = React.useSyncExternalStore(sharingService.subscribe, sharingService.snapshot);
  React.useEffect(() => {
    const refresh = () => sharingService.refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return value;
};
