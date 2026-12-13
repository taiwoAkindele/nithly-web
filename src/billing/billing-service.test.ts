import { beforeEach, describe, expect, it } from 'vitest';
import { accountServiceFor } from '@/account/account-service';
import { directory } from '@/accounts/directory';
import {
  accountFor,
  actorFor,
  ALEX_ACCOUNT_ID,
  CASEY_ACCOUNT_ID,
  sessionFor,
  workspaceOf,
} from '@/test/accounts';
import { sharingService } from '@/sharing/sharing-service';
import {
  billingService,
  createBillingService,
  type BillingAction,
  type BillingScope,
  type Confirmation,
} from './billing-service';
import { annualSavings, demoPlans, endOfPeriod } from './catalogue';
import { commercialStore, createCommercialStore } from './commercial-store';

const unwrap = <T>(result: { ok: true; value: T } | { ok: false; error: string }) => {
  if (!result.ok) throw new Error(result.error);
  return result.value;
};

let clock: number;
let store: ReturnType<typeof createCommercialStore>;
let service: ReturnType<typeof createBillingService>;
let alex: BillingScope;
let casey: BillingScope;

const scopeFor = (
  accountId = ALEX_ACCOUNT_ID,
  signal = new AbortController().signal,
): BillingScope => ({ ...sessionFor('unlocked', accountId), signal });
const success: Confirmation = { method: 'a', outcome: 'success' };
const failure: Confirmation = { method: 'b', outcome: 'failure' };
const chooseMonthly: BillingAction = { kind: 'choose', interval: 'monthly' };
const change = async (scope: BillingScope, action: BillingAction, confirmation?: Confirmation) => {
  const quote = unwrap(service.preview(scope, action));
  return service.confirm(scope, quote, crypto.randomUUID(), confirmation);
};

beforeEach(() => {
  clock = Date.UTC(2026, 11, 13, 12);
  store = createCommercialStore(() => clock);
  service = createBillingService(store, 0);
  alex = scopeFor();
  casey = scopeFor(CASEY_ACCOUNT_ID);
});

