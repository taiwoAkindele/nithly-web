import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attachmentService } from '@/attachments/attachment-service';
import type { UploadTarget } from '@/attachments/model';
import {
  recordCatalog,
  recordKey,
  type DocumentRecord,
  type LifeRecord,
  type Reminder,
} from '@/records/model';
import { recordService, resetRecordsPlaceholder } from '@/records/record-service';
import { sampleVaults } from '@/sample/workspace';
import { resetVaultsPlaceholder } from '@/vault/vault-service';
import { actOnOccurrence, deleteSchedule, saveSchedule } from './commands';
import { maintenanceView } from './maintenance';
import { occurrencesFor } from './schedule';
import { useToday } from './use-maintenance';

const documentNamed = (name: string): DocumentRecord => {
  const document = recordService.snapshot().records.find((record) => record.name === name);
  if (document?.kind !== 'document') throw new Error('Expected a sample document');
  return document;
};
const reminderNamed = (note: string): Reminder => {
  const reminder = recordService.snapshot().reminders.find((entry) => entry.note === note);
  if (!reminder) throw new Error('Expected a reminder');
  return reminder;
};
const occurrence = (note: string, record: LifeRecord) => {
  const current = occurrencesFor(reminderNamed(note), record);
  if (!current) throw new Error('Expected an active occurrence');
  return current;
};
const viewOn = (today: string) => {
  const { records, reminders } = recordService.snapshot();
  return maintenanceView(
    records,
    reminders,
    recordCatalog(sampleVaults, [], records),
    [],
    today,
    new Set(),
  );
};
const expires = { kind: 'relative', field: 'expiry', unit: 'days', lead: 0 } as const;

beforeEach(() => {
  resetVaultsPlaceholder();
  resetRecordsPlaceholder();
});
afterEach(() => vi.useRealTimers());

