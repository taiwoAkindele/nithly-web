import { useEffect, useRef, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from './button';
import { Checkbox } from './checkbox';
import { Input } from './input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './table';

export type DataTableSort = { key: string; direction: 'asc' | 'desc' };

export type DataTableColumn<Row> = {
  id: string;
  header: string;
  cell: (row: Row) => ReactNode;
  sortKey?: string;
  className?: string;
  rowHeader?: boolean;
};

type Filter = {
  label: string;
  value: string;
  choices: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
};

type DataTableProps<Row> = {
  label: string;
  columns: readonly DataTableColumn<Row>[];
  rows: Row[];
  rowId: (row: Row) => string;
  search?: { label: string; value: string; onChange: (value: string) => void };
  filters?: Filter[];
  /** Other controls beside the search and filters. */
  toolbar?: ReactNode;
  sorting?: { value: DataTableSort; onChange: (sort: DataTableSort) => void };
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    /** Counting stopped at `total`: there are more. */
    more?: boolean;
    onPageChange: (page: number) => void;
    onPageSizeChange?: (pageSize: number) => void;
    pageSizes?: number[];
  };
  actions?: (row: Row) => ReactNode;
  selection?: {
    selected: ReadonlySet<string>;
    onChange: (next: Set<string>) => void;
    label: (row: Row) => string;
    bulkActions?: (selected: Row[]) => ReactNode;
  };
  busy?: boolean;
  error?: { message: string; onRetry: () => void };
  empty: ReactNode;
  noResults?: { title: string; onClear: () => void };
};

/** Radix Select reserves '' for "nothing chosen", so a filter's '' choice travels as this. */
const emptyChoice = '__all__';
const toChoice = (value: string) => (value === '' ? emptyChoice : value);
const fromChoice = (value: string) => (value === emptyChoice ? '' : value);

const DirectorySearch = ({
  label,
  value,
  onChange,
}: NonNullable<DataTableProps<never>['search']>) => {
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const send = useRef(onChange);
  useEffect(() => {
    send.current = onChange;
  }, [onChange]);
  const dispatch = (next: string) => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    onChange(next.trim());
  };

  useEffect(() => {
    if (timer.current === undefined && input.current && input.current.value.trim() !== value) {
      input.current.value = value;
    }
  }, [value]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return (
    <form
      className="relative min-w-48 flex-1 sm:max-w-80"
      onSubmit={(event) => {
        event.preventDefault();
        dispatch(input.current?.value ?? '');
      }}
    >
      <Search
        aria-hidden
        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        ref={input}
        type="search"
        aria-label={label}
        placeholder={label}
        defaultValue={value}
        maxLength={100}
        className="h-9 min-h-9 border-divider pl-9 text-sm"
        onChange={(event) => {
          const next = event.currentTarget.value.trim();
          window.clearTimeout(timer.current);
          // The effect owns the current route callback while the user keeps typing.
          timer.current = window.setTimeout(() => {
            timer.current = undefined;
            send.current(next);
          }, 280);
        }}
      />
    </form>
  );
};

const SelectionHead = ({
  count,
  size,
  onChange,
}: {
  count: number;
  size: number;
  onChange: (checked: boolean) => void;
}) => {
  const allSelected = size > 0 && count === size;
  const someSelected = count > 0 && count < size;

  return (
    <TableHead scope="col" className="w-10">
      <Checkbox
        aria-label="Select all rows on this page"
        checked={someSelected ? 'indeterminate' : allSelected}
        disabled={size === 0}
        onCheckedChange={(checked) => onChange(checked === true)}
      />
    </TableHead>
  );
};

