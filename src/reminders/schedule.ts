import { isCalendarDate, type LifeRecord, type Reminder } from '@/records/model';
import type { Cadence, OccurrenceHistory, RecordDateField, ReminderTiming } from './types';

const dayMs = 86_400_000;
const utc = (day: string) => new Date(`${day}T00:00:00Z`);
const dayString = (date: Date) =>
  date.getUTCFullYear() >= 1 && date.getUTCFullYear() <= 9999
    ? date.toISOString().slice(0, 10)
    : undefined;

export const addDays = (day: string, count: number) =>
  dayString(new Date(utc(day).getTime() + count * dayMs));

export const addMonths = (day: string, count: number) => {
  const date = utc(day);
  const originalDay = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + count + 1, 0);
  date.setUTCDate(Math.min(originalDay, date.getUTCDate()));
  return dayString(date);
};

export const recordDate = (
  record: LifeRecord | undefined,
): { field: RecordDateField; day: string } | undefined => {
  if (record?.kind === 'document' && record.expiresOn)
    return { field: 'expiry', day: record.expiresOn };
  if ((record?.kind === 'asset' || record?.kind === 'instruction') && record.reviewOn)
    return { field: 'review', day: record.reviewOn };
};

export const timingOf = (reminder: Reminder): ReminderTiming =>
  reminder.timing ?? { kind: 'fixed' };

export type Occurrence = {
  key: string;
  nominalOn: string;
  dueOn: string;
  wakeOn: string;
  snoozedUntil?: string;
  reminder: Reminder;
};

export const isPaused = (reminder: Reminder, source: LifeRecord | undefined) =>
  reminder.timing?.kind === 'relative' && recordDate(source)?.field !== reminder.timing.field;

export const occurrencesFor = (
  reminder: Reminder,
  source: LifeRecord | undefined,
): Occurrence | undefined => {
  const timing = timingOf(reminder);
  let nominalOn: string | null | undefined;
  let identity: string | undefined;
  if (timing.kind === 'relative') {
    const date = recordDate(source);
    if (!date || date.field !== timing.field) return;
    identity = date.day;
    nominalOn =
      timing.unit === 'months'
        ? addMonths(date.day, -timing.lead)
        : addDays(date.day, -timing.lead);
  } else {
    if (reminder.completed) return;
    nominalOn = reminder.nextOn === undefined ? reminder.dueOn : reminder.nextOn;
    identity = nominalOn ?? undefined;
  }
  if (!nominalOn || !identity) return;
  const key = `${reminder.revision ?? 0}/${identity}`;
  if (reminder.history?.some((entry) => entry.key === key)) return;
  const change = reminder.change?.key === key ? reminder.change : undefined;
  const dueOn = change?.dueOn ?? nominalOn;
  const wakeOn = change?.wakeOn && change.wakeOn > dueOn ? change.wakeOn : dueOn;
  return {
    key,
    nominalOn,
    dueOn,
    wakeOn,
    reminder,
    ...(wakeOn > dueOn ? { snoozedUntil: wakeOn } : {}),
  };
};

const monthIndex = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7));
const repeatIndex = (start: string, day: string, cadence: Cadence) =>
  cadence.unit === 'weeks'
    ? Math.floor((utc(day).getTime() - utc(start).getTime()) / (7 * dayMs * cadence.count))
    : Math.floor((monthIndex(day) - monthIndex(start)) / cadence.count);

const repeatAt = (start: string, index: number, cadence: Cadence) =>
  cadence.unit === 'weeks'
    ? addDays(start, index * cadence.count * 7)
    : addMonths(start, index * cadence.count);

const advance = (start: string, occurrence: string, today: string, cadence: Cadence) => {
  const threshold = today > occurrence ? today : occurrence;
  let index = repeatIndex(start, threshold, cadence);
  const candidate = repeatAt(start, index, cadence);
  if (candidate && candidate <= threshold) index++;
  return {
    nextOn: repeatAt(start, index, cadence) ?? null,
    skipped: Math.max(0, index - repeatIndex(start, occurrence, cadence) - 1),
  };
};

export type OccurrenceAction =
  { kind: 'complete' | 'dismiss' | 'delete' } | { kind: 'snooze' | 'reschedule'; day: string };

export const changeOccurrence = (
  occurrence: Occurrence,
  action: OccurrenceAction,
  today: string,
) => {
  const { reminder, key, dueOn, nominalOn } = occurrence;
  if (action.kind === 'snooze' || action.kind === 'reschedule') {
    if (
      !isCalendarDate(action.day) ||
      (action.kind === 'snooze' && (action.day <= today || action.day <= occurrence.wakeOn))
    )
      return undefined;
    return {
      ...reminder,
      change:
        action.kind === 'snooze' ? { key, dueOn, wakeOn: action.day } : { key, dueOn: action.day },
    } satisfies Reminder;
  }
  const timing = timingOf(reminder);
  const recurrence = timing.kind === 'fixed' && timing.repeat;
  const following = recurrence ? advance(reminder.dueOn, nominalOn, today, recurrence) : undefined;
  const outcome =
    action.kind === 'complete' ? 'completed' : action.kind === 'dismiss' ? 'dismissed' : 'deleted';
  const history: OccurrenceHistory = {
    key,
    dueOn,
    actedOn: today,
    outcome,
    note: reminder.note,
    ...(following?.skipped ? { skipped: following.skipped } : {}),
  };
  const schedule = { ...reminder };
  delete schedule.change;
  return {
    ...schedule,
    completed: timing.kind === 'fixed' && !recurrence && action.kind === 'complete',
    history: [...(reminder.history ?? []), history],
    ...(following ? { nextOn: following.nextOn } : {}),
  } satisfies Reminder;
};

export const hasSeries = (reminder: Reminder) =>
  reminder.timing?.kind === 'relative' ||
  (reminder.timing?.kind === 'fixed' && Boolean(reminder.timing.repeat));

export const historyFor = (reminder: Reminder): readonly OccurrenceHistory[] =>
  reminder.history ??
  (reminder.completed
    ? [{ key: 'legacy', dueOn: reminder.dueOn, actedOn: reminder.dueOn, outcome: 'completed' }]
    : []);

export const scheduleLabel = (reminder: Reminder) => {
  const timing = timingOf(reminder);
  if (timing.kind === 'relative')
    return timing.lead === 0
      ? `On the ${timing.field} date`
      : `${timing.lead} ${timing.lead === 1 ? timing.unit.slice(0, -1) : timing.unit} before ${timing.field}`;
  const repeat = timing.repeat;
  if (!repeat) return 'One time';
  if (repeat.unit === 'weeks' && repeat.count === 1) return 'Weekly';
  if (repeat.unit === 'months') {
    if (repeat.count === 1) return 'Monthly';
    if (repeat.count === 3) return 'Quarterly';
    if (repeat.count === 12) return 'Yearly';
  }
  return `Every ${repeat.count} ${repeat.unit}`;
};
