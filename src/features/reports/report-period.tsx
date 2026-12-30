// The period every report is read for: its choices, its dates and how they read.
import { useState, type FormEvent } from 'react';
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
import { responseRangeDaysLimit, type ConversionReport } from '@/api/contracts/contracts';

/** The Responses tab's periods, in the same words, plus a period of the person's own dates. */
export const periods = [
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
  { value: '365', label: 'Last 12 months' },
  { value: 'custom', label: 'Custom period' },
] as const;
export type Period = (typeof periods)[number]['value'];

export type PeriodView = { period: Period; from: string; to: string };

const calendarDate = /^\d{4}-\d{2}-\d{2}$/u;

/** The period in an address. Anything unexpected falls back to the last 30 days. */
export const readPeriod = (params: URLSearchParams): PeriodView => {
  const period = periods.find(({ value }) => value === params.get('period'))?.value ?? '30';
  const date = (key: string) => {
    const value = params.get(key) ?? '';
    return calendarDate.test(value) ? value : '';
  };
  return {
    period,
    from: period === 'custom' ? date('from') : '',
    to: period === 'custom' ? date('to') : '',
  };
};

/** The server's query for a period: a number of days, or the custom dates once both are set. */
export const periodQueryFor = ({ period, from, to }: PeriodView) => {
  if (period !== 'custom') return { days: Number(period) };
  return from && to ? { from, to } : {};
};

const dayCount = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;

/** What's wrong with custom dates, in the words of the fields, or nothing. */
export const periodProblem = (from: string, to: string) => {
  if (!from || !to) return 'Choose a start and an end date.';
  if (from > to) return 'The end date is before the start date.';
  if (dayCount(from, to) > responseRangeDaysLimit) return 'Choose a period of at most a year.';
  return null;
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
export const bucketText = (start: string, interval: ConversionReport['interval']) =>
  (interval === 'day' ? shortDayFormat : monthFormat).format(asDate(start));

export const PeriodSelect = <Value extends string>({
  value,
  choices,
  onChange,
}: {
  value: Value;
  choices: readonly { value: Value; label: string }[];
  onChange: (value: Value) => void;
}) => (
  <Select value={value} onValueChange={(next) => onChange(next as Value)}>
    <SelectTrigger aria-label="Period">
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      {choices.map((choice) => (
        <SelectItem key={choice.value} value={choice.value}>
          {choice.label}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
);

export const CustomPeriodForm = ({
  view,
  invalid,
  onApply,
}: {
  view: { from: string; to: string };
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
