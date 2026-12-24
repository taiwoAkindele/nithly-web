import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rolePermissions } from '@/api/contracts/contracts';
import { apiOrigin } from '@/test/api-origin';
import { marketingRoutes } from './routes';

const organization = {
  id: '5ff15230-7d12-4e30-a244-65d89a40ade9',
  name: 'Riverbend Studio',
  role: 'owner',
  permissions: [...rolePermissions.owner],
};
const asMember = { role: 'member', permissions: [...rolePermissions.member] };
const session = {
  user: { id: '7332d68e-ff50-4182-99c9-cfe7111a07ae', email: 'owner@example.com' },
  expiresAt: '2099-01-01T00:00:00.000Z',
  invitationPending: false,
};
const seats = { limit: 5, occupied: 1, reserved: 0, available: 4 };
const failure = (status: number, code: string, message: string) =>
  Response.json({ code, message, requestId: '3e5ac11c-cceb-4c0d-8f26-ec8905f2f17d' }, { status });

/** Synthetic published agreements, as GET /agreements answers. */
const published = {
  account: {
    termsVersion: 'terms-test',
    termsUrl: 'https://legal.example.test/terms/',
    privacyVersion: 'privacy-test',
    privacyUrl: 'https://legal.example.test/privacy/',
  },
  workspace: {
    termsVersion: 'terms-test',
    termsUrl: 'https://legal.example.test/terms/',
    dpaVersion: 'dpa-test',
    dpaUrl: 'https://legal.example.test/dpa/',
  },
};
const accountAgreements = { termsVersion: 'terms-test', privacyVersion: 'privacy-test' };
const agreeToTerms = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('checkbox', { name: /Terms of Service/ }));
  await user.click(screen.getByRole('checkbox', { name: /Privacy Policy/ }));
};

const profile = {
  id: session.user.id,
  email: session.user.email,
  firstName: '',
  lastName: '',
  emailVerifiedAt: session.expiresAt,
  canChangePassword: true,
};

/**
 * Adds the signed-in account's profile and workspace preference to a test's API. The
 * preference starts empty and records every workspace the shell reports as opened.
 */
const withAccount = (
  handle: typeof globalThis.fetch,
  account: { preference: string | null; opened: string[] } = { preference: null, opened: [] },
) =>
  vi.fn<typeof globalThis.fetch>(async (path, options) => {
    if (path === `${apiOrigin}/api/v1/account/profile` && options?.method !== 'PATCH') {
      return Response.json(profile);
    }
    if (path === `${apiOrigin}/api/v1/account/workspace-preference`) {
      if (options?.method === 'PUT') {
        const { organizationId } = JSON.parse(String(options.body)) as { organizationId: string };
        account.opened.push(organizationId);
        account.preference = organizationId;
      }
      return Response.json({ organizationId: account.preference });
    }
    return handle(path, options);
  });

