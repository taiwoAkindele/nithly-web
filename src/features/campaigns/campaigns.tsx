// The campaigns list, and every tracking link in the workspace beside it.
import { useState } from 'react';
import { CalendarRange, Ellipsis, Megaphone, Plus } from 'lucide-react';
import { Link, useFetcher, useLoaderData, useLocation } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import type { CampaignRow } from '@/api/compatible';
import type { CampaignMoney, CampaignPageQuery } from '@/api/contracts/contracts';
import { useExportDownload } from '@/api/download';
import { ColumnsMenu } from '@/components/columns-menu';
import { formatDateTime } from '@/components/dates';
import { StatusBadge } from '@/components/status-badge';
import { personName } from '@/features/contacts/contact-words';
import { Known } from '@/features/reports/availability';
import { RateCell } from '@/features/reports/report-parts';
import { useFeedback } from '@/hooks/use-feedback';
import { PageHeader } from '@/layouts/page-header';
import { moneyText } from '@/lib/money';
import { pageMemory } from '@/lib/page-memory';
import { can } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import { CampaignStateDialog, CreateCampaignDialog } from './campaign-dialogs';
import { campaignRequest, type CampaignsResult, type loadCampaigns } from './campaign-route';
import type { Lifecycle } from './api';
import { campaignPath, datesText, stateBadge } from './campaign-words';
import { LinksTable } from './links-table';
import { useListAddress } from './use-list-address';

type Loaded = Awaited<ReturnType<typeof loadCampaigns>>;
type Organization = Loaded['organization'];
type View<Tab> = Extract<NonNullable<Loaded['view']>, { tab: Tab }>;

/* ------------------------------------------------------------------ columns */

const columnLabels = {
  state: 'State',
  owner: 'Owner',
  dates: 'Dates',
  conversions: 'Conversions',
  newContacts: 'New contacts',
  visits: 'Visits',
  rate: 'Conversion rate',
  budget: 'Budget',
  spent: 'Spent',
  remaining: 'Remaining',
  updatedAt: 'Last changed',
  createdAt: 'Created',
} as const;
type Column = keyof typeof columnLabels;
const allColumns = Object.keys(columnLabels) as Column[];
const moneyColumns: readonly Column[] = ['budget', 'spent', 'remaining'];
const usualColumns: Column[] = ['state', 'owner', 'dates', 'conversions', 'newContacts', 'visits'];

const none = <span className="text-muted-foreground">—</span>;
const amount = (money: CampaignMoney | null, key: 'budget' | 'spent' | 'remaining') =>
  money?.currency && money[key] !== null ? moneyText(money[key], money.currency) : none;
const cells: Record<Column, (row: CampaignRow) => React.ReactNode> = {
  state: ({ state }) => <StatusBadge status={stateBadge[state]} />,
  owner: ({ owner }) =>
    owner ? (
      <span className="block max-w-40 truncate" title={personName(owner)}>
        {personName(owner)}
      </span>
    ) : (
      none
    ),
  dates: ({ startsOn, endsOn }) => datesText(startsOn, endsOn),
  conversions: ({ results, availability }) => (
    <Known value={results.conversions} availability={availability?.conversions} />
  ),
  newContacts: ({ results }) => results.newContacts.toLocaleString(),
  visits: ({ results, availability }) => (
    <Known value={results.visits} availability={availability?.visits} />
  ),
  rate: ({ conversion, availability }) => (
    <RateCell conversion={conversion} availability={availability?.rate} />
  ),
  budget: ({ money }) => amount(money, 'budget'),
  spent: ({ money }) => amount(money, 'spent'),
  remaining: ({ money }) => amount(money, 'remaining'),
  updatedAt: ({ updatedAt }) => formatDateTime(updatedAt),
  createdAt: ({ createdAt }) => formatDateTime(createdAt),
};
const sortKeys: Partial<Record<Column, string>> = {
  dates: 'startsOn',
  updatedAt: 'updatedAt',
  createdAt: 'createdAt',
};
const numeric: readonly Column[] = [
  'conversions',
  'newContacts',
  'visits',
  'rate',
  ...moneyColumns,
];

