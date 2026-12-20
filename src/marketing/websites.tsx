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
import { Alert } from '@/components/ui/alert';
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
import { ApiFailure, formFailure, marketingApi, requireAuthentication } from './api';
import {
  createWebsite,
  id,
  releaseDomain,
  renameWebsite,
  setWebsiteDomain,
  websitePageQuery,
  type VerificationResult,
  type Website,
  type WebsiteDomain,
  type WebsiteRow,
} from './contracts';
import { normalizeHostname } from './hostname';
import { CopyField } from './copy-field';
import { RequestError } from './layout';
import { can } from './permissions';
import { ReadinessList } from './readiness-list';
import { SettingsRow, SettingsSection } from './settings-layout';
import { StatusBadge } from './status-badge';

const routeIds = (params: { orgId?: string; websiteId?: string }) => {
  const orgId = id.safeParse(params.orgId);
  if (!orgId.success) throw new Response(null, { status: 404 });
  const websiteId = params.websiteId === undefined ? undefined : id.safeParse(params.websiteId);
  if (websiteId && !websiteId.success) throw new Response(null, { status: 404 });
  return { orgId: orgId.data, websiteId: websiteId?.data };
};

const dateFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const formatDate = (value: string) => (
  <time dateTime={value}>{dateFormat.format(new Date(value))}</time>
);

type FormResult = {
  notice?: string;
  error?: ReturnType<typeof formFailure>;
  fields?: Record<string, string>;
  check?: VerificationResult;
};

/** A failure from the server, with any field messages kept beside the field they belong to. */
const failure = (error: unknown): FormResult => {
  if (error instanceof ApiFailure && error.status === 422 && error.fields) {
    return { fields: error.fields };
  }
  return { error: formFailure(error) };
};

/** The domain preview under a domain field: what the server will store. */
const DomainPreview = ({ value }: { value: string }) => {
  if (!value.trim()) return 'Your website’s domain, such as shop.example.com.';
  const preview = normalizeHostname(value, { allowReserved: true });
  if (!preview.ok) return 'Enter a domain such as shop.example.com.';
  return (
    <>
      We’ll use <span className="font-medium text-foreground">{preview.hostname}</span>.
      {preview.discarded && ' The page path is ignored.'}
    </>
  );
};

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
  const organization = await requireAuthentication(marketingApi.organization(orgId, signal));
  try {
    const result = await requireAuthentication(marketingApi.websitesPage(orgId, query, signal));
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
        marketingApi.createWebsite(orgId, input.data, signal),
      );
      return redirect(`/organizations/${orgId}/websites/${added.id}`);
    }
    const target = id.safeParse(fields.get('target'));
    if (!target.success || (intent !== 'archive' && intent !== 'restore')) {
      return { error: { message: 'That website is unavailable.', requestId: undefined } };
    }
    if (intent === 'archive') {
      await requireAuthentication(marketingApi.archiveWebsite(orgId, target.data, signal));
      return { notice: 'Website archived.' } satisfies FormResult;
    }
    await requireAuthentication(marketingApi.restoreWebsite(orgId, target.data, signal));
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

/** What the Readiness list says the next step is while the domain isn't verified. */
const domainGuidance = ({
  hasDomain,
  active,
  permissions,
}: {
  hasDomain: boolean;
  active: boolean;
  permissions: { verify: boolean };
}) => {
  if (!active) {
    return hasDomain
      ? 'Restore this website to check it.'
      : 'Restore this website to set a domain.';
  }
  if (!hasDomain) return 'Set a domain to verify it.';
  if (permissions.verify) return 'Add the DNS record below, then check it.';
  return 'Someone who can verify domains adds its DNS record.';
};

const archiveDescription =
  'Production stops being eligible and changes are paused. Its domain stays with this workspace. You can restore it later, or release the domain while it’s archived.';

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

/* ------------------------------------------------------------------ detail */

export const loadWebsite = async ({ params, request }: LoaderFunctionArgs) => {
  const { orgId, websiteId } = routeIds(params);
  if (!websiteId) throw new Response(null, { status: 404 });
  const { signal } = request;
  const [organization, website] = await requireAuthentication(
    Promise.all([
      marketingApi.organization(orgId, signal),
      marketingApi.website(orgId, websiteId, signal),
    ]),
  );
  return { organization, website };
};

const revisionOf = (fields: FormData) => Number(fields.get('revision'));