const open = (path: string, fetch: typeof globalThis.fetch) => {
  vi.stubGlobal('fetch', fetch);
  const router = createMemoryRouter(marketingRoutes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return userEvent.setup();
};

afterEach(() => vi.unstubAllGlobals());

describe('marketing foundation', () => {
  it('redirects signed-out visitors and reports rejected credentials', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (path) => {
      if (path === `${apiOrigin}/api/v1/auth/password/sign-in`) {
        return failure(401, 'unauthenticated', 'The email or password is incorrect.');
      }
      return failure(401, 'unauthenticated', 'Sign in to continue.');
    });
    const user = open('/organizations', fetch);

    await screen.findByRole('heading', { name: 'Sign in to Nithly' });
    await user.type(screen.getByLabelText('Email address'), 'owner@example.com');
    await user.type(screen.getByLabelText('Password'), 'incorrect example password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The email or password is incorrect.',
    );
    expect(fetch).toHaveBeenCalledWith(
      `${apiOrigin}/api/v1/auth/password/sign-in`,
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    );
  });

  it('opens first-workspace onboarding after signing in to an account with no workspace', async () => {
    const fetch = withAccount(async (path) => {
      switch (path) {
        case `${apiOrigin}/api/v1/auth/password/sign-in`:
          return Response.json({ ok: true });
        case `${apiOrigin}/api/v1/session`:
          return Response.json(session);
        case `${apiOrigin}/api/v1/organizations`:
          return Response.json([]);
        default:
          throw new Error(`Unexpected request ${String(path)}`);
      }
    });
    const user = open('/sign-in', fetch);
    await user.type(await screen.findByLabelText('Email address'), session.user.email);
    await user.type(screen.getByLabelText('Password'), 'synthetic strong password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(
      await screen.findByRole('heading', { name: 'Create your first workspace' }),
    ).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Workspace name' })).toBeVisible();
    expect(screen.queryByRole('navigation', { name: /navigation/ })).not.toBeInTheDocument();
  });

  it('returns from sign-in to the invitation link and opens the team after acceptance', async () => {
    const reference = '4bf488c9-806e-493f-adee-b8eec3f32cd0';
    let authenticated = false;
    const fetch = withAccount(async (path) => {
      switch (path) {
        case `${apiOrigin}/api/v1/invitations/${reference}`:
          return authenticated
            ? Response.json({ organizationName: organization.name, expiresAt: session.expiresAt })
            : failure(401, 'unauthenticated', 'Sign in to continue.');
        case `${apiOrigin}/api/v1/auth/password/sign-in`:
          authenticated = true;
          return Response.json({ ok: true });
        case `${apiOrigin}/api/v1/invitations/${reference}/accept`:
        case `${apiOrigin}/api/v1/organizations/${organization.id}`:
          return Response.json({ ...organization, ...asMember });
        case `${apiOrigin}/api/v1/session`:
          return Response.json(session);
        case `${apiOrigin}/api/v1/organizations`:
          return Response.json([{ ...organization, ...asMember }]);
        case `${apiOrigin}/api/v1/organizations/${organization.id}/members`:
          return Response.json([{ ...session.user, role: 'member' }]);
        case `${apiOrigin}/api/v1/organizations/${organization.id}/seats`:
          return Response.json({ ...seats, occupied: 2, available: 3 });
        default:
          throw new Error(`Unexpected request ${String(path)}`);
      }
    });
    const user = open(`/invitations/${reference}`, fetch);
    await user.type(await screen.findByLabelText('Email address'), session.user.email);
    await user.type(screen.getByLabelText('Password'), 'synthetic strong password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await user.click(await screen.findByRole('button', { name: 'Accept invitation' }));
    expect(await screen.findByRole('heading', { name: organization.name })).toBeVisible();
    expect(screen.getByText(/You’re a member of this workspace/)).toBeVisible();
    const team = screen.getByRole('region', { name: 'Team' });
    expect(within(team).getByRole('region', { name: 'Workspace seats' })).toHaveTextContent(
      /Available\s*3/,
    );
    expect(within(team).getByRole('link', { name: 'View team' })).toHaveAttribute(
      'href',
      `/organizations/${organization.id}/team`,
    );
  });

  it('shows invitation choices before giving a new member a password form', async () => {
    const reference = '4bf488c9-806e-493f-adee-b8eec3f32cd0';
    const token = 'a'.repeat(43);
    const password = 'synthetic strong password';
    const fetch = withAccount(async (path) => {
      switch (path) {
        case `${apiOrigin}/api/v1/invitations/${reference}/preview`:
          return Response.json({
            organizationName: organization.name,
            expiresAt: session.expiresAt,
            passwordMode: 'new',
          });
        case `${apiOrigin}/api/v1/agreements`:
          return Response.json(published);
        case `${apiOrigin}/api/v1/invitations/${reference}/join`:
        case `${apiOrigin}/api/v1/organizations/${organization.id}`:
          return Response.json({ ...organization, ...asMember });
        case `${apiOrigin}/api/v1/session`:
          return Response.json(session);
        case `${apiOrigin}/api/v1/organizations`:
          return Response.json([{ ...organization, ...asMember }]);
        case `${apiOrigin}/api/v1/organizations/${organization.id}/members`:
          return Response.json([{ ...session.user, role: 'member' }]);
        case `${apiOrigin}/api/v1/organizations/${organization.id}/seats`:
          return Response.json(seats);
        default:
          throw new Error(`Unexpected request ${String(path)}`);
      }
    });
    const user = open(`/invitations/${reference}/respond#token=${token}`, fetch);
    const accept = await screen.findByRole('button', { name: 'Accept invitation' });
    expect(screen.getByRole('button', { name: 'Reject invitation' })).toBeVisible();
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(2);
    await user.click(accept);
    await user.type(screen.getByLabelText('New password'), password);
    await user.type(screen.getByLabelText('Confirm password'), password);
    expect(screen.getByRole('link', { name: /Terms of Service/ })).toHaveAttribute(
      'href',
      published.account.termsUrl,
    );
    await agreeToTerms(user);
    await user.click(screen.getByRole('button', { name: 'Join workspace' }));
    expect(await screen.findByRole('heading', { name: organization.name })).toBeVisible();
    const join = fetch.mock.calls.find(
      ([path]) => path === `${apiOrigin}/api/v1/invitations/${reference}/join`,
    );
    expect(JSON.parse(String(join?.[1]?.body))).toEqual({
      token,
      mode: 'new',
      password,
      agreements: accountAgreements,
    });
  });

  it('shows the current password field for an existing account and allows rejecting instead', async () => {
    const reference = '4bf488c9-806e-493f-adee-b8eec3f32cd0';
    const token = 'a'.repeat(43);
    const fetch = vi.fn<typeof globalThis.fetch>(async (path) => {
      switch (path) {
        case `${apiOrigin}/api/v1/invitations/${reference}/preview`:
          return Response.json({
            organizationName: organization.name,
            expiresAt: session.expiresAt,
            passwordMode: 'existing',
          });
        case `${apiOrigin}/api/v1/invitations/${reference}/reject`:
          return Response.json({ ok: true });
        default:
          throw new Error(`Unexpected request ${String(path)}`);
      }
    });
    const user = open(`/invitations/${reference}/respond#token=${token}`, fetch);
    await user.click(await screen.findByRole('button', { name: 'Accept invitation' }));
    expect(screen.getByLabelText('Current password')).toBeVisible();
    expect(screen.queryByLabelText('Confirm password')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Back to invitation' }));
    await user.click(screen.getByRole('button', { name: 'Reject invitation' }));
    expect(await screen.findByRole('heading', { name: 'Invitation rejected' })).toBeVisible();
    expect(fetch).toHaveBeenCalledWith(
      `${apiOrigin}/api/v1/invitations/${reference}/reject`,
      expect.objectContaining({ body: JSON.stringify({ token }) }),
    );
  });

  it('replaces the sign-up form with email instructions while preserving invitation context', async () => {
    const reference = '4bf488c9-806e-493f-adee-b8eec3f32cd0';
    const fetch = vi.fn<typeof globalThis.fetch>(async (path) => {
      if (path === `${apiOrigin}/api/v1/auth/password/registration`) {
        return Response.json({ ok: true }, { status: 202 });
      }
      throw new Error(`Unexpected request ${String(path)}`);
    });
    const user = open(`/sign-up?invite=${reference}`, fetch);
    const email = await screen.findByLabelText('Email address');
    await user.type(email, 'owner@');
    expect(email).toHaveAccessibleDescription('Enter a valid email address.');
    expect(email).toHaveFocus();
    expect(fetch).not.toHaveBeenCalled();
    await user.type(email, 'example.com');
    expect(email).not.toHaveAttribute('aria-invalid');
    await user.click(screen.getByRole('button', { name: 'Send sign-up link' }));
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeVisible();
    expect(screen.getByText('owner@example.com')).toBeVisible();
    expect(
      screen.getByText(/open it and follow the link to set your password or sign in/i),
    ).toBeVisible();
    expect(screen.queryByLabelText('Email address')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send sign-up link' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to sign in' })).toHaveAttribute(
      'href',
      `/sign-in?invite=${reference}`,
    );
    expect(fetch).toHaveBeenCalledWith(
      `${apiOrigin}/api/v1/auth/password/registration`,
      expect.objectContaining({
        body: JSON.stringify({ email: 'owner@example.com', inviteId: reference }),
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Use a different email' }));
    expect(await screen.findByLabelText('Email address')).toHaveValue('');
  });

  it('shows a delivery error in a toast and keeps the email available to retry', async () => {
    const message = 'We couldn’t send the sign-up email. Try again in a few minutes.';
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(failure(503, 'unavailable', message))
      .mockResolvedValueOnce(Response.json({ ok: true }, { status: 202 }));
    const user = open('/sign-up', fetch);
    const email = await screen.findByLabelText('Email address');
    await user.type(email, 'owner@example.com');
    await user.click(screen.getByRole('button', { name: 'Send sign-up link' }));
    const notifications = within(screen.getByRole('region', { name: /notifications/i }));
    expect(await notifications.findByText(message)).toBeVisible();
    expect(
      notifications.getByText('Request ID 3e5ac11c-cceb-4c0d-8f26-ec8905f2f17d'),
    ).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(email).toHaveValue('owner@example.com');
    expect(screen.queryByRole('heading', { name: 'Check your email' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Send sign-up link' }));
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeVisible();
    expect(screen.queryByRole('region', { name: /notifications/i })).not.toBeInTheDocument();
  });

  it('uses the signup link token only when saving the password and keeps the invitation return', async () => {
    const token = 'a'.repeat(43);
    const reference = '4bf488c9-806e-493f-adee-b8eec3f32cd0';
    const confirmPath = `${apiOrigin}/api/v1/auth/password/registration/confirm`;
    const fetch = vi.fn<typeof globalThis.fetch>(async (path) =>
      path === `${apiOrigin}/api/v1/agreements`
        ? Response.json(published)
        : Response.json({ ok: true, inviteId: reference }),
    );
    const confirmed = () => fetch.mock.calls.filter(([path]) => path === confirmPath);
    const user = open(`/sign-up/complete#token=${token}`, fetch);
    await screen.findByRole('heading', { name: 'Finish signing up' });
    await screen.findByLabelText('New password');
    expect(confirmed()).toHaveLength(0);
    expect(screen.queryByLabelText('Email code')).not.toBeInTheDocument();
    const password = screen.getByLabelText('New password');
    const confirmation = screen.getByLabelText('Confirm password');
    await user.type(password, 'synthetic');
    expect(password).toHaveAttribute('aria-invalid', 'true');
    expect(password).toHaveAccessibleDescription('Use at least 15 characters.');
    expect(password).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(confirmed()).toHaveLength(0);
    expect(password).toHaveFocus();

    await user.type(password, ' strong password');
    expect(password).not.toHaveAttribute('aria-invalid');
    await user.type(confirmation, 'synthetic strong');
    expect(confirmation).toHaveAccessibleDescription('The passwords must match.');
    expect(confirmation).toHaveFocus();
    await user.type(confirmation, ' password');
    expect(confirmation).not.toHaveAttribute('aria-invalid');
    await user.type(password, '!');
    expect(confirmation).toHaveAccessibleDescription('The passwords must match.');
    await user.type(password, '{Backspace}');
    expect(confirmation).not.toHaveAttribute('aria-invalid');

    // Both boxes are required: the first unticked one takes focus and says why.
    const terms = screen.getByRole('checkbox', { name: /Terms of Service/ });
    const privacy = screen.getByRole('checkbox', { name: /Privacy Policy/ });
    expect(terms).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(confirmed()).toHaveLength(0);
    expect(terms).toHaveFocus();
    expect(terms).toHaveAccessibleDescription(
      'Agree to the Terms of Service to create your account.',
    );
    expect(privacy).toHaveAccessibleDescription('Confirm you’ve read the Privacy Policy.');
    await user.click(terms);
    expect(terms).not.toHaveAttribute('aria-invalid');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(privacy).toHaveFocus();
    await user.click(privacy);
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('Your account is ready. Sign in to continue.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute(
      'href',
      `/forgot-password?invite=${reference}`,
    );
    expect(fetch).toHaveBeenCalledWith(
      `${apiOrigin}/api/v1/auth/password/registration/confirm`,
      expect.objectContaining({
        body: JSON.stringify({
          token,
          password: 'synthetic strong password',
          agreements: accountAgreements,
        }),
      }),
    );
  });

  it('offers no sign-up form until Nithly publishes its Terms and Privacy Policy', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (path) => {
      if (path === `${apiOrigin}/api/v1/agreements`) {
        return Response.json({ account: null, workspace: null });
      }
      throw new Error(`Unexpected request ${String(path)}`);
    });
    open(`/sign-up/complete#token=${'a'.repeat(43)}`, fetch);
    expect(
      await screen.findByText(
        'Sign-up opens once Nithly publishes its Terms of Service and Privacy Policy.',
      ),
    ).toBeVisible();
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create account' })).not.toBeInTheDocument();
  });

  it('requests a reset link and replaces the form with email instructions', async () => {
    const inviteId = '4bf488c9-806e-493f-adee-b8eec3f32cd0';
    const fetch = vi.fn<typeof globalThis.fetch>(async (path) => {
      if (path === `${apiOrigin}/api/v1/auth/password/reset`) {
        return Response.json({ ok: true }, { status: 202 });
      }
      throw new Error(`Unexpected request ${String(path)}`);
    });
    const user = open(`/forgot-password?invite=${inviteId}`, fetch);
    await user.type(await screen.findByLabelText('Email address'), 'owner@example.com');
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeVisible();
    expect(screen.queryByLabelText('Email address')).not.toBeInTheDocument();
    expect(screen.queryByText('Use a different email')).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      `${apiOrigin}/api/v1/auth/password/reset`,
      expect.objectContaining({
        body: JSON.stringify({ email: 'owner@example.com', inviteId }),
      }),
    );
  });

  it('opens the reset form from the email link and sends the token only on save', async () => {
    const token = 'a'.repeat(43);
    const inviteId = '4bf488c9-806e-493f-adee-b8eec3f32cd0';
    const password = 'synthetic strong password';
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ ok: true, inviteId }));
    const user = open(`/forgot-password/complete#token=${token}`, fetch);
    const passwordField = await screen.findByLabelText('New password');
    expect(screen.queryByLabelText('Email code')).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
    await user.type(passwordField, 'synthetic');
    expect(passwordField).toHaveAttribute('aria-invalid', 'true');
    await user.type(passwordField, ' strong password');
    await user.type(screen.getByLabelText('Confirm password'), password);
    await user.click(screen.getByRole('button', { name: 'Update password' }));
    expect(await screen.findByText('Your password was updated.', { exact: false })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute(
      'href',
      `/forgot-password?invite=${inviteId}`,
    );
    expect(fetch).toHaveBeenCalledWith(
      `${apiOrigin}/api/v1/auth/password/reset/confirm`,
      expect.objectContaining({ body: JSON.stringify({ token, password }) }),
    );
  });

  it('creates a workspace from the list in a dialog, retries with the same operation id, and signs out', async () => {
    const submissions: unknown[] = [];
    const fetch = withAccount(async (path, options) => {
      if (
        String(path).startsWith(
          `${apiOrigin}/api/v1/organizations/${organization.id}/members/page?`,
        )
      ) {
        return Response.json({
          items: [{ ...session.user, role: 'owner', name: null, joinedAt: null }],
          page: 1,
          pageSize: 20,
          total: 1,
        });
      }
      switch (path) {
        case `${apiOrigin}/api/v1/organizations`:
          if (options?.method === 'POST' && typeof options.body === 'string') {
            submissions.push(JSON.parse(options.body));
            if (submissions.length === 1) {
              return failure(503, 'unavailable', 'Try again after the server reconnects.');
            }
            return Response.json(organization, { status: 201 });
          }
          return Response.json(submissions.length > 1 ? [organization] : []);
        case `${apiOrigin}/api/v1/organizations/${organization.id}`:
          return Response.json(organization);
        case `${apiOrigin}/api/v1/organizations/${organization.id}/seats`:
          return Response.json(seats);
        case `${apiOrigin}/api/v1/session/logout`:
          return Response.json({ ok: true });
        case `${apiOrigin}/api/v1/agreements`:
          return Response.json(published);
        default:
          throw new Error(`Unexpected request ${String(path)}`);
      }
    });
    const user = open('/organizations', fetch);

    await screen.findByRole('heading', { name: 'Workspaces' });
    expect(screen.queryByRole('textbox', { name: 'Workspace name' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'New workspace' }));
    const dialog = await screen.findByRole('dialog', { name: 'New workspace' });
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Workspace name' }),
      organization.name,
    );
    const register = within(dialog).getByRole('button', { name: 'Create workspace' });
    const acceptance = await within(dialog).findByRole('checkbox', {
      name: /data processing agreement/,
    });
    expect(within(dialog).getByRole('link', { name: /data processing agreement/ })).toHaveAttribute(
      'href',
      published.workspace.dpaUrl,
    );
    // Not accepted: nothing is sent, and the box says why.
    await user.click(register);
    expect(
      await within(dialog).findByText('Accept the agreements to create the workspace.'),
    ).toBeVisible();
    expect(submissions).toHaveLength(0);
    await user.click(acceptance);
    await user.click(register);
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Try again after the server reconnects.',
    );
    await user.click(register);

    expect(await screen.findByRole('heading', { name: organization.name })).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Invite your team' })).toBeVisible();
    await user.click(screen.getByRole('link', { name: 'Manage team' }));
    await screen.findByRole('heading', { level: 1, name: 'Team' });
    expect(await screen.findByRole('table', { name: 'Members' })).toHaveTextContent(
      'owner@example.com',
    );
    expect(submissions).toHaveLength(2);
    expect(submissions[0]).toEqual({
      name: organization.name,
      operationId: expect.any(String),
      agreements: { termsVersion: 'terms-test', dpaVersion: 'dpa-test' },
    });
    expect(submissions[1]).toEqual(submissions[0]);

    await user.click(screen.getByRole('button', { name: 'owner@example.com. Account menu' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Sign in to Nithly' })).toBeVisible();
  });

  it('opens the last workspace on entry, or the list when there are several and none was saved', async () => {
    const other = {
      ...organization,
      id: '4bf488c9-806e-493f-adee-b8eec3f32cd0',
      name: 'Other workspace',
    };
    const api = (async (path) => {
      switch (path) {
        case `${apiOrigin}/api/v1/organizations`:
          return Response.json([organization, other]);
        case `${apiOrigin}/api/v1/organizations/${other.id}`:
          return Response.json(other);
        case `${apiOrigin}/api/v1/organizations/${other.id}/seats`:
          return Response.json(seats);
        default:
          throw new Error(`Unexpected request ${String(path)}`);
      }
    }) satisfies typeof globalThis.fetch;

    open('/', withAccount(api, { preference: other.id, opened: [] }));
    expect(await screen.findByRole('heading', { name: other.name })).toBeVisible();
    cleanup();

    open('/', withAccount(api));
    expect(await screen.findByRole('heading', { name: 'Workspaces' })).toBeVisible();
    expect(screen.getByRole('list', { name: 'Your workspaces' })).toHaveTextContent(other.name);
  });

  it('switches workspaces, remembers the one opened, and keeps it in settings', async () => {
    const other = {
      ...organization,
      id: '4bf488c9-806e-493f-adee-b8eec3f32cd0',
      name: 'Other workspace',
    };
    const account = { preference: null, opened: [] as string[] };
    const fetch = withAccount(async (path) => {
      switch (path) {
        case `${apiOrigin}/api/v1/organizations`:
          return Response.json([organization, other]);
        case `${apiOrigin}/api/v1/organizations/${organization.id}`:
          return Response.json(organization);
        case `${apiOrigin}/api/v1/organizations/${other.id}`:
          return Response.json(other);
        case `${apiOrigin}/api/v1/organizations/${organization.id}/seats`:
          return Response.json(seats);
        case `${apiOrigin}/api/v1/organizations/${other.id}/seats`:
          return Response.json({ ...seats, occupied: 2, available: 3 });
        default:
          throw new Error(`Unexpected request ${String(path)}`);
      }
    }, account);
    const user = open(`/organizations/${organization.id}`, fetch);
    const switcher = await screen.findByRole('button', { name: /Switch workspace/ });
    expect(switcher).toHaveTextContent(organization.name);
    expect(screen.queryByRole('link', { name: 'Workspaces' })).not.toBeInTheDocument();
    await user.click(switcher);
    expect(await screen.findByRole('menuitem', { name: 'New workspace' })).toBeVisible();
    expect(screen.getByRole('menuitem', { name: 'All workspaces' })).toBeVisible();
    await user.click(screen.getByRole('menuitem', { name: new RegExp(other.name) }));
    expect(await screen.findByRole('heading', { name: other.name })).toBeVisible();
    expect(screen.getByRole('button', { name: /Switch workspace/ })).toHaveTextContent(other.name);
    expect(screen.queryByRole('link', { name: /settings/i })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Workspace seats' })).toHaveTextContent(
      /Available\s*3/,
    );
    await vi.waitFor(() => expect(account.opened.at(-1)).toBe(other.id));

    await user.click(screen.getByRole('button', { name: 'owner@example.com. Account menu' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Settings' }));
    await screen.findByRole('heading', { name: 'General' });
    const settingsTabs = screen.getByRole('navigation', { name: 'Settings' });
    expect(within(settingsTabs).getByRole('link', { name: 'Workspace' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await user.click(within(settingsTabs).getByRole('link', { name: 'Account' }));
    await screen.findByRole('heading', { name: 'Security' });
    expect(
      within(screen.getByRole('navigation', { name: 'Settings' })).getByRole('link', {
        name: 'Workspace',
      }),
    ).toHaveAttribute('href', `/organizations/${other.id}/settings`);
    expect(
      within(screen.getByRole('navigation', { name: 'Account settings' })).getByRole('link', {
        name: 'Security',
      }),
    ).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Team' })).toHaveAttribute(
      'href',
      `/organizations/${other.id}/team`,
    );

    await user.click(screen.getByRole('button', { name: 'owner@example.com. Account menu' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Profile' }));
    await screen.findByRole('heading', { name: 'Profile' });
    expect(screen.queryByRole('navigation', { name: 'Settings' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Switch workspace/ })).toHaveTextContent(other.name);
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute(
      'href',
      `/organizations/${other.id}`,
    );
  });

  it('requests the active directory page, retries server failures, and keeps search and filters on the server', async () => {
    const base = `${apiOrigin}/api/v1/organizations/${organization.id}`;
    const reads: URL[] = [];
    let unavailable = true;
    const fetch = withAccount(async (path) => {
      const url = new URL(String(path));
      // The API's origin and path, without the query.
      const endpoint = `${url.origin}${url.pathname}`;
      if (endpoint === `${base}/members/page`) {
        reads.push(url);
        if (unavailable) {
          unavailable = false;
          return failure(503, 'unavailable', 'The team directory is temporarily unavailable.');
        }
        const q = url.searchParams.get('q');
        const page = Number(url.searchParams.get('page'));
        if (q) return Response.json({ items: [], page: 1, pageSize: 20, total: 0 });
        return Response.json({
          items: [
            {
              ...session.user,
              name: page === 2 ? 'Page Two Owner' : 'Workspace Owner',
              role: 'owner',
              joinedAt: null,
            },
          ],
          page,
          pageSize: 20,
          total: url.searchParams.get('role') ? 1 : 500,
        });
      }
      if (endpoint === `${base}/invitations/page`) {
        reads.push(url);
        return Response.json({ items: [], page: 1, pageSize: 20, total: 0 });
      }

      switch (endpoint) {
        case `${apiOrigin}/api/v1/organizations`:
          return Response.json([organization]);
        case base:
          return Response.json(organization);
        case `${base}/seats`:
          return Response.json(seats);
        default:
          throw new Error(`Unexpected request ${endpoint}`);
      }
    });
    const user = open(`/organizations/${organization.id}/settings/team`, fetch);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The team directory is temporarily unavailable.',
    );
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText('Page 1 of 25');
    expect(
      reads.every(({ origin, pathname }) => `${origin}${pathname}` === `${base}/members/page`),
    ).toBe(true);
    screen.getByRole('button', { name: 'Next page' }).focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('rowheader', { name: 'Page Two Owner' });
    expect(reads.at(-1)?.searchParams.get('page')).toBe('2');
    screen.getByRole('button', { name: 'Name' }).focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('rowheader', { name: 'Workspace Owner' });
    expect(screen.getByRole('columnheader', { name: 'Name' })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
    expect(reads.at(-1)?.searchParams.get('page')).toBe('1');
    expect(screen.getByRole('combobox', { name: 'Filter by role' })).toHaveTextContent('All roles');
    await user.click(screen.getByRole('combobox', { name: 'Filter by role' }));
    await user.click(await screen.findByRole('option', { name: 'Owner' }));
    await screen.findByText('Page 1 of 1');
    await user.type(screen.getByRole('searchbox'), 'unlisted');
    await screen.findByText('No matching members');
    expect(reads.at(-1)?.searchParams.get('q')).toBe('unlisted');
    expect(reads.at(-1)?.searchParams.get('role')).toBe('owner');
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await screen.findByText('Page 1 of 25');
    expect(screen.getByRole('searchbox')).toHaveValue('');
    await user.click(screen.getByRole('link', { name: 'Invitations' }));
    await screen.findByText('No pending invitations');
    expect(reads.at(-1)?.href.split('?')[0]).toBe(`${base}/invitations/page`);
    expect(reads.at(-1)?.searchParams.get('status')).toBe('pending');
    expect(screen.getByRole('link', { name: 'Invitations' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    cleanup();

    // An earlier Team link, with its view, forwards to Team's own address and keeps the view.
    open(`/organizations/${organization.id}/settings/team?tab=invitations`, fetch);
    expect(await screen.findByRole('link', { name: 'Invitations' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Team' })).toHaveAttribute('aria-current', 'page');
  });

  it('opens the invite dialog straight from Home', async () => {
    const base = `${apiOrigin}/api/v1/organizations/${organization.id}`;
    const fetch = withAccount(async (path) => {
      const url = new URL(String(path));
      // The API's origin and path, without the query.
      const endpoint = `${url.origin}${url.pathname}`;
      if (endpoint === `${base}/members/page`) {
        return Response.json({ items: [], page: 1, pageSize: 20, total: 0 });
      }
      switch (endpoint) {
        case `${apiOrigin}/api/v1/organizations`:
          return Response.json([organization]);
        case base:
          return Response.json(organization);
        case `${base}/seats`:
          return Response.json(seats);
        default:
          throw new Error(`Unexpected request ${endpoint}`);
      }
    });
    const user = open(`/organizations/${organization.id}`, fetch);
    await user.click(await screen.findByRole('link', { name: 'Invite member' }));

    const dialog = await screen.findByRole('dialog', { name: 'Invite member' });
    expect(within(dialog).getByLabelText('Email address')).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Team' })).toBeVisible();
  });

  it('opens General from workspace settings and sends older Team links to Team', async () => {
    const base = `${apiOrigin}/api/v1/organizations/${organization.id}`;
    const fetch = withAccount(async (path) => {
      const url = new URL(String(path));
      // The API's origin and path, without the query.
      const endpoint = `${url.origin}${url.pathname}`;
      switch (endpoint) {
        case `${apiOrigin}/api/v1/organizations`:
          return Response.json([organization]);
        case base:
          return Response.json(organization);
        case `${base}/seats`:
          return Response.json(seats);
        case `${base}/invitations/page`:
          return Response.json({ items: [], page: 1, pageSize: 20, total: 0 });
        default:
          throw new Error(`Unexpected request ${endpoint}`);
      }
    });
    open(`/organizations/${organization.id}/settings`, fetch);
    expect(await screen.findByRole('heading', { name: 'General' })).toBeVisible();
    cleanup();

    open(`/organizations/${organization.id}/settings?tab=invitations`, fetch);
    expect(await screen.findByText('No pending invitations')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Invitations' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('lets owners rename a workspace from General and shows members the name read-only', async () => {
    const base = `${apiOrigin}/api/v1/organizations/${organization.id}`;
    const current = { ...organization };
    const fetch = withAccount(async (path, options) => {
      switch (path) {
        case `${apiOrigin}/api/v1/organizations`:
          return Response.json([current]);
        case base:
          if (options?.method === 'PATCH') {
            Object.assign(current, JSON.parse(String(options.body)));
          }
          return Response.json(current);
        case `${base}/seats`:
          return Response.json(seats);
        default:
          throw new Error(`Unexpected request ${String(path)}`);
      }
    });
    const user = open(`/organizations/${organization.id}/settings/general`, fetch);
    await screen.findByRole('heading', { name: 'General' });
    await user.click(screen.getByRole('button', { name: 'Rename' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rename workspace' });
    const field = within(dialog).getByRole('textbox', { name: 'Workspace name' });
    await user.clear(field);
    await user.type(field, 'Riverbend Studio Lagos');
    await user.click(within(dialog).getByRole('button', { name: 'Save name' }));
    expect(await screen.findByText('Workspace renamed.')).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      base,
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ name: 'Riverbend Studio Lagos' }),
      }),
    );
    expect(await screen.findByRole('button', { name: /Switch workspace/ })).toHaveTextContent(
      'Riverbend Studio Lagos',
    );
    cleanup();

    Object.assign(current, asMember);
    open(`/organizations/${organization.id}/settings/general`, fetch);
    await screen.findByRole('heading', { name: 'General' });
    expect(screen.queryByRole('button', { name: 'Rename' })).not.toBeInTheDocument();
    expect(screen.getByText('Owners rename this workspace and manage its team.')).toBeVisible();
  });

  it('explains roles with the permissions the server enforces', async () => {
    const fetch = withAccount(async (path) => {
      switch (path) {
        case `${apiOrigin}/api/v1/organizations`:
          return Response.json([{ ...organization, ...asMember }]);
        case `${apiOrigin}/api/v1/organizations/${organization.id}`:
          return Response.json({ ...organization, ...asMember });
        default:
          throw new Error(`Unexpected request ${String(path)}`);
      }
    });
    open(`/organizations/${organization.id}/settings/roles`, fetch);
    await screen.findByRole('heading', { name: 'Roles and permissions' });
    expect(screen.getByText(/Your role here is Member/)).toBeVisible();
    const removeRow = screen.getByRole('row', { name: /Remove members/ });
    expect(
      within(removeRow)
        .getAllByText(/allowed/i)
        .map((cell) => cell.textContent),
    ).toEqual(['Allowed', 'Not allowed']);
  });

  it('edits the name in place and changes the password in a dialog without leaving errors behind', async () => {
    const account = { ...profile };
    let passwordAttempts = 0;
    const fetch = withAccount(async (path, options) => {
      switch (path) {
        case `${apiOrigin}/api/v1/organizations`:
          return Response.json([organization]);
        case `${apiOrigin}/api/v1/account/profile`:
          Object.assign(account, JSON.parse(String(options?.body)));
          Object.assign(profile, account);
          return Response.json(account);
        case `${apiOrigin}/api/v1/account/password`:
          passwordAttempts += 1;
          return passwordAttempts === 1
            ? failure(422, 'validation_failed', 'The current password is incorrect.')
            : Response.json({ ok: true });
        default:
          throw new Error(`Unexpected request ${String(path)}`);
      }
    });
    // The earlier address forwards to the standalone Profile page.
    const user = open('/account/settings/profile', fetch);
    await screen.findByRole('heading', { name: 'Profile' });
    expect(screen.getByText('Verified on', { exact: false })).toBeVisible();
    expect(screen.queryByLabelText('First name')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add name' }));
    await user.type(screen.getByLabelText('First name'), 'Ava');
    await user.type(screen.getByLabelText('Last name'), 'Example');
    await user.click(screen.getByRole('button', { name: 'Save name' }));
    expect(await screen.findByText('Name saved.')).toBeVisible();
    expect(screen.queryByLabelText('First name')).not.toBeInTheDocument();
    expect(account).toMatchObject({ firstName: 'Ava', lastName: 'Example' });
    expect(await screen.findByRole('button', { name: 'Ava Example. Account menu' })).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Ava Example. Account menu' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Settings' }));
    await screen.findByRole('heading', { name: 'Security' });
    expect(screen.queryByLabelText('Current password')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    const dialog = await screen.findByRole('dialog', { name: 'Change password' });
    const nextPassword = 'synthetic replacement password';
    await user.type(within(dialog).getByLabelText('Current password'), 'synthetic wrong password');
    await user.type(within(dialog).getByLabelText('New password'), nextPassword);
    await user.type(within(dialog).getByLabelText('Confirm password'), nextPassword);
    await user.click(within(dialog).getByRole('button', { name: 'Change password' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'The current password is incorrect.',
    );
    const current = within(dialog).getByLabelText('Current password');
    await user.clear(current);
    await user.type(current, 'synthetic current password');
    await user.click(within(dialog).getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText('Password changed.')).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText('The current password is incorrect.')).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      `${apiOrigin}/api/v1/account/password`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          currentPassword: 'synthetic current password',
          newPassword: nextPassword,
        }),
      }),
    );
    Object.assign(profile, { firstName: '', lastName: '' });
  });

  it('sends the earlier password page to Security', async () => {
    const fetch = withAccount(async (path) => {
      if (path === `${apiOrigin}/api/v1/organizations`) return Response.json([organization]);
      throw new Error(`Unexpected request ${String(path)}`);
    });
    open('/account/settings/password', fetch);
    expect(await screen.findByRole('heading', { name: 'Security' })).toBeVisible();
  });

  it('keeps the navigation around an unavailable workspace so the user can recover', async () => {
    const missing = '0b6f5d1e-3c41-4f8e-9a57-2f0c8d4b6a13';
    const fetch = withAccount(async (path) => {
      switch (path) {
        case `${apiOrigin}/api/v1/organizations`:
          return Response.json([organization]);
        case `${apiOrigin}/api/v1/organizations/${missing}`:
        case `${apiOrigin}/api/v1/organizations/${missing}/seats`:
          return failure(404, 'not_found', 'Organization not found.');
        default:
          throw new Error(`Unexpected request ${String(path)}`);
      }
    });
    open(`/organizations/${missing}`, fetch);

    expect(await screen.findByRole('heading', { name: 'Page unavailable' })).toBeVisible();
    expect(screen.getByRole('button', { name: /\. Account menu$/ })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Go to my workspace' })).toHaveAttribute('href', '/');
  });

  it('shows an unavailable page for a legacy URL without invoking the backend', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    open('/vaults', fetch);

    expect(await screen.findByRole('heading', { name: 'Page unavailable' })).toBeVisible();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('workspace home', () => {
  const homeApi = (privacy: unknown) =>
    withAccount(async (path) => {
      switch (String(path).split('?')[0]) {
        case `${apiOrigin}/api/v1/session`:
          return Response.json(session);
        case `${apiOrigin}/api/v1/organizations`:
          return Response.json([organization]);
        case `${apiOrigin}/api/v1/organizations/${organization.id}`:
          return Response.json(organization);
        case `${apiOrigin}/api/v1/organizations/${organization.id}/seats`:
          return Response.json(seats);
        case `${apiOrigin}/api/v1/organizations/${organization.id}/privacy`:
          return Response.json(privacy);
        case `${apiOrigin}/api/v1/organizations/${organization.id}/websites`:
          return Response.json({
            items: [],
            total: 0,
            page: 1,
            pageSize: 20,
            usage: { limit: 10, active: 0, available: 10 },
          });
        default:
          throw new Error(`Unexpected request ${String(path)}`);
      }
    });
  const accepted = {
    termsVersion: 'terms-2026-06',
    dpaVersion: 'dpa-2026-06',
    decision: 'accepted',
    at: '2026-06-01T09:00:00.000Z',
    by: null,
  };
  const privacy = (updatePending: boolean) => ({
    revision: 4,
    details: { privacyPolicyUrl: 'https://riverbend.example.test/privacy' },
    retention: { acceptedDays: 365, spamDays: 30, testDays: 30 },
    defaults: { acceptedDays: 365, spamDays: 30, testDays: 30 },
    hold: null,
    agreements: {
      current: {
        termsVersion: 'terms-2026-12',
        termsUrl: 'https://synthetic.example.test/terms',
        dpaVersion: 'dpa-2026-12',
        dpaUrl: 'https://synthetic.example.test/dpa',
        summary: null,
      },
      accepted,
      latest: accepted,
      updatePending,
    },
    readiness: { ready: true, blockers: [] },
    updatedAt: null,
    updatedBy: null,
  });

  it('offers verification only for a profile without a verification date', async () => {
    const fallback = homeApi(privacy(false));
    const fetch = vi.fn<typeof globalThis.fetch>(async (path, init) => {
      if (path === `${apiOrigin}/api/v1/account/profile`) {
        return Response.json({ ...profile, emailVerifiedAt: null });
      }
      if (path === `${apiOrigin}/api/v1/account/email-verification`) {
        return Response.json({ ok: true }, { status: 202 });
      }
      return fallback(path, init);
    });
    const user = open('/account/profile', fetch);
    await user.click(await screen.findByRole('button', { name: 'Verify email' }));
    expect(await screen.findByText(/Check your inbox/)).toBeVisible();
    expect(fetch).toHaveBeenCalledWith(
      `${apiOrigin}/api/v1/account/email-verification`,
      expect.objectContaining({ method: 'POST', body: '{}' }),
    );
    cleanup();
    open('/account/profile', fallback);
    expect(await screen.findByText('Verified on')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Verify email' })).not.toBeInTheDocument();
  });

  it('lets a blocked owner request a link from the agreement dialog', async () => {
    const fallback = homeApi(privacy(false));
    const fetch = vi.fn<typeof globalThis.fetch>(async (path, init) => {
      if (path === `${apiOrigin}/api/v1/organizations/${organization.id}/privacy/agreements`) {
        return failure(
          422,
          'email_unverified',
          'Verify your email address before accepting the agreements.',
        );
      }
      if (path === `${apiOrigin}/api/v1/account/email-verification`) {
        return Response.json({ ok: true }, { status: 202 });
      }
      return fallback(path, init);
    });
    const user = open(`/organizations/${organization.id}/settings/privacy`, fetch);
    await user.click(await screen.findByRole('button', { name: 'Review' }));
    const dialog = within(screen.getByRole('dialog'));
    await user.click(dialog.getByRole('checkbox'));
    await user.click(dialog.getByRole('button', { name: 'Accept' }));
    await user.click(await dialog.findByRole('button', { name: 'Verify email' }));
    expect(await dialog.findByText(/Check your inbox/)).toBeVisible();
    expect(dialog.getByRole('checkbox')).toBeChecked();
  });

  it('submits a link proof in the request body and returns to the verified profile', async () => {
    const token = 'a'.repeat(43);
    const fallback = homeApi(privacy(false));
    const fetch = vi.fn<typeof globalThis.fetch>(async (path, init) => {
      if (path === `${apiOrigin}/api/v1/account/email-verification/confirm`) {
        return Response.json({ ok: true });
      }
      return fallback(path, init);
    });
    const user = open(`/verify-email#token=${token}`, fetch);
    await user.click(await screen.findByRole('button', { name: 'Confirm email' }));
    expect(await screen.findByText('Verified on')).toBeVisible();
    expect(fetch).toHaveBeenCalledWith(
      `${apiOrigin}/api/v1/account/email-verification/confirm`,
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ token }) }),
    );
    expect(fetch.mock.calls.some(([url]) => String(url).includes(token))).toBe(false);
  });

  it('tells owners when Nithly publishes new agreements, without stopping anything', async () => {
    open(`/organizations/${organization.id}`, homeApi(privacy(true)));
    expect(
      await screen.findByRole('heading', { name: 'Nithly has updated its agreements' }),
    ).toBeVisible();
    expect(screen.getByText(/Real responses continue as before/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Review the agreements' })).toHaveAttribute(
      'href',
      `/organizations/${organization.id}/settings/privacy`,
    );
  });

  it('says nothing once the owners have decided', async () => {
    open(`/organizations/${organization.id}`, homeApi(privacy(false)));
    expect(await screen.findByRole('heading', { name: organization.name })).toBeVisible();
    expect(
      screen.queryByRole('heading', { name: 'Nithly has updated its agreements' }),
    ).not.toBeInTheDocument();
  });
});
