import { useState } from 'react';
import {
  Link,
  replace,
  useFetcher,
  useLoaderData,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/layouts/page-header';
import { formFailure, marketingApi, requireAuthentication } from './api';
import { createOrganization, id, inviteMember } from './contracts';
import { AccountActions } from './identity';
import { RequestError } from './layout';

export const loadOrganizations = async ({ request }: LoaderFunctionArgs) => {
  const { signal } = request;
  const [session, organizations] = await requireAuthentication(
    Promise.all([marketingApi.session(signal), marketingApi.listOrganizations(signal)]),
  );
  return { session, organizations };
};

export const registerOrganization = async ({ request }: ActionFunctionArgs) => {
  const fields = await request.formData();
  const input = createOrganization.safeParse({
    name: fields.get('name'),
    operationId: fields.get('operationId'),
  });

  if (!input.success) {
    return { fieldError: 'Enter an organization name between 2 and 100 characters.' };
  }

  try {
    const organization = await requireAuthentication(
      marketingApi.createOrganization(input.data, request.signal),
    );
    return replace(`/organizations/${organization.id}`);
  } catch (error) {
    return formFailure(error);
  }
};

const roleLabel = (role: 'owner' | 'member') => (role === 'owner' ? 'Owner' : 'Member');

export const OrganizationsPage = () => {
  const { session, organizations } = useLoaderData<typeof loadOrganizations>();
  const registration = useFetcher<typeof registerOrganization>();
  const error = registration.data;
  const [operationId, setOperationId] = useState(() => crypto.randomUUID());
  const pending = registration.state !== 'idle';

  return (
    <>
      <PageHeader title="Organizations" />
      <AccountActions email={session.user.email} />
      {organizations.length > 0 && (
        <ul
          aria-label="Your organizations"
          className="mb-8 divide-y divide-divider rounded-md border bg-surface"
        >
          {organizations.map(({ id, name, role }) => (
            <li key={id}>
              <Link
                to={`/organizations/${id}`}
                className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-hover"
              >
                <span className="min-w-0 wrap-anywhere font-semibold">{name}</span>
                <Badge variant="neutral">{roleLabel(role)}</Badge>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <section
        aria-labelledby="register-heading"
        className="max-w-lg rounded-md border bg-surface p-5"
      >
        <h2 id="register-heading" className="mb-4 text-lg font-semibold">
          Register an organization
        </h2>
        <registration.Form method="post" className="space-y-4">
          {error && 'message' in error && <RequestError {...error} />}
          <input type="hidden" name="operationId" value={operationId} />
          <Field
            label="Organization name"
            error={error && 'fieldError' in error ? error.fieldError : undefined}
          >
            {(control) => (
              <Input
                {...control}
                name="name"
                autoComplete="organization"
                required
                minLength={2}
                maxLength={100}
                readOnly={pending}
                onChange={() => setOperationId(crypto.randomUUID())}
              />
            )}
          </Field>
          <Button type="submit" disabled={pending}>
            {pending ? 'Registering…' : 'Register organization'}
          </Button>
        </registration.Form>
      </section>
    </>
  );
};

export const loadOrganization = async ({ params, request }: LoaderFunctionArgs) => {
  const organizationId = id.safeParse(params.orgId);
  if (!organizationId.success) {
    throw new Response(null, { status: 404 });
  }

  const { signal } = request;
  const [session, organization, members, seats] = await requireAuthentication(
    Promise.all([
      marketingApi.session(signal),
      marketingApi.organization(organizationId.data, signal),
      marketingApi.members(organizationId.data, signal),
      marketingApi.seats(organizationId.data, signal),
    ]),
  );

  const invitations =
    organization.role === 'owner'
      ? await requireAuthentication(marketingApi.invitations(organizationId.data, signal))
      : [];
  return { session, organization, members, seats, invitations };
};

type TeamResult = { notice?: string; error?: ReturnType<typeof formFailure> };

export const manageTeam = async ({ params, request }: ActionFunctionArgs): Promise<TeamResult> => {
  const organizationId = id.safeParse(params.orgId);
  if (!organizationId.success) {
    throw new Response(null, { status: 404 });
  }
  const fields = await request.formData();
  const intent = fields.get('intent');
  const { signal } = request;
  try {
    if (intent === 'cancel' || intent === 'remove') {
      const target = id.safeParse(fields.get('target'));
      if (!target.success) {
        return { error: { message: 'That team entry is unavailable.', requestId: undefined } };
      }
      if (intent === 'cancel') {
        await requireAuthentication(
          marketingApi.cancelInvitation(organizationId.data, target.data, signal),
        );
        return { notice: 'Invitation canceled. Its seat is available again.' };
      }
      await requireAuthentication(
        marketingApi.removeMember(organizationId.data, target.data, signal),
      );
      return { notice: 'Member removed. Their seat is available again.' };
    }

    const input = inviteMember.safeParse({ email: fields.get('email') });
    if (!input.success) {
      return { error: { message: 'Enter a valid email address.', requestId: undefined } };
    }
    const invitation = await requireAuthentication(
      marketingApi.invite(organizationId.data, input.data, signal),
    );
    return invitation.delivered
      ? { notice: 'Invitation sent. A seat is reserved.' }
      : {
          error: {
            message:
              'The seat was reserved, but delivery could not be confirmed. Resend or cancel the invitation below.',
            requestId: undefined,
          },
        };
  } catch (error) {
    return { error: formFailure(error) };
  }
};

export const OrganizationPage = () => {
  const { session, organization, members, seats, invitations } =
    useLoaderData<typeof loadOrganization>();
  const team = useFetcher<typeof manageTeam>();
  const owner = organization.role === 'owner';
  const busy = team.state !== 'idle';

  return (
    <>
      <nav aria-label="Organization navigation" className="mb-5">
        <Link to="/organizations">All organizations</Link>
      </nav>
      <PageHeader
        title={organization.name}
        badge={<Badge variant="neutral">{roleLabel(organization.role)}</Badge>}
      />
      <AccountActions email={session.user.email} />
      <section
        aria-labelledby="team-heading"
        className="max-w-2xl rounded-md border bg-surface p-5"
      >
        <h2 id="team-heading" className="mb-3 text-lg font-semibold">
          Team members
        </h2>
        <p className="mb-4 text-sm text-muted-foreground">
          {seats.occupied} of {seats.limit} seats occupied · {seats.reserved} reserved ·{' '}
          {seats.available} available
        </p>
        {team.data?.notice && (
          <p role="status" className="mb-4 text-sm">
            {team.data.notice}
          </p>
        )}
        {team.data?.error && <RequestError {...team.data.error} />}
        <ul className="divide-y divide-divider">
          {members.map(({ id, email, role }) => (
            <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span className="min-w-0 break-all">{email}</span>
              <div className="flex items-center gap-3">
                <Badge variant="neutral">{roleLabel(role)}</Badge>
                {owner && role === 'member' && (
                  <team.Form
                    method="post"
                    onSubmit={(event) => {
                      if (!window.confirm(`Remove ${email} from the organization?`)) {
                        event.preventDefault();
                      }
                    }}
                  >
                    <input type="hidden" name="target" value={id} />
                    <Button
                      type="submit"
                      name="intent"
                      value="remove"
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      aria-label={`Remove ${email}`}
                    >
                      Remove
                    </Button>
                  </team.Form>
                )}
              </div>
            </li>
          ))}
        </ul>
        {owner && (
          <div className="mt-5 space-y-4 border-t border-divider pt-5">
            <h3 className="font-semibold">Team invitations</h3>
            <team.Form method="post" className="space-y-3">
              <Field label="Invite by email">
                {(control) => (
                  <Input {...control} name="email" type="email" maxLength={254} required />
                )}
              </Field>
              <Button type="submit" disabled={busy || !seats.available}>
                Send invitation
              </Button>
              {!seats.available && (
                <p className="text-sm text-muted-foreground">
                  Cancel a pending invitation or remove a member to free a seat.
                </p>
              )}
            </team.Form>
            {invitations.length > 0 && (
              <ul aria-label="Pending invitations" className="divide-y divide-divider">
                {invitations.map(({ id, email }) => (
                  <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <span className="min-w-0 break-all">{email}</span>
                    <team.Form method="post" className="flex gap-3">
                      <input type="hidden" name="target" value={id} />
                      <input type="hidden" name="email" value={email} />
                      <Button
                        type="submit"
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        aria-label={`Resend invitation to ${email}`}
                      >
                        Resend
                      </Button>
                      <Button
                        type="submit"
                        name="intent"
                        value="cancel"
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        aria-label={`Cancel invitation to ${email}`}
                      >
                        Cancel
                      </Button>
                    </team.Form>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    </>
  );
};
