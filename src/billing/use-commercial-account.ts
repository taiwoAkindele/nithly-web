import * as React from 'react';
import { commercialStore } from './commercial-store';

const MAX_TIMER = 2_147_483_647;

export const useCommercialAccount = (accountId: string) => {
  const subscribe = React.useCallback(
    (notify: () => void) => commercialStore.subscribe(accountId, notify),
    [accountId],
  );
  const snapshot = React.useCallback(() => commercialStore.snapshot(accountId), [accountId]);
  const account = React.useSyncExternalStore(subscribe, snapshot);

  React.useEffect(() => {
    if (account.subscription.kind !== 'paid') return;
    const end = account.subscription.paidThrough;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const remaining = end - commercialStore.now(account);
      if (remaining <= 0) commercialStore.refresh(accountId);
      else timer = setTimeout(schedule, Math.min(remaining, MAX_TIMER));
    };
    schedule();
    return () => clearTimeout(timer);
  }, [account, accountId]);

  return account;
};