describe('synthetic commercial accounts', () => {
  it('resolves Free for new accounts and calculates the configured annual savings', () => {
    const newAccount = accountFor('new-plan@example.com');
    expect(store.resolve(newAccount)).toEqual({ plan: 'free', storageBytes: 50 * 1024 * 1024 });
    expect(store.resolve(alex.accountId)).toEqual(store.resolve(casey.accountId));
    expect(annualSavings()).toBe(1_000);
    expect(endOfPeriod(Date.UTC(2026, 0, 31), 'monthly')).toBe(Date.UTC(2026, 1, 28));
  });

  it('keeps pending and failed upgrades Free, and deduplicates successful confirmations', async () => {
    const earlier = unwrap(service.preview(alex, chooseMonthly));
    const pending = service.confirm(alex, earlier, 'first', failure);
    await Promise.resolve();
    expect(store.snapshot(alex.accountId).history[0]?.status).toBe('pending');
    expect(store.resolve(alex.accountId).plan).toBe('free');
    expect(await pending).toEqual({ ok: false, error: 'payment_failed' });
    expect(store.snapshot(alex.accountId).history[0]?.status).toBe('failed');
    expect(store.resolve(alex.accountId).plan).toBe('free');
    expect(await service.confirm(alex, earlier, 'new', success)).toEqual({
      ok: false,
      error: 'stale',
    });

    const quote = unwrap(service.preview(alex, chooseMonthly));
    const result = service.confirm(alex, quote, 'upgrade', success);
    expect(service.confirm(alex, quote, 'upgrade', success)).toBe(result);
    expect(await service.confirm(alex, quote, 'upgrade', failure)).toEqual({
      ok: false,
      error: 'stale',
    });
    expect((await result).ok).toBe(true);
    expect(store.resolve(alex.accountId)).toEqual({
      plan: 'expanded',
      storageBytes: 200 * 1024 * 1024,
    });
    expect(store.snapshot(alex.accountId).history.map(({ status }) => status)).toEqual([
      'paid',
      'failed',
    ]);
    expect(store.snapshot(casey.accountId).history).toEqual([]);
    const paid = store.snapshot(alex.accountId).history[0];
    if (!paid) throw new Error('Missing paid transaction');
    expect(service.invoice(alex, paid.id)).toEqual(paid);
    expect(service.invoice(casey, paid.id)).toBeUndefined();
  });

  it('applies interval changes at the old boundary and schedules and withdraws a cancellation', async () => {
    unwrap(await change(alex, chooseMonthly, success));
    const original = store.snapshot(alex.accountId).subscription;
    if (original.kind !== 'paid') throw new Error('Paid period did not start');
    unwrap(await change(alex, { kind: 'choose', interval: 'annual' }));
    expect(store.snapshot(alex.accountId).subscription).toMatchObject({
      interval: 'monthly',
      scheduled: { kind: 'interval', interval: 'annual' },
    });
    const renew = unwrap(service.preview(alex, { kind: 'renew' }));
    expect(renew.amount).toBe(5_000);
    unwrap(await service.confirm(alex, renew, 'renew-once', success));
    for (let i = 0; i < 3; i += 1) store.refresh(alex.accountId);
    unwrap(await service.confirm(alex, renew, 'renew-once', success));
    expect(store.snapshot(alex.accountId).history).toHaveLength(2);
    expect(store.snapshot(alex.accountId).subscription).toMatchObject({
      kind: 'paid',
      interval: 'annual',
      paidFrom: original.paidThrough,
      paidThrough: endOfPeriod(original.paidThrough, 'annual'),
    });
    unwrap(await change(alex, { kind: 'cancel' }));
    expect(store.resolve(alex.accountId).plan).toBe('expanded');
    unwrap(await change(alex, { kind: 'resume' }));
    expect(store.snapshot(alex.accountId).subscription).not.toHaveProperty('scheduled');
    unwrap(await change(alex, { kind: 'cancel' }));
    unwrap(await change(alex, { kind: 'advance' }));
    expect(store.snapshot(alex.accountId).subscription).toEqual({
      kind: 'free',
      reason: 'cancelled',
    });
    expect(service.preview(alex, { kind: 'renew' })).toEqual({ ok: false, error: 'invalid' });
  });

  it('expires uncovered subscriptions, applies Free on a failed renewal and starts fresh coverage on retry', async () => {
    unwrap(await change(alex, chooseMonthly, success));
    unwrap(await change(casey, chooseMonthly, success));
    expect(await change(alex, { kind: 'renew' }, failure)).toEqual({
      ok: false,
      error: 'payment_failed',
    });
    expect(store.snapshot(alex.accountId).subscription).toEqual({
      kind: 'past-due',
      interval: 'monthly',
    });
    expect(store.resolve(alex.accountId).storageBytes).toBe(demoPlans.free.storageBytes);
    const starts = store.now(store.snapshot(alex.accountId));
    unwrap(await change(alex, { kind: 'retry' }, success));
    expect(store.snapshot(alex.accountId).subscription).toMatchObject({
      kind: 'paid',
      paidFrom: starts,
      paidThrough: endOfPeriod(starts, 'monthly'),
    });

    clock = endOfPeriod(clock, 'monthly');
    expect(store.resolve(casey.accountId).plan).toBe('free');
    expect(store.refresh(casey.accountId).subscription).toEqual({
      kind: 'free',
      reason: 'expired',
    });
    expect(store.refresh(casey.accountId).history).toHaveLength(1);
  });

  it('rejects another account’s quote and a quote superseded by a concurrent change', async () => {
    const old = unwrap(service.preview(alex, chooseMonthly));
    expect(await service.confirm(casey, old, 'foreign', success)).toEqual({
      ok: false,
      error: 'stale',
    });
    const pending = service.confirm(alex, old, 'pending', success);
    await Promise.resolve();
    unwrap(service.selectMethod(alex, 'b', old.revision));
    expect(await pending).toEqual({ ok: false, error: 'stale' });
    expect(store.snapshot(alex.accountId).history).toEqual([]);
    expect(store.resolve(alex.accountId).plan).toBe('free');
  });

  it('cleans pending operations on navigation or session revocation', async () => {
    const controller = new AbortController();
    const route = scopeFor(ALEX_ACCOUNT_ID, controller.signal);
    const quote = unwrap(service.preview(route, chooseMonthly));
    const pending = service.confirm(route, quote, 'navigation', success);
    await Promise.resolve();
    expect(store.snapshot(route.accountId).history).toHaveLength(1);
    controller.abort();
    expect(await pending).toEqual({ ok: false, error: 'cancelled' });
    expect(store.snapshot(route.accountId).history).toEqual([]);

    const revoked = service.confirm(
      alex,
      unwrap(service.preview(alex, chooseMonthly)),
      'revoked',
      success,
    );
    await Promise.resolve();
    directory.endSession(alex.accountId, alex.sessionId);
    expect(await revoked).toEqual({ ok: false, error: 'cancelled' });
    expect(store.snapshot(alex.accountId).history).toEqual([]);
  });

  it('preserves a Free recipient’s attachment through the sender’s upgrade and downgrade', async () => {
    sharingService.reset();
    const sender = actorFor(ALEX_ACCOUNT_ID);
    const receiving = actorFor(CASEY_ACCOUNT_ID);
    const sourceWorkspace = workspaceOf(sender.id);
    const document = sourceWorkspace.records
      .snapshot()
      .records.find(({ name }) => name === 'Travel passport');
    if (document?.kind !== 'document') throw new Error('Missing sample document');
    const attachments = sourceWorkspace.attachments.open(sender.signal);
    const upload = unwrap(
      await attachments.transfer(
        {
          id: 'received-sample',
          file: {
            name: 'seeded demo attachment.pdf',
            type: 'application/pdf',
            size: 50,
            lastModified: 0,
          },
          target: { kind: 'attach', document },
        },
        sender.signal,
        () => undefined,
      ),
    );
    const retained = attachments.replacement(document, upload.attachmentId);
    if (!retained) throw new Error('Missing retained version');
    const contact = unwrap(
      sharingService.saveContact(sender, {
        name: 'Casey',
        email: 'casey@example.com',
        relationship: '',
      }),
    );
    const invitation = unwrap(sharingService.invite(sender, contact.id, 'invite-casey'));
    unwrap(sharingService.respond(receiving, invitation.id, true));
    const draft = {
      contactId: contact.id,
      selections: [
        {
          source: document,
          files: [{ attachmentId: upload.attachmentId, versionId: retained.expectedVersionId }],
        },
      ],
    };
    const share = unwrap(
      sharingService.issue(
        sender,
        draft,
        unwrap(sharingService.preview(sender, draft)),
        'share-attachment',
      ),
    );
    const before = sharingService.received(receiving).records;
    const received = before.find(({ shareId }) => shareId === share.id);
    const file = received?.files[0];
    if (!received || !file) throw new Error('Missing received attachment');
    const findFile = () => sharingService.readAttachment(receiving, share.id, received.id, file.id);
    expect(findFile()).toBeDefined();
    const caseyQuota = workspaceOf(receiving.id).attachments.open(receiving.signal);
    expect(caseyQuota.quota()).toMatchObject({
      used: 0,
      reserved: 0,
      limit: demoPlans.free.storageBytes,
    });
    expect(store.resolve(casey.accountId).plan).toBe('free');
    unwrap(await change(alex, chooseMonthly, success));
    unwrap(await change(alex, { kind: 'downgrade' }));
    unwrap(await change(alex, { kind: 'advance' }));
    expect(store.resolve(alex.accountId).plan).toBe('free');
    expect(store.resolve(casey.accountId).plan).toBe('free');
    expect(sharingService.received(receiving).records).toEqual(before);
    expect(findFile()).toEqual(file);
    expect(caseyQuota.quota()).toMatchObject({
      used: 0,
      reserved: 0,
      limit: demoPlans.free.storageBytes,
    });
  });

  it('does not recreate commercial state after confirmed closure during checkout', async () => {
    const quote = unwrap(billingService.preview(alex, chooseMonthly));
    const pending = billingService.confirm(alex, quote, 'closing', success);
    await Promise.resolve();
    expect(commercialStore.snapshot(alex.accountId).history[0]?.status).toBe('pending');
    const proof = unwrap(await accountServiceFor(alex).confirmWithPasskey('pk-alex-1'));
    unwrap(await accountServiceFor(alex, proof).closeAccount());
    expect(await pending).toEqual({ ok: false, error: 'cancelled' });
    expect(commercialStore.snapshot(alex.accountId).history).toEqual([]);
    expect(billingService.preview(alex, chooseMonthly)).toEqual({
      ok: false,
      error: 'unavailable',
    });
    expect(directory.sessionActive(casey.accountId, casey.sessionId)).toBe(true);
    expect(commercialStore.resolve(casey.accountId).plan).toBe('free');
  });
});
