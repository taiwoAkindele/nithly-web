import { demoPlans, type BillingInterval, type PlanId } from './catalogue';

export type ScheduledChange =
  { kind: 'downgrade' | 'cancel' } | { kind: 'interval'; interval: BillingInterval };

export type Subscription =
  | { kind: 'free'; reason?: 'expired' | 'cancelled' | 'downgraded' }
  | {
      kind: 'paid';
      interval: BillingInterval;
      paidFrom: number;
      paidThrough: number;
      scheduled?: ScheduledChange;
    }
  | { kind: 'past-due'; interval: BillingInterval };

export const paymentMethods = { a: 'Demo method A', b: 'Demo method B' } as const;
export type PaymentMethod = keyof typeof paymentMethods;

export type Transaction = {
  id: string;
  date: number;
  interval: BillingInterval;
  amount: number;
  currency: typeof demoPlans.currency;
  status: 'pending' | 'paid' | 'failed';
  purpose: 'upgrade' | 'renewal' | 'retry';
};

export type CommercialAccount = {
  revision: number;
  clockOffset: number;
  subscription: Subscription;
  method?: PaymentMethod;
  history: readonly Transaction[];
};

const freeAccount: CommercialAccount = {
  revision: 0,
  clockOffset: 0,
  subscription: { kind: 'free' },
  history: [],
};

export const effectivePlan = (subscription: Subscription, now: number): PlanId =>
  subscription.kind === 'paid' && now < subscription.paidThrough ? 'expanded' : 'free';

const expired = (subscription: Extract<Subscription, { kind: 'paid' }>): Subscription => {
  if (subscription.scheduled?.kind === 'cancel') return { kind: 'free', reason: 'cancelled' };
  if (subscription.scheduled?.kind === 'downgrade') return { kind: 'free', reason: 'downgraded' };
  return { kind: 'free', reason: 'expired' };
};

/** Internal account store. Only scoped billing and workspace services read or write it. */
export const createCommercialStore = (clock = () => Date.now()) => {
  const accounts = new Map<string, CommercialAccount>();
  const listeners = new Map<string, Set<() => void>>();
  const removed = new Set<(accountId: string) => void>();
  const snapshot = (accountId: string) => accounts.get(accountId) ?? freeAccount;
  const now = (account: CommercialAccount) => clock() + account.clockOffset;
  const publish = (accountId: string) =>
    listeners.get(accountId)?.forEach((listener) => listener());

  const write = (accountId: string, account: CommercialAccount) => {
    accounts.set(accountId, account);
    publish(accountId);
  };

  const refresh = (accountId: string) => {
    const account = snapshot(accountId);
    const { subscription } = account;
    if (subscription.kind !== 'paid' || now(account) < subscription.paidThrough) return account;
    const next = {
      ...account,
      revision: account.revision + 1,
      subscription: expired(subscription),
    };
    write(accountId, next);
    return next;
  };

  const remove = (accountId: string) => {
    accounts.delete(accountId);
    for (const cleanup of removed) cleanup(accountId);
    publish(accountId);
  };

  return {
    snapshot,
    now,
    write,
    refresh,
    resolve: (accountId: string) => {
      const account = snapshot(accountId);
      const plan = effectivePlan(account.subscription, now(account));
      return { plan, storageBytes: demoPlans[plan].storageBytes };
    },
    subscribe: (accountId: string, listener: () => void) => {
      const group = listeners.get(accountId) ?? new Set();
      group.add(listener);
      listeners.set(accountId, group);
      return () => {
        group.delete(listener);
        if (!group.size) listeners.delete(accountId);
      };
    },
    onRemove: (cleanup: (accountId: string) => void) => removed.add(cleanup),
    remove,
    reset: () => {
      for (const id of accounts.keys()) remove(id);
    },
  };
};

export const commercialStore = createCommercialStore();
export type CommercialStore = ReturnType<typeof createCommercialStore>;