const columnsFor = (orgId: string, columns: readonly Column[]): DataTableColumn<CampaignRow>[] => [
  {
    id: 'name',
    header: 'Name',
    sortKey: 'name',
    rowHeader: true,
    cell: ({ id, name }) => (
      <Link
        to={campaignPath(orgId, id)}
        className="block max-w-48 truncate font-medium sm:max-w-68"
        title={name}
      >
        {name}
      </Link>
    ),
  },
  ...columns.map((column): DataTableColumn<CampaignRow> => {
    const sortKey = sortKeys[column];
    return {
      id: column,
      header: columnLabels[column],
      cell: cells[column],
      className: cn('whitespace-nowrap', numeric.includes(column) && 'text-right tabular-nums'),
      ...(sortKey && { sortKey }),
    };
  }),
];

/** The columns chosen, remembered while the dashboard stays open. '-' is showing only the name. */
const columnMemory = (orgId: string) => `campaigns-columns:${orgId}`;
const chosenColumns = (orgId: string) => {
  const kept = pageMemory.read(columnMemory(orgId));
  return kept ? allColumns.filter((column) => kept.split(',').includes(column)) : usualColumns;
};

/* ------------------------------------------------------------------ list */

const DatesDialog = ({
  from,
  to,
  onApply,
  onClose,
}: {
  from: string;
  to: string;
  onApply: (from: string, to: string) => void;
  onClose: () => void;
}) => {
  const [dates, setDates] = useState({ from, to });
  const reversed = Boolean(dates.from && dates.to && dates.from > dates.to);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Campaign dates</DialogTitle>
          <DialogDescription>
            Shows campaigns planned for any part of these dates. Campaigns without dates are left
            out.
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (reversed) return;
            onApply(dates.from, dates.to);
            onClose();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="From">
              {(control) => (
                <Input
                  {...control}
                  type="date"
                  value={dates.from}
                  onChange={(event) => setDates({ ...dates, from: event.target.value })}
                />
              )}
            </Field>
            <Field
              label="To"
              announceError
              error={reversed ? 'The end date is before the start date.' : undefined}
            >
              {(control) => (
                <Input
                  {...control}
                  type="date"
                  value={dates.to}
                  onChange={(event) => setDates({ ...dates, to: event.target.value })}
                />
              )}
            </Field>
          </div>
          <DialogFooter>
            <Button
              variant="secondary"
              onClick={() => {
                onApply('', '');
                onClose();
              }}
            >
              Any dates
            </Button>
            <Button type="submit">Show campaigns</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

type OpenDialog = { kind: 'create' | 'dates' } | { kind: 'end' | 'archive'; campaign: CampaignRow };

const filtersOf = ({ q, state, owner, from, to, sort, direction }: CampaignPageQuery) => ({
  q,
  state,
  sort,
  direction,
  ...(owner && { owner }),
  ...(from && { from }),
  ...(to && { to }),
});

const CampaignsList = ({
  organization,
  view: { query, result, error, options },
  creating,
  setCreating,
}: {
  organization: Organization;
  view: View<'campaigns'>;
  creating: boolean;
  setCreating: (open: boolean) => void;
}) => {
  const orgId = organization.id;
  const canManage = can(organization, 'campaigns.manage');
  const seesMoney = can(organization, 'campaigns.budget.read');
  const { busy, update, retry } = useListAddress();
  const changing = useFetcher<CampaignsResult>();
  const exporting = useFetcher<CampaignsResult>();
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  // Changing the columns re-renders; what was chosen lives in memory.
  const [, setColumnChanges] = useState(0);
  useFeedback(changing);
  useFeedback(exporting);
  useExportDownload(exporting);
  const offered = allColumns.filter((column) => seesMoney || !moneyColumns.includes(column));
  const columns = chosenColumns(orgId).filter((column) => offered.includes(column));
  const send = (action: Lifecycle, campaignId: string) =>
    void changing.submit(...campaignRequest(orgId, { intent: action, campaignId }));
  const dated = Boolean(query.from ?? query.to);
  const filtered = Boolean(query.q || query.owner || dated || query.state !== 'current');
  const close = () => setDialog(null);
  return (
    <>
      <DataTable
        label="Campaigns"
        columns={columnsFor(orgId, columns)}
        rows={result?.items ?? []}
        rowId={(row) => row.id}
        search={{ label: 'Search campaigns', value: query.q, onChange: (q) => update({ q }, true) }}
        filters={[
          {
            label: 'Filter by state',
            value: query.state,
            choices: [
              { value: 'current', label: 'All but archived' },
              { value: 'draft', label: 'Draft' },
              { value: 'scheduled', label: 'Scheduled' },
              { value: 'active', label: 'Active' },
              { value: 'ended', label: 'Ended' },
              { value: 'archived', label: 'Archived' },
              { value: 'all', label: 'Every state' },
            ],
            onChange: (state) => update({ state: state === 'current' ? '' : state }),
          },
          {
            label: 'Filter by owner',
            value: query.owner ?? '',
            choices: [
              { value: '', label: 'Any owner' },
              { value: 'me', label: 'Me' },
              { value: 'none', label: 'Nobody' },
              ...options.people.map((person) => ({ value: person.id, label: personName(person) })),
            ],
            onChange: (owner) => update({ owner }),
          },
        ]}
        toolbar={
          <>
            <Button size="sm" variant="secondary" onClick={() => setDialog({ kind: 'dates' })}>
              <CalendarRange aria-hidden />
              {dated ? datesText(query.from ?? null, query.to ?? null) : 'Dates'}
            </Button>
            <ColumnsMenu
              all={offered}
              usual={usualColumns}
              labels={columnLabels}
              columns={columns}
              onChange={(next) => {
                pageMemory.write(columnMemory(orgId), next.join(',') || '-');
                setColumnChanges((count) => count + 1);
              }}
            />
            <Button
              size="sm"
              variant="secondary"
              disabled={!result || result.total === 0 || exporting.state !== 'idle'}
              onClick={() =>
                void exporting.submit(
                  ...campaignRequest(orgId, { intent: 'export', input: filtersOf(query) }),
                )
              }
            >
              {exporting.state === 'idle' ? 'Export' : 'Preparing…'}
            </Button>
          </>
        }
        sorting={{
          value: { key: query.sort, direction: query.direction },
          onChange: ({ key, direction }) => update({ sort: key, direction }),
        }}
        pagination={{
          page: result?.page ?? 1,
          pageSize: result?.pageSize ?? query.pageSize,
          total: result?.total ?? 0,
          onPageChange: (page) => update({ page: String(page) }, false, false),
          onPageSizeChange: (pageSize) => update({ pageSize: String(pageSize) }),
        }}
        busy={busy}
        {...(error && { error: { message: error, onRetry: retry } })}
        actions={(row) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="ghost"
                className="size-9 px-0"
                aria-label={`Actions for ${row.name}`}
                disabled={changing.state !== 'idle'}
              >
                <Ellipsis aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <Link to={campaignPath(orgId, row.id)}>Open</Link>
              </DropdownMenuItem>
              {canManage && (row.state === 'draft' || row.state === 'ended') && (
                <DropdownMenuItem onSelect={() => send('start', row.id)}>
                  {row.state === 'draft' ? 'Start' : 'Start again'}
                </DropdownMenuItem>
              )}
              {canManage && (row.state === 'active' || row.state === 'scheduled') && (
                <DropdownMenuItem onSelect={() => setDialog({ kind: 'end', campaign: row })}>
                  End
                </DropdownMenuItem>
              )}
              {canManage &&
                (row.state === 'archived' ? (
                  <DropdownMenuItem onSelect={() => send('restore', row.id)}>
                    Restore
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem onSelect={() => setDialog({ kind: 'archive', campaign: row })}>
                    Archive
                  </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        empty={
          <>
            <Megaphone aria-hidden className="size-5 text-muted-foreground" />
            <p className="font-medium">
              Plan a promotion, share its links and see the leads it brings.
            </p>
            {canManage && (
              <Button size="sm" className="mt-2" onClick={() => setCreating(true)}>
                <Plus aria-hidden /> Create campaign
              </Button>
            )}
          </>
        }
        {...(filtered && {
          noResults: {
            title: 'No matching campaigns',
            onClear: () => update({ q: '', state: '', owner: '', from: '', to: '' }),
          },
        })}
      />
      <p className="mt-3 text-sm text-muted-foreground">
        Results are everything recorded, by the visit each response was sent in. The conversion rate
        is the share of tracked visits that sent one; a dash means visits weren’t counted.
        {result?.items.some(
          ({ availability }) => availability?.newContacts.state === 'processing',
        ) &&
          ' Nithly is still working out which past responses came from new people, so new contacts may rise.'}
      </p>
      {creating && (
        <CreateCampaignDialog
          orgId={orgId}
          people={options.people}
          onClose={() => setCreating(false)}
        />
      )}
      {dialog?.kind === 'dates' && (
        <DatesDialog
          from={query.from ?? ''}
          to={query.to ?? ''}
          onApply={(from, to) => update({ from, to })}
          onClose={close}
        />
      )}
      {(dialog?.kind === 'end' || dialog?.kind === 'archive') && (
        <CampaignStateDialog
          orgId={orgId}
          campaign={dialog.campaign}
          action={dialog.kind}
          onClose={close}
        />
      )}
    </>
  );
};

/* ------------------------------------------------------------------ page */

const views = [
  { key: 'campaigns', label: 'All campaigns', search: '' },
  { key: 'links', label: 'Tracking links', search: '?tab=links' },
] as const;

export const CampaignsPage = () => {
  const { organization, view } = useLoaderData<typeof loadCampaigns>();
  const { pathname } = useLocation();
  const [creating, setCreating] = useState(false);
  if (!view) {
    return (
      <>
        <PageHeader title="Campaigns" />
        <Alert variant="info" title="You can’t see campaigns in this workspace">
          Ask an owner or administrator of {organization.name} to give you access, under Team.
        </Alert>
      </>
    );
  }
  return (
    <div className="min-w-0">
      <PageHeader
        title="Campaigns"
        description="Plan promotions, share tracking links and see what they bring."
        action={
          view.tab === 'campaigns' &&
          can(organization, 'campaigns.manage') && (
            <Button size="sm" onClick={() => setCreating(true)}>
              <Plus aria-hidden /> Create campaign
            </Button>
          )
        }
      />
      <nav aria-label="Campaign views" className="mb-4 flex gap-5 border-b border-divider">
        {views.map(({ key, label, search }) => (
          <Link
            key={key}
            to={{ pathname, search }}
            aria-current={key === view.tab ? 'page' : false}
            preventScrollReset
            className={cn(
              'relative -mb-px border-b-2 border-transparent px-1 py-2.5 text-sm font-medium text-muted-foreground hover:text-foreground',
              key === view.tab && 'border-link text-foreground',
            )}
          >
            {label}
          </Link>
        ))}
      </nav>
      {view.tab === 'campaigns' ? (
        <CampaignsList
          organization={organization}
          view={view}
          creating={creating}
          setCreating={setCreating}
        />
      ) : (
        <LinksTable
          orgId={organization.id}
          query={view.query}
          result={view.result}
          error={view.error}
          options={view.options}
          campaigns={view.campaigns}
          canManage={can(organization, 'campaigns.manage')}
        />
      )}
    </div>
  );
};
