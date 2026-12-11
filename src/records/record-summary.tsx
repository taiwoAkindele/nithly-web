import { FileTextIcon, KeyRoundIcon, PackageIcon, PinIcon } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useConnectedRecords } from './connected-records';
import {
  recordLabels,
  recordPath,
  sameRecord,
  type RecordKind,
  type RecordRef,
  type RecordSummary,
} from './model';
import { recordService } from './record-service';

const recordIcons = { document: FileTextIcon, asset: PackageIcon, credential: KeyRoundIcon };

export const RecordIcon = ({ kind }: { kind: RecordKind }) => {
  const Icon = recordIcons[kind];
  return (
    <span
      className="grid size-9 shrink-0 place-items-center rounded-md bg-hover text-link"
      aria-hidden
    >
      <Icon className="size-4" />
    </span>
  );
};

export const SummaryLink = ({ record }: { record: RecordSummary }) => (
  <Link
    to={recordPath(record.ref)}
    className="flex min-h-14 items-center gap-3 rounded-md px-3 py-2 text-foreground no-underline hover:bg-hover"
  >
    <RecordIcon kind={record.ref.kind} />
    <span className="min-w-0">
      <span className="block break-words font-medium">{record.name}</span>
      <span className="block break-words text-sm text-muted-foreground">
        {recordLabels[record.ref.kind]} · {record.vaultName}
      </span>
    </span>
  </Link>
);

export const PinRecord = ({ source }: { source: RecordRef }) => {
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