export const manageWebsite = async ({
  params,
  request,
}: ActionFunctionArgs): Promise<FormResult> => {
  const { orgId, websiteId } = routeIds(params);
  if (!websiteId) throw new Response(null, { status: 404 });
  const fields = await request.formData();
  const intent = fields.get('intent');
  const { signal } = request;
  try {
    switch (intent) {
      case 'rename': {
        const input = renameWebsite.safeParse({
          revision: revisionOf(fields),
          name: fields.get('name'),
        });
        if (!input.success) {
          return { fields: { name: 'Enter a website name between 2 and 80 characters.' } };
        }
        await requireAuthentication(
          marketingApi.renameWebsite(orgId, websiteId, input.data, signal),
        );
        return { notice: 'Website renamed.' };
      }
      case 'domain': {
        const input = setWebsiteDomain.safeParse({
          revision: revisionOf(fields),
          domain: fields.get('domain'),
        });
        if (!input.success) {
          return { fields: { domain: 'Enter your website’s domain, such as shop.example.com.' } };
        }
        await requireAuthentication(
          marketingApi.setWebsiteDomain(orgId, websiteId, input.data, signal),
        );
        return { notice: 'Domain saved. Add its DNS record to verify it.' };
      }
      case 'code':
        await requireAuthentication(marketingApi.issueVerificationCode(orgId, websiteId, signal));
        return { notice: 'New code ready. Update your DNS record with it.' };
      case 'check': {
        const { result } = await requireAuthentication(
          marketingApi.checkVerification(orgId, websiteId, signal),
        );
        return { check: result };
      }
      case 'archive':
        await requireAuthentication(marketingApi.archiveWebsite(orgId, websiteId, signal));
        return { notice: 'Website archived.' };
      case 'restore':
        await requireAuthentication(marketingApi.restoreWebsite(orgId, websiteId, signal));
        return { notice: 'Website restored.' };
      case 'release': {
        const domainId = id.safeParse(fields.get('domainId'));
        const input = releaseDomain.safeParse({ confirmHostname: fields.get('confirmHostname') });
        if (!domainId.success || !input.success) {
          return { fields: { confirmHostname: 'Type the domain exactly as shown to confirm.' } };
        }
        await requireAuthentication(
          marketingApi.releaseDomain(orgId, websiteId, domainId.data, input.data, signal),
        );
        return { notice: 'Domain released.' };
      }
      default:
        return { error: { message: 'That action is unavailable.', requestId: undefined } };
    }
  } catch (error) {
    return failure(error);
  }
};

/** What each check result means, in the words the page shows. */
const checkMessages: Record<
  VerificationResult,
  { title: string; body: string; variant: 'success' | 'info' | 'warning' | 'danger' }
> = {
  verified: {
    variant: 'success',
    title: 'Domain verified',
    body: 'Production is eligible while this website is active.',
  },
  not_found: {
    variant: 'info',
    title: 'Record not found yet',
    body: 'DNS changes can take from a few minutes to a few hours to appear. Check that the name and value match exactly, then try again.',
  },
  mismatch: {
    variant: 'warning',
    title: 'A different code was found',
    body: 'The record exists but holds another code. Replace its value with the one shown here.',
  },
  lookup_failed: {
    variant: 'warning',
    title: 'Your domain’s DNS didn’t answer',
    body: 'The lookup failed or timed out. Try again in a few minutes.',
  },
  expired: {
    variant: 'warning',
    title: 'This code has expired',
    body: 'Get a new code and update the record with it.',
  },
  code_replaced: {
    variant: 'info',
    title: 'The code changed while checking',
    body: 'A new code was issued or the domain changed. Use the record shown now.',
  },
  claimed_elsewhere: {
    variant: 'danger',
    title: 'Another workspace has verified this domain',
    body: 'If your business controls this domain, contact Nithly support. We’ll ask for fresh proof before moving it, and nothing else moves with it.',
  },
};

const CheckOutcome = ({ result }: { result: VerificationResult }) => {
  const { title, body, variant } = checkMessages[result];
  return (
    <Alert variant={variant} title={title}>
      {body}
    </Alert>
  );
};

/**
 * Shows a form's notice once as a toast and runs onDone. Errors are toasts too, unless the form
 * shows them inline (dialogs do).
 */
const useFeedback = (
  fetcher: { state: string; data?: FormResult | undefined },
  { onDone, inlineErrors = false }: { onDone?: () => void; inlineErrors?: boolean } = {},
) => {
  const notify = useToast();
  const handled = useRef<FormResult | undefined>(undefined);
  const report = useEffectEvent((feedback: FormResult) => {
    if (feedback.notice) {
      notify({ title: feedback.notice, variant: 'success' });
      onDone?.();
    }
    if (feedback.error && !inlineErrors) {
      notify({
        title: feedback.error.message,
        variant: 'danger',
        ...(feedback.error.requestId && { description: `Request ID ${feedback.error.requestId}` }),
      });
    }
  });
  useEffect(() => {
    if (fetcher.state === 'idle' && fetcher.data && handled.current !== fetcher.data) {
      handled.current = fetcher.data;
      report(fetcher.data);
    }
  }, [fetcher.data, fetcher.state]);
};

