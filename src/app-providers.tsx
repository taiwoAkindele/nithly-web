import * as React from 'react';
import { PasskeyPromptProvider } from '@/auth/passkey-prompt';
import { SessionProvider, useSession, type Session } from '@/auth/session';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';

const SessionToasts = ({ children }: { children: React.ReactNode }) => {
  const { session, getUnlockedSignal } = useSession();
  const account = session.status === 'signed-out' ? undefined : session.accountId;
  const signal = getUnlockedSignal();
  const scope = React.useMemo(
    () => ({ account, signal, status: session.status }),
    [account, signal, session.status],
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
        <SessionToasts>
          <PasskeyPromptProvider>{children}</PasskeyPromptProvider>
        </SessionToasts>
      </SessionProvider>
    </TooltipProvider>
  );
};
