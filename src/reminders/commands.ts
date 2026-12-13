import {
  calendarDate,
  isCalendarDate,
  sameRecord,
  toRecordRef,
  type RecordRef,
  type Reminder,
} from '@/records/model';
import type { RecordService } from '@/records/record-service';
import {
  addDays,
  addMonths,
  changeOccurrence,
  hasSeries,
  occurrencesFor,
  recordDate,
  timingOf,
  type Occurrence,
  type OccurrenceAction,
} from './schedule';
import type { ReminderTiming } from './types';

export type ReminderInput = {
  source: RecordRef;
  dueOn: string;
  note: string;
  timing: ReminderTiming;
};

/** Reminder commands for one account's records. Each checks the session signal first. */
export const createReminderCommands = (recordService: RecordService) => {
  const canAct = (signal: AbortSignal | undefined) => signal && !signal.aborted;
  const currentRecord = (ref: RecordRef) =>
    recordService.snapshot().records.find((record) => sameRecord(record, ref));

  const timingKey = (timing: ReminderTiming, day: string, note: string) =>
    timing.kind === 'relative'
      ? `${timing.field}/${timing.lead ? timing.unit : 'days'}/${timing.lead}`
      : `${day}/${timing.repeat?.unit ?? 'once'}/${timing.repeat?.count ?? 0}/${note.toLocaleLowerCase()}`;

  const saveSchedule = (
    signal: AbortSignal | undefined,
    input: ReminderInput,
    previous?: Reminder,
  ) => {
    if (!canAct(signal) || !recordService.hasRecord(input.source))
      return 'This record is no longer available.';
    const { timing, source } = input;
    const sourceDate = recordDate(currentRecord(source));
    const note = input.note.trim();
    let dueOn = input.dueOn;
    if (timing.kind === 'relative') {
      if (
        !Number.isInteger(timing.lead) ||
        timing.lead < 0 ||
        timing.lead > (timing.unit === 'days' ? 365 : 12)
      )
        return 'Enter a lead time up to 365 days or 12 months.';
      if (!sourceDate || sourceDate.field !== timing.field) {
        if (previous?.timing?.kind !== 'relative' || previous.timing.field !== timing.field)
          return 'Set the record date before adding a date-linked reminder.';
        dueOn = previous.dueOn;
      } else {
        dueOn =
          (timing.unit === 'days'
            ? addDays(sourceDate.day, -timing.lead)
            : addMonths(sourceDate.day, -timing.lead)) ?? '';
      }
    } else if (
      timing.repeat &&
      (!Number.isInteger(timing.repeat.count) ||
        timing.repeat.count < 1 ||
        timing.repeat.count > (timing.repeat.unit === 'weeks' ? 52 : 24))
    ) {
      return 'Enter a repeat interval from 1 to 52 weeks or 1 to 24 months.';
    }
    if (!isCalendarDate(dueOn)) return 'Choose a valid reminder date.';
    const key = timingKey(timing, dueOn, note);
    const duplicate = recordService
      .snapshot()
      .reminders.some(
        (other) =>
          other !== previous &&
          sameRecord(source, other.record) &&
          key === timingKey(timingOf(other), other.dueOn, other.note) &&
          (hasSeries(other) || Boolean(occurrencesFor(other, currentRecord(source)))),
      );
    if (duplicate) return 'An identical reminder schedule already exists for this record.';

    const cadenceChanged =
      previous &&
      timingKey(timing, dueOn, '') !== timingKey(timingOf(previous), previous.dueOn, '');
    const reminder: Reminder =
      previous && !cadenceChanged
        ? { ...previous, dueOn, note, timing }
        : {
            id: previous?.id ?? crypto.randomUUID(),
            record: toRecordRef(source),
            dueOn,
            note,
            timing,
            completed: false,
            ...(previous
              ? { revision: (previous.revision ?? 0) + 1, history: previous.history ?? [] }
              : {}),
          };
    const result = recordService.replaceReminder(previous, reminder);
    return result.ok ? undefined : 'This reminder changed. Reopen it and try again.';
  };

  const actOnOccurrence = (
    signal: AbortSignal | undefined,
    selected: Occurrence,
    action: OccurrenceAction,
    today = calendarDate(new Date()),
  ) => {
    const { reminder } = selected;
    if (!canAct(signal) || !recordService.hasRecord(reminder.record))
      return 'This record is no longer available.';
    const current = occurrencesFor(reminder, currentRecord(reminder.record));
    if (current?.key !== selected.key || current.dueOn !== selected.dueOn)
      return 'This occurrence changed. Reopen it and try again.';
    if (action.kind === 'delete' && !hasSeries(reminder)) return deleteSchedule(signal, reminder);
    const next = changeOccurrence(current, action, today);
    if (!next)
      return action.kind === 'snooze'
        ? 'Choose a date after today and the current reminder date.'
        : 'Choose a valid reminder date.';
    const result = recordService.replaceReminder(reminder, next);
    return result.ok ? undefined : 'This reminder changed. Reopen it and try again.';
  };

  const deleteSchedule = (signal: AbortSignal | undefined, reminder: Reminder) => {
    if (!canAct(signal)) return 'This reminder is no longer available.';
    return recordService.replaceReminder(reminder).ok
      ? undefined
      : 'This reminder changed. Reopen it and try again.';
  };

  return { saveSchedule, actOnOccurrence, deleteSchedule };
};

export type ReminderCommands = ReturnType<typeof createReminderCommands>;
