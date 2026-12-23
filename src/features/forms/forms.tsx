import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { ClipboardList, Ellipsis, Plus } from 'lucide-react';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { PageHeader } from '@/layouts/page-header';
import { cn } from '@/lib/utils';
import { ApiFailure, formFailure, requireAuthentication } from '@/api/transport';
import { formsApi } from './api';
import { websitesApi } from '@/features/websites/api';
import { workspacesApi } from '@/features/workspaces/api';
import {
  createForm,
  formPageQuery,
  id,
  websitePageQuery,
  type FormRow,
} from '@/api/contracts/contracts';
import { RequestError } from '@/app/layout';
import { can } from '@/lib/permissions';
import { StatusBadge } from '@/components/status-badge';

export const routeIds = (params: { orgId?: string; formId?: string }) => {
  const orgId = id.safeParse(params.orgId);
  if (!orgId.success) throw new Response(null, { status: 404 });
  const formId = params.formId === undefined ? undefined : id.safeParse(params.formId);
  if (formId && !formId.success) throw new Response(null, { status: 404 });
  return { orgId: orgId.data, formId: formId?.data };
};

const dateFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
export const formatDate = (value: string) => (
  <time dateTime={value}>{dateFormat.format(new Date(value))}</time>
);

type FormResult = {
  notice?: string;
  error?: ReturnType<typeof formFailure>;
  fields?: Record<string, string>;
};

const failure = (error: unknown): FormResult => {
  if (error instanceof ApiFailure && error.status === 422 && error.fields) {
    return { fields: error.fields };
  }
  return { error: formFailure(error) };
};

/* ------------------------------------------------------------------ directory */

const paramsFor = (params: URLSearchParams) =>
  Object.fromEntries(
    ['q', 'status', 'websiteId', 'sort', 'direction', 'page', 'pageSize'].flatMap((key) => {
      const value = params.get(key);
      return value ? [[key, value]] : [];
    }),
  );

/** Active websites, for the website filter and the new-form dialog. A workspace has few. */
const activeWebsites = async (orgId: string, signal: AbortSignal) => {
  const page = await requireAuthentication(
    websitesApi.websitesPage(
      orgId,
      websitePageQuery.parse({ status: 'active', sort: 'name', direction: 'asc', pageSize: 100 }),
      signal,
    ),
  );
  return page.items.map(({ id: websiteId, name }) => ({ id: websiteId, name }));
};

export const loadForms = async ({ params, request }: LoaderFunctionArgs) => {
  const { orgId } = routeIds(params);
  const { signal } = request;
  const picked = formPageQuery.safeParse(paramsFor(new URL(request.url).searchParams));
  const query = picked.success ? picked.data : formPageQuery.parse({});
  const organization = await requireAuthentication(workspacesApi.organization(orgId, signal));
  try {
    const [result, websites] = await Promise.all([
      requireAuthentication(formsApi.formsPage(orgId, query, signal)),
      can(organization, 'websites.read') ? activeWebsites(orgId, signal) : [],
    ]);
    return { organization, query, result, websites, error: null };
  } catch (error) {
    if (signal.aborted || !(error instanceof ApiFailure) || error.status < 500) throw error;
    return { organization, query, result: null, websites: [], error: error.message };
  }
};

export const manageForms = async ({ params, request }: ActionFunctionArgs) => {
  const { orgId } = routeIds(params);
  const fields = await request.formData();
  const intent = fields.get('intent');
  const { signal } = request;
  try {
    if (intent === 'create') {
      const input = createForm.safeParse({
        websiteId: fields.get('websiteId'),
        name: fields.get('name'),
        operationId: fields.get('operationId'),
      });
      if (!input.success) {
        return {
          fields: Object.fromEntries(
            input.error.issues.flatMap(({ path: [field] }) =>
              field === 'name'
                ? [['name', 'Enter a form name of up to 80 characters.']]
                : field === 'websiteId'
                  ? [['websiteId', 'Choose the website this form is for.']]
                  : [],
            ),
          ),
        } satisfies FormResult;
      }
      const created = await requireAuthentication(formsApi.createForm(orgId, input.data, signal));
      return redirect(`/organizations/${orgId}/forms/${created.id}`);
    }
    const target = id.safeParse(fields.get('target'));
    if (!target.success || (intent !== 'archive' && intent !== 'restore')) {
      return { error: { message: 'That form is unavailable.', requestId: undefined } };
    }
    await requireAuthentication(formsApi.changeFormStatus(orgId, target.data, intent, signal));
    return {
      notice: intent === 'archive' ? 'Form archived.' : 'Form restored.',
    } satisfies FormResult;
  } catch (error) {
    return failure(error);
  }
};

