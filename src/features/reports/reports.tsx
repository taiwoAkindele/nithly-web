import { useState, type FormEvent, type ReactNode } from 'react';
import { ChartColumn } from 'lucide-react';
import {
  Link,
  useLoaderData,
  useLocation,
  useNavigation,
  useRevalidator,
  useSearchParams,
  type LoaderFunctionArgs,
} from 'react-router';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { StatusBadge } from '@/components/status-badge';
import { PageHeader } from '@/layouts/page-header';
import { ApiFailure, requireAuthentication } from '@/api/transport';
import {
  id,
  responseRangeDaysLimit,
  type ConversionReport,
  type ConversionReportQuery,
  type ConversionSource,
} from '@/api/contracts/contracts';
import { workspacesApi } from '@/features/workspaces/api';
import { can } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import { reportsApi } from './api';

/* ------------------------------------------------------------------ query */

/** The Responses tab's periods, in the same words, plus a period of the person's own dates. */
const periods = [
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
  { value: '365', label: 'Last 12 months' },
  { value: 'custom', label: 'Custom period' },
] as const;
type Period = (typeof periods)[number]['value'];

export type ReportView = {
  period: Period;
  from: string;
  to: string;
  websiteId: string;
};

const calendarDate = /^\d{4}-\d{2}-\d{2}$/u;

/** The report's filters, read from the address. Anything unexpected falls back to the default. */
export const readReportView = (params: URLSearchParams): ReportView => {
  const period = periods.find(({ value }) => value === params.get('period'))?.value ?? '30';
  const date = (key: string) => {
    const value = params.get(key) ?? '';
    return calendarDate.test(value) ? value : '';
  };
  const websiteId = id.safeParse(params.get('websiteId'));
  return {
    period,
    from: period === 'custom' ? date('from') : '',
    to: period === 'custom' ? date('to') : '',
    websiteId: websiteId.success ? websiteId.data : '',
  };
};

/** The server's query for a view: a number of days, or the custom dates once both are set. */
export const reportQueryFor = (view: ReportView): ConversionReportQuery => ({
  ...(view.period === 'custom'
    ? view.from && view.to && { from: view.from, to: view.to }
    : { days: Number(view.period) }),
  ...(view.websiteId && { websiteId: view.websiteId }),
});

const dayCount = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;

/** What's wrong with custom dates, in the words of the fields, or nothing. */
export const periodProblem = (from: string, to: string) => {
  if (!from || !to) return 'Choose a start and an end date.';
  if (from > to) return 'The end date is before the start date.';
  if (dayCount(from, to) > responseRangeDaysLimit) return 'Choose a period of at most a year.';
  return null;
};

/* ------------------------------------------------------------------ loader */

export const loadReports = async ({ params, request }: LoaderFunctionArgs) => {
  const orgId = id.safeParse(params.orgId);
  if (!orgId.success) throw new Response(null, { status: 404 });
  const { signal } = request;
  const view = readReportView(new URL(request.url).searchParams);
  const organization = await requireAuthentication(workspacesApi.organization(orgId.data, signal));
  try {
    const report = await requireAuthentication(
      reportsApi.conversions(orgId.data, reportQueryFor(view), signal),
    );
    return { organization, view, report, error: null, invalidPeriod: false };
  } catch (error) {
    if (signal.aborted || !(error instanceof ApiFailure)) throw error;
    // Dates typed into the address that the server refuses: ask for them again.
    if (error.status === 422) {
      return { organization, view, report: null, error: null, invalidPeriod: true };
    }
    if (error.status < 500) throw error;
    return { organization, view, report: null, error: error.message, invalidPeriod: false };
  }
};

/* ------------------------------------------------------------------ text */

const sourceText: Record<ConversionSource, string> = {
  hosted: 'Hosted page',
  embed: 'Embedded form',
  api: 'API',
  unknown: 'Not recorded',
};