export const DataTable = <Row,>({
  label,
  columns,
  rows,
  rowId,
  search,
  filters,
  toolbar,
  sorting,
  pagination,
  actions,
  selection,
  busy = false,
  error,
  empty,
  noResults,
}: DataTableProps<Row>) => {
  const tableRegion = useRef<HTMLDivElement>(null);
  const {
    total,
    more = false,
    page,
    pageSize,
    onPageChange,
    onPageSizeChange,
    pageSizes = [20, 50, 100],
  } = pagination;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const selectedRows = selection ? rows.filter((row) => selection.selected.has(rowId(row))) : [];
  const colSpan = columns.length + Number(Boolean(actions)) + Number(Boolean(selection));
  const selectable = !busy && !error && Boolean(selection);
  const updateSelection = (targets: Row[], checked: boolean) => {
    if (!selection) return;
    const next = new Set(selection.selected);
    for (const row of targets) {
      if (checked) next.add(rowId(row));
      else next.delete(rowId(row));
    }
    selection.onChange(next);
  };
  const actionColumn = 'sticky right-0 z-10 w-12 bg-surface px-2 text-right';
  const formatNumber = new Intl.NumberFormat();
  const resultText = total
    ? `${formatNumber.format((page - 1) * pageSize + 1)}–${formatNumber.format(Math.min(total, page * pageSize))} of ${formatNumber.format(total)}${more ? '+' : ''}`
    : '0 results';

  useEffect(() => {
    if (tableRegion.current) tableRegion.current.scrollTop = 0;
  }, [rows]);

  return (
    <div className="min-w-0 space-y-3">
      {(search || Boolean(filters?.length) || toolbar || selectedRows.length > 0) && (
        <div className="flex flex-wrap items-center gap-2">
          {search && <DirectorySearch {...search} />}
          {filters?.map((filter) => (
            <Select
              key={filter.label}
              value={toChoice(filter.value)}
              onValueChange={(value) => filter.onChange(fromChoice(value))}
            >
              <SelectTrigger aria-label={filter.label}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {filter.choices.map(({ value, label: choice }) => (
                  <SelectItem key={value} value={toChoice(value)}>
                    {choice}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ))}
          {toolbar}
          {selectable && selectedRows.length > 0 && (
            <div className="flex items-center gap-2 text-sm">
              <span>{selectedRows.length} selected on this page</span>
              {selection?.bulkActions?.(selectedRows)}
            </div>
          )}
        </div>
      )}
      <div className="min-w-0 rounded-md border border-divider bg-surface">
        <Table
          aria-label={label}
          aria-busy={busy}
          className="text-sm"
          containerProps={{
            ref: tableRegion,
            role: 'region',
            'aria-label': `${label} table area`,
            tabIndex: 0,
            className:
              'max-h-[max(15rem,40dvh)] rounded-md sm:max-h-[max(18rem,calc(100dvh-29rem))]',
          }}
        >
          <TableHeader className="sticky top-0 z-20 bg-surface shadow-[0_1px_0_var(--color-divider)]">
            <TableRow className="hover:bg-transparent">
              {selection && (
                <SelectionHead
                  size={selectable ? rows.length : 0}
                  count={selectedRows.length}
                  onChange={(checked) => updateSelection(rows, checked)}
                />
              )}
              {columns.map(({ id, header, sortKey, className }) => {
                const direction =
                  sorting?.value.key === sortKey ? sorting?.value.direction : undefined;
                const SortIcon =
                  direction === 'asc' ? ArrowUp : direction === 'desc' ? ArrowDown : ArrowUpDown;
                return (
                  <TableHead
                    key={id}
                    scope="col"
                    aria-sort={
                      direction ? (direction === 'asc' ? 'ascending' : 'descending') : undefined
                    }
                    className={cn('h-10 px-3 sm:px-4', className)}
                  >
                    {sortKey && sorting ? (
                      <button
                        type="button"
                        className={cn(
                          'inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-sm text-left hover:text-foreground',
                          direction && 'text-foreground',
                        )}
                        onClick={() =>
                          sorting.onChange({
                            key: sortKey,
                            direction: direction === 'asc' ? 'desc' : 'asc',
                          })
                        }
                      >
                        {header}
                        <SortIcon className="size-3.5" aria-hidden />
                      </button>
                    ) : (
                      header
                    )}
                  </TableHead>
                );
              })}
              {actions && (
                <TableHead scope="col" className={actionColumn}>
                  <span className="sr-only">Actions</span>
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {busy ? (
              Array.from({ length: 5 }, (_, index) => (
                <TableRow key={index} aria-hidden className="hover:bg-transparent">
                  {Array.from({ length: colSpan }, (_, column) => (
                    <TableCell key={column} className="h-12 px-3 sm:px-4">
                      <div className="h-3 w-3/5 min-w-4 rounded-sm bg-muted motion-safe:animate-pulse" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : error || rows.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={colSpan} className="h-40 whitespace-normal">
                  <div className="mx-auto flex max-w-68 flex-col items-center gap-2 text-center">
                    {error ? (
                      <>
                        <p role="alert" className="font-medium">
                          {error.message}
                        </p>
                        <Button size="sm" variant="secondary" onClick={error.onRetry}>
                          Try again
                        </Button>
                      </>
                    ) : noResults ? (
                      <>
                        <p className="font-medium">{noResults.title}</p>
                        <Button size="sm" variant="secondary" onClick={noResults.onClear}>
                          Clear filters
                        </Button>
                      </>
                    ) : (
                      empty
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => {
                const key = rowId(row);
                return (
                  <TableRow key={key} className="group">
                    {selection && (
                      <TableCell className="w-10">
                        <Checkbox
                          aria-label={selection.label(row)}
                          checked={selection.selected.has(key)}
                          onCheckedChange={(checked) => updateSelection([row], checked === true)}
                        />
                      </TableCell>
                    )}
                    {columns.map(({ id, className, cell, rowHeader }) =>
                      rowHeader ? (
                        <th
                          key={id}
                          scope="row"
                          className={cn(
                            'h-13 whitespace-nowrap px-3 text-left font-medium sm:px-4',
                            className,
                          )}
                        >
                          {cell(row)}
                        </th>
                      ) : (
                        <TableCell key={id} className={cn('h-13 px-3 sm:px-4', className)}>
                          {cell(row)}
                        </TableCell>
                      ),
                    )}
                    {actions && (
                      <TableCell className={cn(actionColumn, 'group-hover:bg-hover')}>
                        {actions(row)}
                      </TableCell>
                    )}
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <p role="status" aria-atomic="true">
          {busy ? `Loading ${label.toLowerCase()}…` : error ? '' : resultText}
        </p>
        {!error && total > 0 && (
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            {onPageSizeChange && (
              <div className="flex items-center gap-2">
                <span aria-hidden className="hidden sm:inline">
                  Rows per page
                </span>
                <Select
                  value={String(pageSize)}
                  onValueChange={(value) => onPageSizeChange(Number(value))}
                >
                  <SelectTrigger aria-label="Rows per page">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[...new Set([...pageSizes, pageSize])]
                      .sort((a, b) => a - b)
                      .map((size) => (
                        <SelectItem key={size} value={String(size)}>
                          {size}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <span className="tabular-nums">
              Page {page} of {pageCount}
            </span>
            <div className="flex items-center gap-1">
              <Button
                variant="secondary"
                size="sm"
                className="size-9 px-0"
                aria-label="Previous page"
                disabled={busy || page <= 1}
                onClick={() => onPageChange(page - 1)}
              >
                <ChevronLeft aria-hidden />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className="size-9 px-0"
                aria-label="Next page"
                disabled={busy || page >= pageCount}
                onClick={() => onPageChange(page + 1)}
              >
                <ChevronRight aria-hidden />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
