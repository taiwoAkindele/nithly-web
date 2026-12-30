import type { ReactNode } from 'react';
import { ChartColumn, X } from 'lucide-react';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { StatusBadge } from '@/components/status-badge';
import { PageHeader } from '@/layouts/page-header';
import { ApiFailure, requireAuthentication } from '@/api/transport';
import {
  id,
  type ConversionReport,
  type ConversionReportQuery,
  type ConversionSource,
} from '@/api/contracts/contracts';
import { campaignsApi } from '@/features/campaigns/api';
import { workspacesApi } from '@/features/workspaces/api';
import { can } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import { reportsApi } from './api';
import { CountTable, Section, TrendChart, type CountRow } from './report-parts';
import {
  bucketText,
  CustomPeriodForm,
  periodQueryFor,
  periods,
  PeriodSelect,
  periodText,
  readPeriod,
  type PeriodView,
} from './report-period';
import { Acquisition, type AttributionModel } from './acquisition';

/* ------------------------------------------------------------------ query */

export type ReportView = PeriodView & {
  websiteId: string;
  /** One campaign's results, for people who can see campaigns. */
  campaignId: string;
  model: AttributionModel;
};

/** The report's filters, read from the address. Anything unexpected falls back to the default. */
export const readReportView = (params: URLSearchParams): ReportView => {
  const websiteId = id.safeParse(params.get('websiteId'));
  const campaignId = id.safeParse(params.get('campaignId'));
  return {
    ...readPeriod(params),
    websiteId: websiteId.success ? websiteId.data : '',
    campaignId: campaignId.success ? campaignId.data : '',
    model: params.get('model') === 'first' ? 'first' : 'converting',
  };
};

/** The server's query for a view: a number of days, or the custom dates once both are set. */
export const reportQueryFor = (view: ReportView): ConversionReportQuery => ({
  ...periodQueryFor(view),
  ...(view.websiteId && { websiteId: view.websiteId }),
  ...(view.campaignId && { campaignId: view.campaignId }),
});

/* ------------------------------------------------------------------ loader */

export const loadReports = async ({ params, request }: LoaderFunctionArgs) => {
  const orgId = id.safeParse(params.orgId);
  if (!orgId.success) throw new Response(null, { status: 404 });
  const { signal } = request;
  const view = readReportView(new URL(request.url).searchParams);
  const organization = await requireAuthentication(workspacesApi.organization(orgId.data, signal));
  // Someone who can't see campaigns has no filter by them: the server would refuse it.
  if (!can(organization, 'campaigns.read')) view.campaignId = '';
  const query = reportQueryFor(view);
  // Traffic and attribution are optional: the conversion report still opens without them.
  const optional = <T,>(operation: Promise<T>) =>
    requireAuthentication(operation).catch((error: unknown) => {
      if (signal.aborted) throw error;
      return null;
    });
  const campaign = view.campaignId
    ? optional(campaignsApi.campaign(orgId.data, view.campaignId, signal))
    : Promise.resolve(null);
  const acquisition = Promise.all([
    optional(reportsApi.traffic(orgId.data, query, signal)),
    optional(reportsApi.attribution(orgId.data, { ...query, model: view.model }, signal)),
  ]);
  try {
    const report = await requireAuthentication(reportsApi.conversions(orgId.data, query, signal));
    const [traffic, attribution] = await acquisition;
    return {
      organization,
      view,
      report,
      traffic,
      attribution,
      campaign: await campaign,
      error: null,
      invalidPeriod: false,
    };
  } catch (error) {
    await Promise.all([acquisition, campaign]).catch(() => undefined);
    if (signal.aborted || !(error instanceof ApiFailure)) throw error;
    const none = { traffic: null, attribution: null, campaign: null };
    // Dates typed into the address that the server refuses: ask for them again.
    if (error.status === 422) {
      return { organization, view, report: null, ...none, error: null, invalidPeriod: true };
    }
    if (error.status < 500) throw error;
    return {
      organization,
      view,
      report: null,
      ...none,
      error: error.message,
      invalidPeriod: false,
    };
  }
};

/* ------------------------------------------------------------------ text */

const sourceText: Record<ConversionSource, string> = {
  hosted: 'Hosted page',
  embed: 'Embedded form',
  api: 'API',
  unknown: 'Not recorded',
};

const conversionsText = (count: number) =>
  count === 1 ? '1 conversion' : `${count.toLocaleString()} conversions`;

/* ------------------------------------------------------------------ pieces */

const NameWithStatus = ({ name, archived }: { name: ReactNode; archived: boolean }) => (
  <span className="flex flex-wrap items-center gap-2">
    <span className="wrap-anywhere">{name}</span>
    {archived && <StatusBadge status="archived" />}
  </span>
);

/* ------------------------------------------------------------------ page */

export const ReportsPage = () => {
  const { organization, view, report, traffic, attribution, campaign, error, invalidPeriod } =
    useLoaderData<typeof loadReports>();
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
        description="Conversions are responses your forms accepted on verified websites. Spam is never counted."
      />
      <div className="flex flex-wrap items-center gap-2">
        <PeriodSelect
          value={view.period}
          choices={periods}
          onChange={(period) => update({ period: period === '30' ? '' : period, from: '', to: '' })}
        />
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
        {view.campaignId && (
          <span className="flex max-w-full items-center gap-1 rounded-md border border-input pl-3 text-sm">
            <span className="min-w-0 truncate">
              Campaign:{' '}
              {campaign ? (
                <Link to={`${orgPath}/campaigns/${campaign.id}`}>{campaign.name}</Link>
              ) : (
                'one campaign'
              )}
            </span>
            <Button
              size="sm"
              variant="ghost"
              className="size-9 px-0"
              aria-label="Show every campaign"
              onClick={() => update({ campaignId: '' })}
            >
              <X aria-hidden />
            </Button>
          </span>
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
        {report && traffic && attribution && (
          <Acquisition
            traffic={traffic}
            attribution={attribution}
            model={view.model}
            onModel={(model) => update({ model: model === 'converting' ? '' : model })}
            campaignPath={(campaignId) => `${orgPath}/campaigns/${campaignId}`}
            websitesPath={can(organization, 'websites.read') ? `${orgPath}/websites` : null}
          />
        )}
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
        <TrendChart series={report.series} interval={report.interval} />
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
