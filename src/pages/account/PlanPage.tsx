import * as React from 'react';
import { Link } from 'react-router';
import { useAttachmentScope } from '@/attachments/use-attachment-scope';
import { formatBytes } from '@/attachments/model';
import type { StorageQuota } from '@/attachments/storage-quota';
import { useSession, useSignedIn } from '@/auth/session';
import {
  billingService,
  type BillingAction,
  type BillingError,
  type BillingScope,
  type PaymentOutcome,
  type Quote,
} from '@/billing/billing-service';
import {
  annualSavings,
  billingIntervals,
  demoPlans,
  type BillingInterval,
} from '@/billing/catalogue';
import {
  commercialStore,
  paymentMethods,
  type PaymentMethod,
  type Subscription,
  type Transaction,
} from '@/billing/commercial-store';
import { useCommercialAccount } from '@/billing/use-commercial-account';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { PageHeader } from '@/layouts/page-header';
import { SettingRow, SettingsCard } from './settings-layout';

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: demoPlans.currency });
const amountLabel = (minor: number) => `${money.format(minor / 100)} ${demoPlans.currency}`;
const dateLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' })
  .format;

const errorMessages: Record<BillingError, string> = {
  unavailable: 'This session is no longer available. Unlock your vault to try again.',
  cancelled: 'The change was cancelled.',
  stale: 'Your subscription or payment method changed. Review the current terms and try again.',
  invalid: 'That change is unavailable. Review your current subscription and try again.',
  payment_failed: 'The demo payment failed. Check your demo payment method and try again.',
};

const reviewTitles: Record<Quote['kind'], string> = {
  upgrade: 'Review upgrade',
  interval: 'Review billing interval change',
  downgrade: 'Review downgrade',
  cancel: 'Review cancellation',
  resume: 'Review scheduled change removal',
  retry: 'Review payment retry',
  renew: 'Simulate next renewal',
  advance: 'Apply scheduled change in the demo',
};

const subscriptionLabel = (subscription: Subscription) => {
  if (subscription.kind === 'past-due') return 'Payment past due';
  if (subscription.kind === 'paid')
    return subscription.scheduled ? 'Change scheduled' : 'Active subscription';
  if (subscription.reason === 'expired') return 'Subscription expired';
  if (subscription.reason === 'cancelled') return 'Subscription cancelled';
  return 'Free account';
};

const scheduleLabel = (subscription: Extract<Subscription, { kind: 'paid' }>) => {
  switch (subscription.scheduled?.kind) {
    case 'interval':
      return `${billingIntervals[subscription.scheduled.interval].label} billing starts ${dateLabel(subscription.paidThrough)}.`;
    case 'cancel':
      return `Paid access ends ${dateLabel(subscription.paidThrough)}. Your plan then changes to Free demo.`;
    case 'downgrade':
      return `Your plan changes to Free demo on ${dateLabel(subscription.paidThrough)}.`;
    default:
      return `Renews ${dateLabel(subscription.paidThrough)} at ${amountLabel(demoPlans.expanded.price[subscription.interval])}.`;
  }
};

