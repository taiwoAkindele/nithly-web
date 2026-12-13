import * as React from 'react';
import { SessionProvider, useSession, type Session } from '@/auth/session';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';

const SessionToasts = ({ children }: { children: React.ReactNode }) => {
  const { session, getUnlockedSignal } = useSession();
  const recipient = session.status === 'signed-out' ? undefined : session.recipientId;
  const signal = getUnlockedSignal();
  const scope = React.useMemo(
    () => ({ recipient, signal, status: session.status }),
    [recipient, signal, session.status],
  );
  return <ToastProvider scope={scope}>{children}</ToastProvider>;
};

/** Everything the screens expect around them. Tests render routes inside this too. */
export const AppProviders = ({
  children,
  initialSession,
}: {
  children: React.ReactNode;
  /** For tests only. */
  initialSession?: Session;
}) => {
  return (
    <TooltipProvider delayDuration={300}>
      <SessionProvider {...(initialSession ? { initialSession } : {})}>
        <SessionToasts>{children}</SessionToasts>
      </SessionProvider>
    </TooltipProvider>
  );
};