/** Calendar dates are days, not moments: format them in UTC so no time zone moves them. */
const dayFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const shortDayFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const monthFormat = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const asDate = (date: string) => new Date(`${date}T00:00:00Z`);
export const periodText = (from: string, to: string) =>
  from === to ? dayFormat.format(asDate(from)) : dayFormat.formatRange(asDate(from), asDate(to));
const bucketText = (start: string, interval: ConversionReport['interval']) =>
  (interval === 'day' ? shortDayFormat : monthFormat).format(asDate(start));
const conversionsText = (count: number) =>
  count === 1 ? '1 conversion' : `${count.toLocaleString()} conversions`;

/* ------------------------------------------------------------------ pieces */

const CustomPeriodForm = ({
  view,
  invalid,
  onApply,
}: {
  view: ReportView;
  invalid: boolean;
  onApply: (from: string, to: string) => void;
}) => {
  const [from, setFrom] = useState(view.from);
  const [to, setTo] = useState(view.to);
  const [problem, setProblem] = useState<string | null>(
    invalid ? (periodProblem(view.from, view.to) ?? 'Check the dates and try again.') : null,
  );
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found = periodProblem(from, to);
    setProblem(found);
    if (!found) onApply(from, to);
  };
  return (
    <form
      onSubmit={submit}
      noValidate
      aria-label="Custom period"
      className="flex flex-wrap items-start gap-3"
    >
      <Field label="From" error={problem && !from ? problem : undefined}>
        {(control) => (
          <Input
            {...control}
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            className="w-44"
          />
        )}
      </Field>
      <Field label="To" error={problem && from ? problem : undefined}>
        {(control) => (
          <Input
            {...control}
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
            className="w-44"
          />
        )}
      </Field>
      <Button type="submit" variant="secondary" className="sm:mt-7">
        Show period
      </Button>
    </form>
  );
};

/**
 * Bars for each day or month. Hidden from screen readers: the table beneath holds the same
 * numbers. Hovering a bar shows its count.
 */
const TrendChart = ({ report }: { report: ConversionReport }) => {
  const largest = Math.max(1, ...report.series.map(({ count }) => count));
  const first = report.series[0];
  const last = report.series.at(-1);
  return (
    <div aria-hidden className="mt-3 rounded-md border border-divider bg-surface p-4">
      <p className="mb-2 text-xs text-muted-foreground tabular-nums">{largest.toLocaleString()}</p>
      <div className="flex h-40 items-end gap-0.5 border-b border-divider">
        {report.series.map(({ start, count }) => (
          <div key={start} className="group relative flex h-full flex-1 items-end">
            <div
              className={cn(
                'w-full rounded-t-sm bg-primary group-hover:opacity-80',
                count === 0 && 'invisible',
              )}
              style={{ height: `max(2px, ${(count / largest) * 100}%)` }}
            />
            <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-xs text-background shadow-lg group-hover:block">
              {bucketText(start, report.interval)}: {count.toLocaleString()}
            </span>
          </div>
        ))}
      </div>
      {first && last && (
        <div className="mt-2 flex justify-between gap-4 text-xs text-muted-foreground">
          <span>{bucketText(first.start, report.interval)}</span>
          {last !== first && <span>{bucketText(last.start, report.interval)}</span>}
        </div>
      )}
    </div>
  );
};

type CountRow = { key: string; name: ReactNode; count: number };

