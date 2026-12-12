import { describe, expect, it } from 'vitest';
import type { DocumentRecord, Reminder } from '@/records/model';
import {
  addMonths,
  changeOccurrence,
  isPaused,
  occurrencesFor,
  scheduleLabel,
  type Occurrence,
} from './schedule';

const ref = { kind: 'document', id: 'doc-1', vaultId: 'vault-1' } as const;

const passport = (expiresOn?: string): DocumentRecord => ({
  kind: 'document',
  id: ref.id,
  vaultId: ref.vaultId,
  name: 'Sample passport',
  ...(expiresOn ? { expiresOn } : {}),
});

const reminder = (fields: Partial<Reminder> = {}): Reminder => ({
  id: 'reminder-1',
  record: ref,
  dueOn: '2026-01-31',
  note: 'Renew',
  completed: false,
  ...fields,
});

const current = (entry: Reminder, source = passport()): Occurrence => {
  const occurrence = occurrencesFor(entry, source);
  if (!occurrence) throw new Error('Expected an active occurrence');
  return occurrence;
};

describe('reminder schedules', () => {
  it('keeps month-end dates inside the shorter month', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28');
  });

  it('completes a one-time reminder and records it in history', () => {
    const once = reminder();
    const next = changeOccurrence(current(once), { kind: 'complete' }, '2026-02-01');

    expect(next?.completed).toBe(true);
    expect(next?.history).toEqual([
      expect.objectContaining({ dueOn: '2026-01-31', outcome: 'completed', actedOn: '2026-02-01' }),
    ]);
    expect(next && occurrencesFor(next, passport())).toBeUndefined();
  });

  it('advances a monthly series past missed occurrences without ending it', () => {
    const monthly = reminder({ timing: { kind: 'fixed', repeat: { unit: 'months', count: 1 } } });
    const next = changeOccurrence(current(monthly), { kind: 'complete' }, '2026-04-10');

    expect(next?.completed).toBe(false);
    expect(next?.nextOn).toBe('2026-04-30');
    expect(next?.history?.[0]?.skipped).toBe(2);
    expect(next && occurrencesFor(next, passport())?.dueOn).toBe('2026-04-30');
    expect(scheduleLabel(monthly)).toBe('Monthly');
  });

  it('follows the record date, and pauses when that date is cleared', () => {
    const linked = reminder({
      timing: { kind: 'relative', field: 'expiry', unit: 'days', lead: 30 },
    });

    expect(occurrencesFor(linked, passport('2026-06-30'))?.dueOn).toBe('2026-05-31');
    expect(occurrencesFor(linked, passport('2026-09-15'))?.dueOn).toBe('2026-08-16');
    expect(scheduleLabel(linked)).toBe('30 days before expiry');

    expect(occurrencesFor(linked, passport())).toBeUndefined();
    expect(isPaused(linked, passport())).toBe(true);
  });

  it('snoozes only to a later day and keeps the original due date', () => {
    const once = reminder();
    const occurrence = current(once);

    expect(
      changeOccurrence(occurrence, { kind: 'snooze', day: '2026-01-31' }, '2026-01-30'),
    ).toBeUndefined();

    const snoozed = changeOccurrence(
      occurrence,
      { kind: 'snooze', day: '2026-02-07' },
      '2026-01-30',
    );
    const after = snoozed && occurrencesFor(snoozed, passport());
    expect(after).toMatchObject({
      dueOn: '2026-01-31',
      wakeOn: '2026-02-07',
      snoozedUntil: '2026-02-07',
    });
  });
});
