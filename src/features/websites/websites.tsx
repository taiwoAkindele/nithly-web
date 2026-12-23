// The websites directory: the list, its filters and adding a website.
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Ellipsis, Globe, Plus } from 'lucide-react';
import {
  Link,
  redirect,
  useFetcher,
  useLoaderData,
  useLocation,
  useNavigation,
  useRevalidator,
  useSearchParams,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from 'react-router';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import {
  Dialog,
  DialogClose,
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
import { useToast } from '@/components/ui/toast';
import { PageHeader } from '@/layouts/page-header';
import { cn } from '@/lib/utils';
import { ApiFailure, requireAuthentication } from '@/api/transport';
import { websitesApi } from './api';
import { workspacesApi } from '@/features/workspaces/api';
import { createWebsite, id, websitePageQuery, type WebsiteRow } from '@/api/contracts/contracts';
import { RequestError } from '@/app/layout';
import { can } from '@/lib/permissions';
import { StatusBadge } from '@/components/status-badge';
import {
  archiveDescription,
  DomainPreview,
  failure,
  formatDate,
  routeIds,
  type FormResult,
} from './website-shared';

/* ------------------------------------------------------------------ directory */

const paramsFor = (params: URLSearchParams) =>
  Object.fromEntries(
    ['q', 'status', 'sort', 'direction', 'page', 'pageSize'].flatMap((key) => {
      const value = params.get(key);
      return value ? [[key, value]] : [];
    }),
  );

export const loadWebsites = async ({ params, request }: LoaderFunctionArgs) => {
  const { orgId } = routeIds(params);
  const { signal } = request;
  const picked = websitePageQuery.safeParse(paramsFor(new URL(request.url).searchParams));
  const query = picked.success ? picked.data : websitePageQuery.parse({});
  const organization = await requireAuthentication(workspacesApi.organization(orgId, signal));
  try {
    const result = await requireAuthentication(websitesApi.websitesPage(orgId, query, signal));
    return { organization, query, result, error: null };
  } catch (error) {
    if (signal.aborted || !(error instanceof ApiFailure) || error.status < 500) throw error;
    return { organization, query, result: null, error: error.message };
  }
};

export const manageWebsites = async ({ params, request }: ActionFunctionArgs) => {
  const { orgId } = routeIds(params);
  const fields = await request.formData();
  const intent = fields.get('intent');
  const { signal } = request;
  try {
    if (intent === 'add') {
      const input = createWebsite.safeParse({
        name: fields.get('name'),
        domain: fields.get('domain'),
        operationId: fields.get('operationId'),
      });
      if (!input.success) {
        return {
          fields: Object.fromEntries(
            input.error.issues.flatMap(({ path: [field] }) =>
              field === 'name'
                ? [['name', 'Enter a website name between 2 and 80 characters.']]
                : field === 'domain'
                  ? [['domain', 'Enter your website’s domain, such as shop.example.com.']]
                  : [],
            ),
          ),
        } satisfies FormResult;
      }
      const added = await requireAuthentication(
        websitesApi.createWebsite(orgId, input.data, signal),
      );
      return redirect(`/organizations/${orgId}/websites/${added.id}`);
    }
    const target = id.safeParse(fields.get('target'));
    if (!target.success || (intent !== 'archive' && intent !== 'restore')) {
      return { error: { message: 'That website is unavailable.', requestId: undefined } };
    }
    if (intent === 'archive') {
      await requireAuthentication(websitesApi.archiveWebsite(orgId, target.data, signal));
      return { notice: 'Website archived.' } satisfies FormResult;
    }
    await requireAuthentication(websitesApi.restoreWebsite(orgId, target.data, signal));
    return { notice: 'Website restored.' } satisfies FormResult;
  } catch (error) {
    return failure(error);
  }
};

/** Home and the empty directory open the add dialog with { add: true } in the navigation state. */
const isAddRequest = (state: unknown) =>
  typeof state === 'object' && state !== null && 'add' in state && state.add === true;

const AddWebsiteDialog = ({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const adding = useFetcher<typeof manageWebsites>();
  const [operationId, setOperationId] = useState(() => crypto.randomUUID());
  const [domain, setDomain] = useState('');
  const pending = adding.state !== 'idle';
  const result: FormResult | undefined = adding.data;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add website</DialogTitle>
          <DialogDescription>
            Add the website you want to capture leads from. You’ll verify its domain next.
          </DialogDescription>
        </DialogHeader>
        <adding.Form
          method="post"
          className="space-y-4"
          onChange={() => setOperationId(crypto.randomUUID())}
        >
          {result?.error && <RequestError {...result.error} />}
          <input type="hidden" name="intent" value="add" />
          <input type="hidden" name="operationId" value={operationId} />
          <Field
            label="Website name"
            hint="For your team, such as Lagos shop."
            error={result?.fields?.name}
          >
            {(control) => (
              <Input
                {...control}
                name="name"
                required
                minLength={2}
                maxLength={80}
                readOnly={pending}
                autoFocus
              />
            )}
          </Field>
          <Field
            label="Domain"
            hint={<DomainPreview value={domain} />}
            error={result?.fields?.domain}
          >
            {(control) => (
              <Input
                {...control}
                name="domain"
                inputMode="url"
                autoComplete="url"
                autoCapitalize="none"
                spellCheck={false}
                required
                maxLength={2048}
                readOnly={pending}
                value={domain}
                onChange={(event) => setDomain(event.target.value)}
              />
            )}
          </Field>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? 'Adding…' : 'Add website'}
            </Button>
          </DialogFooter>
        </adding.Form>
      </DialogContent>
    </Dialog>
  );
};

const websiteColumns = (orgId: string): DataTableColumn<WebsiteRow>[] => [
  {
    id: 'name',
    header: 'Website',
    sortKey: 'name',
    rowHeader: true,
    cell: ({ id: websiteId, name, hostname }) => (
      <div className="flex min-w-0 flex-col">
        <Link
          to={`/organizations/${orgId}/websites/${websiteId}`}
          className="max-w-48 truncate font-medium sm:max-w-68"
          title={name}
        >
          {name}
        </Link>
        <span
          className="max-w-48 truncate text-xs text-muted-foreground sm:max-w-68"
          title={hostname ?? undefined}
        >
          {hostname ?? 'No domain'}
        </span>
      </div>
    ),
  },
  {
    id: 'domain',
    header: 'Domain',
    cell: ({ domainStatus }) => <StatusBadge status={domainStatus ?? 'no_domain'} />,
  },
  {
    id: 'production',
    header: 'Production',
    cell: ({ productionEligible }) => (
      <StatusBadge status={productionEligible ? 'eligible' : 'not_eligible'} />
    ),
  },
  {
    id: 'createdAt',
    header: 'Added',
    sortKey: 'createdAt',
    className: 'min-w-30',
    cell: ({ createdAt }) => formatDate(createdAt),
  },
];

export const WebsitesPage = () => {
  const { organization, query, result, error } = useLoaderData<typeof loadWebsites>();
  const manage = useFetcher<typeof manageWebsites>();
  const navigation = useNavigation();
  const location = useLocation();
  const revalidator = useRevalidator();
  const [searchParams, setSearchParams] = useSearchParams();
  const notify = useToast();
  const canAdd = can(organization, 'websites.create');
  const canLifecycle = can(organization, 'websites.lifecycle');
  const addRequested = canAdd && isAddRequest(location.state);
  const [adding, setAdding] = useState(addRequested);
  const [archiveTarget, setArchiveTarget] = useState<WebsiteRow | null>(null);
  const usage = result?.usage;
  const atLimit = usage ? usage.available === 0 : false;
  const busy = manage.state !== 'idle';
  const tableBusy =
    revalidator.state === 'loading' ||
    (navigation.state === 'loading' && navigation.location?.pathname === location.pathname);
  const handled = useRef<FormResult | undefined>(undefined);

  const showFeedback = useEffectEvent((feedback: FormResult) => {
    if (feedback.notice) notify({ title: feedback.notice, variant: 'success' });
    if (feedback.error) {
      notify({
        title: feedback.error.message,
        variant: 'danger',
        ...(feedback.error.requestId && { description: `Request ID ${feedback.error.requestId}` }),
      });
    }
  });
  useEffect(() => {
    if (manage.state === 'idle' && manage.data && handled.current !== manage.data) {
      handled.current = manage.data;
      showFeedback(manage.data);
    }
  }, [manage.data, manage.state]);

  useEffect(() => {
    // Forget the request so reloading the page does not open the dialog again.
    if (addRequested) {
      setSearchParams(searchParams, { replace: true, preventScrollReset: true, state: null });
    }
  }, [addRequested, searchParams, setSearchParams]);

  const update = (changes: Record<string, string>, resetPage = true, replace = false) => {
    const pending =
      navigation.location?.pathname === location.pathname
        ? new URLSearchParams(navigation.location.search)
        : searchParams;
    const params = new URLSearchParams(pending);
    for (const [key, value] of Object.entries(changes)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    if (resetPage) params.delete('page');
    if (params.toString() !== pending.toString()) {
      setSearchParams(params, { preventScrollReset: true, replace });
    }
  };

  const archivedView = query.status === 'archived';
  return (
    <div className="min-w-0">
      <PageHeader
        title="Websites"
        description={
          <>
            The sites {organization.name} captures leads from.
            {usage &&
              ` ${usage.active.toLocaleString()} of ${usage.limit.toLocaleString()} active websites in use.`}
            {atLimit && (canAdd || canLifecycle) && (
              <span>
                {canAdd
                  ? ' Archive a website to add another.'
                  : ' Archive a website before restoring another.'}
              </span>
            )}
          </>
        }
        action={
          canAdd && (
            <Button size="sm" onClick={() => setAdding(true)} disabled={atLimit}>
              <Plus aria-hidden /> Add website
            </Button>
          )
        }
      />
      {canAdd && <AddWebsiteDialog open={adding} onOpenChange={setAdding} />}
      <nav aria-label="Website views" className="mb-4 flex gap-5 border-b border-divider">
        {[
          { key: 'active', label: 'Active', search: '' },
          { key: 'archived', label: 'Archived', search: '?status=archived' },
        ].map((view) => (
          <Link
            key={view.key}
            to={{ pathname: location.pathname, search: view.search }}
            aria-current={view.key === query.status ? 'page' : false}
            preventScrollReset
            className={cn(
              'relative -mb-px border-b-2 border-transparent px-1 py-2.5 text-sm font-medium text-muted-foreground hover:text-foreground',
              view.key === query.status && 'border-link text-foreground',
            )}
          >
            {view.label}
          </Link>
        ))}
      </nav>
      <DataTable
        key={query.status}
        label={archivedView ? 'Archived websites' : 'Active websites'}
        columns={websiteColumns(organization.id)}
        rows={result?.items ?? []}
        rowId={(row) => row.id}
        search={{
          label: 'Search name or domain',
          value: query.q,
          onChange: (q) => update({ q }, true, true),
        }}
        sorting={{
          value: { key: query.sort, direction: query.direction },
          onChange: ({ key, direction }) => update({ sort: key, direction }),
        }}
        pagination={{
          page: result?.page ?? 1,
          pageSize: result?.pageSize ?? query.pageSize,
          total: result?.total ?? 0,
          onPageChange: (page) => update({ page: String(page) }, false),
          onPageSizeChange: (pageSize) => update({ pageSize: String(pageSize) }),
        }}
        busy={tableBusy}
        {...(error && { error: { message: error, onRetry: () => void revalidator.revalidate() } })}
        actions={(row) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="ghost"
                className="size-9 px-0"
                aria-label={`Actions for ${row.name}`}
                disabled={busy}
              >
                <Ellipsis aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <Link to={`/organizations/${organization.id}/websites/${row.id}`}>Open</Link>
              </DropdownMenuItem>
              {canLifecycle && (
                <DropdownMenuItem
                  disabled={row.status === 'archived' && atLimit}
                  onSelect={() => {
                    if (row.status === 'active') {
                      setArchiveTarget(row);
                      return;
                    }
                    void manage.submit({ intent: 'restore', target: row.id }, { method: 'post' });
                  }}
                >
                  {row.status === 'active' ? 'Archive' : 'Restore'}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        empty={
          <>
            <Globe aria-hidden className="size-5 text-muted-foreground" />
            <p className="font-medium">
              {archivedView
                ? 'No archived websites'
                : 'Add the website you want to capture leads from.'}
            </p>
            {!archivedView && canAdd && !atLimit && (
              <Button size="sm" className="mt-2" onClick={() => setAdding(true)}>
                <Plus aria-hidden /> Add website
              </Button>
            )}
          </>
        }
        {...(query.q && {
          noResults: { title: 'No matching websites', onClear: () => update({ q: '' }) },
        })}
      />
      <AlertDialog
        open={Boolean(archiveTarget)}
        onOpenChange={(open) => {
          if (!open) setArchiveTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="wrap-anywhere">
              Archive {archiveTarget?.name ?? 'website'}?
            </AlertDialogTitle>
            <AlertDialogDescription>{archiveDescription}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Go back</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={() => {
                if (archiveTarget) {
                  void manage.submit(
                    { intent: 'archive', target: archiveTarget.id },
                    { method: 'post' },
                  );
                }
              }}
            >
              Archive website
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
