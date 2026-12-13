import * as React from 'react';
import { useSession } from '@/auth/session';
import { useToast } from '@/components/ui/toast';
import { DEFAULT_AUTO_LOCK_MINUTES, type AutoLockMinutes } from './account-service';
import { useAccountService } from './use-account-service';

type AutoLockValue = {
  minutes: AutoLockMinutes;
  setMinutes: (minutes: AutoLockMinutes) => Promise<boolean>;
};

const AutoLockContext = React.createContext<AutoLockValue | null>(null);

const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;
const CHECK_EVERY_MS = 5_000;

/**
 * Locks the vault after a period without activity (SEC §03). The period is an
 * account preference kept on the server. Locking reaches the other tabs too,
 * through the session broadcast.
 */
export const AutoLockProvider = ({ children }: { children: React.ReactNode }) => {
  const { lock } = useSession();
  const accountService = useAccountService();
  const notify = useToast();
  const [minutes, setMinutesState] = React.useState<AutoLockMinutes>(DEFAULT_AUTO_LOCK_MINUTES);

  React.useEffect(() => {
    let cancelled = false;
    void accountService.getAutoLockMinutes().then((result) => {
      if (!cancelled && result.ok) setMinutesState(result.value);
    });
    return () => {
      cancelled = true;
    };
  }, [accountService]);

  React.useEffect(() => {
    let lastActivity = Date.now();
    const markActive = () => {
      lastActivity = Date.now();
    };

    for (const name of ACTIVITY_EVENTS) {
      window.addEventListener(name, markActive, { passive: true });
    }

    const timer = setInterval(() => {
      if (Date.now() - lastActivity < minutes * 60_000) return;
      lock();
      notify({
        title: 'Vault locked',
        description: `Locked after ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} without activity.`,
        variant: 'info',
        retainOn: 'locked',
      });
    }, CHECK_EVERY_MS);

    return () => {
      clearInterval(timer);
      for (const name of ACTIVITY_EVENTS) {
        window.removeEventListener(name, markActive);
      }
    };
  }, [minutes, lock, notify]);

  const setMinutes = React.useCallback(
    async (next: AutoLockMinutes) => {
      const result = await accountService.setAutoLockMinutes(next);
      if (result.ok) setMinutesState(next);
      return result.ok;
    },
    [accountService],
  );

  const value = React.useMemo(() => ({ minutes, setMinutes }), [minutes, setMinutes]);

  return <AutoLockContext.Provider value={value}>{children}</AutoLockContext.Provider>;
};

export const useAutoLock = (): AutoLockValue => {
  const context = React.useContext(AutoLockContext);
  if (!context) throw new Error('useAutoLock must be used inside AutoLockProvider');
  return context;
};
