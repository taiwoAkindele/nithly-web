import type { ReactNode } from 'react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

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
  <div className="mt-3 rounded-md border border-divider bg-surface">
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
