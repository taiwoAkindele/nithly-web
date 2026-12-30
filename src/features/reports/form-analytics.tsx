// A form's Analytics tab: the responses it accepted that count, and where they came from.
import { ChartColumn } from 'lucide-react';
import { Link } from 'react-router';
import type { Workspace } from '@/api/compatible';
import { Button } from '@/components/ui/button';
import { useListAddress } from '@/features/campaigns/use-list-address';
import { can } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import { ConversionSources } from './acquisition';
import type { FormAnalyticsView } from './form-analytics-route';
import { ConversionTotal, ConversionTrend, EntryPoints } from './report-parts';
import { CustomPeriodForm, periods, PeriodSelect, periodText } from './report-period';

export const FormAnalytics = ({
  organization,
  formId,
  data: { view, report, attribution, invalid, error },
}: {
  organization: Workspace;
  formId: string;
  data: FormAnalyticsView;
}) => {
  const { busy, update, retry } = useListAddress();
  const orgPath = `/organizations/${organization.id}`;
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Conversions are the responses this form accepted on a verified website. Spam is never
          counted.{' '}
          <Link to={`${orgPath}/reports`} className="font-medium underline underline-offset-4">
            See every form in Reports
          </Link>
        </p>
        <PeriodSelect
          value={view.period}
          choices={periods}
          onChange={(period) => update({ period: period === '30' ? '' : period, from: '', to: '' })}
        />
        {view.period === 'custom' && (
          <CustomPeriodForm
            key={`${view.from}:${view.to}`}
            view={view}
            invalid={invalid}
            onApply={(from, to) => update({ from, to })}
          />
        )}
      </div>
      <div
        aria-busy={busy}
        className={cn('space-y-10 motion-safe:transition-opacity', busy && 'opacity-60')}
      >
        {error && (
          <div className="rounded-md border border-divider bg-surface p-6">
            <div className="mx-auto flex max-w-68 flex-col items-center gap-2 text-center">
              <p role="alert" className="font-medium">
                {error}
              </p>
              <Button size="sm" variant="secondary" onClick={retry}>
                Try again
              </Button>
            </div>
          </div>
        )}
        {report?.total === 0 && (
          <div className="rounded-md border border-divider bg-surface p-6">
            <div className="mx-auto flex max-w-sm flex-col items-center gap-2 text-center">
              <ChartColumn aria-hidden className="size-5 text-muted-foreground" />
              <p className="font-medium">
                No conversions between {periodText(report.from, report.to)}
              </p>
              <p className="text-sm text-muted-foreground">
                Choose a longer period, or share the form to start receiving responses.
              </p>
              <Button asChild size="sm" variant="secondary" className="mt-2">
                <Link to={`${orgPath}/forms/${formId}?tab=share`}>Share the form</Link>
              </Button>
            </div>
          </div>
        )}
        {report && report.total > 0 && (
          <>
            <ConversionTotal
              report={report}
              timeZonePath={
                can(organization, 'workspace.update') ? `${orgPath}/settings/general` : null
              }
            />
            <ConversionTrend report={report} />
            <EntryPoints report={report} />
            {attribution && (
              <ConversionSources
                attribution={attribution}
                model={view.model}
                onModel={(model) => update({ model: model === 'converting' ? '' : model })}
                campaignPath={(campaignId) => `${orgPath}/campaigns/${campaignId}`}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
};