const CountTable = ({ label, rows }: { label: string; rows: CountRow[] }) => (
  <div className="mt-3 rounded-md border border-divider bg-surface">
    <Table aria-label={label} className="text-sm">
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead scope="col" className="h-10 px-3 sm:px-4">
            {label}
          </TableHead>
          <TableHead scope="col" className="h-10 w-32 px-3 text-right sm:px-4">
            Conversions
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(({ key, name, count }) => (
          <TableRow key={key}>
            <th scope="row" className="h-13 px-3 text-left font-medium whitespace-normal sm:px-4">
              {name}
            </th>
            <TableCell className="h-13 px-3 text-right tabular-nums sm:px-4">
              {count.toLocaleString()}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </div>
);

const NameWithStatus = ({ name, archived }: { name: ReactNode; archived: boolean }) => (
  <span className="flex flex-wrap items-center gap-2">
    <span className="wrap-anywhere">{name}</span>
    {archived && <StatusBadge status="archived" />}
  </span>
);

const Section = ({
  id: sectionId,
  title,
  children,
  action,
}: {
  id: string;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) => (
  <section aria-labelledby={sectionId} className="min-w-0">
    <div className="flex flex-wrap items-baseline justify-between gap-3">
      <h2 id={sectionId} className="text-lg font-semibold">
        {title}
      </h2>
      {action}
    </div>
    {children}
  </section>
);

/* ------------------------------------------------------------------ page */

export const ReportsPage = () => {
  const { organization, view, report, error, invalidPeriod } = useLoaderData<typeof loadReports>();
  const navigation = useNavigation();
  const location = useLocation();
  const revalidator = useRevalidator();
  const [searchParams, setSearchParams] = useSearchParams();
  const busy =
    revalidator.state === 'loading' ||
    (navigation.state === 'loading' && navigation.location?.pathname === location.pathname);
  const orgPath = `/organizations/${organization.id}`;

  const update = (changes: Record<string, string>) => {
    const pending =
      navigation.location?.pathname === location.pathname
        ? new URLSearchParams(navigation.location.search)
        : searchParams;
    const params = new URLSearchParams(pending);
    for (const [key, value] of Object.entries(changes)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    if (params.toString() !== pending.toString()) {
      setSearchParams(params, { preventScrollReset: true });
    }
  };

  const websites = report?.websites ?? [];
  const websiteName = new Map(websites.map((website) => [website.id, website.name]));
  const waitingForDates = view.period === 'custom' && (!view.from || !view.to);

  return (
    <div className="min-w-0">
      <PageHeader
        title="Reports"
        description="Conversions are responses your forms accepted on verified websites. Spam and test responses are never counted."
      />
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={view.period}
          onValueChange={(period) =>
            update({ period: period === '30' ? '' : period, from: '', to: '' })
          }
        >
          <SelectTrigger aria-label="Period">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {periods.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {websites.length > 1 && (
          <Select
            value={view.websiteId || 'all'}
            onValueChange={(websiteId) =>
              update({ websiteId: websiteId === 'all' ? '' : websiteId })
            }
          >
            <SelectTrigger aria-label="Filter by website">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All websites</SelectItem>
              {websites.map((website) => (
                <SelectItem key={website.id} value={website.id}>
                  {website.archived ? `${website.name} (archived)` : website.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
      {view.period === 'custom' && (
        <div className="mt-4">
          <CustomPeriodForm
            key={`${view.from}:${view.to}`}
            view={view}
            invalid={invalidPeriod}
            onApply={(from, to) => update({ from, to })}
          />
        </div>
      )}

      <div
        aria-busy={busy}
        className={cn('mt-8 space-y-10 motion-safe:transition-opacity', busy && 'opacity-60')}
      >
        {error ? (
          <div className="rounded-md border border-divider bg-surface p-6">
            <div className="mx-auto flex max-w-68 flex-col items-center gap-2 text-center">
              <p role="alert" className="font-medium">
                {error}
              </p>
              <Button size="sm" variant="secondary" onClick={() => void revalidator.revalidate()}>
                Try again
              </Button>
            </div>
          </div>
        ) : waitingForDates ? (
          <p className="text-sm text-muted-foreground">
            Choose a start and an end date to see that period.
          </p>
        ) : report ? (
          <ReportBody
            report={report}
            orgPath={orgPath}
            websiteName={websiteName}
            canChangeTimeZone={can(organization, 'workspace.update')}
            canReadForms={can(organization, 'forms.read')}
            canReadWebsites={can(organization, 'websites.read')}
          />
        ) : null}
      </div>
    </div>
  );
};

const ReportBody = ({
  report,
  orgPath,
  websiteName,
  canChangeTimeZone,
  canReadForms,
  canReadWebsites,
}: {
  report: ConversionReport;
  orgPath: string;
  websiteName: Map<string, string>;
  canChangeTimeZone: boolean;
  canReadForms: boolean;
  canReadWebsites: boolean;
}) => {
  const period = periodText(report.from, report.to);
  const timeZoneLine = (
    <p className="mt-1 text-sm text-muted-foreground">
      Days run midnight to midnight in the {report.timeZone} time zone.{' '}
      {canChangeTimeZone && (
        <Link
          to={`${orgPath}/settings/general`}
          className="font-medium underline underline-offset-4"
        >
          Change time zone
        </Link>
      )}
    </p>
  );

  if (report.total === 0) {
    const noWebsites = report.websites.length === 0;
    return (
      <div className="rounded-md border border-divider bg-surface p-6">
        <div className="mx-auto flex max-w-sm flex-col items-center gap-2 text-center">
          <ChartColumn aria-hidden className="size-5 text-muted-foreground" />
          <p className="font-medium">
            {noWebsites ? 'No conversions yet' : `No conversions between ${period}`}
          </p>
          <p className="text-sm text-muted-foreground">
            {noWebsites
              ? 'Add your website, publish a form and share it. Conversions appear here once responses arrive.'
              : 'Choose a longer period, or share a live form to start receiving responses.'}
          </p>
          {noWebsites && canReadWebsites ? (
            <Button asChild size="sm" className="mt-2">
              <Link to={`${orgPath}/websites`}>Go to websites</Link>
            </Button>
          ) : (
            canReadForms && (
              <Button asChild size="sm" variant="secondary" className="mt-2">
                <Link to={`${orgPath}/forms`}>Go to forms</Link>
              </Button>
            )
          )}
          {timeZoneLine}
        </div>
      </div>
    );
  }

  const formRows: CountRow[] = [
    ...report.byForm.map((form) => ({
      key: form.id,
      name: (
        <span className="flex min-w-0 flex-col">
          <NameWithStatus
            archived={form.archived}
            name={
              canReadForms ? <Link to={`${orgPath}/forms/${form.id}`}>{form.name}</Link> : form.name
            }
          />
          <span className="text-xs font-normal text-muted-foreground wrap-anywhere">
            {websiteName.get(form.websiteId) ?? ''}
          </span>
        </span>
      ),
      count: form.count,
    })),
    ...(report.otherForms > 0
      ? [{ key: 'other', name: 'Other forms', count: report.otherForms }]
      : []),
  ];
  const websiteRows: CountRow[] = [
    ...report.byWebsite.map((website) => ({
      key: website.id,
      name: <NameWithStatus name={website.name} archived={website.archived} />,
      count: website.count,
    })),
    ...(report.otherWebsites > 0
      ? [{ key: 'other', name: 'Other websites', count: report.otherWebsites }]
      : []),
  ];

  return (
    <>
      <section aria-labelledby="report-total">
        <h2 id="report-total" className="sr-only">
          Total
        </h2>
        <p className="text-3xl font-semibold tracking-tight tabular-nums">
          {conversionsText(report.total)}
        </p>
        <p className="mt-1 text-muted-foreground">{period}</p>
        {timeZoneLine}
      </section>
      <Section id="report-trend" title={report.interval === 'day' ? 'By day' : 'By month'}>
        <TrendChart report={report} />
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-medium">Show as a table</summary>
          <CountTable
            label={report.interval === 'day' ? 'Day' : 'Month'}
            rows={report.series.map(({ start, count }) => ({
              key: start,
              name: bucketText(start, report.interval),
              count,
            }))}
          />
        </details>
      </Section>
      <div className="grid gap-10 lg:grid-cols-2">
        <Section id="report-forms" title="By form">
          <CountTable label="Form" rows={formRows} />
        </Section>
        <div className="space-y-10">
          <Section id="report-websites" title="By website">
            <CountTable label="Website" rows={websiteRows} />
          </Section>
          <Section id="report-sources" title="By entry point">
            <CountTable
              label="Entry point"
              rows={report.bySource.map(({ source, count }) => ({
                key: source,
                name: sourceText[source],
                count,
              }))}
            />
          </Section>
        </div>
      </div>
    </>
  );
};
