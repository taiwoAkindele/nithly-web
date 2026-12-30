// The people who responded through a campaign. Work on them happens in Contacts.
import { ContactRound } from 'lucide-react';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { ContactRow } from '@/api/contracts/contracts';
import { formatDateTime } from '@/components/dates';
import { StatusBadge } from '@/components/status-badge';
import { contactPath, personName, statusLabels } from '@/features/contacts/contact-words';
import { contactsAddress, needsDates, type CampaignView, type TabOf } from './campaign-route';
import { ResultsFilter } from './results-filter';
import type { useListAddress } from './use-list-address';

const text = (value: string | null) =>
  value ? (
    <span className="block max-w-48 truncate" title={value}>
      {value}
    </span>
  ) : (
    <span className="text-muted-foreground">—</span>
  );
const columnsFor = (orgId: string): DataTableColumn<ContactRow>[] => [
  {
    id: 'name',
    header: 'Name',
    rowHeader: true,
    cell: (row) => (
      <span className="flex items-center gap-2">
        <Link
          to={contactPath(orgId, row.id)}
          className="max-w-48 truncate font-medium sm:max-w-68"
          title={row.name}
        >
          {row.name}
        </Link>
        {row.restricted && <StatusBadge status="restricted" />}
      </span>
    ),
  },
  { id: 'email', header: 'Email', cell: ({ email }) => text(email) },
  { id: 'status', header: 'Status', cell: ({ status }) => <Badge>{statusLabels[status]}</Badge> },
  { id: 'owner', header: 'Owner', cell: ({ owner }) => text(owner && personName(owner)) },
  {
    id: 'lastActivityAt',
    header: 'Last activity',
    className: 'whitespace-nowrap',
    cell: ({ lastActivityAt }) => formatDateTime(lastActivityAt),
  },
];

const choices = [
  { value: 'all', label: 'New and existing' },
  { value: 'new', label: 'New contacts' },
  { value: 'existing', label: 'Existing contacts' },
] as const;

export const CampaignContacts = ({
  orgId,
  campaignId,
  view,
  content: { result, error, paging },
  address: { busy, update, retry },
}: {
  orgId: string;
  campaignId: string;
  view: CampaignView;
  content: TabOf<'contacts'>;
  address: ReturnType<typeof useListAddress>;
}) => (
  <div className="space-y-6">
    <ResultsFilter view={view} update={update}>
      <Select
        value={view.contact || 'all'}
        onValueChange={(contact) => update({ contact: contact === 'all' ? '' : contact })}
      >
        <SelectTrigger aria-label="New or existing contacts">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {choices.map(({ value, label }) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {!needsDates(view) && (
        <Button asChild size="sm" variant="secondary">
          <Link to={contactsAddress(orgId, campaignId, view)}>Open in Contacts</Link>
        </Button>
      )}
    </ResultsFilter>
    {!needsDates(view) && (
      <>
        <DataTable
          label="Campaign contacts"
          columns={columnsFor(orgId)}
          rows={result?.items ?? []}
          rowId={(row) => row.id}
          pagination={{
            page: result?.page ?? 1,
            pageSize: result?.pageSize ?? paging.pageSize,
            total: result?.total ?? 0,
            more: result?.more ?? false,
            onPageChange: (page) => update({ page: String(page) }, false, false),
            onPageSizeChange: (pageSize) => update({ pageSize: String(pageSize) }),
          }}
          busy={busy}
          {...(error && { error: { message: error, onRetry: retry } })}
          empty={
            <>
              <ContactRound aria-hidden className="size-5 text-muted-foreground" />
              <p className="font-medium">Nobody has responded through this campaign here.</p>
            </>
          }
        />
        <p className="text-sm text-muted-foreground">
          People deleted since aren’t listed, so the campaign can count more than you see. Open in
          Contacts to assign, tag or export them.
        </p>
      </>
    )}
  </div>
);
