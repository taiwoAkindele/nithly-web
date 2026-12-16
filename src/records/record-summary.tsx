import * as React from 'react';
import { useRecordService } from '@/accounts/workspace-provider';
import {
  FileTextIcon,
  FolderHeartIcon,
  KeyRoundIcon,
  LockKeyholeIcon,
  ListChecksIcon,
  NotebookPenIcon,
  PackageIcon,
  PinIcon,
} from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useConnectedRecords } from './connected-records';
import {
  matchesQuery,
  recordKey,
  recordLabels,
  recordPath,
  sameRecord,
  type RecordPresentation,
  type RecordRef,
  type RecordSummary,
} from './model';

const recordIcons = {
  document: FileTextIcon,
  asset: PackageIcon,
  credential: KeyRoundIcon,
  password: LockKeyholeIcon,
  'secure-note': NotebookPenIcon,
  instruction: ListChecksIcon,
  'emergency-packet': FolderHeartIcon,
};

export const RecordIcon = ({ kind }: { kind: RecordPresentation }) => {
  const Icon = recordIcons[kind];
  return (
    <span
      className="grid size-9 shrink-0 place-items-center rounded-md bg-hover text-link"
      aria-hidden
      data-record-icon={kind}
    >
      <Icon className="size-4" />
    </span>
  );
};

export const SummaryLink = ({
  record,
  detail,
}: {
  record: RecordSummary;
  detail?: React.ReactNode;
}) => (
  <Link
    to={recordPath(record.ref)}
    className="group flex min-h-14 items-center gap-3 rounded-md px-3 py-2 text-foreground no-underline hover:bg-hover"
  >
    <RecordIcon kind={record.presentation} />
    <span className="min-w-0">
      <span className="block break-words font-medium">{record.name}</span>
      <span className="block break-words text-sm text-muted-foreground group-hover:text-foreground">
        {recordLabels[record.presentation]} · {record.vaultName}
        {record.category ? ` · ${record.category}` : ''}
        {record.draft ? ' · Draft' : ''}
      </span>
      {detail && (
        <span className="block break-words text-sm text-muted-foreground group-hover:text-foreground">
          {detail}
        </span>
      )}
    </span>
  </Link>
);

export const RecordCollection = ({
  records,
  label,
  pageSize,
  detail,
}: {
  records: RecordSummary[];
  label: string;
  pageSize?: number;
  detail?: (record: RecordSummary, favourite: boolean) => React.ReactNode;
}) => {
  const { data } = useConnectedRecords();
  const [category, setCategory] = React.useState('');
  const [query, setQuery] = React.useState('');
  const [onlyFavourites, setOnlyFavourites] = React.useState(false);
  const [page, setPage] = React.useState(0);
  const pinned = new Set(data.pinned.map(recordKey));
  const categories = [...new Set(records.map((record) => record.category).filter(Boolean))].sort();
  const visible = records.filter(
    (record) =>
      (!onlyFavourites || pinned.has(recordKey(record.ref))) &&
      (!category || !categories.includes(category) || record.category === category) &&
      matchesQuery(record.searchText, query),
  );
  const pages = pageSize ? Math.ceil(visible.length / pageSize) : 1;
  const currentPage = Math.max(0, Math.min(page, pages - 1));
  const rows = pageSize
    ? visible.slice(currentPage * pageSize, (currentPage + 1) * pageSize)
    : visible;
  return (
    <div className="space-y-4">
      <div className="grid items-end gap-3 sm:grid-cols-[minmax(10rem,1fr)_minmax(8rem,14rem)_auto]">
        <Field label="Find by name or tag">
          {(control) => (
            <Input
              {...control}
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(0);
              }}
            />
          )}
        </Field>
        <Field label="Category">
          {(control) => (
            <select
              {...control}
              value={categories.includes(category) ? category : ''}
              onChange={(event) => {
                setCategory(event.target.value);
                setPage(0);
              }}
              className="min-h-11 min-w-0 rounded-md border border-input bg-surface px-3"
            >
              <option value="">All categories</option>
              {categories.map((current) => (
                <option key={current}>{current}</option>
              ))}
            </select>
          )}
        </Field>
        <Button
          variant="secondary"
          aria-pressed={onlyFavourites}
          onClick={() => {
            setOnlyFavourites(!onlyFavourites);
            setPage(0);
          }}
        >
          <PinIcon aria-hidden /> Favourites
        </Button>
      </div>
      {visible.length ? (
        <ul
          aria-label={label}
          className="divide-y divide-divider rounded-md border border-divider bg-surface p-1"
        >
          {rows.map((record) => (
            <li key={recordKey(record.ref)}>
              <SummaryLink
                record={record}
                detail={detail?.(record, pinned.has(recordKey(record.ref)))}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-md border border-divider bg-surface p-5 text-muted-foreground">
          No matching records.
        </p>
      )}
      {pages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            Page {currentPage + 1} of {pages}
          </p>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              disabled={currentPage === 0}
              onClick={() => setPage(currentPage - 1)}
            >
              Previous
            </Button>
            <Button
              variant="secondary"
              disabled={currentPage + 1 >= pages}
              onClick={() => setPage(currentPage + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

export const PinRecord = ({ source }: { source: RecordRef }) => {
  const recordService = useRecordService();
  const { data } = useConnectedRecords();
  const pinned = data.pinned.some((entry) => sameRecord(entry, source));
  return (
    <Button
      variant="secondary"
      aria-label="Pin record"
      aria-pressed={pinned}
      onClick={() => recordService.togglePin(source)}
    >
      <PinIcon className={cn(pinned && 'fill-current')} aria-hidden /> {pinned ? 'Pinned' : 'Pin'}
    </Button>
  );
};
