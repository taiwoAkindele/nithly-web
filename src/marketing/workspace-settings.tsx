import { useEffect, useRef, useState } from 'react';
import { Check, Minus } from 'lucide-react';
import {
  Link,
  replace,
  useFetcher,
  useLoaderData,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from 'react-router';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { PageHeader } from '@/layouts/page-header';
import { formFailure, marketingApi, requireAuthentication } from './api';
import { id, renameOrganization } from './contracts';
import { RequestError } from './layout';
import { roleLabel, type loadWorkspaceOverview } from './organizations';
import { SettingsRow, SettingsSection } from './settings-layout';

/**
 * /organizations/:orgId/settings opens General. Older Team links carried their view in
 * the query (?tab=invitations, filters), so a query sends the visit to Team instead.
 */
export const openWorkspaceSettings = ({ params, request }: LoaderFunctionArgs) => {
  const organizationId = id.safeParse(params.orgId);
  if (!organizationId.success) throw new Response(null, { status: 404 });
  const { search } = new URL(request.url);
  const base = `/organizations/${organizationId.data}/settings`;
  return replace(search ? `${base}/team${search}` : `${base}/general`);
};

export const renameWorkspace = async ({ params, request }: ActionFunctionArgs) => {
  const organizationId = id.safeParse(params.orgId);
  if (!organizationId.success) throw new Response(null, { status: 404 });
  const input = renameOrganization.safeParse({ name: (await request.formData()).get('name') });
  if (!input.success) {
    return { fieldError: 'Enter a workspace name between 2 and 100 characters.' };
  }
  try {
    await requireAuthentication(
      marketingApi.renameOrganization(organizationId.data, input.data, request.signal),
    );
    return { saved: true as const };
  } catch (error) {
    return { error: formFailure(error) };
  }
};

const RenameWorkspaceForm = ({ name, onDone }: { name: string; onDone: () => void }) => {
  const rename = useFetcher<typeof renameWorkspace>();
  const notify = useToast();
  const pending = rename.state !== 'idle';
  const result = rename.data;
  const handled = useRef(result);

  useEffect(() => {
    if (rename.state === 'idle' && result && 'saved' in result && handled.current !== result) {
      handled.current = result;
      notify({ title: 'Workspace renamed.', variant: 'success' });
      onDone();
    }
  }, [rename.state, result, notify, onDone]);

  return (
    <rename.Form method="post" className="space-y-4">
      {result && 'error' in result && <RequestError {...result.error} />}
      <Field
        label="Workspace name"
        error={result && 'fieldError' in result ? result.fieldError : undefined}
      >
        {(control) => (
          <Input
            {...control}
            name="name"
            autoComplete="organization"
            defaultValue={name}
            required
            minLength={2}
            maxLength={100}
            readOnly={pending}
            autoFocus
          />
        )}
      </Field>
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="secondary">Cancel</Button>
        </DialogClose>
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Save name'}
        </Button>
      </DialogFooter>
    </rename.Form>
  );
};

export const WorkspaceGeneralPage = () => {
  const { organization, seats } = useLoaderData<typeof loadWorkspaceOverview>();
  const [renaming, setRenaming] = useState(false);
  const owner = organization.role === 'owner';

  return (
    <>
      <PageHeader title="General" />
      <SettingsSection
        id="workspace-details"
        title="Workspace"
        description={`Details everyone in ${organization.name} can see.`}
      >
        <SettingsRow
          label="Name"
          action={
            owner && (
              <Button size="sm" variant="secondary" onClick={() => setRenaming(true)}>
                Rename
              </Button>
            )
          }
        >
          <span className="wrap-anywhere font-medium">{organization.name}</span>
        </SettingsRow>
        <SettingsRow label="Your role">
          {roleLabel(organization.role)}
          <p className="text-muted-foreground">
            {owner
              ? 'You can rename this workspace and manage its team.'
              : 'Owners rename this workspace and manage its team.'}
          </p>
        </SettingsRow>
        <SettingsRow
          label="Seats"
          action={
            <Button asChild size="sm" variant="secondary">
              <Link to="../team" relative="path">
                {owner ? 'Manage team' : 'View team'}
              </Link>
            </Button>
          }
        >
          {seats.available.toLocaleString()} of {seats.limit.toLocaleString()} available
          <p className="text-muted-foreground">
            {seats.occupied.toLocaleString()} occupied, {seats.reserved.toLocaleString()} reserved
            by pending invitations.
          </p>
        </SettingsRow>
      </SettingsSection>
      <Dialog open={renaming} onOpenChange={setRenaming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename workspace</DialogTitle>
            <DialogDescription>
              The new name appears for everyone in this workspace. Links and invitations keep
              working.
            </DialogDescription>
          </DialogHeader>
          <RenameWorkspaceForm name={organization.name} onDone={() => setRenaming(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
};

export const loadWorkspaceRoles = async ({ params, request }: LoaderFunctionArgs) => {
  const organizationId = id.safeParse(params.orgId);
  if (!organizationId.success) throw new Response(null, { status: 404 });
  return requireAuthentication(marketingApi.organization(organizationId.data, request.signal));
};

/** What the server allows each role today. Keep in step with the organizations API. */
const permissions = [
  { action: 'View the workspace, its team and seat usage', owner: true, member: true },
  { action: 'View invitations', owner: true, member: false },
  { action: 'Invite people, and resend or cancel invitations', owner: true, member: false },
  { action: 'Remove members', owner: true, member: false },
  { action: 'Rename the workspace', owner: true, member: false },
] as const;

const Allowed = ({ allowed }: { allowed: boolean }) =>
  allowed ? (
    <>
      <Check aria-hidden className="size-4 text-success" />
      <span className="sr-only">Allowed</span>
    </>
  ) : (
    <>
      <Minus aria-hidden className="size-4 text-muted-foreground" />
      <span className="sr-only">Not allowed</span>
    </>
  );

export const WorkspaceRolesPage = () => {
  const organization = useLoaderData<typeof loadWorkspaceRoles>();
  return (
    <>
      <PageHeader
        title="Roles and permissions"
        description={`Each person has one role in ${organization.name}. Your role here is ${roleLabel(organization.role)}.`}
      />
      <div className="max-w-3xl rounded-md border border-divider bg-surface">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Permission</TableHead>
              <TableHead className="w-24 text-center">Owner</TableHead>
              <TableHead className="w-24 text-center">Member</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {permissions.map(({ action, owner, member }) => (
              <TableRow key={action}>
                <TableCell className="whitespace-normal">{action}</TableCell>
                <TableCell>
                  <span className="flex justify-center">
                    <Allowed allowed={owner} />
                  </span>
                </TableCell>
                <TableCell>
                  <span className="flex justify-center">
                    <Allowed allowed={member} />
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="mt-4 max-w-3xl text-sm text-muted-foreground">
        Owners can’t be removed from a workspace. Roles can’t be changed yet.
      </p>
    </>
  );
};
