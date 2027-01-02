import type { ReactNode } from 'react';
import { Link } from 'react-router';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';
import type { Availability, ConversionReport, ConversionSource } from '@/api/contracts/contracts';
import { coverageText, isKnown, notCounted } from './availability';
import { bucketText, periodText } from './report-period';

/**
 * The conversion rate of tracked visits: different visits with at least one accepted response,
 * out of those measured. Null when there's nothing to divide by.
 */
export const conversionRate = ({ measured, converted }: { measured: number; converted: number }) =>
  measured > 0
    ? (converted / measured).toLocaleString(undefined, {
        style: 'percent',
        maximumFractionDigits: 1,
      })
    : null;

/** A rate in a list, with what it covers beneath when that isn't everything. */
export const RateCell = ({
  conversion,
  availability,
}: {
  conversion: { measured: number; converted: number } | undefined;
  availability: Availability | undefined;
}) => {
  const rate = conversion && isKnown(availability) ? conversionRate(conversion) : null;
  if (!rate) return notCounted;
  const covers = coverageText(availability);
  return (
    <span className="flex flex-col">
      {rate}
      {covers && <span className="text-xs text-muted-foreground">{covers}</span>}
    </span>
  );
};

export type CountRow = { key: string; name: ReactNode; count: number };

/** A table of names and counts, in the shared table's cells (DataTable's values, without paging). */
export const CountTable = ({
  label,
  rows,
  valueLabel = 'Conversions',
  name = label,
}: {
  label: string;
  rows: CountRow[];
  valueLabel?: string;
  /** The table's accessible name, where two tables on a page share a column label. */
  name?: string;
}) => (
  <div className="mt-3 rounded-xl border border-divider bg-surface">
    <Table aria-label={name} className="text-sm">
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead scope="col" className="h-10 px-3 sm:px-4">
            {label}
          </TableHead>
          <TableHead scope="col" className="h-10 w-32 px-3 text-right sm:px-4">
            {valueLabel}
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

export const Section = ({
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

/**
 * Bars for each day or month. Hidden from screen readers: the table beneath holds the same
 * numbers. Hovering a bar shows its count. A day or month on its own keeps the width of a bar,
 * instead of filling the chart.
 */
export const TrendChart = ({
  series,
  interval,
}: {
  /** `counted: false`: nobody was counting then, so none means nothing. */
  series: readonly { start: string; count: number; counted?: boolean | undefined }[];
  interval: 'day' | 'month';
}) => {
  const largest = Math.max(1, ...series.map(({ count }) => count));
  const first = series[0];
  const last = series.at(-1);
  return (
    <div aria-hidden className="mt-3 rounded-xl border border-divider bg-surface p-4">
      <p className="mb-2 text-xs text-muted-foreground tabular-nums">{largest.toLocaleString()}</p>
      <div className="flex h-40 items-end gap-0.5 border-b border-divider">
        {series.map(({ start, count, counted = true }) => (
          <div
            key={start}
            className={cn(
              'group relative flex h-full flex-1 items-end',
              series.length === 1 && 'max-w-12',
              !counted && count === 0 && 'chart-gap',
            )}
          >
            <div
              className={cn(
                'w-full rounded-t-[calc(var(--radius-control)/2)] bg-chart-1 group-hover:opacity-80',
                count === 0 && 'invisible',
              )}
              style={{ height: `max(2px, ${(count / largest) * 100}%)` }}
            />
            <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-xs text-background shadow-lg group-hover:block">
              {bucketText(start, interval)}:{' '}
              {counted || count > 0 ? count.toLocaleString() : 'Not counted'}
            </span>
          </div>
        ))}
      </div>
      {first && last && (
        <div className="mt-2 flex justify-between gap-4 text-xs text-muted-foreground">
          <span>{bucketText(first.start, interval)}</span>
          {last !== first && <span>{bucketText(last.start, interval)}</span>}
        </div>
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ conversions */

const entryPointText: Record<ConversionSource, string> = {
  hosted: 'Hosted page',
  embed: 'Embedded form',
  api: 'API',
  unknown: 'Not recorded',
};

export const ReportTimeZone = ({
  timeZone,
  path,
}: {
  timeZone: string;
  /** Where it is changed, for people who can. */
  path: string | null;
}) => (
  <p className="mt-1 text-sm text-muted-foreground">
    Days run midnight to midnight in the {timeZone} time zone.{' '}
    {path && (
      <Link to={path} className="font-medium underline underline-offset-4">
        Change time zone
      </Link>
    )}
  </p>
);

/** How many conversions the report counts, and for which days. */
export const ConversionTotal = ({
  report,
  timeZonePath,
}: {
  report: ConversionReport;
  timeZonePath: string | null;
}) => (
  <section aria-labelledby="report-total">
    <h2 id="report-total" className="sr-only">
      Total
    </h2>
    <p className="text-3xl font-semibold tracking-tight tabular-nums">
      {report.total === 1 ? '1 conversion' : `${report.total.toLocaleString()} conversions`}
    </p>
    <p className="mt-1 text-muted-foreground">{periodText(report.from, report.to)}</p>
    <ReportTimeZone timeZone={report.timeZone} path={timeZonePath} />
  </section>
);

export const ConversionTrend = ({ report }: { report: ConversionReport }) => (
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
);

/** Whether responses came from the form's own page, an embed or the API. */
export const EntryPoints = ({ report }: { report: ConversionReport }) => (
  <Section id="report-sources" title="By entry point">
    <CountTable
      label="Entry point"
      rows={report.bySource.map(({ source, count }) => ({
        key: source,
        name: entryPointText[source],
        count,
      }))}
    />
  </Section>
);