const StorageUsage = ({
  contextual,
  quota,
}: {
  contextual: boolean;
  quota: StorageQuota | undefined;
}) => {
  if (!quota) return <p role="status">Loading storage usage…</p>;

  return (
    <SettingsCard title="Owned attachment storage">
      <div className="space-y-3">
        <p>
          {formatBytes(quota.used)} of {formatBytes(quota.limit)} used
        </p>
        <meter
          className="block h-3 w-full"
          aria-label="Owned storage usage"
          min={0}
          max={quota.limit}
          value={Math.min(quota.used, quota.limit)}
        />
        <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
          <dt>Current versions</dt>
          <dd>{formatBytes(quota.current)}</dd>
          <dt>Previous retained versions</dt>
          <dd>{formatBytes(quota.previous)}</dd>
          <dt>Reserved for pending uploads</dt>
          <dd>{formatBytes(quota.reserved)}</dd>
          <dt>Available</dt>
          <dd>{formatBytes(quota.available)}</dd>
        </dl>
        {quota.band === 'over' && (
          <Alert title="Over your storage allowance" variant="warning">
            You can keep opening and deleting files. Free up space or change plans before adding
            storage.
          </Alert>
        )}
        {quota.band === 'at' && (
          <Alert title="Storage is at its allowance" variant="warning">
            Remove an attachment you no longer need or review plans to add more.
          </Alert>
        )}
        {quota.band === 'approaching' && (
          <p className="text-sm text-muted-foreground">
            You’re approaching your storage allowance.
          </p>
        )}
        <p className="text-sm text-muted-foreground">
          Previous retained versions use storage. Removing an attachment frees the space used by all
          its retained versions.
        </p>
        {!contextual && (
          <Button asChild variant="secondary">
            <Link to="/documents">Manage storage in Documents</Link>
          </Button>
        )}
      </div>
    </SettingsCard>
  );
};

const MethodChoices = ({
  value,
  onChange,
}: {
  value: PaymentMethod;
  onChange: (value: PaymentMethod) => void;
}) => {
  const id = React.useId();
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="font-medium">
        Demo payment method
      </label>
      <select
        id={id}
        className="min-h-11 rounded-md border border-input bg-surface px-3"
        value={value}
        onChange={(event) => onChange(event.target.value === 'b' ? 'b' : 'a')}
      >
        <option value="a">{paymentMethods.a}</option>
        <option value="b">{paymentMethods.b}</option>
      </select>
    </div>
  );
};

