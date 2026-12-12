import {
  recordKey,
  type LifeRecord,
  type RecordRef,
  type RecordSummary,
  type Reminder,
} from '@/records/model';
import type { CredentialFinding } from '@/vault/password-health';
import {
  addDays,
  historyFor,
  isPaused,
  occurrencesFor,
  recordDate,
  type Occurrence,
} from './schedule';
import type { OccurrenceHistory, RecordDateField } from './types';

export type AttentionRow = {
  id: string;
  record: RecordSummary;
  day: string;
  field?: RecordDateField;
  suggestion?: Suggestion;
  occurrences: Occurrence[];
};

export type Suggestion = {
  id: string;
  kind: 'date' | 'packet' | 'password';
  record: RecordSummary;
  reason: string;
  action: string;
  day?: string;
  offerReminder?: true;
};

const compareDay = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const rowOrder = (a: AttentionRow, b: AttentionRow) =>
  compareDay(a.day, b.day) || a.record.name.localeCompare(b.record.name);

export const maintenanceView = (
  records: readonly LifeRecord[],
  reminders: readonly Reminder[],
  catalog: ReadonlyMap<string, RecordSummary>,
  passwordFindings: readonly CredentialFinding[],
  today: string,
  dismissed: ReadonlySet<string>,
) => {
  const sources = new Map(records.map((record) => [recordKey(record), record]));
  const rows = new Map<string, AttentionRow>();
  const byRecord = new Map<string, Occurrence[]>();
  const paused: { reminder: Reminder; record: RecordSummary }[] = [];
  const history: { entry: OccurrenceHistory; reminder: Reminder; record: RecordSummary }[] = [];
  const suggestions: Suggestion[] = [];
  const limit = addDays(today, 30) ?? today;

  const row = (key: string, record: RecordSummary, day: string) => {
    const id = `${key}/${day}`;
    let existing = rows.get(id);
    if (!existing) {
      existing = { id, record, day, occurrences: [] };
      rows.set(id, existing);
    }
    return existing;
  };

  for (const reminder of reminders) {
    const key = recordKey(reminder.record);
    const record = catalog.get(key);
    if (!record) continue;
    const source = sources.get(key);
    const active = occurrencesFor(reminder, source);
    if (active) {
      row(key, record, active.wakeOn).occurrences.push(active);
      const list = byRecord.get(key);
      if (list) list.push(active);
      else byRecord.set(key, [active]);
    } else if (isPaused(reminder, source)) paused.push({ reminder, record });
    for (const entry of historyFor(reminder))
      if (entry.outcome !== 'deleted') history.push({ entry, reminder, record });
  }

  for (const [key, source] of sources) {
    const record = catalog.get(key);
    if (!record) continue;
    const date = recordDate(source);
    if (date) {
      const datedRow = row(key, record, date.day);
      datedRow.field = date.field;
      const id = `date/${source.kind}/${source.id}/${date.day}`;
      if (date.day <= limit && !dismissed.has(id)) {
        const occurrences = byRecord.get(key);
        let offerReminder = false;
        if (date.day >= today) {
          const from = occurrences ? (addDays(date.day, -30) ?? date.day) : date.day;
          offerReminder = !occurrences?.some(
            (entry) =>
              entry.reminder.timing?.kind === 'relative' ||
              (entry.dueOn >= from && entry.dueOn <= date.day),
          );
        }
        datedRow.suggestion = {
          id,
          kind: 'date',
          record,
          day: date.day,
          reason:
            date.field === 'expiry'
              ? date.day < today
                ? 'This document has expired.'
                : 'This document is approaching expiry.'
              : date.day <= today
                ? 'This record is due for review.'
                : 'This record has an upcoming review.',
          action: date.field === 'expiry' ? 'Review renewal' : 'Review record',
          ...(offerReminder ? { offerReminder: true } : {}),
        };
        suggestions.push(datedRow.suggestion);
      }
    }
    if (source.kind === 'emergency-packet') {
      const unavailable = source.members.filter(
        (member) => member.unavailable || !catalog.has(recordKey(member.ref)),
      );
      if (!unavailable.length) continue;
      const id = `packet/${source.id}/${unavailable
        .map(({ id }) => id)
        .sort()
        .join(',')}`;
      if (!dismissed.has(id))
        suggestions.push({
          id,
          kind: 'packet',
          record,
          reason: `${unavailable.length} ${unavailable.length === 1 ? 'selected record is' : 'selected records are'} unavailable in this packet.`,
          action: 'Review packet',
        });
    }
  }

  for (const finding of passwordFindings) {
    const record = catalog.get(recordKey(finding.ref));
    const id = `password/${finding.ref.id}/${[...finding.findings].sort().join(',')}`;
    if (record && !dismissed.has(id))
      suggestions.push({
        id,
        kind: 'password',
        record,
        reason: 'Password health found an issue to review.',
        action: 'Review credential',
      });
  }

  const overdue: AttentionRow[] = [];
  const dueToday: AttentionRow[] = [];
  const upcoming: AttentionRow[] = [];
  const later: AttentionRow[] = [];
  for (const row of rows.values()) {
    const { day } = row;
    if (day < today) overdue.push(row);
    else if (day === today) dueToday.push(row);
    else if (day <= limit) upcoming.push(row);
    else later.push(row);
  }
  return {
    overdue: overdue.sort(rowOrder),
    today: dueToday.sort(rowOrder),
    upcoming: upcoming.sort(rowOrder),
    later: later.sort(rowOrder),
    paused: paused.sort((a, b) => a.record.name.localeCompare(b.record.name)),
    history: history.sort(
      (a, b) =>
        compareDay(b.entry.actedOn, a.entry.actedOn) || compareDay(b.entry.dueOn, a.entry.dueOn),
    ),
    suggestions: suggestions.sort(
      (a, b) =>
        compareDay(a.day ?? '9999', b.day ?? '9999') || a.record.name.localeCompare(b.record.name),
    ),
  };
};

export const attentionLabel = (field: RecordDateField | undefined, day: string, today: string) => {
  if (field === 'expiry')
    return day < today ? 'Expired' : day === today ? 'Expires today' : 'Expires';
  if (field === 'review')
    return day < today ? 'Review overdue' : day === today ? 'Review today' : 'Review due';
  return day < today ? 'Overdue reminder' : 'Reminder';
};

export const relativeCount = (
  reminders: readonly Reminder[],
  ref: RecordRef,
  field: RecordDateField,
) =>
  reminders.filter(
    (entry) =>
      entry.timing?.kind === 'relative' &&
      entry.timing.field === field &&
      recordKey(entry.record) === recordKey(ref),
  ).length;
