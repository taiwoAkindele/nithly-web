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
import { useSignedIn } from '@/auth/session';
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
  credentialRef,
  displayDate,
  instructionsPath,
  packetsPath,
  recordKey,
  recordPath,
  type RecordSummary,
} from '@/records/model';
import { RecordDialog } from '@/records/record-form';
import { RecordIcon, SummaryLink } from '@/records/record-summary';
import { attentionLabel, type AttentionRow } from '@/reminders/maintenance';
import { useMaintenance } from '@/reminders/use-maintenance';
import { needsSharingAttention } from '@/sharing/impact';
import { GettingStarted } from './getting-started';

const attentionPreviewSize = 8;

const attentionPreview = (first: AttentionRow[], second: AttentionRow[]) => ({
  rows: [
    ...first.slice(0, attentionPreviewSize),
    ...second.slice(0, Math.max(0, attentionPreviewSize - first.length)),
  ],
  total: first.length + second.length,
});

const reminderLine = ({ field, occurrences }: AttentionRow) => {
  const note = occurrences.find((occurrence) => occurrence.reminder.note)?.reminder.note;
  if (!field) return note;
  if (!occurrences.length) return undefined;
  return note ? `Reminder set · ${note}` : 'Reminder set';
};

const EventSection = ({
  title,
  id,
  icon: Icon,
  rows,
  total,
  empty,
  today,
}: {
  title: string;
  id: string;
  icon: typeof CalendarDaysIcon;
  rows: AttentionRow[];
  total: number;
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
    {rows.length ? (
      <ul className="divide-y divide-divider border-t border-divider">
        {rows.map((row) => {
          const { record, day, field } = row;
          const detail = reminderLine(row);
          return (
            <li key={row.id}>
              <Link
                to={recordPath(record.ref)}
                className="group flex min-h-16 items-start gap-3 rounded-md px-4 py-3 text-foreground no-underline hover:bg-hover sm:px-5"
              >
                <RecordIcon kind={record.presentation} />
                <span className="min-w-0 flex-1">
                  <span className="block wrap-anywhere font-medium">{record.name}</span>
                  <span className="block wrap-anywhere text-sm text-muted-foreground group-hover:text-foreground">
                    {attentionLabel(field, day, today)}
                    <span aria-hidden> · </span>
                    <time dateTime={day}>{displayDate(day)}</time>
                  </span>
                  {detail && (
                    <span className="block wrap-anywhere text-sm text-muted-foreground group-hover:text-foreground">
                      {detail}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    ) : (
      <p className="px-4 pb-5 text-sm text-muted-foreground sm:px-5">{empty}</p>
    )}
    {total > rows.length && (
      <p className="border-t border-divider px-4 py-3 text-sm text-muted-foreground sm:px-5">
        Showing {rows.length} of {total} items
      </p>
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

export const OverviewPage = () => {
  const {
    accountId,
    profile: { name },
  } = useSignedIn();
  const navigate = useNavigate();
  const { data, catalog, ready, failed, passwordFindings } = useConnectedRecords();
  const { view, today } = useMaintenance();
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
        {needsSharingAttention(accountId) && (
          <Alert title="Sharing needs attention" variant="warning">
            <Link to="/people">Review invitations and recipient readiness in People</Link>
          </Alert>
        )}
        <GettingStarted />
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
            {/* Both previews lead to the same page, so they share one link to it. */}
            <div className="space-y-3">
              <div className="grid items-start gap-4 md:grid-cols-2">
                <EventSection
                  id="home-attention"
                  title="Needs attention"
                  icon={BellRingIcon}
                  {...attentionPreview(view.overdue, view.today)}
                  today={today}
                  empty="Nothing needs your attention today."
                />
                <EventSection
                  id="home-upcoming"
                  title="Upcoming"
                  icon={CalendarDaysIcon}
                  {...attentionPreview(view.upcoming, view.later)}
                  today={today}
                  empty="No upcoming expiry dates, reviews or reminders."
                />
              </div>
              <div className="flex justify-end">
                <Button asChild variant="secondary" size="sm">
                  <Link to="/reminders">All reminders</Link>
                </Button>
              </div>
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
