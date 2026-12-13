import { directory } from '@/accounts/directory';
import { demoPlans, endOfPeriod, type BillingInterval, type PlanId } from './catalogue';
import {
  commercialStore,
  paymentMethods,
  type CommercialAccount,
  type CommercialStore,
  type PaymentMethod,
  type Subscription,
  type Transaction,
} from './commercial-store';

export type BillingScope = { accountId: string; sessionId: string; signal: AbortSignal };
export type BillingAction =
  | { kind: 'choose'; interval: BillingInterval }
  | { kind: 'downgrade' | 'cancel' | 'resume' | 'retry' | 'renew' | 'advance' };

type Change =
  'upgrade' | 'interval' | 'downgrade' | 'cancel' | 'resume' | 'retry' | 'renew' | 'advance';
export type Quote = Readonly<{
  kind: Change;
  revision: number;
  catalogueVersion: number;
  plan: PlanId;
  effectiveAt: number;
  interval?: BillingInterval;
  amount?: number;
}>;
export type PaymentOutcome = 'success' | 'failure' | 'expiry';
export type Confirmation = { method?: PaymentMethod; outcome?: PaymentOutcome };
export type BillingError = 'unavailable' | 'cancelled' | 'stale' | 'invalid' | 'payment_failed';
type Result<T = void> = { ok: true; value: T } | { ok: false; error: BillingError };
const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = (error: BillingError): Result<never> => ({ ok: false, error });

const waitForPayment = (signal: AbortSignal, delay: number) =>
  new Promise<boolean>((resolve) => {
    if (signal.aborted) return resolve(false);
    const stop = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve(true);
    }, delay);
    signal.addEventListener('abort', stop, { once: true });
  });

const paidPeriod = (from: number, interval: BillingInterval): Subscription => ({
  kind: 'paid',
  interval,
  paidFrom: from,
  paidThrough: endOfPeriod(from, interval),
});

type Operation = {
  quote: Quote;
  method: PaymentMethod | undefined;
  outcome: PaymentOutcome | undefined;
  sessionId: string;
  result: Promise<Result>;
};

