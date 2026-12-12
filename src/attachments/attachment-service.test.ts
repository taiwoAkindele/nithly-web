import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calendarDate, recordCatalog, recordKey, type DocumentRef } from '@/records/model';
import { recordService, resetRecordsPlaceholder } from '@/records/record-service';
import { sampleVaults } from '@/sample/workspace';
import { resetVaultsPlaceholder } from '@/vault/vault-service';
import { createAttachmentService, type AttachmentScope } from './attachment-service';
import { demoAttachmentLimits, type FileSelection, type UploadRequest } from './model';

const file = (name = 'private original.pdf', size = 10): FileSelection => ({
  name,
  size,
  type: '',
  lastModified: 0,
});
const documentNamed = (name: string): DocumentRef => {
  const document = recordService
    .snapshot()
    .records.find((record) => record.kind === 'document' && record.name === name);
  if (!document || document.kind !== 'document') throw new Error('Missing sample document');
  return { id: document.id, kind: document.kind, vaultId: document.vaultId };
};
const attach = (id: string, document: DocumentRef, selection = file()): UploadRequest => ({
  id,
  file: selection,
  target: { kind: 'attach', document },
});

let store: ReturnType<typeof createAttachmentService>;
let session: AbortController;
let scope: AttachmentScope;

beforeEach(() => {
  vi.useFakeTimers();
  resetVaultsPlaceholder();
  resetRecordsPlaceholder();
  store = createAttachmentService({
    ...demoAttachmentLimits,
    stepMs: 10,
    fileBytes: 100,
    workspaceBytes: 100,
  });
  session = new AbortController();
  scope = store.open(session.signal);
});

afterEach(() => {
  session.abort();
  store.dispose();
  vi.useRealTimers();
});

const start = (request: UploadRequest, controller = new AbortController()) =>
  scope.transfer(request, controller.signal, () => undefined);
const finish = async (request: UploadRequest) => {
  const result = start(request);
  await vi.runAllTimersAsync();
  return result;
};

