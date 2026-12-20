import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { marketingRoutes } from './routes';

const organization = {
  id: '5ff15230-7d12-4e30-a244-65d89a40ade9',
  name: 'Riverbend Studio',
  role: 'owner',
};
const session = {
  user: { id: '7332d68e-ff50-4182-99c9-cfe7111a07ae', email: 'owner@example.com' },
  expiresAt: '2099-01-01T00:00:00.000Z',
  invitationPending: false,
};
const seats = { limit: 5, occupied: 1, reserved: 0, available: 4 };
const failure = (status: number, code: string, message: string) =>
  Response.json({ code, message, requestId: '3e5ac11c-cceb-4c0d-8f26-ec8905f2f17d' }, { status });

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
      if (path === '/api/v1/auth/password/sign-in') {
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
      '/api/v1/auth/password/sign-in',
      expect.objectContaining({ method: 'POST', credentials: 'same-origin' }),
    );
  });

  it('opens organization registration after a successful password sign-in', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (path) => {
      switch (path) {
        case '/api/v1/auth/password/sign-in':
          return Response.json({ ok: true });
        case '/api/v1/session':
          return Response.json(session);
        case '/api/v1/organizations':
          return Response.json([]);
        default:
          throw new Error(`Unexpected request ${String(path)}`);
      }
    });
    const user = open('/sign-in', fetch);
    await user.type(await screen.findByLabelText('Email address'), session.user.email);
    await user.type(screen.getByLabelText('Password'), 'synthetic strong password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: 'Organizations' })).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Organization name' })).toBeVisible();
  });

  it('returns from sign-in to the invitation link and opens the team after acceptance', async () => {
    const reference = '4bf488c9-806e-493f-adee-b8eec3f32cd0';
    let authenticated = false;
    const fetch = vi.fn<typeof globalThis.fetch>(async (path) => {
      switch (path) {
        case `/api/v1/invitations/${reference}`:
          return authenticated
            ? Response.json({ organizationName: organization.name, expiresAt: session.expiresAt })
            : failure(401, 'unauthenticated', 'Sign in to continue.');
        case '/api/v1/auth/password/sign-in':
          authenticated = true;
          return Response.json({ ok: true });
        case `/api/v1/invitations/${reference}/accept`:
        case `/api/v1/organizations/${organization.id}`:
          return Response.json({ ...organization, role: 'member' });
        case '/api/v1/session':
          return Response.json(session);
        case `/api/v1/organizations/${organization.id}/members`:
          return Response.json([{ ...session.user, role: 'member' }]);
        case `/api/v1/organizations/${organization.id}/seats`:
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
    expect(screen.getByText('2 of 5 seats occupied · 0 reserved · 3 available')).toBeVisible();
  });

  it('replaces the sign-up form with email instructions while preserving invitation context', async () => {
    const reference = '4bf488c9-806e-493f-adee-b8eec3f32cd0';
    const fetch = vi.fn<typeof globalThis.fetch>(async (path) => {
      if (path === '/api/v1/auth/password/registration') {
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
      '/api/v1/auth/password/registration',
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
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({ ok: true, inviteId: reference }),
    );
    const user = open(`/sign-up/complete#token=${token}`, fetch);
    await screen.findByRole('heading', { name: 'Finish signing up' });
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Email code')).not.toBeInTheDocument();
    const password = screen.getByLabelText('New password');
    const confirmation = screen.getByLabelText('Confirm password');
    await user.type(password, 'synthetic');
    expect(password).toHaveAttribute('aria-invalid', 'true');
    expect(password).toHaveAccessibleDescription('Use at least 15 characters.');
    expect(password).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(fetch).not.toHaveBeenCalled();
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
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('Your account is ready. Sign in to continue.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute(
      'href',
      `/forgot-password?invite=${reference}`,
    );
    expect(fetch).toHaveBeenCalledWith(
      '/api/v1/auth/password/registration/confirm',
      expect.objectContaining({
        body: JSON.stringify({ token, password: 'synthetic strong password' }),
      }),
    );
  });

  it('requests a reset link and replaces the form with email instructions', async () => {
    const inviteId = '4bf488c9-806e-493f-adee-b8eec3f32cd0';
    const fetch = vi.fn<typeof globalThis.fetch>(async (path) => {
      if (path === '/api/v1/auth/password/reset') {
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
      '/api/v1/auth/password/reset',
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
      '/api/v1/auth/password/reset/confirm',
      expect.objectContaining({ body: JSON.stringify({ token, password }) }),
    );
  });

  it('retries registration with the same operation id, opens the team, and signs out', async () => {
    const submissions: unknown[] = [];
    const fetch = vi.fn<typeof globalThis.fetch>(async (path, options) => {
      switch (path) {
        case '/api/v1/session':
          return Response.json(session);
        case '/api/v1/organizations':
          if (options?.method === 'POST' && typeof options.body === 'string') {
            submissions.push(JSON.parse(options.body));
            if (submissions.length === 1) {
              return failure(503, 'unavailable', 'Try again after the server reconnects.');
            }
            return Response.json(organization, { status: 201 });
          }
          return Response.json([]);
        case `/api/v1/organizations/${organization.id}`:
          return Response.json(organization);
        case `/api/v1/organizations/${organization.id}/members`:
          return Response.json([{ ...session.user, role: 'owner' }]);
        case `/api/v1/organizations/${organization.id}/seats`:
          return Response.json(seats);
        case `/api/v1/organizations/${organization.id}/invitations`:
          return Response.json([]);
        case '/api/v1/session/logout':
          return Response.json({ ok: true });
        default:
          throw new Error(`Unexpected request ${String(path)}`);
      }
    });
    const user = open('/organizations', fetch);

    await user.type(
      await screen.findByRole('textbox', { name: 'Organization name' }),
      organization.name,
    );
    const register = screen.getByRole('button', { name: 'Register organization' });
    await user.click(register);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Try again after the server reconnects.',
    );
    await user.click(register);

    expect(await screen.findByRole('heading', { name: organization.name })).toBeVisible();
    expect(screen.getByRole('region', { name: 'Team members' })).toHaveTextContent(
      'owner@example.com',
    );
    expect(submissions).toHaveLength(2);
    expect(submissions[0]).toEqual(
      expect.objectContaining({ name: organization.name, operationId: expect.any(String) }),
    );
    expect(submissions[1]).toEqual(submissions[0]);

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Sign in to Nithly' })).toBeVisible();
  });

  it('shows an unavailable page for a legacy URL without invoking the backend', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    open('/vaults', fetch);

    expect(await screen.findByRole('heading', { name: 'Page unavailable' })).toBeVisible();
    expect(fetch).not.toHaveBeenCalled();
  });
});