/** Synthetic operations. All private reads and mutations require an active, unlocked scope. */
export const createBillingService = (store: CommercialStore, paymentDelay = 500) => {
  const quotes = new WeakMap<Quote, { accountId: string; sessionId: string }>();
  const operations = new Map<string, Map<string, Operation>>();
  store.onRemove((id) => operations.delete(id));

  const available = ({ accountId, sessionId, signal }: BillingScope) =>
    !signal.aborted && directory.sessionActive(accountId, sessionId);

  const preview = (scope: BillingScope, action: BillingAction): Result<Quote> => {
    if (!available(scope)) return fail('unavailable');
    const account = store.refresh(scope.accountId);
    const { subscription } = account;
    const now = store.now(account);
    const base = { revision: account.revision, catalogueVersion: demoPlans.version };
    const paid = subscription.kind === 'paid' ? subscription : undefined;
    let quote: Quote;

    switch (action.kind) {
      case 'choose':
        if (paid?.interval === action.interval) return fail('invalid');
        quote = {
          ...base,
          kind: paid ? 'interval' : 'upgrade',
          plan: 'expanded',
          effectiveAt: paid?.paidThrough ?? now,
          interval: action.interval,
          amount: demoPlans.expanded.price[action.interval],
        };
        break;
      case 'retry':
        if (subscription.kind !== 'past-due') return fail('invalid');
        quote = {
          ...base,
          kind: 'retry',
          plan: 'expanded',
          effectiveAt: now,
          interval: subscription.interval,
          amount: demoPlans.expanded.price[subscription.interval],
        };
        break;
      case 'resume':
        if (!paid?.scheduled) return fail('invalid');
        quote = { ...base, kind: 'resume', plan: 'expanded', effectiveAt: now };
        break;
      case 'cancel':
      case 'downgrade':
        if (!paid || paid.scheduled?.kind === action.kind) return fail('invalid');
        quote = { ...base, kind: action.kind, plan: 'free', effectiveAt: paid.paidThrough };
        break;
      case 'advance':
        if (paid?.scheduled?.kind !== 'cancel' && paid?.scheduled?.kind !== 'downgrade')
          return fail('invalid');
        quote = { ...base, kind: 'advance', plan: 'free', effectiveAt: paid.paidThrough };
        break;
      case 'renew': {
        if (!paid || paid.scheduled?.kind === 'cancel' || paid.scheduled?.kind === 'downgrade')
          return fail('invalid');
        const interval =
          paid.scheduled?.kind === 'interval' ? paid.scheduled.interval : paid.interval;
        quote = {
          ...base,
          kind: 'renew',
          plan: 'expanded',
          effectiveAt: paid.paidThrough,
          interval,
          amount: demoPlans.expanded.price[interval],
        };
        break;
      }
    }
    const issued = Object.freeze(quote);
    quotes.set(issued, { accountId: scope.accountId, sessionId: scope.sessionId });
    return ok(issued);
  };

  const currentQuote = (scope: BillingScope, quote: Quote) => {
    const issued = quotes.get(quote);
    return (
      issued?.accountId === scope.accountId &&
      issued.sessionId === scope.sessionId &&
      quote.catalogueVersion === demoPlans.version &&
      quote.revision === store.refresh(scope.accountId).revision
    );
  };

  const applyScheduled = (
    account: CommercialAccount,
    quote: Quote,
  ): CommercialAccount | undefined => {
    const { subscription } = account;
    if (subscription.kind !== 'paid') return;
    const { interval, paidFrom, paidThrough, scheduled } = subscription;
    const paid: Subscription = { kind: 'paid', interval, paidFrom, paidThrough };

    switch (quote.kind) {
      case 'cancel':
      case 'downgrade':
        return { ...account, subscription: { ...paid, scheduled: { kind: quote.kind } } };
      case 'interval':
        if (!quote.interval) return;
        return {
          ...account,
          subscription: { ...paid, scheduled: { kind: 'interval', interval: quote.interval } },
        };
      case 'resume':
        return { ...account, subscription: paid };
      case 'advance':
        if (scheduled?.kind !== 'cancel' && scheduled?.kind !== 'downgrade') return;
        return {
          ...account,
          clockOffset: account.clockOffset + Math.max(0, paidThrough - store.now(account)),
          subscription: {
            kind: 'free',
            reason: scheduled.kind === 'cancel' ? 'cancelled' : 'downgraded',
          },
        };
    }
  };

  const execute = async (
    scope: BillingScope,
    quote: Quote,
    confirmation: Confirmation,
  ): Promise<Result> => {
    if (!available(scope)) return fail('cancelled');
    if (!currentQuote(scope, quote)) return fail('stale');
    const { accountId } = scope;
    const before = store.snapshot(accountId);
    if (quote.kind !== 'upgrade' && quote.kind !== 'retry' && quote.kind !== 'renew') {
      const changed = applyScheduled(before, quote);
      if (!changed) return fail('invalid');
      store.write(accountId, { ...changed, revision: before.revision + 1 });
      return ok(undefined);
    }

    if (!quote.interval || quote.amount === undefined) return fail('invalid');
    const { interval, amount } = quote;
    const { method, outcome } = confirmation;
    if (outcome === 'expiry') {
      if (quote.kind !== 'renew') return fail('invalid');
      store.write(accountId, {
        ...before,
        revision: before.revision + 1,
        clockOffset: before.clockOffset + Math.max(0, quote.effectiveAt - store.now(before)),
        subscription: { kind: 'free', reason: 'expired' },
      });
      return ok(undefined);
    }
    if (!method || !Object.hasOwn(paymentMethods, method) || !outcome) return fail('invalid');
    const transaction: Transaction = {
      id: crypto.randomUUID(),
      date: quote.kind === 'renew' ? quote.effectiveAt : store.now(before),
      interval,
      amount,
      currency: demoPlans.currency,
      status: 'pending',
      purpose: quote.kind === 'renew' ? 'renewal' : quote.kind,
    };
    store.write(accountId, { ...before, history: [transaction, ...before.history] });

    const finished = await waitForPayment(scope.signal, paymentDelay);
    const active = finished && available(scope);
    const fresh = active && currentQuote(scope, quote);
    const current = store.snapshot(accountId);
    if (!fresh) {
      // Closure already removed the entry. Only an existing pending attempt needs cleanup.
      if (current.history.some(({ id }) => id === transaction.id)) {
        store.write(accountId, {
          ...current,
          history: current.history.filter(({ id }) => id !== transaction.id),
        });
      }
      return fail(active ? 'stale' : 'cancelled');
    }

    const succeeded = outcome === 'success';
    const renewal = quote.kind === 'renew';
    const now = store.now(current);
    const coverageStart = renewal ? quote.effectiveAt : now;
    let subscription = current.subscription;
    if (succeeded) subscription = paidPeriod(coverageStart, interval);
    else if (renewal) subscription = { kind: 'past-due', interval };
    store.write(accountId, {
      ...current,
      revision: current.revision + 1,
      clockOffset: current.clockOffset + (renewal ? Math.max(0, coverageStart - now) : 0),
      method,
      subscription,
      history: current.history.map((entry) =>
        entry.id === transaction.id
          ? { ...entry, date: coverageStart, status: succeeded ? 'paid' : 'failed' }
          : entry,
      ),
    });
    return succeeded ? ok(undefined) : fail('payment_failed');
  };

  return {
    preview,
    confirm: (
      scope: BillingScope,
      quote: Quote,
      operationId: string,
      confirmation: Confirmation = {},
    ): Promise<Result> => {
      if (!available(scope)) return Promise.resolve(fail('unavailable'));
      const receipts = operations.get(scope.accountId) ?? new Map<string, Operation>();
      const previous = receipts.get(operationId);
      const { method, outcome } = confirmation;
      if (previous) {
        return previous.sessionId === scope.sessionId &&
          previous.quote === quote &&
          previous.method === method &&
          previous.outcome === outcome
          ? previous.result
          : Promise.resolve(fail('stale'));
      }
      if (!currentQuote(scope, quote)) return Promise.resolve(fail('stale'));
      const result = Promise.resolve().then(() =>
        execute(scope, quote, { ...(method ? { method } : {}), ...(outcome ? { outcome } : {}) }),
      );
      receipts.set(operationId, { quote, method, outcome, sessionId: scope.sessionId, result });
      operations.set(scope.accountId, receipts);
      return result;
    },
    selectMethod: (
      scope: BillingScope,
      method: PaymentMethod,
      expectedRevision: number,
    ): Result => {
      if (!available(scope)) return fail('unavailable');
      if (!Object.hasOwn(paymentMethods, method)) return fail('invalid');
      const account = store.refresh(scope.accountId);
      if (account.revision !== expectedRevision) return fail('stale');
      if (account.method !== method)
        store.write(scope.accountId, { ...account, revision: account.revision + 1, method });
      return ok(undefined);
    },
    invoice: (scope: BillingScope, transactionId: string): Transaction | undefined => {
      if (!available(scope)) return;
      const paid = store
        .snapshot(scope.accountId)
        .history.find(({ id, status }) => id === transactionId && status === 'paid');
      return paid ? { ...paid } : undefined;
    },
  };
};

export const billingService = createBillingService(commercialStore);
