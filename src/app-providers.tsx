import type * as React from 'react';
import { SessionProvider, type Session } from '@/auth/session';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';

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
      <ToastProvider>
        <SessionProvider {...(initialSession ? { initialSession } : {})}>
          {children}
        </SessionProvider>
      </ToastProvider>
    </TooltipProvider>
  );
};
