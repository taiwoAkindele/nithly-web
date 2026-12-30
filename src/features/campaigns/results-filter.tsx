// What a campaign's numbers cover: a period, and which visit a response is credited to.
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import type { AttributionModel } from '@/api/contracts/contracts';
import { CustomPeriodForm, periods, PeriodSelect } from '@/features/reports/report-period';
import { needsDates, type CampaignPeriod, type CampaignView } from './campaign-route';

const periodChoices = [{ value: 'all', label: 'Everything recorded' }, ...periods] as const;
const models: { value: AttributionModel; label: string }[] = [
  { value: 'converting', label: 'Converting visit' },
  { value: 'first', label: 'First touch' },
];

export const ResultsFilter = ({
  view,
  update,
  children,
}: {
  view: CampaignView;
  update: (changes: Record<string, string>) => void;
  children?: React.ReactNode;
}) => (
  <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-2">
      <PeriodSelect<CampaignPeriod['period']>
        value={view.period}
        choices={periodChoices}
        onChange={(period) => update({ period: period === 'all' ? '' : period, from: '', to: '' })}
      />
      <Select
        value={view.model}
        onValueChange={(model) => update({ model: model === 'first' ? 'first' : '' })}
      >
        <SelectTrigger aria-label="Attribution model">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {models.map(({ value, label }) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {children}
    </div>
    {view.period === 'custom' && (
      <CustomPeriodForm
        key={`${view.from}:${view.to}`}
        view={view}
        invalid={false}
        onApply={(from, to) => update({ from, to })}
      />
    )}
    <p className="text-sm text-muted-foreground">
      {needsDates(view)
        ? 'Choose a start and an end date to see that period.'
        : view.model === 'first'
          ? 'Responses are credited to the visit in which each person first found you, where Nithly knows it.'
          : 'Responses are credited to the visit they were sent in.'}
    </p>
  </div>
);

/** Why a tab's numbers couldn't be read, with a way to try again. */
export const ResultsError = ({ message, onRetry }: { message: string; onRetry: () => void }) => (
  <div className="rounded-md border border-divider bg-surface p-6">
    <div className="mx-auto flex max-w-68 flex-col items-center gap-2 text-center">
      <p role="alert" className="font-medium">
        {message}
      </p>
      <Button size="sm" variant="secondary" onClick={onRetry}>
        Try again
      </Button>
    </div>
  </div>
);
