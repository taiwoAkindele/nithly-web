import * as React from 'react';
import { Link } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/layouts/page-header';
import { useConnectedRecords } from '@/records/connected-records';
import { displayDate, recordLabels } from '@/records/model';
import { RecordIcon } from '@/records/record-summary';
import {
  HistoryDetails,
  LinkedRecord,
  OccurrenceDetails,
  PausedActions,
  ReminderActions,
} from '@/reminders/ReminderActions';
import { ReminderDialog } from '@/reminders/ReminderEditor';
import { SuggestionActions } from '@/reminders/SuggestionActions';
import { attentionLabel, type AttentionRow, type Suggestion } from '@/reminders/maintenance';
import { scheduleLabel } from '@/reminders/schedule';
import { useMaintenance } from '@/reminders/use-maintenance';

const pageSize = 15;
const Pages = <T,>({
  entries,
  render,
  label,
}: {
  entries: T[];
  render: (entry: T) => React.ReactNode;
  label: string;
}) => {
  const [page, setPage] = React.useState(0);
  const pages = Math.ceil(entries.length / pageSize);
  const current = Math.max(0, Math.min(page, pages - 1));
  return (
    <>
      <ul aria-label={label} className="divide-y divide-divider">
        {entries.slice(current * pageSize, (current + 1) * pageSize).map(render)}
      </ul>
      {pages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-divider px-4 py-3">
          <p className="text-sm text-muted-foreground" role="status">
            Page {current + 1} of {pages}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={current === 0}
              onClick={() => setPage(current - 1)}
            >
              Previous
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={current + 1 >= pages}
              onClick={() => setPage(current + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </>
  );
};

const Group = ({
  title,
  rows,
  today,
  dismiss,
}: {
  title: string;
  rows: AttentionRow[];
  today: string;
  dismiss: (suggestion: Suggestion) => void;
}) => {
  const id = React.useId();
  if (!rows.length) return null;
  return (
    <section aria-labelledby={id} className="min-w-0 rounded-md border border-divider bg-surface">
      <h2 id={id} tabIndex={-1} className="border-b border-divider px-4 py-3 font-semibold sm:px-5">
        {title}
      </h2>
      <Pages
        entries={rows}
        label={`${title} actions`}
        render={(row) => {
          const { record, day, field, occurrences, suggestion } = row;
          return (
            <li key={row.id} className="space-y-3 px-4 py-3 sm:px-5">
              <div className="flex items-start gap-3">
                <RecordIcon kind={record.presentation} />
                <div className="min-w-0">
                  <LinkedRecord source={record.ref} className="wrap-anywhere font-semibold">
                    {record.name}
                  </LinkedRecord>
                  <p className="wrap-anywhere text-sm text-muted-foreground">
                    {recordLabels[record.presentation]} · {record.vaultName} ·{' '}
                    {attentionLabel(field, day, today)}{' '}
                    <time dateTime={day}>{displayDate(day)}</time>
                  </p>
                </div>
              </div>
              {occurrences.length > 0 && (
                <ul className="divide-y divide-divider border-t border-divider">
                  {occurrences.map((occurrence) => (
                    <li
                      key={`${occurrence.reminder.id}/${occurrence.key}`}
                      className="flex flex-wrap items-center justify-between gap-2 py-2"
                    >
                      <OccurrenceDetails occurrence={occurrence} today={today} />
                      <ReminderActions occurrence={occurrence} today={today} />
                    </li>
                  ))}
                </ul>
              )}
              {suggestion && <SuggestionActions suggestion={suggestion} dismiss={dismiss} />}
            </li>
          );
        }}
      />
    </section>
  );
};

export const RemindersPage = () => {
  const { ready, failed } = useConnectedRecords();
  const { view, today, dismiss } = useMaintenance();
  // History stays unrendered until its section is opened.
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const general = view.suggestions.filter(({ kind }) => kind !== 'date');
  const groups = [
    ['Overdue', view.overdue],
    ['Today', view.today],
    ['Upcoming', view.upcoming],
    ['Later', view.later],
  ] as const;
  return (
    <>
      <PageHeader
        title="Reminders"
        description="Manage renewals, reviews and reminders linked to your records."
        action={
          <div className="flex flex-wrap gap-2">
            <ReminderDialog trigger={<Button disabled={!ready || failed}>Add reminder</Button>} />
            <Button asChild variant="ghost">
              <Link to="/account/reminder-notifications">Notification preferences</Link>
            </Button>
          </div>
        }
      />
      {failed ? (
        <Alert title="Reminders couldn’t load" variant="danger" />
      ) : !ready ? (
        <p role="status">Loading reminders…</p>
      ) : (
        <div className="grid gap-4">
          {groups.map(([title, rows]) => (
            <Group key={title} {...{ title, rows, today, dismiss }} />
          ))}
          {view.paused.length > 0 && (
            <section
              aria-labelledby="paused-schedules"
              className="rounded-md border border-divider bg-surface"
            >
              <h2 id="paused-schedules" className="border-b border-divider px-4 py-3 font-semibold">
                Paused
              </h2>
              <Pages
                label="Paused schedules"
                entries={view.paused}
                render={({ reminder, record }) => (
                  <li
                    key={reminder.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-4"
                  >
                    <div className="min-w-0">
                      <LinkedRecord className="wrap-anywhere font-medium" source={record.ref}>
                        {record.name}
                      </LinkedRecord>
                      <p className="text-sm text-muted-foreground">
                        {scheduleLabel(reminder)} · The source date was cleared.
                      </p>
                    </div>
                    <PausedActions reminder={reminder} />
                  </li>
                )}
              />
            </section>
          )}
          {general.length > 0 && (
            <section
              aria-labelledby="maintenance-suggestions"
              className="rounded-md border border-divider bg-surface"
            >
              <h2
                id="maintenance-suggestions"
                className="border-b border-divider px-4 py-3 font-semibold"
              >
                Maintenance suggestions
              </h2>
              <Pages
                entries={general}
                label="Maintenance suggestions"
                render={(suggestion) => (
                  <li key={suggestion.id} className="space-y-2 p-4">
                    <p className="wrap-anywhere font-medium">{suggestion.record.name}</p>
                    <SuggestionActions suggestion={suggestion} dismiss={dismiss} />
                  </li>
                )}
              />
            </section>
          )}
          {view.history.length > 0 && (
            <details
              className="rounded-md border border-divider bg-surface"
              onToggle={(event) => setHistoryOpen(event.currentTarget.open)}
            >
              <summary className="min-h-11 cursor-pointer px-4 py-3 font-semibold">
                Completed and dismissed
              </summary>
              {historyOpen && (
                <Pages
                  entries={view.history}
                  label="Reminder history"
                  render={({ entry, record, reminder }) => (
                    <li key={`${reminder.id}/${entry.key}`} className="px-4 py-3">
                      <LinkedRecord source={record.ref} className="wrap-anywhere font-medium">
                        {record.name}
                      </LinkedRecord>
                      <HistoryDetails entry={entry} reminder={reminder} />
                    </li>
                  )}
                />
              )}
            </details>
          )}
          {groups.every(([, rows]) => !rows.length) && !view.paused.length && !general.length && (
            <p className="rounded-md border border-divider p-4 text-muted-foreground">
              Add a reminder when there’s a record you want to revisit.
            </p>
          )}
        </div>
      )}
    </>
  );
};
