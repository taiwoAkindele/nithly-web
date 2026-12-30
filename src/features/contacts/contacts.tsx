// The contacts list: views, search, filters, columns, and changes to several contacts at once.
import { useState } from 'react';
import { ChevronDown, ContactRound, Ellipsis, Plus, Upload } from 'lucide-react';
import {
  Link,
  useFetcher,
  useLoaderData,
  useLocation,
  useNavigation,
  useRevalidator,
  useSearchParams,
} from 'react-router';
import { Alert } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  contactLimits,
  contactStatus,
  contactViewInput,
  type ContactOptions,
  type ContactRow,
  type ContactView,
} from '@/api/contracts/contracts';
import { useExportDownload } from '@/api/download';
import { RequestError } from '@/app/layout';
import { ColumnsMenu } from '@/components/columns-menu';
import { formatDateTime } from '@/components/dates';
import { StatusBadge } from '@/components/status-badge';
import { periodText } from '@/features/reports/report-period';
import { useFeedback } from '@/hooks/use-feedback';
import { PageHeader } from '@/layouts/page-header';
import { pageMemory } from '@/lib/page-memory';
import { can } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import { asJson, ChoiceField, sendJson, TagPicker } from './contact-controls';
import {
  AddContactDialog,
  DeleteContactDialog,
  FormDialog,
  ownerChoices,
  statusChoices,
} from './contact-dialogs';
import { FilterPanel } from './contact-filters';
import {
  allColumns,
  campaignKeys,
  defaultColumns,
  filterCount,
  filterParams,
  viewParams,
  type ContactColumn,
} from './contact-query';
import {
  searchMemory,
  type ContactsResult,
  type ListIntent,
  type loadContacts,
} from './contact-route';
import { DeleteViewDialog, SaveViewDialog, TagsDialog } from './contact-views';
import {
  columnLabels,
  contactPath,
  daysLeft,
  marketingLabels,
  personName,
  plural,
  sourceName,
  statusLabels,
} from './contact-words';

type LoadedList = NonNullable<Awaited<ReturnType<typeof loadContacts>>['list']>;
type Organization = Awaited<ReturnType<typeof loadContacts>>['organization'];

/* ------------------------------------------------------------------ columns */

const Truncated = ({ text }: { text: string | null }) =>
  text ? (
    <span className="block max-w-48 truncate" title={text}>
      {text}
    </span>
  ) : (
    <span className="text-muted-foreground">—</span>
  );

const cells: Record<ContactColumn, (row: ContactRow) => React.ReactNode> = {
  email: (row) => <Truncated text={row.email} />,
  phone: (row) => <Truncated text={row.phone} />,
  company: (row) => <Truncated text={row.company} />,
  jobTitle: (row) => <Truncated text={row.jobTitle} />,
  status: (row) => <Badge>{statusLabels[row.status]}</Badge>,
  owner: (row) => <Truncated text={row.owner && personName(row.owner)} />,
  tags: (row) =>
    row.tags.length === 0 ? (
      <Truncated text={null} />
    ) : (
      <span className="flex max-w-64 gap-1">
        {row.tags.slice(0, 2).map((tag) => (
          <Badge key={tag.id} variant="outline" className="min-w-0 shrink">
            <span className="truncate">{tag.name}</span>
          </Badge>
        ))}
        {row.tags.length > 2 && (
          <span className="text-muted-foreground">
            +{row.tags.length - 2}
            <span className="sr-only"> more</span>
          </span>
        )}
      </span>
    ),
  originalSource: (row) => <Truncated text={sourceName(row.originalSource)} />,
  latestSource: (row) => <Truncated text={sourceName(row.latestSource)} />,
  marketing: (row) => marketingLabels[row.marketing],
  submissionCount: (row) => row.submissionCount.toLocaleString(),
  createdAt: (row) => formatDateTime(row.createdAt),
  lastActivityAt: (row) => formatDateTime(row.lastActivityAt),
};
const sortable: Partial<Record<ContactColumn, string>> = {
  createdAt: 'createdAt',
  lastActivityAt: 'lastActivityAt',
};