type WebsiteChoice = { id: string; name: string };

const NewFormDialog = ({
  open,
  onOpenChange,
  websites,
  orgId,
  preferredWebsite,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  websites: WebsiteChoice[];
  orgId: string;
  preferredWebsite: string | undefined;
}) => {
  const creating = useFetcher<typeof manageForms>();
  const [operationId, setOperationId] = useState(() => crypto.randomUUID());
  const [websiteId, setWebsiteId] = useState(
    () => preferredWebsite ?? (websites.length === 1 ? websites[0]?.id : undefined) ?? '',
  );
  const pending = creating.state !== 'idle';
  const result: FormResult | undefined = creating.data;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New form</DialogTitle>
          <DialogDescription>
            Start a draft. Nobody can see it until you publish it.
          </DialogDescription>
        </DialogHeader>
        {websites.length === 0 ? (
          <>
            <p className="text-sm text-muted-foreground">
              A form belongs to a website. Add the website it will collect responses from first.
            </p>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="secondary">Cancel</Button>
              </DialogClose>
              <Button asChild>
                <Link to={`/organizations/${orgId}/websites`} state={{ add: true }}>
                  Add website
                </Link>
              </Button>
            </DialogFooter>
          </>
        ) : (
          <creating.Form
            method="post"
            className="space-y-4"
            onChange={() => setOperationId(crypto.randomUUID())}
          >
            {result?.error && <RequestError {...result.error} />}
            <input type="hidden" name="intent" value="create" />
            <input type="hidden" name="operationId" value={operationId} />
            <input type="hidden" name="websiteId" value={websiteId} />
            <Field
              label="Form name"
              hint="For your team, such as Contact us."
              error={result?.fields?.name}
            >
              {(control) => (
                <Input
                  {...control}
                  name="name"
                  required
                  maxLength={80}
                  readOnly={pending}
                  autoFocus
                />
              )}
            </Field>
            <Field label="Website" error={result?.fields?.websiteId}>
              {(control) => (
                <Select
                  value={websiteId}
                  onValueChange={(value) => {
                    setWebsiteId(value);
                    setOperationId(crypto.randomUUID());
                  }}
                  disabled={pending}
                >
                  <SelectTrigger
                    {...control}
                    className="h-(--control-min-height) w-full border-input text-base"
                  >
                    <SelectValue placeholder="Choose a website" />
                  </SelectTrigger>
                  <SelectContent>
                    {websites.map((website) => (
                      <SelectItem key={website.id} value={website.id}>
                        {website.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="secondary">Cancel</Button>
              </DialogClose>
              <Button type="submit" disabled={pending}>
                {pending ? 'Creating…' : 'Create form'}
              </Button>
            </DialogFooter>
          </creating.Form>
        )}
      </DialogContent>
    </Dialog>
  );
};

const formColumns = (orgId: string): DataTableColumn<FormRow>[] => [
  {
    id: 'name',
    header: 'Form',
    sortKey: 'name',
    rowHeader: true,
    cell: ({ id: formId, name, website }) => (
      <div className="flex min-w-0 flex-col">
        <Link
          to={`/organizations/${orgId}/forms/${formId}`}
          className="max-w-48 truncate font-medium sm:max-w-68"
          title={name}
        >
          {name}
        </Link>
        <span
          className="max-w-48 truncate text-xs text-muted-foreground sm:max-w-68"
          title={website.name}
        >
          {website.name}
        </span>
      </div>
    ),
  },
  {
    id: 'status',
    header: 'Status',
    cell: ({ status }) => <StatusBadge status={status} />,
  },
  {
    id: 'version',
    header: 'Published',
    cell: ({ currentVersion }) =>
      currentVersion === null ? (
        <span className="text-muted-foreground">Not yet</span>
      ) : (
        `Version ${currentVersion.toLocaleString()}`
      ),
  },
  {
    id: 'updatedAt',
    header: 'Updated',
    sortKey: 'updatedAt',
    className: 'min-w-30',
    cell: ({ updatedAt }) => formatDate(updatedAt),
  },
];

const archiveDescription =
  'It stops taking responses and leaves the list of active forms. Its versions are kept, and you can restore it later.';

export const FormsPage = () => {
  const { organization, query, result, websites, error } = useLoaderData<typeof loadForms>();
  const manage = useFetcher<typeof manageForms>();
  const navigation = useNavigation();
  const location = useLocation();
  const revalidator = useRevalidator();
  const [searchParams, setSearchParams] = useSearchParams();
  const notify = useToast();
  const canManage = can(organization, 'forms.manage');
  const [creating, setCreating] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<FormRow | null>(null);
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
  const keptSearch = (status: string) => {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (query.websiteId) params.set('websiteId', query.websiteId);
    const text = params.toString();
    return text ? `?${text}` : '';
  };
  const newFormButton = canManage && (
    <Button size="sm" onClick={() => setCreating(true)}>
      <Plus aria-hidden /> New form
    </Button>
  );

  return (
    <div className="min-w-0">
      <PageHeader
        title="Forms"
        description={`The forms ${organization.name} collects responses with.`}
        action={newFormButton}
      />
      {canManage && (
        <NewFormDialog
          key={String(creating)}
          open={creating}
          onOpenChange={setCreating}
          websites={websites}
          orgId={organization.id}
          preferredWebsite={query.websiteId}
        />
      )}
      <nav aria-label="Form views" className="mb-4 flex gap-5 border-b border-divider">
        {[
          { key: 'active', label: 'Active', search: keptSearch('') },
          { key: 'archived', label: 'Archived', search: keptSearch('archived') },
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
        label={archivedView ? 'Archived forms' : 'Active forms'}
        columns={formColumns(organization.id)}
        rows={result?.items ?? []}
        rowId={(row) => row.id}
        search={{
          label: 'Search form name',
          value: query.q,
          onChange: (q) => update({ q }, true, true),
        }}
        {...(websites.length > 1 && {
          filters: [
            {
              label: 'Filter by website',
              value: query.websiteId ?? '',
              choices: [
                { value: '', label: 'All websites' },
                ...websites.map((website) => ({ value: website.id, label: website.name })),
              ],
              onChange: (websiteId) => update({ websiteId }),
            },
          ],
        })}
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
                <Link to={`/organizations/${organization.id}/forms/${row.id}`}>Open</Link>
              </DropdownMenuItem>
              {canManage && (
                <DropdownMenuItem
                  onSelect={() => {
                    if (row.status !== 'archived') {
                      setArchiveTarget(row);
                      return;
                    }
                    void manage.submit({ intent: 'restore', target: row.id }, { method: 'post' });
                  }}
                >
                  {row.status === 'archived' ? 'Restore' : 'Archive'}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        empty={
          <>
            <ClipboardList aria-hidden className="size-5 text-muted-foreground" />
            <p className="font-medium">
              {archivedView ? 'No archived forms' : 'Create a form to start collecting responses.'}
            </p>
            {!archivedView && canManage && (
              <Button size="sm" className="mt-2" onClick={() => setCreating(true)}>
                <Plus aria-hidden /> New form
              </Button>
            )}
          </>
        }
        {...(query.q && {
          noResults: { title: 'No matching forms', onClear: () => update({ q: '' }) },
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
              Archive {archiveTarget?.name ?? 'form'}?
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
              Archive form
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export { archiveDescription };