const EditDialog = ({
  open,
  onOpenChange,
  title,
  description,
  intent,
  website,
  field,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  intent: 'rename' | 'domain';
  website: Website;
  field: 'name' | 'domain';
}) => {
  const editing = useFetcher<typeof manageWebsite>();
  const pending = editing.state !== 'idle';
  const result = editing.data;
  const [domain, setDomain] = useState('');
  useFeedback(editing, { onDone: () => onOpenChange(false), inlineErrors: true });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <editing.Form method="post" className="space-y-4">
          {result?.error && <RequestError {...result.error} />}
          <input type="hidden" name="intent" value={intent} />
          <input type="hidden" name="revision" value={website.revision} />
          {field === 'name' ? (
            <Field label="Website name" error={result?.fields?.name}>
              {(control) => (
                <Input
                  {...control}
                  name="name"
                  defaultValue={website.name}
                  required
                  minLength={2}
                  maxLength={80}
                  readOnly={pending}
                  autoFocus
                />
              )}
            </Field>
          ) : (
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
                  autoFocus
                  value={domain}
                  onChange={(event) => setDomain(event.target.value)}
                />
              )}
            </Field>
          )}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? 'Saving…' : 'Save'}
            </Button>
          </DialogFooter>
        </editing.Form>
      </DialogContent>
    </Dialog>
  );
};

type WebsiteFetcher = ReturnType<typeof useFetcher<typeof manageWebsite>>;

/**
 * The release confirmation. Its request belongs to the domain section, which stays on the page:
 * a successful release removes the domain, and with it this dialog.
 */
const ReleaseDialog = ({
  domain,
  open,
  onOpenChange,
  releasing,
}: {
  domain: WebsiteDomain;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  releasing: WebsiteFetcher;
}) => {
  const pending = releasing.state !== 'idle';
  const result = releasing.data;
  const [typed, setTyped] = useState('');

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setTyped('');
        onOpenChange(next);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">Release {domain.hostname}?</AlertDialogTitle>
          <AlertDialogDescription>
            {domain.status === 'verified'
              ? 'Production stops being eligible for this website, and another workspace could then verify this domain. You can set a domain again later and verify it with a new code.'
              : 'Its verification code stops working. You can set a domain again at any time.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <releasing.Form method="post" className="space-y-4">
          {result?.error && <RequestError {...result.error} />}
          <input type="hidden" name="intent" value="release" />
          <input type="hidden" name="domainId" value={domain.id} />
          <Field
            label={
              <>
                Type <span className="font-mono wrap-anywhere">{domain.hostname}</span> to confirm
              </>
            }
            error={result?.fields?.confirmHostname}
          >
            {(control) => (
              <Input
                {...control}
                name="confirmHostname"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                value={typed}
                readOnly={pending}
                onChange={(event) => setTyped(event.target.value)}
              />
            )}
          </Field>
          <AlertDialogFooter>
            <AlertDialogCancel>Go back</AlertDialogCancel>
            <Button
              type="submit"
              variant="destructive"
              disabled={pending || typed.trim().toLowerCase() !== domain.hostname}
            >
              {pending ? 'Releasing…' : 'Release domain'}
            </Button>
          </AlertDialogFooter>
        </releasing.Form>
      </AlertDialogContent>
    </AlertDialog>
  );
};

const releaseReasons = {
  owner_released: 'Released',
  domain_changed: 'Replaced',
  support_recovery: 'Moved by Nithly support',
} as const;

