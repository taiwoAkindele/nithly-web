import type { FormDetail } from '@/api/compatible';
import { useState, type ReactNode } from 'react';
import { Ellipsis, Inbox } from 'lucide-react';
import {
  Link,
  useFetcher,
  useLocation,
  useNavigation,
  useRevalidator,
  useSearchParams,
} from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import type {
  Permission,
  ResponseAnswer,
  ResponseDetail,
  ResponseExport,
  ResponsePage,
  ResponseRow,
  ResponseSearchResult,
  WorkflowRunPage,
} from '@/api/contracts/contracts';
import type { z } from 'zod';
import { id, type responseContact, responseSearch } from '@/api/contracts/contracts';
import { dateTimeText, formatDateTime } from '@/components/dates';
import { useExportDownload } from '@/api/download';
import { AddContactDialog } from '@/features/contacts/contact-dialogs';
import { contactPath } from '@/features/contacts/contact-words';
import { RunsAbout } from '@/features/automation/run-details';
import { CorrectAnswerDialog, deleteResponseKey, ResponseActions } from './response-actions';
import { statusBadge } from '@/features/forms/form-notifications';
import { RequestError } from '@/app/layout';
import { can } from '@/lib/permissions';
import { SettingsRow } from '@/app/settings-layout';
import { StatusBadge } from '@/components/status-badge';
import { useFeedback } from '@/hooks/use-feedback';

/* ------------------------------------------------------------------ query */

const periods = [
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
  { value: '365', label: 'Last 12 months' },
] as const;
type Period = (typeof periods)[number]['value'];
const pageSizes = [20, 50, 100] as const;

export type ResponsesQuery = {
  status: 'accepted' | 'spam';
  period: Period;
  page: number;
  pageSize: number;
};

/** The list's filters, read from the address. Anything unexpected falls back to the default. */
export const readResponsesQuery = (params: URLSearchParams): ResponsesQuery => {
  const period = periods.find(({ value }) => value === params.get('period'))?.value ?? '30';
  const page = Number(params.get('page'));
  const pageSize = Number(params.get('pageSize'));
  return {
    status: params.get('status') === 'spam' ? 'spam' : 'accepted',
    period,
    page: Number.isInteger(page) && page >= 1 && page <= 500 ? page : 1,
    pageSize: pageSizes.find((size) => size === pageSize) ?? 20,
  };
};

/** The server's filter for a query: the period ends now. */
export const responseFilterFor = (query: ResponsesQuery, now = new Date()) => ({
  environment: 'production' as const,
  status: query.status,
  from: new Date(now.getTime() - Number(query.period) * 86_400_000).toISOString(),
  to: now.toISOString(),
});

/** The response opened beside the list, if the address names a valid one. */
export const openedResponse = (params: URLSearchParams) => {
  const parsed = id.safeParse(params.get('response'));
  return parsed.success ? parsed.data : null;
};

export type ResponsesView = {
  query: ResponsesQuery;
  result: ResponsePage | null;
  error: string | null;
};

/** What the page's action answers for the Responses tab. */
export type ResponsesResult = {
  notice?: string;
  error?: { message: string; requestId: string | undefined };
  download?: ResponseExport;
  search?: ResponseSearchResult & { email: string };
  /** Field messages from a correction the server refused. */
  fields?: Record<string, string>;
};

/** A whole email address, as the server's search takes it. */
const emailSchema = responseSearch.shape.email;

/* ------------------------------------------------------------------ words */

const conversionText: Record<ResponseRow['conversion'], string> = {
  counted: 'Counted',
  voided: 'Voided',
  none: 'Not counted',
};
/** The row's emails in one badge, with the tones the Notifications list uses. */
const notifiedBadge = {
  sent: statusBadge.sent,
  pending: statusBadge.pending,
  problem: statusBadge.failed,
  not_sent: statusBadge.skipped,
} as const;
const Notified = ({ value }: { value: ResponseRow['notified'] }) =>
  value === 'none' ? (
    <span className="text-muted-foreground">None</span>
  ) : (
    <Badge variant={notifiedBadge[value].variant}>{notifiedBadge[value].label}</Badge>
  );
