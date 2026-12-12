import * as React from 'react';
import {
  BellRingIcon,
  CalendarDaysIcon,
  FilePlus2Icon,
  FolderHeartIcon,
  PackagePlusIcon,
  PinIcon,
  HistoryIcon,
  KeyRoundIcon,
  NotebookPenIcon,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { useProfile } from '@/auth/session';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { GlobalSearch } from '@/layouts/global-search';
import { PageHeader } from '@/layouts/page-header';
import { CreateCredential } from '@/pages/vaults/item-dialog';
import { useConnectedRecords } from '@/records/connected-records';
import {
  calendarDate,
  credentialRef,
  displayDate,
  instructionsPath,
  packetsPath,
  recordEvents,
  recordKey,
  recordPath,
  type RecordEvent,
  type RecordSummary,
} from '@/records/model';
import { RecordDialog } from '@/records/record-form';
import { RecordIcon, SummaryLink } from '@/records/record-summary';

const eventLabel = (kind: RecordEvent['kind'], day: string, today: string) => {
  if (kind === 'expiry')
    return day < today ? 'Expired' : day === today ? 'Expires today' : 'Expires';
  if (kind === 'review')
    return day < today ? 'Review overdue' : day === today ? 'Review today' : 'Review due';
  return day < today ? 'Overdue reminder' : 'Reminder';
};

const EventSection = ({
  title,
  id,
  icon: Icon,
  events,
  empty,
  today,
}: {
  title: string;
  id: string;
  icon: typeof CalendarDaysIcon;
  events: RecordEvent[];
  empty: string;
  today: string;
}) => (
  <section aria-labelledby={id} className="min-w-0 rounded-md border border-divider bg-surface">
    <div className="flex items-center gap-2.5 p-4 sm:p-5">
      <Icon className="size-5 text-link" aria-hidden />
      <h2 id={id} className="font-semibold">
        {title}
      </h2>
    </div>
    {events.length ? (
      <ul className="divide-y divide-divider border-t border-divider">
        {events.map(({ record, day, kind, reminder }) => (
          <li key={`${recordKey(record.ref)}/${day}`}>
            <Link
              to={recordPath(record.ref)}
              className="flex min-h-16 items-start gap-3 rounded-md px-4 py-3 text-foreground no-underline hover:bg-hover sm:px-5"
            >
              <RecordIcon kind={record.presentation} />
              <span className="min-w-0 flex-1">
                <span className="block break-words font-medium">{record.name}</span>
                <span className="block break-words text-sm text-muted-foreground">
                  {eventLabel(kind, day, today)}
                  <span aria-hidden> · </span>
                  <time dateTime={day}>{displayDate(day)}</time>
                </span>
                {reminder && (kind !== 'reminder' || reminder.note) && (
                  <span className="block break-words text-sm text-muted-foreground">
                    {kind !== 'reminder' ? 'Reminder set' : ''}
                    {kind !== 'reminder' && reminder.note ? ' · ' : ''}
                    {reminder.note}
                  </span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    ) : (
      <p className="px-4 pb-5 text-sm text-muted-foreground sm:px-5">{empty}</p>
    )}
  </section>
);

const RecordSection = ({
  title,
  id,
  icon: Icon,
  records,
  empty,
}: {
  title: string;
  id: string;
  icon: typeof PinIcon;
  records: RecordSummary[];
  empty: string;
}) => (
  <section aria-labelledby={id} className="min-w-0 rounded-md border border-divider bg-surface">
    <div className="flex items-center gap-2.5 p-4 sm:p-5">
      <Icon className="size-5 text-link" aria-hidden />
      <h2 id={id} className="font-semibold">
        {title}
      </h2>
    </div>
    {records.length ? (
      <ul className="divide-y divide-divider border-t border-divider px-2">
        {records.map((record) => (
          <li key={recordKey(record.ref)}>
            <SummaryLink record={record} />
          </li>
        ))}
      </ul>
    ) : (
      <p className="px-4 pb-5 text-sm text-muted-foreground sm:px-5">{empty}</p>
    )}
  </section>
);

const useToday = () => {
  const [today, setToday] = React.useState(() => calendarDate(new Date()));
  React.useEffect(() => {
    const update = () => setToday(calendarDate(new Date()));
    const timer = window.setInterval(update, 60_000);
    window.addEventListener('focus', update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', update);
    };
  }, []);
  return today;
};

export const OverviewPage = () => {
  const { name } = useProfile();
  const navigate = useNavigate();
  const { data, catalog, ready, failed, passwordFindings } = useConnectedRecords();
  const today = useToday();
  const events = recordEvents(data.records, data.reminders, catalog);
  const pinned = data.pinned
    .map((ref) => catalog.get(recordKey(ref)))
    .filter((record) => record !== undefined);
  const recent = data.recent
    .map((ref) => catalog.get(recordKey(ref)))
    .filter((record) => record !== undefined);

  return (
    <>
      <PageHeader
        title="Life Overview"
        description={`Good to see you, ${name.split(' ')[0] ?? name}.`}
        badge={
          <span className="rounded-md border border-divider px-2 py-1 text-xs text-muted-foreground">
            Demo · synthetic data
          </span>
        }
      />

      <div className="space-y-6">
        <section aria-label="Find or add information" className="space-y-3">
          <GlobalSearch prominent />
          <div className="flex flex-wrap gap-2">
            <RecordDialog
              kind="document"
              onSaved={(record) => {
                void navigate(recordPath(record));
              }}
              trigger={
                <Button disabled={!ready}>
                  <FilePlus2Icon aria-hidden /> Add document
                </Button>
              }
            />
            <CreateCredential
              onSaved={(item) => {
                void navigate(recordPath(credentialRef(item)));
              }}
              trigger={
                <Button variant="secondary" disabled={!ready}>
                  <KeyRoundIcon aria-hidden /> Add credential
                </Button>
              }
            />
            <CreateCredential
              initialTemplate="secure-note"
              onSaved={(item) => {
                void navigate(recordPath(credentialRef(item)));
              }}
              trigger={
                <Button variant="secondary" disabled={!ready}>
                  <NotebookPenIcon aria-hidden /> Add secure note
                </Button>
              }
            />
            <RecordDialog
              kind="asset"
              onSaved={(record) => {
                void navigate(recordPath(record));
              }}
              trigger={
                <Button variant="secondary" disabled={!ready}>
                  <PackagePlusIcon aria-hidden /> Add asset
                </Button>
              }
            />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="secondary" disabled={!ready || failed}>
                  <FolderHeartIcon aria-hidden /> Prepare
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem asChild>
                  <Link to={`${instructionsPath}/new`}>New personal instruction</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to={`${packetsPath}/new`}>New emergency packet</Link>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </section>

        {failed ? (
          <Alert title="Your records couldn’t load" variant="danger" />
        ) : !ready ? (
          <p role="status" className="text-muted-foreground">
            Loading your records…
          </p>
        ) : (
          <>
            {passwordFindings.length > 0 && (
              <section
                aria-label="Password health"
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-divider bg-surface p-4 sm:p-5"
              >
                <div>
                  <h2 className="font-semibold">Password health</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {passwordFindings.length}{' '}
                    {passwordFindings.length === 1 ? 'credential' : 'credentials'} to review
                  </p>
                </div>
                <Button asChild variant="secondary">
                  <Link to="/passwords/review">Review passwords</Link>
                </Button>
              </section>
            )}
            <div className="grid items-start gap-4 md:grid-cols-2">
              <EventSection
                id="home-attention"
                title="Needs attention"
                icon={BellRingIcon}
                events={events.filter(({ day }) => day <= today)}
                today={today}
                empty="Nothing needs your attention today."
              />
              <EventSection
                id="home-upcoming"
                title="Upcoming"
                icon={CalendarDaysIcon}
                events={events.filter(({ day }) => day > today)}
                today={today}
                empty="No upcoming expiry dates, reviews or reminders."
              />
            </div>
            <div className="grid items-start gap-4 md:grid-cols-2">
              <RecordSection
                id="home-pinned"
                title="Pinned"
                icon={PinIcon}
                records={pinned}
                empty="Pin a record to keep it handy."
              />
              <RecordSection
                id="home-recent"
                title="Recently accessed"
                icon={HistoryIcon}
                records={recent}
                empty="Records you open will appear here."
              />
            </div>
          </>
        )}
      </div>
    </>
  );
};
