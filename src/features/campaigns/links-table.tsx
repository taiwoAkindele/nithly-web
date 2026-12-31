// Tracking links and what each one brought, for the whole workspace or one campaign.
import { useState } from 'react';
import { Ellipsis, Link2, Plus } from 'lucide-react';
import { Link, useFetcher } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { TrackingLinkPage, TrackingLinkRow } from '@/api/compatible';
import type { CampaignOptions, TrackingLinkPageQuery } from '@/api/contracts/contracts';
import { StatusBadge } from '@/components/status-badge';
import { Known, notCounted } from '@/features/reports/availability';
import { RateCell } from '@/features/reports/report-parts';
import { useFeedback } from '@/hooks/use-feedback';
import { campaignRequest, type CampaignsResult } from './campaign-route';
import { campaignPath, channelChoices, linkChannel, tagsText } from './campaign-words';
import { CreateLinkDialog, RenameLinkDialog, ShareLinkDialog } from './link-dialogs';
import { useListAddress } from './use-list-address';

const columnsFor = (orgId: string, oneCampaign: boolean): DataTableColumn<TrackingLinkRow>[] => [
  {
    id: 'name',
    header: 'Name',
    sortKey: 'name',
    rowHeader: true,
    cell: (row) => (
      <span className="flex max-w-68 min-w-0 flex-col">
        <span className="flex items-center gap-2">
          <span className="truncate font-medium" title={row.name}>
            {row.name}
          </span>
          {row.archivedAt && <StatusBadge status="archived" />}
        </span>
        <span
          className="truncate text-xs font-normal text-muted-foreground"
          title={tagsText(row.tags)}
        >
          {tagsText(row.tags)}
        </span>
      </span>
    ),
  },
  ...(oneCampaign
    ? []
    : [
        {
          id: 'campaign',
          header: 'Campaign',
          cell: ({ campaign }: TrackingLinkRow) => (
            <Link
              to={campaignPath(orgId, campaign.id)}
              className="block max-w-48 truncate"
              title={campaign.name}
            >
              {campaign.name}
            </Link>
          ),
        },
      ]),
  { id: 'channel', header: 'Channel', cell: (row) => <Badge>{linkChannel(row)}</Badge> },
  {
    id: 'destination',
    header: 'Leads to',
    cell: ({ destination }) => {
      const text = destination.form?.name ?? destination.url?.replace(/^https:\/\//u, '') ?? '—';
      return (
        <span className="block max-w-48 truncate text-muted-foreground" title={text}>
          {text}
        </span>
      );
    },
  },
  {
    id: 'visits',
    header: 'Visits',
    className: 'text-right tabular-nums',
    // A form's own page counts no visits, so nought there would mislead.
    cell: ({ destination, results, availability }) =>
      destination.type === 'form' && results.visits === 0 ? (
        notCounted
      ) : (
        <Known value={results.visits} availability={availability?.visits} />
      ),
  },
  {
    id: 'conversions',
    header: 'Conversions',
    className: 'text-right tabular-nums',
    cell: ({ results, availability }) => (
      <Known value={results.conversions} availability={availability?.conversions} />
    ),
  },
  {
    id: 'newContacts',
    header: 'New contacts',
    className: 'text-right tabular-nums',
    cell: ({ results, availability }) => (
      <Known value={results.newContacts} availability={availability?.newContacts} />
    ),
  },
  {
    id: 'rate',
    header: 'Conversion rate',
    className: 'text-right tabular-nums',
    cell: ({ conversion, availability }) => (
      <RateCell conversion={conversion} availability={availability?.rate} />
    ),
  },
];

type OpenDialog = { kind: 'create' } | { kind: 'share' | 'rename'; link: TrackingLinkRow };

export const LinksTable = ({
  orgId,
  query,
  result,
  error,
  options,
  campaign,
  campaigns,
  canManage,
}: {
  orgId: string;
  query: TrackingLinkPageQuery;
  result: TrackingLinkPage | null;
  error: string | null;
  options: CampaignOptions;
  campaign?: { id: string; name: string };
  /** What a new link can belong to, where the page isn't one campaign's. */
  campaigns?: readonly { id: string; name: string }[];
  canManage: boolean;
}) => {
  const { busy, update, retry } = useListAddress();
  const changing = useFetcher<CampaignsResult>();
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  useFeedback(changing);
  const close = () => setDialog(null);
  const canCreate = canManage && (campaign !== undefined || (campaigns?.length ?? 0) > 0);
  const create = canCreate && (
    <Button size="sm" onClick={() => setDialog({ kind: 'create' })}>
      <Plus aria-hidden /> Create link
    </Button>
  );
  const filtered = Boolean(query.q || query.channel || query.state !== 'active');
  return (
    <>
      <DataTable
        label="Tracking links"
        columns={columnsFor(orgId, campaign !== undefined)}
        rows={result?.items ?? []}
        rowId={(row) => row.id}
        search={{ label: 'Search links', value: query.q, onChange: (q) => update({ q }, true) }}
        filters={[
          {
            label: 'Filter by channel',
            value: query.channel ?? '',
            choices: [{ value: '', label: 'All channels' }, ...channelChoices],
            onChange: (channel) => update({ channel }),
          },
          {
            label: 'Filter by state',
            value: query.state,
            choices: [
              { value: 'active', label: 'In use' },
              { value: 'archived', label: 'Archived' },
              { value: 'all', label: 'In use and archived' },
            ],
            onChange: (state) => update({ state: state === 'active' ? '' : state }),
          },
        ]}
        toolbar={create}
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
              <DropdownMenuItem onSelect={() => setDialog({ kind: 'share', link: row })}>
                Copy link or QR code
              </DropdownMenuItem>
              {canManage && (
                <>
                  <DropdownMenuItem onSelect={() => setDialog({ kind: 'rename', link: row })}>
                    Rename
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() =>
                      void changing.submit(
                        ...campaignRequest(orgId, {
                          intent: 'update-link',
                          linkId: row.id,
                          input: { archived: !row.archivedAt },
                        }),
                      )
                    }
                  >
                    {row.archivedAt ? 'Restore' : 'Archive'}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        empty={
          <>
            <Link2 aria-hidden className="size-5 text-muted-foreground" />
            <p className="font-medium">
              Give each place you share its own link, to see what each one brings.
            </p>
            {canManage && !canCreate && (
              <p className="text-sm text-muted-foreground">Create a campaign first.</p>
            )}
            {create && <div className="mt-2">{create}</div>}
          </>
        }
        {...(filtered && {
          noResults: {
            title: 'No matching links',
            onClear: () => update({ q: '', channel: '', state: '' }),
          },
        })}
      />
      <p className="mt-3 text-sm text-muted-foreground">
        Everything recorded, by the visit each response was sent in. Visits count people who
        accepted analytics, and the conversion rate is the share of them that sent a response.
        Archived links still count.
      </p>
      {dialog?.kind === 'create' && (
        <CreateLinkDialog
          orgId={orgId}
          options={options}
          {...(campaign ? { campaign } : { campaigns: campaigns ?? [] })}
          onClose={close}
        />
      )}
      {dialog?.kind === 'share' && <ShareLinkDialog link={dialog.link} onClose={close} />}
      {dialog?.kind === 'rename' && (
        <RenameLinkDialog orgId={orgId} link={dialog.link} onClose={close} />
      )}
    </>
  );
};
