import * as React from 'react';
import { BellIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  HistoryDetails,
  OccurrenceDetails,
  PausedActions,
  ReminderActions,
} from '@/reminders/ReminderActions';
import { ReminderDialog } from '@/reminders/ReminderEditor';
import {
  historyFor,
  isPaused,
  occurrencesFor,
  recordDate,
  scheduleLabel,
} from '@/reminders/schedule';
import { useToday } from '@/reminders/use-maintenance';
import { useConnectedRecords } from './connected-records';
import { sameRecord, type RecordRef } from './model';

export const RecordReminders = ({ source }: { source: RecordRef }) => {
  const { data } = useConnectedRecords();
  const today = useToday();
  const labelId = React.useId();
  const record = data.records.find((entry) => sameRecord(entry, source));
  const date = recordDate(record);
  const reminders = data.reminders.filter((entry) => sameRecord(entry.record, source));
  const active = reminders
    .flatMap((reminder) => {
      const item = occurrencesFor(reminder, record);
      return item ? [item] : [];
    })
    .sort((a, b) => a.wakeOn.localeCompare(b.wakeOn));
  const paused = reminders.filter((reminder) => isPaused(reminder, record));
  const history = reminders.flatMap((reminder) =>
    historyFor(reminder)
      .filter(({ outcome }) => outcome !== 'deleted')
      .map((entry) => ({ entry, reminder })),
  );

  return (
    <section aria-labelledby={labelId} className="rounded-md border border-divider bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <BellIcon className="size-5 text-link" aria-hidden />
          <h2 id={labelId} tabIndex={-1} className="font-semibold">
            Reminders
          </h2>
        </div>
        <div className="flex flex-wrap gap-2">
          {date && (
            <ReminderDialog
              source={source}
              follow
              trigger={<Button variant="ghost">Remind before {date.field}</Button>}
            />
          )}
          <ReminderDialog source={source} />
        </div>
      </div>
      {active.length ? (
        <ul className="divide-y divide-divider border-t border-divider">
          {active.map((item) => (
            <li
              key={`${item.reminder.id}/${item.key}`}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5"
            >
              <OccurrenceDetails occurrence={item} today={today} />
              <ReminderActions occurrence={item} today={today} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 pb-4 text-sm text-muted-foreground sm:px-5">No active reminders.</p>
      )}
      {paused.length > 0 && (
        <ul
          aria-label="Paused reminders"
          className="divide-y divide-divider border-t border-divider"
        >
          {paused.map((reminder) => (
            <li
              key={reminder.id}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5"
            >
              <div>
                <p className="font-medium">{reminder.note || scheduleLabel(reminder)}</p>
                <p className="text-sm text-muted-foreground">
                  Paused · The source date was cleared.
                </p>
              </div>
              <PausedActions reminder={reminder} />
            </li>
          ))}
        </ul>
      )}
      {history.length > 0 && (
        <details className="border-t border-divider px-4 py-2 sm:px-5">
          <summary className="min-h-10 cursor-pointer py-2 text-sm">Reminder history</summary>
          <ul className="space-y-2 pb-2">
            {history
              .sort(
                (a, b) =>
                  b.entry.actedOn.localeCompare(a.entry.actedOn) ||
                  b.entry.dueOn.localeCompare(a.entry.dueOn),
              )
              .map(({ entry, reminder }) => (
                <li key={`${reminder.id}/${entry.key}`}>
                  <HistoryDetails entry={entry} reminder={reminder} />
                </li>
              ))}
          </ul>
        </details>
      )}
    </section>
  );
};
