import { PlusIcon } from 'lucide-react';
import { Link, NavLink, Outlet } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/layouts/page-header';
import { cn } from '@/lib/utils';
import { useConnectedRecords } from '@/records/connected-records';
import { instructionsPath, packetsPath, recordKey } from '@/records/model';
import { RecordCollection, SummaryLink } from '@/records/record-summary';

const sections = [
  { path: instructionsPath, label: 'Personal instructions' },
  { path: packetsPath, label: 'Emergency packets' },
] as const;

export const PreparationLayout = () => {
  const { ready, failed } = useConnectedRecords();
  return (
    <>
      <nav
        aria-label="Preparation"
        className="mb-6 flex flex-wrap gap-2 border-b border-divider pb-2"
      >
        {sections.map(({ path, label }) => (
          <NavLink
            key={path}
            to={path}
            className={({ isActive }) =>
              cn(
                'flex min-h-11 items-center rounded-md px-3 font-medium no-underline hover:bg-hover',
                isActive
                  ? 'bg-hover text-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )
            }
          >
            {label}
          </NavLink>
        ))}
      </nav>
      {failed ? (
        <Alert title="Preparation couldn’t load" variant="danger" />
      ) : ready ? (
        <Outlet />
      ) : (
        <p role="status" className="text-muted-foreground">
          Loading your records…
        </p>
      )}
    </>
  );
};

export const InstructionsPage = () => {
  const { catalog } = useConnectedRecords();
  const records = [...catalog.values()].filter(({ ref }) => ref.kind === 'instruction');
  return (
    <>
      <PageHeader
        title="Personal instructions"
        description="Write practical guidance or personal wishes, such as how to run your household or where to find important information."
        action={
          <Button asChild>
            <Link to={`${instructionsPath}/new`}>
              <PlusIcon aria-hidden /> New instruction
            </Link>
          </Button>
        }
      />
      {records.length ? (
        <RecordCollection label="Personal instructions" records={records} />
      ) : (
        <p className="rounded-md border border-divider bg-surface p-5 text-muted-foreground">
          You can start with a title and fill in the instructions later.
        </p>
      )}
    </>
  );
};

export const PacketsPage = () => {
  const { catalog } = useConnectedRecords();
  const records = [...catalog.values()].filter(({ ref }) => ref.kind === 'emergency-packet');
  return (
    <>
      <PageHeader
        title="Emergency packets"
        description="Privately assemble a selection of records you would want handy in an emergency."
        action={
          <Button asChild>
            <Link to={`${packetsPath}/new`}>
              <PlusIcon aria-hidden /> New packet
            </Link>
          </Button>
        }
      />
      {records.length ? (
        <ul
          aria-label="Emergency packets"
          className="divide-y divide-divider rounded-md border border-divider bg-surface p-1"
        >
          {records.map((record) => (
            <li key={recordKey(record.ref)}>
              <SummaryLink record={record} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-md border border-divider bg-surface p-5 text-muted-foreground">
          Create a packet and add to it as you decide what to include.
        </p>
      )}
    </>
  );
};
