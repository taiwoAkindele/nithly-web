import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Ellipsis, MailPlus, UserRound, UserRoundPlus } from 'lucide-react';
import {
  Link,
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
import { Badge } from '@/components/ui/badge';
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
  DialogTrigger,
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
import { ApiFailure, formFailure, requireAuthentication } from '@/api/transport';
import type { InvitationRow, MemberRow } from '@/api/compatible';
import { teamApi } from './api';
import { accessSummary } from './contact-access';
import {
  AccessFields,
  AccessInputs,
  currentAccess,
  MemberAccessDialog,
  roleAccess,
  type Access,
} from './member-access';
import {
  id,
  invitationPageQuery,
  inviteMember,
  memberPageQuery,
  setMemberAccess,
} from '@/api/contracts/contracts';
import { Initials, initialsOf } from '@/components/initials';
import { RequestError } from '@/app/layout';
import { loadWorkspaceOverview } from '@/features/workspaces/organizations';
import { can, roleLabels } from '@/lib/permissions';
import { useApplicationData } from '@/app/application-shell';
import { SeatSummary } from '@/features/workspaces/seat-summary';

const paramsFor = (params: URLSearchParams) =>
  Object.fromEntries(
    ['q', 'role', 'status', 'sort', 'direction', 'page', 'pageSize'].flatMap((key) => {
      const value = params.get(key);
      return value ? [[key, value]] : [];
    }),
  );

const emptyPage = <Row,>(pageSize: number) => ({
  items: [] as Row[],
  total: 0,
  page: 1,
  pageSize,
});

export const loadOrganization = async (args: LoaderFunctionArgs) => {
  const { organization, seats } = await loadWorkspaceOverview(args);
  const { signal, url } = args.request;
  const params = new URL(url).searchParams;
  const { role, status, ...common } = paramsFor(params);

  if (can(organization, 'invitations.read') && params.get('tab') === 'invitations') {
    const picked = invitationPageQuery.safeParse({ ...common, status });
    const query = picked.success ? picked.data : invitationPageQuery.parse({});
    try {
      const result = await requireAuthentication(
        teamApi.invitationsPage(organization.id, query, signal),
      );
      return { tab: 'invitations' as const, organization, seats, result, query, error: null };
    } catch (error) {
      if (signal.aborted || !(error instanceof ApiFailure) || error.status < 500) throw error;
      return {
        tab: 'invitations' as const,
        organization,
        seats,
        result: emptyPage<InvitationRow>(query.pageSize),
        query,
        error: error.message,
      };
    }
  }

  const picked = memberPageQuery.safeParse({ ...common, role });
  const query = picked.success ? picked.data : memberPageQuery.parse({});
  try {
    const result = await requireAuthentication(teamApi.membersPage(organization.id, query, signal));
    return { tab: 'members' as const, organization, seats, result, query, error: null };
  } catch (error) {
    if (signal.aborted || !(error instanceof ApiFailure) || error.status < 500) throw error;
    return {
      tab: 'members' as const,
      organization,
      seats,
      result: emptyPage<MemberRow>(query.pageSize),
      query,
      error: error.message,
    };
  }
};

type TeamResult = {
  notice?: string;
  error?: ReturnType<typeof formFailure>;
  invitationCreated?: boolean;
  accessChanged?: boolean;
};
/** The role and own access a dialog sent, read back from its fields. */
const accessFrom = (fields: FormData) => {
  const sent = (name: string) => {
    const value = fields.get(name);
    return typeof value === 'string' ? (JSON.parse(value) as unknown) : undefined;
  };
  const campaignAccess = sent('campaignAccess');
  const automationAccess = sent('automationAccess');
  return {
    role: fields.get('role'),
    contactAccess: sent('contactAccess'),
    ...(campaignAccess !== undefined && { campaignAccess }),
    ...(automationAccess !== undefined && { automationAccess }),
  };
};

type TeamAction = { id: string; email: string; intent: 'resend' | 'cancel' | 'remove' };

const invalidTeamEntry = () => ({
  message: 'That team entry is unavailable.',
  requestId: undefined,
});

export const manageTeam = async ({ params, request }: ActionFunctionArgs): Promise<TeamResult> => {
  const organizationId = id.safeParse(params.orgId);
  if (!organizationId.success) throw new Response(null, { status: 404 });

  const org = organizationId.data;
  const fields = await request.formData();
  const intent = fields.get('intent');
  const { signal } = request;
  try {
    if (intent === 'cancel' || intent === 'remove' || intent === 'resend') {
      const target = id.safeParse(fields.get('target'));
      if (!target.success) return { error: invalidTeamEntry() };

      if (intent === 'cancel') {
        await requireAuthentication(teamApi.cancelInvitation(org, target.data, signal));
        return { notice: 'Invitation cancelled.' };
      }
      if (intent === 'remove') {
        await requireAuthentication(teamApi.removeMember(org, target.data, signal));
        return { notice: 'Member removed.' };
      }
      const invitation = await requireAuthentication(
        teamApi.resendInvitation(org, target.data, signal),
      );
      return invitation.delivered
        ? { notice: 'Invitation resent.' }
        : {
            error: {
              message: 'Email delivery could not be confirmed. Try resending the invitation.',
              requestId: undefined,
            },
          };
    }

    if (intent === 'access') {
      const target = id.safeParse(fields.get('target'));
      const access = setMemberAccess.safeParse(accessFrom(fields));
      if (!target.success || !access.success) return { error: invalidTeamEntry() };
      await requireAuthentication(teamApi.setAccess(org, target.data, access.data, signal));
      return { notice: 'Access changed.', accessChanged: true };
    }

    if (intent !== 'invite') return { error: invalidTeamEntry() };
    const input = inviteMember.safeParse({
      email: fields.get('email'),
      // Sent only when this person may choose them: a server from before roles refuses them.
      ...(fields.has('role') && accessFrom(fields)),
    });
    if (!input.success) {
      return { error: { message: 'Enter a valid email address.', requestId: undefined } };
    }
    const invitation = await requireAuthentication(teamApi.invite(org, input.data, signal));
    return invitation.delivered
      ? { notice: 'Invitation sent. A seat is reserved.', invitationCreated: true }
      : {
          invitationCreated: true,
          error: {
            message:
              'The seat was reserved, but email delivery could not be confirmed. Resend or cancel the invitation.',
            requestId: undefined,
          },
        };
  } catch (error) {
    return { error: formFailure(error) };
  }
};

const dateFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const dateCell = (value: string | null) =>
  value ? (
    <time dateTime={value}>{dateFormat.format(new Date(value))}</time>
  ) : (
    <span className="text-muted-foreground">Unavailable</span>
  );

const memberColumns: DataTableColumn<MemberRow>[] = [
  {
    id: 'name',
    header: 'Name',
    sortKey: 'name',
    rowHeader: true,
    cell: ({ name, email }) => (
      <div className="flex items-center gap-2.5">
        <Initials kind="person" text={initialsOf(name, email)} />
        <span className="max-w-32 truncate sm:max-w-48" title={name ?? email}>
          {name ?? email}
        </span>
      </div>
    ),
  },
  {
    id: 'role',
    header: 'Role',
    sortKey: 'role',
    cell: ({ role }) => (
      <Badge variant={role === 'owner' ? 'outline' : 'neutral'}>{roleLabels[role]}</Badge>
    ),
  },
  {
    id: 'email',
    header: 'Email',
    sortKey: 'email',
    cell: ({ email }) => (
      <span className="block max-w-68 truncate text-muted-foreground" title={email}>
        {email}
      </span>
    ),
  },
  {
    id: 'joinedAt',
    header: 'Date joined',
    sortKey: 'joinedAt',
    className: 'min-w-32',
    cell: ({ joinedAt }) => dateCell(joinedAt),
  },
];

const contactsColumn: DataTableColumn<MemberRow> = {
  id: 'contacts',
  header: 'Contacts',
  cell: (row) => <span className="text-muted-foreground">{accessSummary(currentAccess(row))}</span>,
};

const statusChoices = [
  { value: 'all', label: 'All statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'expired', label: 'Expired' },
];

const invitationColumns: DataTableColumn<InvitationRow>[] = [
  {
    id: 'email',
    header: 'Recipient',
    sortKey: 'email',
    rowHeader: true,
    cell: ({ email }) => (
      <span className="block max-w-48 truncate sm:max-w-68" title={email}>
        {email}
      </span>
    ),
  },
  {
    id: 'status',
    header: 'Status',
    cell: ({ status, delivery }) => (
      <div className="flex flex-col items-start gap-0.5">
        <Badge variant={status === 'accepted' ? 'success' : 'neutral'}>
          {statusChoices.find(({ value }) => value === status)?.label}
        </Badge>
        {status === 'pending' && delivery === 'failed' && (
          <span className="text-xs text-muted-foreground">Delivery unconfirmed</span>
        )}
        {status === 'pending' && delivery === 'sending' && (
          <span className="text-xs text-muted-foreground">Sending email</span>
        )}
      </div>
    ),
  },
  { id: 'role', header: 'Role', cell: ({ role }) => <Badge>{roleLabels[role]}</Badge> },
  {
    id: 'inviter',
    header: 'Invited by',
    cell: ({ inviter }) => (
      <span className="block max-w-45 truncate text-muted-foreground" title={inviter ?? undefined}>
        {inviter ?? 'Unavailable'}
      </span>
    ),
  },
  {
    id: 'sentAt',
    header: 'Last sent',
    sortKey: 'sentAt',
    className: 'min-w-30',
    cell: ({ sentAt }) => dateCell(sentAt),
  },
  {
    id: 'expiresAt',
    header: 'Expires',
    sortKey: 'expiresAt',
    className: 'min-w-30',
    cell: ({ expiresAt }) => dateCell(expiresAt),
  },
];

const memberColumnsWithContacts = memberColumns.toSpliced(2, 0, contactsColumn);

type RowIntent = TeamAction['intent'] | 'access';

const RowActions = ({
  email,
  actions,
  onAction,
  disabled,
}: {
  email: string;
  actions: { intent: RowIntent; label: string }[];
  onAction: (intent: RowIntent) => void;
  disabled: boolean;
}) => (
  // Not modal: the page behind stays reachable, rather than hidden with its controls still in it.
  <DropdownMenu modal={false}>
    <DropdownMenuTrigger asChild>
      <Button
        size="sm"
        variant="ghost"
        className="size-9 px-0"
        aria-label={`Actions for ${email}`}
        disabled={disabled}
      >
        <Ellipsis aria-hidden />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      {actions.map(({ intent, label }) => (
        <DropdownMenuItem key={intent} onSelect={() => onAction(intent)}>
          {label}
        </DropdownMenuItem>
      ))}
    </DropdownMenuContent>
  </DropdownMenu>
);

/** Where an invitation starts. */
const asMember: Access = roleAccess('member');

/** Home links here with { invite: true } in the navigation state to open the invite dialog. */
const isInviteRequest = (state: unknown) =>
  typeof state === 'object' && state !== null && 'invite' in state && state.invite === true;

export const OrganizationPage = () => {
  const data = useLoaderData<typeof loadOrganization>();
  const { organization, seats, tab, query, result, error } = data;
  const team = useFetcher<typeof manageTeam>();
  const navigate = useNavigation();
  const location = useLocation();
  const revalidator = useRevalidator();
  const [searchParams, setSearchParams] = useSearchParams();
  const canInvite = can(organization, 'members.invite');
  const choosesAccess = can(organization, 'members.access');
  const choosesRoles = can(organization, 'members.roles');
  // Home's "Invite member" arrives here with this state so the dialog opens straight away.
  const inviteRequested = canInvite && isInviteRequest(location.state);
  const [inviteOpen, setInviteOpen] = useState(inviteRequested);
  const [inviting, setInviting] = useState<Access>(asMember);
  const [changing, setChanging] = useState<MemberRow | null>(null);
  const { profile } = useApplicationData();
  const [confirmation, setConfirmation] = useState<TeamAction | null>(null);
  const notify = useToast();
  const actionBusy = team.state !== 'idle';
  const tableBusy =
    revalidator.state === 'loading' ||
    (navigate.state === 'loading' && navigate.location?.pathname === location.pathname);
  const canRemove = can(organization, 'members.remove');
  // A server from before roles says nothing about contact access.
  const showsAccess =
    data.tab === 'members' &&
    (data.query.role === 'administrator' ||
      data.result.items.some(({ contactAccess }) => contactAccess !== undefined));
  const title = tab === 'members' ? 'Members' : 'Invitations';
  const lastFeedback = useRef<TeamResult | undefined>(undefined);
  const showFeedback = useEffectEvent((feedback: TeamResult) => {
    if (feedback.invitationCreated) {
      setInviteOpen(false);
      setInviting(asMember);
      setSearchParams({ tab: 'invitations' }, { preventScrollReset: true });
    }
    if (feedback.accessChanged) setChanging(null);
    if (feedback.notice) notify({ title: feedback.notice, variant: 'success' });
    if (feedback.error && (feedback.invitationCreated || !(inviteOpen || changing))) {
      notify({
        title: feedback.error.message,
        variant: 'danger',
        ...(feedback.error.requestId && { description: `Request ID ${feedback.error.requestId}` }),
      });
    }
  });

  useEffect(() => {
    if (team.state === 'idle' && team.data && lastFeedback.current !== team.data) {
      lastFeedback.current = team.data;
      showFeedback(team.data);
    }
  }, [team.data, team.state]);

  useEffect(() => {
    // Forget the request so reloading the page does not open the dialog again.
    if (inviteRequested) {
      setSearchParams(searchParams, { replace: true, preventScrollReset: true, state: null });
    }
  }, [inviteRequested, searchParams, setSearchParams]);

  const update = (changes: Record<string, string>, resetPage = true, replace = false) => {
    const pending =
      navigate.location?.pathname === location.pathname
        ? new URLSearchParams(navigate.location.search)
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

  const submit = ({ id, intent }: TeamAction) => {
    void team.submit({ target: id, intent }, { method: 'post' });
  };

  const tableProps = {
    label: title,
    search: {
      label: tab === 'members' ? 'Search name or email' : 'Search invitations',
      value: query.q,
      onChange: (q: string) => update({ q }, true, true),
    },
    sorting: {
      value: { key: query.sort, direction: query.direction },
      onChange: ({ key, direction }: { key: string; direction: 'asc' | 'desc' }) =>
        update({ sort: key, direction }),
    },
    pagination: {
      page: result.page,
      pageSize: result.pageSize,
      total: result.total,
      onPageChange: (page: number) => update({ page: String(page) }, false),
      onPageSizeChange: (pageSize: number) => update({ pageSize: String(pageSize) }),
    },
    busy: tableBusy,
    ...(error && { error: { message: error, onRetry: () => void revalidator.revalidate() } }),
  };

  return (
    <div className="min-w-0">
      <PageHeader
        title="Team"
        action={
          canInvite && (
            <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
              <DialogTrigger asChild>
                <Button size="sm">
                  <UserRoundPlus aria-hidden /> Invite member
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Invite member</DialogTitle>
                  <DialogDescription>
                    Invite someone to {organization.name}. Pending invitations reserve one seat.
                  </DialogDescription>
                </DialogHeader>
                <team.Form method="post" className="space-y-4">
                  <input type="hidden" name="intent" value="invite" />
                  {!!team.data?.error && !team.data.invitationCreated && (
                    <RequestError {...team.data.error} />
                  )}
                  <Field label="Email address">
                    {(control) => (
                      <Input
                        {...control}
                        name="email"
                        type="email"
                        autoComplete="email"
                        maxLength={254}
                        required
                        autoFocus
                      />
                    )}
                  </Field>
                  {choosesAccess && (
                    <>
                      <AccessInputs organization={organization} value={inviting} />
                      <AccessFields
                        organization={organization}
                        value={inviting}
                        onChange={setInviting}
                        disabled={actionBusy}
                      />
                    </>
                  )}
                  {seats.available === 0 && (
                    <p className="text-sm text-muted-foreground">
                      Free a seat by removing a member or cancelling a pending invitation.
                    </p>
                  )}
                  <DialogFooter>
                    <DialogClose asChild>
                      <Button variant="secondary">Cancel</Button>
                    </DialogClose>
                    <Button type="submit" disabled={actionBusy || seats.available === 0}>
                      {actionBusy ? 'Sending…' : 'Send invitation'}
                    </Button>
                  </DialogFooter>
                </team.Form>
              </DialogContent>
            </Dialog>
          )
        }
      />
      <SeatSummary seats={seats} className="mb-6" />
      {can(organization, 'invitations.read') && (
        <nav aria-label="Team views" className="mb-4 flex gap-5 border-b border-divider">
          {[
            { key: 'members', label: 'Members', search: '' },
            { key: 'invitations', label: 'Invitations', search: '?tab=invitations' },
          ].map((view) => (
            <Link
              key={view.key}
              to={{ pathname: location.pathname, search: view.search }}
              aria-current={view.key === tab ? 'page' : false}
              preventScrollReset
              className={cn(
                'relative -mb-px border-b-2 border-transparent px-1 py-2.5 text-sm font-medium text-muted-foreground hover:text-foreground',
                view.key === tab && 'border-link text-foreground',
              )}
            >
              {view.label}
            </Link>
          ))}
        </nav>
      )}
      {data.tab === 'members' ? (
        <DataTable
          key="members"
          {...tableProps}
          columns={showsAccess ? memberColumnsWithContacts : memberColumns}
          rows={data.result.items}
          rowId={(row) => row.id}
          filters={[
            {
              label: 'Filter by role',
              value: data.query.role ?? '',
              choices: [
                { value: '', label: 'All roles' },
                { value: 'owner', label: 'Owner' },
                ...(showsAccess ? [{ value: 'administrator', label: 'Administrator' }] : []),
                { value: 'member', label: 'Member' },
              ],
              onChange: (role) => update({ role }),
            },
          ]}
          {...((canRemove || choosesAccess) && {
            actions: (row: MemberRow) => {
              // Only owners change or remove administrators, and nobody changes themselves.
              const reachable =
                row.role === 'member' || (row.role === 'administrator' && choosesRoles);
              if (!reachable || row.email === profile.email) return null;
              return (
                <RowActions
                  email={row.email}
                  disabled={actionBusy}
                  actions={[
                    ...(choosesAccess
                      ? [{ intent: 'access', label: 'Change access' } as const]
                      : []),
                    ...(canRemove ? [{ intent: 'remove', label: 'Remove member' } as const] : []),
                  ]}
                  onAction={(intent) =>
                    intent === 'access'
                      ? setChanging(row)
                      : setConfirmation({ id: row.id, email: row.email, intent })
                  }
                />
              );
            },
          })}
          empty={
            <>
              <UserRound aria-hidden className="size-5 text-muted-foreground" />
              <p className="font-medium">No members yet</p>
            </>
          }
          {...((data.query.q || data.query.role) && {
            noResults: { title: 'No matching members', onClear: () => update({ q: '', role: '' }) },
          })}
        />
      ) : (
        <DataTable
          key="invitations"
          {...tableProps}
          columns={invitationColumns}
          rows={data.result.items}
          rowId={(row) => row.id}
          filters={[
            {
              label: 'Filter by invitation status',
              value: data.query.status,
              choices: statusChoices,
              onChange: (status) => update({ status }),
            },
          ]}
          actions={(row) =>
            row.status === 'pending' && (
              <RowActions
                email={row.email}
                disabled={actionBusy}
                actions={[
                  { intent: 'resend', label: 'Resend invitation' },
                  { intent: 'cancel', label: 'Cancel invitation' },
                ]}
                onAction={(intent) => {
                  if (intent === 'access') return;
                  const action = { id: row.id, email: row.email, intent };
                  if (intent === 'resend') submit(action);
                  else setConfirmation(action);
                }}
              />
            )
          }
          empty={
            <>
              <MailPlus aria-hidden className="size-5 text-muted-foreground" />
              <p className="font-medium">
                {data.query.status === 'pending' ? 'No pending invitations' : 'No invitations yet'}
              </p>
            </>
          }
          {...((data.query.q || !['all', 'pending'].includes(data.query.status)) && {
            noResults: {
              title: 'No matching invitations',
              onClear: () => update({ q: '', status: 'all' }),
            },
          })}
        />
      )}
      {changing && (
        <MemberAccessDialog
          key={changing.id}
          organization={organization}
          member={changing}
          team={team}
          onClose={() => setChanging(null)}
        />
      )}
      <AlertDialog
        open={Boolean(confirmation)}
        onOpenChange={(open) => {
          if (!open) setConfirmation(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmation?.intent === 'remove' ? 'Remove member?' : 'Cancel invitation?'}
            </AlertDialogTitle>
            <AlertDialogDescription className="wrap-anywhere">
              {confirmation?.intent === 'remove'
                ? `${confirmation.email} will lose access to ${organization.name}. Their seat will be released.`
                : `The invitation link for ${confirmation?.email ?? ''} will stop working and the reserved seat will be released.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Go back</AlertDialogCancel>
            <AlertDialogAction
              disabled={actionBusy}
              onClick={() => {
                if (confirmation) submit(confirmation);
              }}
            >
              {confirmation?.intent === 'remove' ? 'Remove member' : 'Cancel invitation'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