const columnsFor = (
  orgId: string,
  columns: readonly ContactColumn[],
  deleted: boolean,
): DataTableColumn<ContactRow>[] => [
  {
    id: 'name',
    header: 'Name',
    sortKey: 'name',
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
  ...columns.map((column): DataTableColumn<ContactRow> => {
    const sortKey = sortable[column];
    return {
      id: column,
      header: columnLabels[column],
      cell: cells[column],
      className: 'whitespace-nowrap',
      ...(sortKey && { sortKey }),
    };
  }),
  ...(deleted
    ? [
        {
          id: 'purgeAt',
          header: 'Goes for good',
          cell: (row: ContactRow) =>
            row.purgeAt ? `In ${plural(daysLeft(row.purgeAt), 'day')}` : '—',
        },
      ]
    : []),
];

/* ------------------------------------------------------------------ several at once */

type BulkAction = 'tag' | 'untag' | 'status' | 'assign' | 'delete';

const BulkDialog = ({
  orgId,
  action,
  ids,
  options,
  canCreateTags,
  onDone,
  onClose,
}: {
  orgId: string;
  action: BulkAction;
  ids: string[];
  options: ContactOptions;
  canCreateTags: boolean;
  onDone: () => void;
  onClose: () => void;
}) => {
  const changing = useFetcher<ContactsResult>();
  const [value, setValue] = useState(action === 'status' ? 'contacted' : '');
  const [tagIds, setTagIds] = useState<string[]>([]);
  const pending = changing.state !== 'idle';
  useFeedback(changing, {
    inlineErrors: true,
    onDone: () => {
      onDone();
      onClose();
    },
  });
  const send = (input: Extract<ListIntent, { intent: 'bulk' }>['input']) =>
    void changing.submit({ intent: 'bulk', input } satisfies ListIntent, sendJson);
  const people = plural(ids.length, 'contact');

  if (action === 'delete') {
    return (
      <AlertDialog open onOpenChange={(open) => !open && onClose()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {people}?</AlertDialogTitle>
            <AlertDialogDescription>
              They move to Recently deleted for {contactLimits.recoveryDays} days. Form responses
              are kept.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {!pending && changing.data?.error && <RequestError {...changing.data.error} />}
          <AlertDialogFooter>
            <AlertDialogCancel>Go back</AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() => send({ action: 'delete', ids })}
            >
              {pending ? 'Deleting…' : `Delete ${people}`}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  }
  const tagging = action === 'tag' || action === 'untag';
  const words = {
    tag: { title: `Add tags to ${people}`, submit: 'Add tags' },
    untag: { title: `Remove tags from ${people}`, submit: 'Remove tags' },
    status: { title: `Set the status of ${people}`, submit: 'Set status' },
    assign: { title: `Assign ${people}`, submit: 'Save owner' },
  }[action];
  return (
    <FormDialog
      {...words}
      fetcher={changing}
      valid={!tagging || tagIds.length > 0}
      onClose={onClose}
      onSubmit={() => {
        if (tagging) return send({ action, ids, tagIds });
        if (action === 'status') {
          return send({ action, ids, status: contactStatus.parse(value) });
        }
        return send({ action, ids, ownerId: value || null });
      }}
    >
      {tagging && (
        <TagPicker
          orgId={orgId}
          tags={options.tags}
          selected={tagIds}
          onChange={setTagIds}
          canCreate={action === 'tag' && canCreateTags}
          max={20}
          disabled={pending}
        />
      )}
      {action === 'status' && (
        <ChoiceField label="Status" value={value} choices={statusChoices} onChange={setValue} />
      )}
      {action === 'assign' && (
        <ChoiceField
          label="Owner"
          value={value}
          choices={ownerChoices(options.people)}
          onChange={setValue}
          hint="Only people who can see contacts are listed."
        />
      )}
    </FormDialog>
  );
};

const ExportContactsDialog = ({
  request,
  what,
  onClose,
}: {
  request: Extract<ListIntent, { intent: 'export' }>['input'];
  what: string;
  onClose: () => void;
}) => {
  const exporting = useFetcher<ContactsResult>();
  useExportDownload(exporting, { onDone: onClose });
  return (
    <FormDialog
      title="Export contacts"
      description={`A CSV file of ${what}. It holds personal data, so store and share it with care. Contacts whose processing is restricted are left out.`}
      submit="Download CSV"
      busyText="Preparing…"
      fetcher={exporting}
      onClose={onClose}
      onSubmit={() => void exporting.submit(asJson({ intent: 'export', input: request }), sendJson)}
    >
      {null}
    </FormDialog>
  );
};

/* ------------------------------------------------------------------ views */

const tabClass = (active: boolean) =>
  cn(
    'relative -mb-px shrink-0 border-b-2 border-transparent px-1 py-2.5 text-sm font-medium whitespace-nowrap text-muted-foreground hover:text-foreground',
    active && 'border-link text-foreground',
  );
const standardViews = [
  { key: 'all', label: 'All contacts', search: '' },
  { key: 'mine', label: 'My contacts', search: 'owner=me' },
  { key: 'new', label: 'New this week', search: 'created=7' },
];

/** Says the list is one campaign's people, counted as the campaign counts them. */
const CampaignNote = ({
  orgId,
  campaign: { id, model, contact, days, from, to },
  name,
  onClear,
}: {
  orgId: string;
  campaign: NonNullable<LoadedList['query']['campaign']>;
  name: string | null;
  onClear: () => void;
}) => {
  const period =
    from && to ? periodText(from, to) : days ? `the last ${plural(days, 'day')}` : 'any time';
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-divider bg-surface px-4 py-3 text-sm">
      <p className="min-w-0 wrap-anywhere">
        {contact === 'new' && 'New contacts who'}
        {contact === 'existing' && 'Existing contacts who'}
        {!contact && 'People who'} responded through{' '}
        <Link to={`/organizations/${orgId}/campaigns/${id}`} className="font-medium">
          {name ?? 'a campaign'}
        </Link>
        <span className="text-muted-foreground">
          {' · '}
          {period} · {model === 'first' ? 'first touch' : 'converting visit'}
        </span>
      </p>
      <Button size="sm" variant="secondary" onClick={onClear}>
        Show all contacts
      </Button>
    </div>
  );
};

const ViewTabs = ({
  views,
  view,
  inCampaign,
  deleted,
  filters,
  onSave,
  onChange,
  onDelete,
  canChange,
}: {
  views: readonly ContactView[];
  view: ContactView | null;
  /** One campaign's people: none of the views, and not something a view can hold. */
  inCampaign: boolean;
  deleted: boolean;
  filters: string;
  onSave: () => void;
  onChange: () => void;
  onDelete: () => void;
  canChange: boolean;
}) => {
  const { pathname } = useLocation();
  const inMenu = deleted || Boolean(view);
  return (
    <nav
      aria-label="Contact views"
      className="mb-4 flex gap-5 overflow-x-auto border-b border-divider"
    >
      {standardViews.map(({ key, label, search }) => {
        const active = !inMenu && !inCampaign && filters === search;
        return (
          <Link
            key={key}
            to={{ pathname, search }}
            aria-current={active ? 'page' : false}
            preventScrollReset
            className={tabClass(active)}
          >
            {label}
          </Link>
        );
      })}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className={cn(tabClass(inMenu), 'inline-flex cursor-pointer items-center gap-1.5')}
          >
            <span className="max-w-48 truncate">
              {deleted ? 'Recently deleted' : (view?.name ?? 'Saved views')}
            </span>
            {inMenu && <span className="sr-only">. Other views</span>}
            <ChevronDown aria-hidden className="size-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-w-72">
          <DropdownMenuLabel>
            {views.length === 0 ? 'No saved views yet' : 'Saved views'}
          </DropdownMenuLabel>
          {views.map((item) => (
            <DropdownMenuItem key={item.id} asChild>
              <Link
                to={{ pathname, search: viewParams(item).toString() }}
                aria-current={item.id === view?.id ? 'true' : undefined}
              >
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                {item.shared && <span className="text-xs text-muted-foreground">Shared</span>}
              </Link>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          {!deleted && !inCampaign && (
            <DropdownMenuItem onSelect={onSave}>Save as a new view</DropdownMenuItem>
          )}
          {view && canChange && (
            <>
              <DropdownMenuItem onSelect={onChange}>Change this view</DropdownMenuItem>
              <DropdownMenuItem onSelect={onDelete}>Delete this view</DropdownMenuItem>
            </>
          )}
          <DropdownMenuItem asChild>
            <Link to={{ pathname, search: 'deleted=1' }}>Recently deleted</Link>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </nav>
  );
};

/* ------------------------------------------------------------------ page */

/** The columns chosen for each view, remembered while the dashboard stays open. */
const columnMemory = (orgId: string, viewId: string) => `contacts-columns:${orgId}:${viewId}`;
/** Showing only the name is a choice too, and different from never having chosen. */
const noColumns = '-';
const chosenColumns = (orgId: string, view: ContactView | null): ContactColumn[] => {
  const kept = pageMemory.read(columnMemory(orgId, view?.id ?? ''));
  if (kept === noColumns) return [];
  const parsed = contactViewInput.shape.columns.safeParse(kept ? kept.split(',') : undefined);
  return parsed.success ? parsed.data : (view?.columns ?? defaultColumns);
};

type OpenDialog =
  | { kind: 'add' | 'tags' | 'export' | 'save-view' | 'change-view' | 'delete-view' }
  | { kind: 'bulk'; action: BulkAction }
  | { kind: 'export-chosen' }
  | { kind: 'delete'; row: ContactRow };

const ContactsList = ({ organization, list }: { organization: Organization; list: LoadedList }) => {
  const { query, result, error, options, running, campaignName } = list;
  const orgId = organization.id;
  const navigation = useNavigation();
  const location = useLocation();
  const revalidator = useRevalidator();
  const restoring = useFetcher<ContactsResult>();
  const [searchParams, setSearchParams] = useSearchParams();
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const view = options.views.find(({ id }) => id === searchParams.get('view')) ?? null;
  // Changing the columns re-renders; what was chosen lives in memory with the search text.
  const [, setColumnChanges] = useState(0);
  const columns = chosenColumns(orgId, view);
  const clearSelection = () => setSelected(new Set());
  useFeedback(restoring, { onDone: clearSelection });

  const allowed = {
    create: can(organization, 'contacts.create'),
    edit: can(organization, 'contacts.edit'),
    assign: can(organization, 'contacts.assign'),
    import: can(organization, 'contacts.import'),
    export: can(organization, 'contacts.export'),
    delete: can(organization, 'contacts.delete'),
    settings: can(organization, 'contacts.settings'),
  };
  const tableBusy =
    revalidator.state === 'loading' ||
    (navigation.state === 'loading' && navigation.location?.pathname === location.pathname);
  const filters = filterParams(query.filters).toString();
  const filtered = filterCount(query.filters) > 0;
  const rows = result?.items ?? [];
  const chosen = rows.filter(({ id }) => selected.has(id)).map(({ id }) => id);

  const go = (params: URLSearchParams, replace = false) => {
    clearSelection();
    if (params.toString() === searchParams.toString()) void revalidator.revalidate();
    else void setSearchParams(params, { preventScrollReset: true, replace });
  };
  const update = (changes: Record<string, string>, resetPage = true, replace = false) => {
    const params = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(changes)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    if (resetPage) params.delete('page');
    go(params, replace);
  };
  const search = (q: string) => {
    if (q === query.q) return;
    pageMemory.write(searchMemory(orgId), q);
    update({}, true, true);
  };
  const applyFilters = (next: typeof query.filters) => {
    const params = filterParams(next);
    for (const key of ['sort', 'direction', 'pageSize', 'view', ...campaignKeys]) {
      const value = searchParams.get(key);
      if (value) params.set(key, value);
    }
    go(params);
  };
  const clearAll = () => {
    pageMemory.write(searchMemory(orgId), '');
    if (query.deleted) return update({}, true);
    return applyFilters({});
  };
  const setColumns = (next: ContactColumn[]) => {
    pageMemory.write(columnMemory(orgId, view?.id ?? ''), next.join(',') || noColumns);
    setColumnChanges((count) => count + 1);
  };
  const restore = (ids: string[]) =>
    void restoring.submit(
      { intent: 'bulk', input: { action: 'restore', ids } } satisfies ListIntent,
      sendJson,
    );
  const exportable = result ? plural(result.total, 'contact') : 'these contacts';
  const close = () => setDialog(null);

  return (
    <div className="min-w-0">
      <PageHeader
        title="Contacts"
        description="Everyone your business is in touch with."
        action={
          <div className="flex flex-wrap gap-2">
            {allowed.import && (
              <Button asChild size="sm" variant="secondary">
                <Link to="import">
                  <Upload aria-hidden /> Import
                </Link>
              </Button>
            )}
            {allowed.create && (
              <Button size="sm" onClick={() => setDialog({ kind: 'add' })}>
                <Plus aria-hidden /> Add contact
              </Button>
            )}
            {allowed.settings && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="size-9 px-0"
                    aria-label="More contact settings"
                  >
                    <Ellipsis aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setDialog({ kind: 'tags' })}>
                    Manage tags
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        }
      />
      {running && (
        <Alert variant="info" title="An import is running" className="mb-6">
          {running.processed.toLocaleString()} of {plural(running.rows, 'row')} done. New contacts
          appear here as it goes.{' '}
          <Link to={`import?import=${running.id}`} className="underline underline-offset-4">
            See its progress
          </Link>
        </Alert>
      )}
      <ViewTabs
        views={options.views}
        view={view}
        inCampaign={Boolean(query.campaign)}
        deleted={query.deleted}
        filters={filters}
        canChange={Boolean(view && (view.shared ? allowed.settings : view.mine))}
        onSave={() => setDialog({ kind: 'save-view' })}
        onChange={() => setDialog({ kind: 'change-view' })}
        onDelete={() => setDialog({ kind: 'delete-view' })}
      />
      {query.campaign && (
        <CampaignNote
          orgId={orgId}
          campaign={query.campaign}
          name={campaignName}
          onClear={() => update(Object.fromEntries(campaignKeys.map((key) => [key, ''])))}
        />
      )}
      {query.deleted && (
        <p className="mb-4 text-sm text-muted-foreground">
          Deleted contacts can be restored for {contactLimits.recoveryDays} days. After that they go
          for good.
        </p>
      )}
      <DataTable
        key={query.deleted ? 'deleted' : 'active'}
        label={query.deleted ? 'Deleted contacts' : 'Contacts'}
        columns={columnsFor(orgId, columns, query.deleted)}
        rows={rows}
        rowId={(row) => row.id}
        search={{ label: 'Search name, email, phone…', value: query.q, onChange: search }}
        toolbar={
          <>
            {!query.deleted && (
              <FilterPanel
                orgId={orgId}
                options={options}
                filters={query.filters}
                onApply={applyFilters}
              />
            )}
            <ColumnsMenu
              all={allColumns}
              usual={defaultColumns}
              labels={columnLabels}
              columns={columns}
              onChange={setColumns}
            />
            {allowed.export && !query.deleted && (
              <Button
                size="sm"
                variant="secondary"
                disabled={!result || result.total === 0}
                onClick={() => setDialog({ kind: 'export' })}
              >
                Export
              </Button>
            )}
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
          more: result?.more ?? false,
          onPageChange: (page) => update({ page: String(page) }, false),
          onPageSizeChange: (pageSize) => update({ pageSize: String(pageSize) }),
        }}
        busy={tableBusy}
        {...(error && { error: { message: error, onRetry: () => void revalidator.revalidate() } })}
        {...((query.deleted
          ? allowed.delete
          : allowed.edit || allowed.assign || allowed.export || allowed.delete) && {
          selection: {
            selected,
            onChange: setSelected,
            label: (row: ContactRow) => `Select ${row.name}`,
            bulkActions: () =>
              query.deleted ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={restoring.state !== 'idle'}
                  onClick={() => restore(chosen)}
                >
                  Restore
                </Button>
              ) : (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="sm" variant="secondary">
                      Change selected <ChevronDown aria-hidden />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    {allowed.edit && (
                      <>
                        <DropdownMenuItem
                          onSelect={() => setDialog({ kind: 'bulk', action: 'tag' })}
                        >
                          Add tags
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onSelect={() => setDialog({ kind: 'bulk', action: 'untag' })}
                        >
                          Remove tags
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onSelect={() => setDialog({ kind: 'bulk', action: 'status' })}
                        >
                          Set status
                        </DropdownMenuItem>
                      </>
                    )}
                    {allowed.assign && (
                      <DropdownMenuItem
                        onSelect={() => setDialog({ kind: 'bulk', action: 'assign' })}
                      >
                        Assign
                      </DropdownMenuItem>
                    )}
                    {allowed.export && (
                      <DropdownMenuItem onSelect={() => setDialog({ kind: 'export-chosen' })}>
                        Export
                      </DropdownMenuItem>
                    )}
                    {allowed.delete && (
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() => setDialog({ kind: 'bulk', action: 'delete' })}
                      >
                        Delete
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              ),
          },
        })}
        actions={(row) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="ghost"
                className="size-9 px-0"
                aria-label={`Actions for ${row.name}`}
                disabled={restoring.state !== 'idle'}
              >
                <Ellipsis aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <Link to={contactPath(orgId, row.id)}>Open</Link>
              </DropdownMenuItem>
              {allowed.delete && !row.restricted && (
                <DropdownMenuItem
                  onSelect={() =>
                    query.deleted ? restore([row.id]) : setDialog({ kind: 'delete', row })
                  }
                >
                  {query.deleted ? 'Restore' : 'Delete'}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        empty={
          query.deleted ? (
            <p className="font-medium">Nothing was deleted recently.</p>
          ) : query.campaign ? (
            <p className="font-medium">Nobody has responded through this campaign here.</p>
          ) : (
            <>
              <ContactRound aria-hidden className="size-5 text-muted-foreground" />
              <p className="font-medium">
                Contacts appear here when someone sends a form that asks for their email.
              </p>
              <div className="mt-2 flex flex-wrap justify-center gap-2">
                {allowed.create && (
                  <Button size="sm" onClick={() => setDialog({ kind: 'add' })}>
                    <Plus aria-hidden /> Add contact
                  </Button>
                )}
                {allowed.import && (
                  <Button asChild size="sm" variant="secondary">
                    <Link to="import">Import</Link>
                  </Button>
                )}
                {can(organization, 'forms.manage') && (
                  <Button asChild size="sm" variant="secondary">
                    <Link to={`/organizations/${orgId}/forms`}>Create a form</Link>
                  </Button>
                )}
              </div>
            </>
          )
        }
        {...((query.q || filtered) && {
          noResults: { title: 'No matching contacts', onClear: clearAll },
        })}
      />
      {dialog?.kind === 'add' && <AddContactDialog orgId={orgId} onClose={close} />}
      {dialog?.kind === 'tags' && <TagsDialog orgId={orgId} tags={options.tags} onClose={close} />}
      {dialog?.kind === 'delete' && (
        <DeleteContactDialog orgId={orgId} contact={dialog.row} onClose={close} />
      )}
      {dialog?.kind === 'bulk' && (
        <BulkDialog
          orgId={orgId}
          action={dialog.action}
          ids={chosen}
          options={options}
          canCreateTags={allowed.edit}
          onDone={clearSelection}
          onClose={close}
        />
      )}
      {dialog?.kind === 'export' && (
        <ExportContactsDialog
          request={{
            q: query.q,
            filters: query.filters,
            ...(query.campaign && { campaign: query.campaign }),
            sort: query.sort,
            direction: query.direction,
          }}
          what={`${exportable}${filtered || query.q || query.campaign ? ', as filtered now' : ''}`}
          onClose={close}
        />
      )}
      {dialog?.kind === 'export-chosen' && (
        <ExportContactsDialog
          request={{ ids: chosen }}
          what={`the ${plural(chosen.length, 'contact')} you chose`}
          onClose={close}
        />
      )}
      {(dialog?.kind === 'save-view' || dialog?.kind === 'change-view') && (
        <SaveViewDialog
          orgId={orgId}
          view={dialog.kind === 'change-view' ? view : null}
          current={{
            filters: query.filters,
            sort: query.sort,
            direction: query.direction,
            columns,
          }}
          canShare={allowed.settings}
          onSaved={(viewId) => {
            pageMemory.write(columnMemory(orgId, viewId), '');
            update({ view: viewId });
          }}
          onClose={close}
        />
      )}
      {dialog?.kind === 'delete-view' && view && (
        <DeleteViewDialog
          orgId={orgId}
          view={view}
          onDeleted={() => update({ view: '' })}
          onClose={close}
        />
      )}
    </div>
  );
};

export const ContactsPage = () => {
  const { organization, list } = useLoaderData<typeof loadContacts>();
  if (list) return <ContactsList organization={organization} list={list} />;
  return (
    <>
      <PageHeader title="Contacts" />
      <Alert variant="info" title="You can’t see contacts in this workspace">
        Ask an owner or administrator of {organization.name} to give you access, under Team.
      </Alert>
    </>
  );
};
