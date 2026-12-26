import { useState } from 'react';
import { ChevronRight, Globe, Plus, UserRoundPlus } from 'lucide-react';
import {
  Link,
  replace,
  useFetcher,
  useLoaderData,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from 'react-router';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/layouts/page-header';
import { formFailure, requireAuthentication } from '@/api/transport';
import { identityApi } from '@/features/identity/api';
import { VerifyEmail } from '@/features/account/email-verification';
import { privacyApi } from '@/features/privacy/api';
import { reportsApi } from '@/features/reports/api';
import { websitesApi } from '@/features/websites/api';
import { workspacesApi } from './api';
import { useApplicationData } from '@/app/application-shell';
import {
  createOrganization,
  id,
  websitePageQuery,
  type WebsiteRow,
} from '@/api/contracts/contracts';
import type { signOut } from '@/features/identity/identity';
import { Initials, initialsOf } from '@/components/initials';
import { RequestError } from '@/app/layout';
import { NewWorkspaceDialog } from './new-workspace-dialog';
import { can } from '@/lib/permissions';
import { SeatSummary } from './seat-summary';
import {
  agreementsLoaded,
  readWorkspaceAgreements,
  usePublishedWorkspaceAgreements,
  WorkspaceAgreementField,
} from './workspace-agreement-field';

export const registerOrganization = async ({ request }: ActionFunctionArgs) => {
  const fields = await request.formData();
  const agreements = readWorkspaceAgreements(fields);
  const input = createOrganization.safeParse({
    name: fields.get('name'),
    operationId: fields.get('operationId'),
    agreements: agreements.agreements,
  });

  if (!input.success && input.error.issues.some(({ path }) => path[0] === 'name')) {
    return { fieldError: 'Enter a workspace name between 2 and 100 characters.' };
  }
  if ('agreementError' in agreements) {
    return { agreementError: agreements.agreementError };
  }
  if (!input.success) {
    // Only the agreement versions are left to fail: the page held something other than them.
    return { agreementError: 'Reload the page to see Nithly’s current agreements.' };
  }

  try {
    const organization = await requireAuthentication(
      workspacesApi.createOrganization(input.data, request.signal),
    );
    return replace(`/organizations/${organization.id}`);
  } catch (error) {
    return formFailure(error);
  }
};

/**
 * Where a signed-in visit to / goes: the last workspace the user opened while they still
 * belong to it, their only workspace, the workspace list, or first-workspace onboarding.
 */
export const resolveEntry = async ({ request }: LoaderFunctionArgs) => {
  const { signal } = request;
  const [organizations, preference] = await requireAuthentication(
    Promise.all([
      workspacesApi.listOrganizations(signal),
      workspacesApi.workspacePreference(signal),
    ]),
  );
  if (organizations.length === 0) {
    return replace('/onboarding/workspace');
  }
  const preferred =
    organizations.find(({ id }) => id === preference.organizationId) ??
    (organizations.length === 1 ? organizations[0] : undefined);
  return replace(preferred ? `/organizations/${preferred.id}` : '/organizations');
};

export const roleLabel = (role: 'owner' | 'member') => (role === 'owner' ? 'Owner' : 'Member');

export const OrganizationsPage = () => {
  const { organizations } = useApplicationData();
  const [creating, setCreating] = useState(false);

  return (
    <>
      <PageHeader
        title="Workspaces"
        description="Every workspace you belong to. Your role is set separately in each one."
        action={
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus aria-hidden /> New workspace
          </Button>
        }
      />
      <NewWorkspaceDialog open={creating} onOpenChange={setCreating} />
      {organizations.length > 0 ? (
        <ul
          aria-label="Your workspaces"
          className="divide-y divide-divider rounded-md border border-divider bg-surface"
        >
          {organizations.map(({ id, name, role }) => (
            <li key={id}>
              <Link
                to={`/organizations/${id}`}
                className="flex items-center gap-3 px-4 py-3 text-foreground no-underline hover:bg-hover"
              >
                <Initials kind="workspace" text={initialsOf(name)} />
                <span className="min-w-0 flex-1">
                  <span className="block wrap-anywhere font-semibold">{name}</span>
                  <span className="block text-sm text-muted-foreground">
                    Your role: {roleLabel(role)}
                  </span>
                </span>
                <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">You don’t belong to a workspace yet.</p>
      )}
    </>
  );
};

export const loadOnboarding = async ({ request }: LoaderFunctionArgs) => {
  const { signal } = request;
  const [session, organizations] = await requireAuthentication(
    Promise.all([identityApi.session(signal), workspacesApi.listOrganizations(signal)]),
  );
  if (organizations.length > 0) {
    return replace('/');
  }
  return { email: session.user.email };
};

/** The first step for an account with no workspace: create one, then open it. */
export const OnboardingPage = () => {
  const { email } = useLoaderData<typeof loadOnboarding>();
  const registration = useFetcher<typeof registerOrganization>();
  const logout = useFetcher<typeof signOut>();
  const [operationId, setOperationId] = useState(() => crypto.randomUUID());
  const agreements = usePublishedWorkspaceAgreements(true);
  const pending = registration.state !== 'idle';
  const error = registration.data;

  return (
    <section className="mx-auto max-w-md rounded-md border bg-surface px-5 py-6 sm:px-8 sm:py-8">
      <PageHeader
        title="Create your first workspace"
        description="A workspace holds one business’s team and, as Nithly grows, its websites and leads. You can invite your team once it exists."
      />
      <registration.Form method="post" className="space-y-4">
        {error && 'message' in error && <RequestError {...error} />}
        {error && 'code' in error && error.code === 'email_unverified' && <VerifyEmail />}
        <input type="hidden" name="operationId" value={operationId} />
        <Field
          label="Workspace name"
          hint="Usually your business or team name. You can rename it later."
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
        <WorkspaceAgreementField
          state={agreements}
          error={error && 'agreementError' in error ? error.agreementError : undefined}
          disabled={pending}
        />
        <Button
          type="submit"
          disabled={pending || !agreementsLoaded(agreements)}
          className="w-full"
        >
          {pending ? 'Creating…' : 'Create workspace'}
        </Button>
      </registration.Form>
      <logout.Form method="post" action="/sign-out" className="mt-5 text-sm text-muted-foreground">
        Signed in as <span className="wrap-anywhere text-foreground">{email}</span>.{' '}
        <Button
          type="submit"
          variant="link"
          className="px-0 text-sm"
          disabled={logout.state !== 'idle'}
        >
          Sign out
        </Button>
      </logout.Form>
    </section>
  );
};

export const loadWorkspaceOverview = async ({ params, request }: LoaderFunctionArgs) => {
  const organizationId = id.safeParse(params.orgId);
  if (!organizationId.success) {
    throw new Response(null, { status: 404 });
  }

  const { signal } = request;
  const [organization, seats] = await requireAuthentication(
    Promise.all([
      workspacesApi.organization(organizationId.data, signal),
      workspacesApi.seats(organizationId.data, signal),
    ]),
  );
  return { organization, seats };
};

/** Home also reads the oldest active websites, to suggest the next website step. */
/**
 * Whether Nithly has published agreements this workspace hasn't decided on yet, for the people who
 * decide. Optional: Home still opens if the privacy settings can't be read.
 */
const readAgreementUpdate = async (
  organization: { id: string; permissions: readonly Parameters<typeof can>[1][] },
  signal: AbortSignal,
) => {
  if (!can(organization, 'privacy.manage')) return false;
  const privacy = await requireAuthentication(privacyApi.privacy(organization.id, signal)).catch(
    (error: unknown) => {
      if (signal.aborted) throw error;
      return null;
    },
  );
  return privacy?.agreements.updatePending ?? false;
};

/**
 * Conversions in the last 30 days, for people who can see reports. Optional: Home still opens if
 * the report can't be read.
 */
const readRecentConversions = async (
  organization: { id: string; permissions: readonly Parameters<typeof can>[1][] },
  signal: AbortSignal,
) => {
  if (!can(organization, 'reports.read')) return null;
  const report = await requireAuthentication(
    reportsApi.conversions(organization.id, { days: 30 }, signal),
  ).catch((error: unknown) => {
    if (signal.aborted) throw error;
    return null;
  });
  return report && { total: report.total };
};

export const loadWorkspaceHome = async (args: LoaderFunctionArgs) => {
  const loaded = await loadWorkspaceOverview(args);
  const [agreementUpdate, conversions] = await Promise.all([
    readAgreementUpdate(loaded.organization, args.request.signal),
    readRecentConversions(loaded.organization, args.request.signal),
  ]);
  const overview = { ...loaded, agreementUpdate, conversions };
  const { organization } = overview;
  if (!can(organization, 'websites.read')) {
    return { ...overview, websites: null };
  }
  const query = websitePageQuery.parse({ sort: 'createdAt', direction: 'asc' });
  // The suggestion is optional: Home still opens if the websites can't be read.
  const websites = await requireAuthentication(
    websitesApi.websitesPage(organization.id, query, args.request.signal),
  ).catch((error: unknown) => {
    if (args.request.signal.aborted) throw error;
    return null;
  });
  return { ...overview, websites };
};

type WebsiteStep =
  | { kind: 'add' }
  | { kind: 'domain'; website: WebsiteRow }
  | { kind: 'verify'; website: WebsiteRow };

/** The next website step for someone who can take it, or nothing once websites are verified. */
const websiteStep = (
  organization: { permissions: readonly Parameters<typeof can>[1][] },
  websites: { total: number; items: WebsiteRow[] } | null,
): WebsiteStep | null => {
  if (!websites) return null;
  if (websites.total === 0) {
    return can(organization, 'websites.create') ? { kind: 'add' } : null;
  }
  const pending = websites.items.find((row) => row.domainStatus !== 'verified');
  if (!pending) return null;
  if (!pending.hostname) {
    return can(organization, 'websites.update') ? { kind: 'domain', website: pending } : null;
  }
  return can(organization, 'websites.verify') ? { kind: 'verify', website: pending } : null;
};

/** Workspace home: where the user is, who is in the team, and what to do next. */
export const WorkspaceHome = () => {
  const { organization, seats, websites, agreementUpdate, conversions } =
    useLoaderData<typeof loadWorkspaceHome>();
  const step = websiteStep(organization, websites);
  const websitesPath = `/organizations/${organization.id}/websites`;
  const owner = organization.role === 'owner';
  const canInvite = can(organization, 'members.invite');
  const teamPath = `/organizations/${organization.id}/team`;
  const onlyOwner = seats.occupied === 1 && seats.reserved === 0;

  return (
    <>
      <PageHeader
        title={organization.name}
        description={
          owner
            ? 'You own this workspace and manage its settings and team.'
            : 'You’re a member of this workspace. Its owners manage settings and the team.'
        }
      />
      <div className="space-y-10">
        {agreementUpdate && (
          <section
            aria-labelledby="agreements-next"
            className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-divider bg-surface p-5"
          >
            <div className="min-w-0">
              <h2 id="agreements-next" className="text-lg font-semibold">
                Nithly has updated its agreements
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Real responses continue as before. Review the new Terms and data processing
                agreement, then accept or reject them.
              </p>
            </div>
            <Button asChild size="sm">
              <Link to={`/organizations/${organization.id}/settings/privacy`}>
                Review the agreements
              </Link>
            </Button>
          </section>
        )}
        {step && (
          <section
            aria-labelledby="website-next"
            className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-divider bg-surface p-5"
          >
            <div className="min-w-0">
              <h2 id="website-next" className="text-lg font-semibold wrap-anywhere">
                {step.kind === 'add' && 'Add your website'}
                {step.kind === 'domain' && `Set a domain for ${step.website.name}`}
                {step.kind === 'verify' && `Verify ${step.website.hostname ?? ''}`}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {step.kind === 'add'
                  ? 'Add the website you want to capture leads from, then verify its domain.'
                  : 'Add a DNS record to prove your business controls the domain.'}
              </p>
            </div>
            <Button asChild size="sm">
              {step.kind === 'add' ? (
                <Link to={websitesPath} state={{ add: true }}>
                  <Plus aria-hidden /> Add website
                </Link>
              ) : (
                <Link to={`${websitesPath}/${step.website.id}`}>
                  <Globe aria-hidden /> {step.kind === 'verify' ? 'Verify domain' : 'Set domain'}
                </Link>
              )}
            </Button>
          </section>
        )}
        {canInvite && onlyOwner && (
          <section
            aria-labelledby="workspace-next"
            className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-divider bg-surface p-5"
          >
            <div className="min-w-0">
              <h2 id="workspace-next" className="text-lg font-semibold">
                Invite your team
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                You’re the only person here. Invited people get their own sign-in and see this
                workspace once they accept.
              </p>
            </div>
            <Button asChild size="sm">
              <Link to={teamPath} state={{ invite: true }}>
                <UserRoundPlus aria-hidden /> Invite member
              </Link>
            </Button>
          </section>
        )}
        {conversions && (
          <section aria-labelledby="workspace-conversions">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 id="workspace-conversions" className="text-lg font-semibold">
                Conversions
              </h2>
              <Link
                to={`/organizations/${organization.id}/reports`}
                className="text-sm font-medium"
              >
                View reports
              </Link>
            </div>
            <p className="mt-3 text-sm">
              <span className="font-semibold tabular-nums">
                {conversions.total.toLocaleString()}
              </span>{' '}
              in the last 30 days
            </p>
          </section>
        )}
        <section aria-labelledby="workspace-team">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="workspace-team" className="text-lg font-semibold">
              Team
            </h2>
            <Link to={teamPath} className="text-sm font-medium">
              {canInvite ? 'Manage team' : 'View team'}
            </Link>
          </div>
          <SeatSummary seats={seats} className="mt-3" />
          {can(organization, 'invitations.read') && seats.reserved > 0 && (
            <p className="mt-3 text-sm text-muted-foreground">
              {seats.reserved === 1
                ? '1 pending invitation reserves a seat.'
                : `${seats.reserved.toLocaleString()} pending invitations reserve seats.`}{' '}
              <Link to={`${teamPath}?tab=invitations`} className="font-medium">
                Review invitations
              </Link>
            </p>
          )}
        </section>
      </div>
    </>
  );
};