describe('synthetic attachments', () => {
  it('bounds concurrency and preserves successes through failure, cancellation and idempotent retry', async () => {
    const document = documentNamed('Vehicle registration');
    const ordinary = attach('ordinary', document);
    const retryable = attach('retryable', document, {
      ...file('notes.txt', 20),
      failFirstAttempt: true,
    });
    const third = new AbortController();
    const transfers = [start(ordinary), start(retryable), start(attach('queued', document), third)];
    expect(start(ordinary)).toBe(transfers[0]);
    expect(scope.quota()).toEqual({ used: 0, reserved: 30, available: 70 });
    third.abort();
    await vi.runAllTimersAsync();
    expect(await Promise.all(transfers)).toEqual([
      { ok: true, value: expect.objectContaining({ document }) },
      { ok: false, error: 'transfer' },
      { ok: false, error: 'cancelled' },
    ]);
    expect(scope.list(document)?.attachments).toHaveLength(1);
    const completed = await finish(retryable);
    expect(completed.ok).toBe(true);
    expect(await start(retryable)).toEqual(completed);
    expect(scope.list(document)?.attachments).toHaveLength(2);
    expect(scope.quota()).toEqual({ used: 30, reserved: 0, available: 70 });
  });

  it('creates a document only on success and rejects files by type, size and available storage', async () => {
    const document = documentNamed('Vehicle registration');
    const request: UploadRequest = {
      id: 'new',
      file: { ...file('private-name.pdf', 60), failFirstAttempt: true },
      target: {
        kind: 'create',
        draft: {
          kind: 'document',
          vaultId: document.vaultId,
          name: 'Policy summary',
          category: 'Insurance',
          tags: ['household'],
        },
      },
    };
    expect(await finish(request)).toEqual({ ok: false, error: 'transfer' });
    expect(recordService.snapshot().records.some(({ name }) => name === 'Policy summary')).toBe(
      false,
    );
    const success = await finish(request);
    expect(success.ok).toBe(true);
    expect(await start(request)).toEqual(success);
    expect(
      recordService.snapshot().records.filter(({ name }) => name === 'Policy summary'),
    ).toHaveLength(1);
    expect(await finish(attach('unknown', document, file('wrong.html')))).toEqual({
      ok: false,
      error: 'unsupported',
    });
    expect(
      await finish(attach('spoof', document, { ...file('wrong.pdf'), type: 'text/html' })),
    ).toEqual({ ok: false, error: 'unsupported' });
    expect(await finish(attach('big', document, file('big.pdf', 101)))).toEqual({
      ok: false,
      error: 'too_large',
    });
    expect(await finish(attach('quota', document, file('extra.pdf', 50)))).toEqual({
      ok: false,
      error: 'quota',
    });
    if (!success.ok) throw new Error('Missing receipt');
    expect(scope.remove(success.value.document, success.value.attachmentId)).toBe(true);
    expect(recordService.hasRecord(success.value.document)).toBe(true);
    expect(await finish(attach('quota', document, file('extra.pdf', 50)))).toMatchObject({
      ok: true,
    });
  });

  it('retains primary identity, requires precise eviction consent and rejects stale replacements', async () => {
    const document = documentNamed('Household insurance schedule');
    await finish(attach('first', document));
    const result = await finish(attach('second', document, file('Receipt.jpg')));
    if (!result.ok) throw new Error('Missing receipt');
    const { attachmentId } = result.value;
    expect(scope.rename(document, attachmentId, 'Supporting receipt')).toBe(true);
    expect(scope.makePrimary(document, attachmentId)).toBe(true);
    const request = (id: string, confirmedRemoval?: string): UploadRequest => {
      const replacement = scope.replacement(document, attachmentId);
      if (!replacement) throw new Error('Missing replacement state');
      return {
        id,
        file: file('scan.png'),
        target: {
          kind: 'replace',
          document,
          attachmentId,
          expectedVersionId: replacement.expectedVersionId,
          ...(confirmedRemoval ? { confirmedRemoval } : {}),
        },
      };
    };
    const second = request('second-version');
    expect(await finish(second)).toMatchObject({ ok: true });
    expect(await finish({ ...second, id: 'stale' })).toEqual({ ok: false, error: 'conflict' });
    expect(await finish(request('third-version'))).toMatchObject({ ok: true });
    const oldest = scope.replacement(document, attachmentId)?.removeVersion;
    if (!oldest) throw new Error('Missing oldest version');
    expect(await finish(request('fourth-version'))).toEqual({ ok: false, error: 'retention' });
    expect(scope.readVersion(document, attachmentId, oldest.id)).toBe(oldest);
    expect(await finish(request('fourth-version', oldest.id))).toMatchObject({ ok: true });
    const group = scope.list(document);
    const updated = group?.attachments.find(({ id }) => id === attachmentId);
    expect(group?.primaryId).toBe(attachmentId);
    expect(updated?.displayName).toBe('Supporting receipt');
    expect(updated?.versions.map(({ number }) => number)).toEqual([4, 3, 2]);
    expect(scope.readVersion(document, attachmentId, oldest.id)).toBeUndefined();
    expect(scope.quota()?.used).toBe(40);
    scope.remove(document, attachmentId);
    expect(scope.list(document)?.primaryId).toBe(group?.attachments[0]?.id);
    expect(scope.quota()?.used).toBe(10);
  });

  it('checks parent scope, preserves records on move, and clears reservations and previews on invalidation', async () => {
    const document = documentNamed('Vehicle registration');
    const differentVault = sampleVaults[1];
    const asset = recordService
      .snapshot()
      .records.find(({ kind, name }) => kind === 'asset' && name === 'Silver hatchback');
    if (!differentVault || !asset) throw new Error('Missing vault or asset');
    recordService.togglePin(document);
    await recordService.saveReminder(document, calendarDate(new Date()), 'Review');
    const receipt = await finish(attach('committed', document));
    if (!receipt.ok) throw new Error('Missing receipt');
    const saved = scope.list(document)?.attachments[0];
    if (!saved) throw new Error('Missing attachment');
    const packetDraft = {
      kind: 'emergency-packet',
      vaultId: document.vaultId,
      name: 'Vehicle packet',
      purpose: '',
      members: [{ id: 'vehicle', ref: document }],
    } as const;
    const disposable = await recordService.saveRecord(packetDraft);
    const retained = await recordService.saveRecord({ ...packetDraft, name: 'Retained packet' });
    if (!disposable.ok || !retained.ok) throw new Error('Missing packet');
    await recordService.deleteRecord(disposable.value);
    expect(scope.list(document)?.attachments[0]).toBe(saved);
    const other = documentNamed('Household insurance schedule');
    expect(scope.readVersion(other, saved.id, saved.currentVersionId)).toBeUndefined();
    const invalidated = start(attach('move-interrupted', document));
    await recordService.moveRecord(document, differentVault.id);
    expect(await invalidated).toEqual({ ok: false, error: 'unavailable' });
    const moved = { ...document, vaultId: differentVault.id };
    expect(scope.list(document)).toBeUndefined();
    expect(
      recordService.snapshot().records.find(({ id }) => id === retained.value.id),
    ).toMatchObject({ members: [{ unavailable: true }] });
    expect(scope.readVersion(moved, saved.id, saved.currentVersionId)).toMatchObject({
      id: saved.currentVersionId,
    });
    expect(recordService.snapshot().pinned).toContainEqual(moved);
    expect(recordService.snapshot().reminders[0]?.record).toEqual(moved);
    expect(
      recordService
        .snapshot()
        .links.some(
          ({ from, to }) =>
            (from.id === asset.id || to.id === asset.id) &&
            (from.id === moved.id || to.id === moved.id),
        ),
    ).toBe(false);
    const pending = start(attach('lock-interrupted', moved));
    session.abort();
    await vi.runAllTimersAsync();
    expect(await pending).toEqual({ ok: false, error: 'cancelled' });
    expect(scope.readVersion(moved, saved.id, saved.currentVersionId)).toBeUndefined();
    const unlocked = store.open(new AbortController().signal);
    expect(unlocked.quota()).toMatchObject({ used: 10, reserved: 0 });
    await recordService.deleteRecord(moved);
    expect(unlocked.list(moved)).toBeUndefined();
    expect(unlocked.quota()?.used).toBe(0);
  });

  it('keeps physical, reference and filename metadata out of universal search', async () => {
    const document = documentNamed('Vehicle registration');
    const request: UploadRequest = {
      id: 'private',
      file: file('not-indexed-filename.pdf'),
      target: {
        kind: 'create',
        draft: {
          kind: 'document',
          vaultId: document.vaultId,
          name: 'Searchable title',
          referenceNumber: 'unindexed reference',
          location: 'unindexed drawer',
          notes: 'unindexed notes',
        },
      },
    };
    const created = await finish(request);
    if (!created.ok) throw new Error('Missing receipt');
    const catalog = recordCatalog(sampleVaults, [], recordService.snapshot().records);
    const summary = catalog.get(recordKey(created.value.document));
    expect(summary?.searchText).toContain('searchable title');
    expect(summary?.searchText).not.toMatch(/unindexed|not-indexed-filename/);
  });
});