const sourceText: Record<ResponseDetail['source'], string> = {
  hosted: 'Hosted page',
  embed: 'Embedded form',
  test: 'Earlier test',
  api: 'API',
};
const signalText: Record<ResponseDetail['signals'][number], string> = {
  honeypot: 'Filled in a field people can’t see',
  too_fast: 'Sent faster than a person could fill it in',
  burst: 'One of many sent at once from one device',
};
const eventText: Record<ResponseDetail['events'][number]['type'], string> = {
  received: 'Received',
  marked_spam: 'Marked as spam',
  marked_not_spam: 'Marked as not spam',
  corrected: 'Answer corrected',
  restricted: 'Processing restricted',
  unrestricted: 'Restriction lifted',
  consent_withdrawn: 'Marketing consent withdrawn',
};
const personName = (person: { name: string | null; email: string } | null) =>
  person ? (person.name ?? person.email) : 'A former member';

type ResponseContact = z.infer<typeof responseContact>['contact'];

/* ------------------------------------------------------------------ detail */

const DetailList = ({ children }: { children: ReactNode }) => (
  <dl className="divide-y divide-divider border-y border-divider">{children}</dl>
);

const ResponseDetailView = ({
  orgId,
  detail,
  contact,
  runs,
  canCreateContact,
  canManage,
  canDelete,
  busy,
  onReview,
}: {
  orgId: string;
  detail: ResponseDetail;
  contact: ResponseContact | undefined;
  runs: WorkflowRunPage | null;
  canCreateContact: boolean;
  canManage: boolean;
  canDelete: boolean;
  busy: boolean;
  onReview: (verdict: 'spam' | 'not-spam') => void;
}) => {
  const [correcting, setCorrecting] = useState<ResponseAnswer | null>(null);
  const [creatingContact, setCreatingContact] = useState(false);
  // Only a response without an email needs someone to say who sent it.
  const nameable =
    canCreateContact &&
    !detail.email &&
    !detail.restricted &&
    detail.status === 'accepted' &&
    detail.source !== 'test';
  // When the panel opened: enough to tell whether a restricted response is past its date.
  const [openedAt] = useState(Date.now);
  const correctable = canManage && !detail.restricted;
  const version =
    detail.version === null
      ? `Draft ${String(detail.draftRevision ?? '')}`.trim()
      : `Version ${detail.version.toLocaleString()}`;
  const reviewable = canManage && detail.source !== 'test';
  const lastConversionChange = detail.conversion?.history.at(-1);
  return (
    <>
      <div className="space-y-1 pr-10">
        <SheetTitle>{detail.email ?? 'Response'}</SheetTitle>
        <SheetDescription>
          {formatDateTime(detail.receivedAt)} · {version} · {sourceText[detail.source]}
        </SheetDescription>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={detail.status} />
          {detail.restricted && <StatusBadge status="restricted" />}
        </div>
        <div className="flex items-center gap-2">
          {reviewable && (
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => onReview(detail.status === 'spam' ? 'not-spam' : 'spam')}
            >
              {detail.status === 'spam' ? 'Mark as not spam' : 'Mark as spam'}
            </Button>
          )}
          <ResponseActions detail={detail} canManage={canManage} canDelete={canDelete} />
        </div>
      </div>
      {detail.restricted && (
        <Alert variant="info" title="Processing is restricted">
          Restricted by {personName(detail.restricted.by)} on {formatDateTime(detail.restricted.at)}{' '}
          at the person’s request. It’s kept and readable here, but left out of exports and team
          emails, and its answers can’t be corrected until the restriction is lifted.
        </Alert>
      )}
      {detail.status === 'spam' && detail.signals.length > 0 && (
        <Alert variant="info" title="Why this looks like spam">
          <ul className="list-disc space-y-1 pl-5">
            {detail.signals.map((signal) => (
              <li key={signal}>{signalText[signal]}</li>
            ))}
          </ul>
        </Alert>
      )}

      <section aria-labelledby="response-answers" className="space-y-3">
        <h3 id="response-answers" className="text-sm font-medium">
          Answers
        </h3>
        <DetailList>
          {detail.answers.map((answer) => (
            <SettingsRow
              key={answer.fieldId}
              label={answer.label}
              action={
                correctable && (
                  <Button
                    size="sm"
                    variant="secondary"
                    aria-label={`Correct ${answer.label}`}
                    onClick={() => setCorrecting(answer)}
                  >
                    Correct
                  </Button>
                )
              }
            >
              {answer.values.length === 0 ? (
                <span className="text-muted-foreground">No answer</span>
              ) : (
                answer.values.map((value, index) => (
                  <p key={index} className="whitespace-pre-line wrap-anywhere">
                    {value}
                  </p>
                ))
              )}
            </SettingsRow>
          ))}
        </DetailList>
      </section>

      {contact !== undefined && (contact || nameable || detail.email) && (
        <section aria-labelledby="response-contact" className="space-y-3">
          <h3 id="response-contact" className="text-sm font-medium">
            Contact
          </h3>
          <DetailList>
            <SettingsRow
              label="Sent by"
              action={
                !contact &&
                nameable && (
                  <Button size="sm" variant="secondary" onClick={() => setCreatingContact(true)}>
                    Create contact
                  </Button>
                )
              }
            >
              {contact ? (
                <Link to={contactPath(orgId, contact.id)} className="font-medium wrap-anywhere">
                  {contact.name}
                </Link>
              ) : (
                <span className="text-muted-foreground">
                  {detail.email ? 'No contact for this response' : 'Nobody is linked to it yet'}
                </span>
              )}
            </SettingsRow>
          </DetailList>
        </section>
      )}
      {creatingContact && (
        <AddContactDialog
          orgId={orgId}
          submissionId={detail.id}
          onClose={() => setCreatingContact(false)}
        />
      )}

      <section aria-labelledby="response-outcome" className="space-y-3">
        <h3 id="response-outcome" className="text-sm font-medium">
          What happened
        </h3>
        <DetailList>
          <SettingsRow label="Conversion">
            {detail.conversion ? conversionText[detail.conversion.status] : 'Not counted'}
            {detail.conversion?.status === 'voided' && lastConversionChange && (
              <span className="text-muted-foreground">
                {' '}
                by {personName(lastConversionChange.actor)},{' '}
                {formatDateTime(lastConversionChange.at)}
              </span>
            )}
            {!detail.conversion && (
              <p className="text-muted-foreground">
                {detail.source === 'test' ? 'Earlier tests never count.' : 'Spam never counts.'}
              </p>
            )}
          </SettingsRow>
          <SettingsRow label="Team email">
            {detail.notifications.length === 0 ? (
              <span className="text-muted-foreground">No one was emailed.</span>
            ) : (
              <ul className="space-y-1">
                {detail.notifications.map((delivery) => (
                  <li key={delivery.id} className="flex flex-wrap items-center gap-2">
                    <span className="wrap-anywhere">{personName(delivery.recipient)}</span>
                    <Badge variant={statusBadge[delivery.status].variant}>
                      {statusBadge[delivery.status].label}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </SettingsRow>
          <SettingsRow label="Marketing consent">
            {detail.marketingConsent === null && 'Not asked'}
            {detail.marketingConsent === 'not_given' && 'Not given'}
            {detail.marketingConsent === 'given' && (
              <>
                {detail.consent?.status === 'withdrawn' ? 'Withdrawn' : 'Given'}
                {detail.consent && (
                  <p className="text-muted-foreground whitespace-pre-line">
                    “{detail.consent.wording}”
                  </p>
                )}
              </>
            )}
          </SettingsRow>
          <SettingsRow label="Kept until">
            {formatDateTime(detail.retainUntil)}
            {detail.restricted && Date.parse(detail.retainUntil) <= openedAt && (
              <p className="text-muted-foreground">
                Held while restricted. It’s deleted once the restriction is lifted.
              </p>
            )}
          </SettingsRow>
          {detail.corrections.length > 0 && (
            <SettingsRow label="Corrections">
              <ul className="space-y-1">
                {detail.corrections.map((correction, index) => (
                  <li key={index}>
                    {correction.label}
                    <span className="text-muted-foreground">
                      {' · '}
                      {formatDateTime(correction.at)} by {personName(correction.by)}
                    </span>
                  </li>
                ))}
              </ul>
            </SettingsRow>
          )}
        </DetailList>
      </section>
      {runs && (
        <section aria-labelledby="response-automation" className="space-y-3">
          <h3 id="response-automation" className="text-sm font-medium">
            Automation
          </h3>
          <RunsAbout orgId={orgId} runs={runs} empty="No workflow has run for this response." />
        </section>
      )}
      {correcting && (
        <CorrectAnswerDialog
          answer={correcting}
          submissionId={detail.id}
          onClose={() => setCorrecting(null)}
        />
      )}

      <section aria-labelledby="response-history" className="space-y-3">
        <h3 id="response-history" className="text-sm font-medium">
          History
        </h3>
        <DetailList>
          {detail.events.map((event, index) => (
            <SettingsRow key={index} label={eventText[event.type]}>
              {formatDateTime(event.at)}
              {event.actor && (
                <span className="text-muted-foreground"> by {personName(event.actor)}</span>
              )}
            </SettingsRow>
          ))}
        </DetailList>
      </section>
    </>
  );
};

/* ------------------------------------------------------------------ export */

const ExportDialog = ({
  open,
  onOpenChange,
  query,
  total,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  query: ResponsesQuery;
  total: number;
}) => {
  const exporting = useFetcher<ResponsesResult>();
  const pending = exporting.state !== 'idle';
  useExportDownload(exporting, { onDone: () => onOpenChange(false) });
  const period = periods.find(({ value }) => value === query.period)?.label ?? '';
  const what = `${query.status === 'accepted' ? 'Accepted' : 'Spam'} · ${period}`;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Export responses</DialogTitle>
          <DialogDescription>
            A CSV file of {total.toLocaleString()} {total === 1 ? 'response' : 'responses'}: {what}.
            It holds personal data, so store and share it with care.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void exporting.submit(
              { intent: 'export', ...responseFilterFor(query) },
              { method: 'post', encType: 'application/json' },
            );
          }}
        >
          {exporting.state === 'idle' && exporting.data?.error && (
            <RequestError {...exporting.data.error} />
          )}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? 'Preparing…' : 'Download CSV'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

/* ------------------------------------------------------------------ tab */

export const FormResponses = ({
  organization,
  form,
  view,
  detail,
  contact,
  runs,
}: {
  organization: { id: string; permissions: readonly Permission[] };
  form: FormDetail;
  view: ResponsesView;
  detail: ResponseDetail | null;
  /** Who the open response belongs to; undefined where contacts can't be seen. */
  contact: ResponseContact | undefined;
  /** What workflows did about it; null where that can't be seen. */
  runs: WorkflowRunPage | null;
}) => {
  const location = useLocation();
  const navigation = useNavigation();
  const revalidator = useRevalidator();
  const [searchParams, setSearchParams] = useSearchParams();
  const reviewing = useFetcher<ResponsesResult>();
  const searching = useFetcher<ResponsesResult>();
  const [email, setEmail] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  useFeedback(reviewing);
  useFeedback(searching, { inlineErrors: true });
  // Deleting the open response: confirm it and close its panel (the dialog itself unmounts).
  const deleting = useFetcher<ResponsesResult>({ key: deleteResponseKey });
  const canManage = can(organization, 'submissions.manage');
  const canExport = can(organization, 'submissions.export');
  const busy = reviewing.state !== 'idle';
  const { query, result, error } = view;
  const opened = openedResponse(searchParams);
  const searched =
    email && searching.state === 'idle' && searching.data?.search?.email === email
      ? searching.data.search
      : null;
  const searchFailed = email && searching.state === 'idle' ? searching.data?.error : undefined;
  const tableBusy =
    revalidator.state === 'loading' ||
    (searching.state !== 'idle' && Boolean(email)) ||
    (navigation.state === 'loading' && navigation.location?.pathname === location.pathname);

  const update = (changes: Record<string, string>, resetPage = true) => {
    const params = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(changes)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    if (resetPage) params.delete('page');
    // A search answers for one status; a new filter starts over.
    if ('status' in changes) setEmail('');
    setSearchParams(params, { preventScrollReset: true });
  };
  const openLink = (row: ResponseRow) => {
    const params = new URLSearchParams(searchParams);
    params.set('response', row.id);
    return { pathname: location.pathname, search: `?${params.toString()}` };
  };
  const closeDetail = () => update({ response: '' }, false);
  useFeedback(deleting, { inlineErrors: true, onDone: closeDetail });
  const review = (submissionId: string, verdict: 'spam' | 'not-spam') =>
    void reviewing.submit(
      { intent: 'review', submissionId, verdict },
      { method: 'post', encType: 'application/json' },
    );
  const search = (value: string) => {
    const next = value.trim().toLowerCase();
    setEmail(next);
    // Only a whole address is looked up; part of one finds nothing by design.
    if (!next || !emailSchema.safeParse(next).success) return;
    void searching.submit(
      {
        intent: 'search',
        email: next,
        status: query.status,
      },
      { method: 'post', encType: 'application/json' },
    );
  };

  const emailColumn = form.draft.emailFieldId !== null;
  const columns: DataTableColumn<ResponseRow>[] = [
    {
      id: 'received',
      header: 'Received',
      rowHeader: true,
      cell: (row) => (
        <Link to={openLink(row)} preventScrollReset className="font-medium whitespace-nowrap">
          {formatDateTime(row.receivedAt)}
        </Link>
      ),
    },
    ...(emailColumn
      ? [
          {
            id: 'email',
            header: 'Email',
            cell: (row: ResponseRow) => <span className="wrap-anywhere">{row.email ?? '—'}</span>,
          },
        ]
      : []),
    {
      id: 'answers',
      header: 'Answers',
      className: 'min-w-56',
      cell: (row) =>
        row.preview.length === 0 ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <ul className="space-y-0.5">
            {row.preview.map((item) => (
              <li key={item.label} className="wrap-anywhere">
                <span className="text-muted-foreground">{item.label}:</span> {item.value}
              </li>
            ))}
          </ul>
        ),
    },
    {
      id: 'status',
      header: 'Status',
      cell: (row) => (
        <span className="flex flex-wrap gap-2">
          <StatusBadge status={row.status} />
          {row.restricted && <StatusBadge status="restricted" />}
        </span>
      ),
    },
    { id: 'conversion', header: 'Conversion', cell: (row) => conversionText[row.conversion] },
    { id: 'notified', header: 'Team email', cell: (row) => <Notified value={row.notified} /> },
  ];

  const rows = email ? (searched?.items ?? []) : (result?.items ?? []);
  const emptyText = (() => {
    if (query.status === 'spam') return 'No spam in this period.';
    return 'No responses in this period.';
  })();
  const shown = detail?.id === opened ? detail : null;
  const loadingDetail =
    navigation.state === 'loading' && navigation.location?.pathname === location.pathname;
  return (
    <section aria-labelledby="form-responses" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 id="form-responses" className="text-lg font-semibold">
            Responses
          </h2>
          <p className="text-sm text-muted-foreground">
            Spam is kept out of the accepted list and never counts as a conversion.
          </p>
        </div>
        {canExport && (
          <Button
            size="sm"
            variant="secondary"
            disabled={!result || result.total === 0}
            onClick={() => setExportOpen(true)}
          >
            Export CSV
          </Button>
        )}
      </div>
      {searchFailed && <RequestError {...searchFailed} />}
      {email && !emailSchema.safeParse(email).success && (
        <p className="text-sm text-muted-foreground">
          Enter the whole address, such as name@example.com. Search finds exact matches only.
        </p>
      )}
      {searched && searched.total > searched.items.length && (
        <p className="text-sm text-muted-foreground">
          Showing the newest {searched.items.length.toLocaleString()} of{' '}
          {searched.total.toLocaleString()} responses from this address.
        </p>
      )}
      <DataTable
        label="Responses"
        columns={columns}
        rows={rows}
        rowId={(row) => row.id}
        {...(emailColumn && {
          search: { label: 'Find an exact email', value: email, onChange: search },
        })}
        filters={[
          {
            label: 'Status',
            value: query.status === 'spam' ? 'spam' : '',
            choices: [
              { value: '', label: 'Accepted' },
              { value: 'spam', label: 'Spam' },
            ],
            onChange: (value) => update({ status: value }),
          },
          {
            label: 'Period',
            value: query.period === '30' ? '' : query.period,
            choices: periods.map(({ value, label }) => ({
              value: value === '30' ? '' : value,
              label,
            })),
            onChange: (value) => update({ period: value }),
          },
        ]}
        pagination={
          email
            ? { page: 1, pageSize: 100, total: rows.length, onPageChange: () => undefined }
            : {
                page: result?.page ?? query.page,
                pageSize: result?.pageSize ?? query.pageSize,
                total: Math.min(result?.total ?? 0, 10_000),
                onPageChange: (page) => update({ page: String(page) }, false),
                onPageSizeChange: (pageSize) => update({ pageSize: String(pageSize) }),
              }
        }
        busy={tableBusy}
        {...(error && { error: { message: error, onRetry: () => void revalidator.revalidate() } })}
        actions={(row) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="ghost"
                className="size-9 px-0"
                aria-label={`Actions for the response received ${dateTimeText(row.receivedAt)}`}
                disabled={busy}
              >
                <Ellipsis aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <Link to={openLink(row)} preventScrollReset>
                  Open
                </Link>
              </DropdownMenuItem>
              {canManage && row.source !== 'test' && (
                <DropdownMenuItem
                  onSelect={() => review(row.id, row.status === 'spam' ? 'not-spam' : 'spam')}
                >
                  {row.status === 'spam' ? 'Mark as not spam' : 'Mark as spam'}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        empty={
          <>
            <Inbox aria-hidden className="size-5 text-muted-foreground" />
            <p className="font-medium">{emptyText}</p>
          </>
        }
        {...(email && {
          noResults: { title: 'No responses from that address', onClear: () => setEmail('') },
        })}
      />
      {canExport && result && (
        <ExportDialog
          key={String(exportOpen)}
          open={exportOpen}
          onOpenChange={setExportOpen}
          query={query}
          total={result.total}
        />
      )}
      <Sheet
        open={opened !== null}
        onOpenChange={(open) => {
          if (!open) closeDetail();
        }}
      >
        <SheetContent side="right" closeLabel="Close response">
          {shown && (
            <ResponseDetailView
              key={shown.id}
              orgId={organization.id}
              detail={shown}
              contact={contact}
              runs={runs}
              canCreateContact={can(organization, 'contacts.create')}
              canManage={canManage}
              canDelete={can(organization, 'submissions.delete')}
              busy={busy}
              onReview={(verdict) => review(shown.id, verdict)}
            />
          )}
          {!shown && (
            <>
              <SheetTitle>{loadingDetail ? 'Opening response…' : 'Response not found'}</SheetTitle>
              <SheetDescription>
                {loadingDetail
                  ? 'Loading its answers and history.'
                  : 'It may have been deleted, or it belongs to another form.'}
              </SheetDescription>
            </>
          )}
        </SheetContent>
      </Sheet>
    </section>
  );
};