describe('maintenance acceptance regressions', () => {
  it('refreshes today at local midnight without a focus event', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2028, 1, 28, 23, 59, 59, 500));
    const { result, unmount } = renderHook(useToday);
    expect(result.current).toBe('2028-02-28');
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current).toBe('2028-02-29');
    unmount();
  });

  it('merges distinct schedules into a passport event and pauses and restores a relative reminder', async () => {
    const doc = documentNamed('Travel passport');
    const signal = new AbortController().signal;
    const date = '2028-02-29';
    await recordService.saveRecord({ ...doc, expiresOn: date }, doc.id);
    expect(
      saveSchedule(signal, { source: doc, timing: expires, dueOn: '', note: 'Renew passport' }),
    ).toBeUndefined();
    expect(
      saveSchedule(signal, { source: doc, timing: expires, dueOn: '', note: 'Duplicate' }),
    ).toMatch(/identical/);
    expect(
      saveSchedule(signal, {
        source: doc,
        timing: { kind: 'fixed' },
        dueOn: date,
        note: 'Appointment',
      }),
    ).toBeUndefined();
    const row = viewOn(date).today.find(({ id }) => id === recordKey(doc) + '/' + date);
    expect(row).toMatchObject({ field: 'expiry', suggestion: { kind: 'date' } });
    expect(row?.suggestion?.offerReminder).toBeUndefined();
    expect(row?.occurrences).toHaveLength(2);
    const due = occurrence('Renew passport', documentNamed(doc.name));
    expect(actOnOccurrence(signal, due, { kind: 'complete' }, date)).toBeUndefined();
    expect(documentNamed(doc.name).expiresOn).toBe(date);
    const withoutDate = { ...doc };
    delete withoutDate.expiresOn;
    await recordService.saveRecord(withoutDate, doc.id);
    expect(viewOn(date).paused.map(({ reminder }) => reminder.note)).toContain('Renew passport');
    await recordService.saveRecord({ ...doc, expiresOn: '2029-02-28' }, doc.id);
    expect(occurrence('Renew passport', documentNamed(doc.name)).dueOn).toBe('2029-02-28');
    expect(actOnOccurrence(signal, due, { kind: 'complete' }, date)).toMatch(/changed/);
    await recordService.saveRecord({ ...doc, expiresOn: date }, doc.id);
    expect(
      occurrencesFor(reminderNamed('Renew passport'), documentNamed(doc.name)),
    ).toBeUndefined();
  });

  it('keeps the recurrence anchor through snooze, reschedule and late completion', async () => {
    const vaultId = documentNamed('Travel passport').vaultId;
    const result = await recordService.saveRecord({
      kind: 'instruction',
      name: 'Review routine',
      content: '',
      reviewOn: '2028-01-31',
      vaultId,
    });
    if (!result.ok) throw new Error('Expected an instruction');
    const source = result.value;
    const signal = new AbortController().signal;
    const timing = { kind: 'fixed', repeat: { unit: 'months', count: 1 } } as const;
    const note = 'Review';
    expect(saveSchedule(signal, { source, timing, dueOn: '2028-01-31', note })).toBeUndefined();
    expect(
      actOnOccurrence(signal, occurrence(note, source), { kind: 'complete' }, '2028-01-31'),
    ).toBeUndefined();
    expect(occurrence(note, source).dueOn).toBe('2028-02-29');
    expect(
      actOnOccurrence(
        signal,
        occurrence(note, source),
        { kind: 'snooze', day: '2028-03-06' },
        '2028-02-29',
      ),
    ).toBeUndefined();
    expect(occurrence(note, source)).toMatchObject({ dueOn: '2028-02-29', wakeOn: '2028-03-06' });
    expect(
      actOnOccurrence(
        signal,
        occurrence(note, source),
        { kind: 'reschedule', day: '2028-03-10' },
        '2028-03-06',
      ),
    ).toBeUndefined();
    expect(
      actOnOccurrence(signal, occurrence(note, source), { kind: 'complete' }, '2028-05-03'),
    ).toBeUndefined();
    const schedule = reminderNamed(note);
    expect(schedule).toMatchObject({
      dueOn: '2028-01-31',
      nextOn: '2028-05-31',
      timing,
      completed: false,
    });
    expect(schedule.history).toEqual([
      expect.objectContaining({ outcome: 'completed', dueOn: '2028-01-31' }),
      expect.objectContaining({ outcome: 'completed', dueOn: '2028-03-10', skipped: 2 }),
    ]);
    expect(recordService.snapshot().records.find(({ id }) => id === source.id)).toMatchObject({
      reviewOn: '2028-01-31',
    });
  });

  it('carries reminders on move, flags unavailable packet entries, and rejects invalidated actions', async () => {
    const source = documentNamed('Travel passport');
    const vault = sampleVaults.find(({ id }) => id !== source.vaultId)!;
    const controller = new AbortController();
    const input = { source, timing: expires, dueOn: '', note: 'Check passport' };
    expect(saveSchedule(controller.signal, input)).toBeUndefined();
    const before = occurrence(input.note, source);
    await recordService.saveRecord({
      kind: 'emergency-packet',
      name: 'Travel packet',
      purpose: '',
      vaultId: source.vaultId,
      members: [{ id: 'passport-entry', ref: source }],
    });
    expect((await recordService.moveRecord(source, vault.id)).ok).toBe(true);
    const moved = documentNamed(source.name);
    expect(reminderNamed(input.note).record.vaultId).toBe(vault.id);
    expect(viewOn('2026-12-12').suggestions.some(({ kind }) => kind === 'packet')).toBe(true);
    expect(actOnOccurrence(controller.signal, before, { kind: 'complete' })).toMatch(
      /no longer available/,
    );
    const current = occurrence(input.note, moved);
    controller.abort();
    expect(actOnOccurrence(controller.signal, current, { kind: 'complete' })).toMatch(
      /no longer available/,
    );
    expect(saveSchedule(controller.signal, { ...input, source: moved })).toMatch(
      /no longer available/,
    );
    expect(deleteSchedule(controller.signal, current.reminder)).toMatch(/no longer available/);
    await recordService.deleteRecord(moved);
    expect(recordService.snapshot().reminders).toEqual([]);
  });

  it('preserves insurance reminder history through independent renewal and file replacement', async () => {
    vi.useFakeTimers();
    const document = documentNamed('Household insurance schedule');
    const note = 'Renew insurance';
    const controller = new AbortController();
    const scope = attachmentService.open(controller.signal);
    const finish = async (target: UploadTarget, name: string) => {
      const promise = scope.transfer(
        {
          id: crypto.randomUUID(),
          file: { name, size: 20, type: 'application/pdf', lastModified: 0 },
          target,
        },
        controller.signal,
        () => undefined,
      );
      await vi.runAllTimersAsync();
      const result = await promise;
      if (!result.ok) throw new Error(result.error);
      return result.value;
    };
    try {
      const receipt = await finish({ kind: 'attach', document }, 'policy.pdf');
      const old = scope.replacement(document, receipt.attachmentId)!;
      expect(
        saveSchedule(controller.signal, { source: document, timing: expires, dueOn: '', note }),
      ).toBeUndefined();
      const found = occurrence(note, document);
      expect(
        actOnOccurrence(controller.signal, found, { kind: 'complete' }, found.dueOn),
      ).toBeUndefined();
      expect(documentNamed(document.name).expiresOn).toBe(document.expiresOn);
      await finish(
        {
          kind: 'replace',
          document,
          attachmentId: receipt.attachmentId,
          expectedVersionId: old.expectedVersionId,
        },
        'renewed.pdf',
      );
      expect(scope.list(document)?.attachments[0]?.versions.map(({ number }) => number)).toEqual([
        2, 1,
      ]);
      await recordService.saveRecord({ ...document, expiresOn: '2030-02-28' }, document.id);
      expect(occurrence(note, documentNamed(document.name)).dueOn).toBe('2030-02-28');
      expect(reminderNamed(note).history).toHaveLength(1);
    } finally {
      controller.abort();
    }
  });
});