const downloadInvoice = (transaction: Transaction) => {
  const contents = [
    'Nithly demo invoice',
    'Synthetic demonstration only. No payment was made. This is not a tax or financial document.',
    '',
    dateLabel(transaction.date),
    demoPlans.expanded.label,
    billingIntervals[transaction.interval].label,
    amountLabel(transaction.amount),
    `Demo reference ${transaction.id}`,
  ].join('\n');
  const url = URL.createObjectURL(new Blob([contents], { type: 'text/plain' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'nithly-demo-invoice.txt';
  link.click();
  URL.revokeObjectURL(url);
};

const BillingHistory = ({
  entries,
  onInvoice,
}: {
  entries: readonly Transaction[];
  onInvoice: (id: string) => void;
}) => (
  <SettingsCard title="Billing history">
    {entries.length === 0 ? (
      <p className="text-sm text-muted-foreground">There are no demo payments yet.</p>
    ) : (
      entries.map((entry) => (
        <SettingRow
          key={entry.id}
          title={`${entry.purpose === 'retry' ? 'Payment retry' : entry.purpose === 'renewal' ? 'Renewal' : 'Upgrade'} · ${entry.status === 'paid' ? 'Paid' : entry.status === 'pending' ? 'Pending' : 'Failed'}`}
          detail={`${dateLabel(entry.date)} · ${billingIntervals[entry.interval].label} · ${amountLabel(entry.amount)}`}
        >
          {entry.status === 'paid' && (
            <Button variant="secondary" onClick={() => onInvoice(entry.id)}>
              Download demo invoice
            </Button>
          )}
        </SettingRow>
      ))
    )}
  </SettingsCard>
);

function PlanExperience({ contextual = false }: { contextual?: boolean }) {
  const { accountId, sessionId } = useSignedIn();
  const { getUnlockedSignal } = useSession();
  const quota = useAttachmentScope('plan-usage')?.quota();
  const account = useCommercialAccount(accountId);
  const { subscription } = account;
  const plan = commercialStore.resolve(accountId).plan;
  const [comparison, setComparison] = React.useState(contextual);
  const [interval, setInterval] = React.useState<BillingInterval>('monthly');
  const [method, setMethod] = React.useState<PaymentMethod>(account.method ?? 'a');
  const [showBilling, setShowBilling] = React.useState(false);
  const [quote, setQuote] = React.useState<Quote>();
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState('');
  const [error, setError] = React.useState<BillingError>();
  const operation = React.useRef<AbortController | undefined>(undefined);
  const review = React.useRef<HTMLDivElement>(null);
  const feedback = React.useRef<HTMLDivElement>(null);

  React.useLayoutEffect(() => () => operation.current?.abort(), [accountId, sessionId]);
  React.useEffect(() => {
    if (quote) review.current?.focus();
  }, [quote]);
  React.useEffect(() => {
    if (error || message) feedback.current?.focus();
  }, [error, message]);

  const scopeFor = (local?: AbortSignal): BillingScope | undefined => {
    const unlocked = getUnlockedSignal();
    if (!unlocked || unlocked.aborted) return;
    return { accountId, sessionId, signal: local ? AbortSignal.any([unlocked, local]) : unlocked };
  };

  const prepare = (action: BillingAction) => {
    const scope = scopeFor();
    if (!scope || operation.current) return;
    setMessage('');
    const result = billingService.preview(scope, action);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(undefined);
    setQuote(result.value);
  };

  const cancel = () => {
    operation.current?.abort();
    operation.current = undefined;
    setBusy(false);
    setQuote(undefined);
    setError(undefined);
    setMessage('Review cancelled. Your current subscription still applies.');
  };

  const confirm = async (outcome?: PaymentOutcome) => {
    if (!quote || operation.current) return;
    const controller = new AbortController();
    const scope = scopeFor(controller.signal);
    if (!scope) return;
    operation.current = controller;
    setBusy(true);
    setError(undefined);
    setMessage('');
    const result = await billingService.confirm(
      scope,
      quote,
      crypto.randomUUID(),
      outcome ? { outcome, method } : {},
    );
    if (scope.signal.aborted || operation.current !== controller) return;
    operation.current = undefined;
    setBusy(false);
    setQuote(undefined);
    if (!result.ok) {
      setError(result.error);
      if (result.error === 'payment_failed' && quote.kind === 'upgrade' && quote.interval) {
        const retry = billingService.preview(scope, { kind: 'choose', interval: quote.interval });
        if (retry.ok) setQuote(retry.value);
      }
      return;
    }
    setMessage(
      contextual
        ? 'Demo plan updated. Close this window to retry your upload.'
        : 'Your demo subscription was updated.',
    );
  };

  const manageMethod = () => {
    const scope = scopeFor();
    if (!scope) return;
    const result = billingService.selectMethod(scope, method, account.revision);
    setError(result.ok ? undefined : result.error);
    setMessage(result.ok ? 'Demo payment method saved.' : '');
  };

  const invoice = (id: string) => {
    const scope = scopeFor();
    const transaction = scope && billingService.invoice(scope, id);
    if (transaction) downloadInvoice(transaction);
    else setError('unavailable');
  };

  const used = quota?.used ?? 0;
  const scheduledExit =
    subscription.kind === 'paid' &&
    (subscription.scheduled?.kind === 'cancel' || subscription.scheduled?.kind === 'downgrade');
  const blocked = busy || Boolean(quote);

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <Alert title="Demo billing">
        Prices, plans and payments on this page are synthetic. Use only the demo payment methods
        provided.
      </Alert>
      <SettingsCard title="Current plan">
        <SettingRow title={demoPlans[plan].label} detail={subscriptionLabel(subscription)}>
          <Button
            variant="secondary"
            disabled={blocked}
            aria-expanded={comparison}
            onClick={() => setComparison(!comparison)}
          >
            {comparison ? 'Hide plans' : 'Compare plans'}
          </Button>
        </SettingRow>
        {subscription.kind === 'paid' && (
          <SettingRow
            title={billingIntervals[subscription.interval].label + ' billing'}
            detail={scheduleLabel(subscription)}
          >
            <div className="flex flex-wrap gap-2">
              {subscription.scheduled ? (
                <Button
                  variant="secondary"
                  disabled={blocked}
                  onClick={() => prepare({ kind: 'resume' })}
                >
                  {subscription.scheduled.kind === 'cancel'
                    ? 'Keep subscription'
                    : 'Remove scheduled change'}
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  disabled={blocked}
                  onClick={() => prepare({ kind: 'cancel' })}
                >
                  Cancel subscription
                </Button>
              )}
              {!contextual && (
                <Button
                  variant="secondary"
                  disabled={blocked}
                  onClick={() => prepare({ kind: scheduledExit ? 'advance' : 'renew' })}
                >
                  {scheduledExit ? 'Simulate period end' : 'Simulate renewal'}
                </Button>
              )}
            </div>
          </SettingRow>
        )}
        {subscription.kind === 'past-due' && (
          <SettingRow
            title="A renewal payment failed"
            detail="The Free demo storage allowance applies until a payment retry succeeds. Your previous files remain available."
          >
            <Button disabled={blocked} onClick={() => prepare({ kind: 'retry' })}>
              Retry payment
            </Button>
          </SettingRow>
        )}
      </SettingsCard>

      <StorageUsage contextual={contextual} quota={quota} />

      {comparison && (
        <SettingsCard title="Compare demo plans">
          <fieldset className="mb-2 flex flex-wrap gap-3" disabled={blocked}>
            <legend className="mb-2 font-medium">Billing interval</legend>
            <label className="flex min-h-10 items-center gap-2">
              <input
                className="accent-primary"
                type="radio"
                name="demo-interval"
                checked={interval === 'monthly'}
                onChange={() => setInterval('monthly')}
              />{' '}
              Monthly
            </label>
            <label className="flex min-h-10 items-center gap-2">
              <input
                className="accent-primary"
                type="radio"
                name="demo-interval"
                checked={interval === 'annual'}
                onChange={() => setInterval('annual')}
              />{' '}
              Annual
            </label>
          </fieldset>
          <SettingRow
            title={demoPlans.free.label}
            detail={`${formatBytes(demoPlans.free.storageBytes)} attachment storage · Free`}
          >
            {plan === 'expanded' && (
              <Button
                variant="secondary"
                disabled={
                  blocked ||
                  (subscription.kind === 'paid' && subscription.scheduled?.kind === 'downgrade')
                }
                onClick={() => prepare({ kind: 'downgrade' })}
              >
                Review downgrade
              </Button>
            )}
          </SettingRow>
          <SettingRow
            title={demoPlans.expanded.label}
            detail={`${formatBytes(demoPlans.expanded.storageBytes)} attachment storage · ${amountLabel(demoPlans.expanded.price[interval])} ${interval === 'monthly' ? 'per month' : 'per year'}`}
          >
            <Button
              disabled={
                blocked || (subscription.kind === 'paid' && subscription.interval === interval)
              }
              onClick={() => prepare({ kind: 'choose', interval })}
            >
              {plan === 'expanded' ? 'Review interval change' : 'Review upgrade'}
            </Button>
          </SettingRow>
          {interval === 'annual' && annualSavings() > 0 && (
            <p className="py-2 text-sm">
              Annual demo billing costs {amountLabel(annualSavings())} less than twelve monthly demo
              payments.
            </p>
          )}
          <p className="text-sm text-muted-foreground">
            Both plans include account security, recovery, sharing, authorized retrieval and basic
            export.
          </p>
        </SettingsCard>
      )}

      {quote && (
        <div ref={review} tabIndex={-1} role="region" aria-label={reviewTitles[quote.kind]}>
          <SettingsCard title={reviewTitles[quote.kind]}>
            <div className="space-y-3">
              <p>
                {demoPlans[plan].label} → {demoPlans[quote.plan].label}
              </p>
              <p>
                {formatBytes(used)} currently used ·{' '}
                {formatBytes(demoPlans[quote.plan].storageBytes)} proposed allowance
              </p>
              <p>
                {quote.kind === 'upgrade' || quote.kind === 'retry'
                  ? 'Effective after successful demo payment.'
                  : `Effective ${dateLabel(quote.effectiveAt)}.`}
              </p>
              {quote.interval && quote.amount !== undefined && (
                <p>
                  {amountLabel(quote.amount)} per {quote.interval === 'monthly' ? 'month' : 'year'}.
                  The demo renews on this interval if coverage continues.
                </p>
              )}
              {quote.kind === 'renew' && (
                <p className="text-sm">
                  If the demo period ends without a successful renewal, the Free demo allowance
                  applies. Your existing files remain accessible.
                </p>
              )}
              {quote.plan === 'free' && (
                <p className="text-sm">
                  Existing files and sharing permissions remain available under their current access
                  rules.{' '}
                  {used > demoPlans.free.storageBytes &&
                    'Your current usage would be over the lower allowance. Free up space before increasing storage.'}
                </p>
              )}
              {['upgrade', 'renew', 'retry'].includes(quote.kind) ? (
                <>
                  <fieldset disabled={busy}>
                    <MethodChoices value={method} onChange={setMethod} />
                  </fieldset>
                  <div className="flex flex-wrap gap-2">
                    <Button disabled={busy} onClick={() => void confirm('success')}>
                      Confirm simulated payment
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void confirm('failure')}
                    >
                      Simulate payment failure
                    </Button>
                    {quote.kind === 'renew' && (
                      <Button
                        variant="secondary"
                        disabled={busy}
                        onClick={() => void confirm('expiry')}
                      >
                        Simulate expiry without renewal
                      </Button>
                    )}
                  </div>
                </>
              ) : (
                <Button disabled={busy} onClick={() => void confirm()}>
                  Confirm change
                </Button>
              )}
              <Button variant="secondary" onClick={cancel}>
                {busy ? 'Cancel checkout' : 'Cancel review'}
              </Button>
              {busy && <p role="status">Processing demo confirmation…</p>}
            </div>
          </SettingsCard>
        </div>
      )}

      <div ref={feedback} tabIndex={-1}>
        {error && <Alert title={errorMessages[error]} variant="danger" />}
        {message && (
          <p role="status" className="text-sm font-medium">
            {message}
          </p>
        )}
      </div>

      {!contextual && (
        <>
          <div>
            <Button
              variant="secondary"
              aria-expanded={showBilling}
              onClick={() => setShowBilling(!showBilling)}
            >
              {showBilling ? 'Hide payment methods and history' : 'Payment methods and history'}
            </Button>
          </div>
          {showBilling && (
            <>
              <SettingsCard title="Payment method">
                <p className="mb-3 text-sm">
                  {account.method
                    ? `${paymentMethods[account.method]} is saved.`
                    : 'No demo payment method saved.'}
                </p>
                <fieldset disabled={busy} className="space-y-3">
                  <MethodChoices value={method} onChange={setMethod} />
                  <Button variant="secondary" onClick={manageMethod}>
                    Save demo method
                  </Button>
                </fieldset>
              </SettingsCard>
              <BillingHistory entries={account.history} onInvoice={invoice} />
            </>
          )}
        </>
      )}
    </div>
  );
}

export const PlanPage = () => (
  <>
    <PageHeader
      title="Plan and subscription"
      description="Review your subscription, storage and demo billing."
      action={
        <Button asChild variant="secondary">
          <Link to="/account">Back to Account</Link>
        </Button>
      }
    />
    <PlanExperience />
  </>
);

export const ContextualPlanDialog = () => (
  <Dialog>
    <DialogTrigger asChild>
      <Button variant="secondary">Review plans</Button>
    </DialogTrigger>
    <DialogContent className="sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>Plan and storage options</DialogTitle>
        <DialogDescription>
          Review storage options and return to this upload when you’re ready.
        </DialogDescription>
      </DialogHeader>
      <PlanExperience contextual />
    </DialogContent>
  </Dialog>
);