const DomainPanel = ({ website, permissions }: { website: Website; permissions: Permissions }) => {
  const checking = useFetcher<typeof manageWebsite>();
  const renewing = useFetcher<typeof manageWebsite>();
  const [settingDomain, setSettingDomain] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const release = useFetcher<typeof manageWebsite>();
  useFeedback(release, { onDone: () => setReleasing(false), inlineErrors: true });
  const [domain] = website.domains;
  const active = website.status === 'active';
  const checkBusy = checking.state !== 'idle';
  useFeedback(checking);
  useFeedback(renewing);
  const verification = domain?.verification;
  // A fresh result wins; otherwise the last one the server remembers.
  const latest =
    checking.data?.check ?? (domain?.status === 'unverified' ? verification?.lastResult : null);
  // An expired code already has its own notice with the way forward.
  const shownResult = latest === 'expired' && verification?.expired ? null : latest;

  const setDomainButton = permissions.update && active && domain?.status !== 'verified' && (
    <Button size="sm" variant="secondary" onClick={() => setSettingDomain(true)}>
      {domain ? 'Change domain' : 'Set domain'}
    </Button>
  );
  const releaseButton = permissions.lifecycle && domain && (
    <Button size="sm" variant="secondary" onClick={() => setReleasing(true)}>
      {domain.status === 'verified' ? 'Release domain' : 'Remove domain'}
    </Button>
  );

  return (
    <section aria-labelledby="website-domain" className="space-y-3">
      <h2 id="website-domain" className="text-lg font-semibold">
        Domain
      </h2>
      <div className="space-y-5 rounded-md border border-divider bg-surface p-4 sm:p-5">
        {!domain ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              No domain is set. Set the domain this website runs on, then verify it.
            </p>
            {setDomainButton}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="font-medium wrap-anywhere">{domain.hostname}</span>
                <StatusBadge status={domain.status} />
              </div>
              <div className="flex flex-wrap gap-2">
                {setDomainButton}
                {releaseButton}
              </div>
            </div>
            {domain.status === 'verified' && (
              <p className="text-sm text-muted-foreground">
                Verified {domain.verifiedAt ? formatDate(domain.verifiedAt) : ''}. Keep the DNS
                record in place.
              </p>
            )}
            {domain.status === 'unverified' && verification?.expired && (
              <Alert variant="warning" title="This code has expired">
                <p>
                  It expired on {formatDate(verification.expiresAt)}.
                  {permissions.verify && active && ' Get a new code and update your DNS record.'}
                </p>
                {permissions.verify && active && (
                  <renewing.Form method="post" className="mt-3">
                    <input type="hidden" name="intent" value="code" />
                    <Button type="submit" size="sm" disabled={renewing.state !== 'idle'}>
                      {renewing.state !== 'idle' ? 'Getting code…' : 'Get a new code'}
                    </Button>
                  </renewing.Form>
                )}
              </Alert>
            )}
            {domain.status === 'unverified' && verification && !verification.expired && (
              <>
                {verification.record ? (
                  <ol className="space-y-5 text-sm">
                    <li className="space-y-3">
                      <p className="font-medium">1. Add this TXT record at your DNS provider</p>
                      <CopyField label="Name" value={verification.record.name} />
                      <CopyField label="Value" value={verification.record.value} />
                      <p className="text-muted-foreground">
                        If your provider adds your domain to names automatically, enter only the
                        part before {domain.hostname}.
                      </p>
                    </li>
                    <li className="space-y-3">
                      <p className="font-medium">2. Check the record</p>
                      {active ? (
                        <checking.Form method="post" className="flex flex-wrap items-center gap-3">
                          <input type="hidden" name="intent" value="check" />
                          <Button type="submit" size="sm" disabled={checkBusy}>
                            {checkBusy ? 'Checking…' : 'Check now'}
                          </Button>
                          <span className="text-muted-foreground">
                            Code expires {formatDate(verification.expiresAt)}.
                          </span>
                        </checking.Form>
                      ) : (
                        <p className="text-muted-foreground">Restore this website to check it.</p>
                      )}
                    </li>
                  </ol>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Waiting for someone who can verify domains to add its DNS record.
                  </p>
                )}
                {verification.lastCheckedAt && !checking.data?.check && (
                  <p className="text-sm text-muted-foreground">
                    Last checked {formatDate(verification.lastCheckedAt)}.
                  </p>
                )}
              </>
            )}
            <div aria-live="polite">{shownResult && <CheckOutcome result={shownResult} />}</div>
          </>
        )}
        {website.releasedDomains.length > 0 && (
          <div className="border-t border-divider pt-4">
            <h3 className="text-sm font-medium">Previous domains</h3>
            <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
              {website.releasedDomains.map((item) => (
                <li key={item.id} className="wrap-anywhere">
                  {item.hostname} · {releaseReasons[item.reason]} {formatDate(item.releasedAt)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <EditDialog
        open={settingDomain}
        onOpenChange={setSettingDomain}
        title={domain ? 'Change domain' : 'Set domain'}
        description={
          domain
            ? 'The current domain and its code stop being used. The new domain gets a new code.'
            : 'The domain this website runs on. You’ll verify it with a DNS record.'
        }
        intent="domain"
        website={website}
        field="domain"
      />
      {domain && (
        <ReleaseDialog
          domain={domain}
          open={releasing}
          onOpenChange={setReleasing}
          releasing={release}
        />
      )}
    </section>
  );
};

type Permissions = { update: boolean; verify: boolean; lifecycle: boolean };

const blockerText = {
  archived: 'The website is archived.',
  no_domain: 'No domain is set.',
  domain_unverified: 'The domain isn’t verified yet.',
} as const;

export const WebsitePage = () => {
  const { organization, website } = useLoaderData<typeof loadWebsite>();
  const lifecycle = useFetcher<typeof manageWebsite>();
  const [renaming, setRenaming] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const permissions: Permissions = {
    update: can(organization, 'websites.update'),
    verify: can(organization, 'websites.verify'),
    lifecycle: can(organization, 'websites.lifecycle'),
  };
  const active = website.status === 'active';
  const lifecycleBusy = lifecycle.state !== 'idle';
  useFeedback(lifecycle, { onDone: () => setArchiving(false) });
  const [domain] = website.domains;
  const { readiness } = website;

  return (
    <div className="min-w-0">
      <PageHeader
        title={website.name}
        badge={!active && <StatusBadge status="archived" />}
        description={domain?.hostname ?? 'No domain set'}
        action={
          permissions.lifecycle &&
          active && (
            <Button size="sm" variant="secondary" onClick={() => setArchiving(true)}>
              Archive
            </Button>
          )
        }
      />
      <div className="space-y-10">
        {!active && (
          <Alert variant="warning" title="This website is archived">
            <p>
              Production isn’t eligible and changes are paused.
              {domain?.status === 'verified' && ' Its domain stays verified for this workspace.'}
            </p>
            {permissions.lifecycle && (
              <lifecycle.Form method="post" className="mt-3">
                <input type="hidden" name="intent" value="restore" />
                <Button type="submit" size="sm" disabled={lifecycleBusy}>
                  {lifecycleBusy ? 'Restoring…' : 'Restore website'}
                </Button>
              </lifecycle.Form>
            )}
          </Alert>
        )}
        <section aria-labelledby="website-readiness" className="space-y-3">
          <h2 id="website-readiness" className="text-lg font-semibold">
            Readiness
          </h2>
          <ReadinessList
            label="Website readiness"
            items={[
              {
                label: 'Domain verified',
                ready: readiness.domainVerified,
                state: readiness.domainVerified ? 'Verified' : 'Not yet',
                ...(!readiness.domainVerified && {
                  detail: domainGuidance({ hasDomain: Boolean(domain), active, permissions }),
                }),
              },
              {
                label: 'Production eligible',
                ready: readiness.productionEligible,
                state: readiness.productionEligible ? 'Eligible' : 'Not eligible',
                ...(!readiness.productionEligible && {
                  detail: readiness.blockers.map((blocker) => blockerText[blocker]).join(' '),
                }),
              },
            ]}
          />
        </section>
        <DomainPanel website={website} permissions={permissions} />
        <SettingsSection id="website-details" title="Details">
          <SettingsRow
            label="Name"
            action={
              permissions.update &&
              active && (
                <Button size="sm" variant="secondary" onClick={() => setRenaming(true)}>
                  Rename
                </Button>
              )
            }
          >
            <span className="wrap-anywhere font-medium">{website.name}</span>
          </SettingsRow>
          <SettingsRow label="Added">
            {formatDate(website.createdAt)}
            {website.createdBy && (
              <span className="text-muted-foreground">
                {' '}
                by {website.createdBy.name ?? website.createdBy.email}
              </span>
            )}
          </SettingsRow>
          <SettingsRow label="Status">
            <StatusBadge status={active ? 'active' : 'archived'} />
            {website.archivedAt && (
              <span className="text-muted-foreground"> since {formatDate(website.archivedAt)}</span>
            )}
          </SettingsRow>
        </SettingsSection>
      </div>
      <EditDialog
        open={renaming}
        onOpenChange={setRenaming}
        title="Rename website"
        description="The new name appears for everyone in this workspace."
        intent="rename"
        website={website}
        field="name"
      />
      <AlertDialog open={archiving} onOpenChange={setArchiving}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="wrap-anywhere">Archive {website.name}?</AlertDialogTitle>
            <AlertDialogDescription>{archiveDescription}</AlertDialogDescription>
          </AlertDialogHeader>
          <lifecycle.Form method="post">
            <input type="hidden" name="intent" value="archive" />
            <AlertDialogFooter>
              <AlertDialogCancel>Go back</AlertDialogCancel>
              <Button type="submit" variant="destructive" disabled={lifecycleBusy}>
                {lifecycleBusy ? 'Archiving…' : 'Archive website'}
              </Button>
            </AlertDialogFooter>
          </lifecycle.Form>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
