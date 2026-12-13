import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AppProviders } from '@/app-providers';
import type { Session } from '@/auth/session';
import { recordService } from '@/records/record-service';
import { routes } from '@/routes';
import { ownerId, type Actor, type Draft } from '@/sharing/model';
import { sharingService } from '@/sharing/sharing-service';

/** These journeys share the app's sharing store, so each uses its own synthetic recipient. */
const profile = { name: 'Demo owner', email: 'alex@example.com' };
const owner: Actor = { id: ownerId, profile, signal: new AbortController().signal };

const unwrap = <T,>(result: { ok: true; value: T } | { ok: false; error: string }): T => {
  if (!result.ok) throw new Error(result.error);
  return result.value;
};

const invited = (email: string) => {
  const contact = unwrap(
    sharingService.saveContact(owner, { name: 'Sample ' + email, email, relationship: '' }),
  );
  const invitation = unwrap(sharingService.invite(owner, contact.id, crypto.randomUUID()));
  const account = sharingService.demoAccount(email);
  if (!account) throw new Error('Missing synthetic account');
  return { contact, invitation, account };
};

const acceptedRecipient = (email: string) => {
  const { contact, invitation, account } = invited(email);
  unwrap(
    sharingService.respond(
      { ...account, signal: new AbortController().signal },
      invitation.id,
      true,
    ),
  );
  return { contact, account };
};

const sharePassport = (contactId: string, expiresAt?: number) => {
  const doc = recordService.snapshot().records.find(({ name }) => name === 'Travel passport');
  if (!doc) throw new Error('Missing passport');
  const draft: Draft = {
    contactId,
    selections: [{ source: doc, files: [] }],
    ...(expiresAt ? { expiresAt } : {}),
  };
  const preview = unwrap(sharingService.preview(owner, draft));
  return unwrap(sharingService.issue(owner, draft, preview, crypto.randomUUID()));
};

const renderAt = (path: string, initialSession: Session) => {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AppProviders initialSession={initialSession}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { router, user: userEvent.setup() };
};

describe('sharing lifecycle journeys', () => {
  it('signs in the intended demo recipient from an invitation and grants no records on acceptance', async () => {
    const { invitation } = invited('jordan@example.com');
    invited('riley@example.com');
    const { router, user } = renderAt('/demo/invitation/' + invitation.id, {
      status: 'unlocked',
      profile,
    });

    expect(await screen.findByText('Demo owner invited you to be a trusted person.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Accept invitation' })).not.toBeInTheDocument();
    const email = screen.getByLabelText('Demo recipient email');
    await user.type(email, 'unknown@example.com');
    await user.click(screen.getByRole('button', { name: 'Sign in as demo recipient' }));
    expect(screen.getByText('Enter the email of a sample recipient account.')).toBeVisible();

    await user.clear(email);
    await user.type(email, 'riley@example.com');
    await user.click(screen.getByRole('button', { name: 'Sign in as demo recipient' }));
    expect(
      await screen.findByText('This invitation is for a different demo account.'),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Accept invitation' })).not.toBeInTheDocument();

    const switched = screen.getByLabelText('Demo recipient email');
    await user.clear(switched);
    await user.type(switched, 'jordan@example.com');
    await user.click(screen.getByRole('button', { name: 'Sign in as demo recipient' }));
    await user.click(await screen.findByRole('button', { name: 'Accept invitation' }));

    expect(await screen.findByRole('heading', { name: 'Shared with me', level: 1 })).toBeVisible();
    expect(screen.getByText('Nothing is currently available to this account.')).toBeVisible();
    expect(sharingService.landing(invitation.id)?.status).toBe('accepted');

    await act(() => router.navigate('/vaults'));
    expect(await screen.findByRole('heading', { name: 'Shared with me', level: 1 })).toBeVisible();
    expect(router.state.location.pathname).toBe('/received');
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
  }, 15_000);

  it('keeps the owner out of recipient routes', async () => {
    const { contact } = acceptedRecipient('morgan@example.com');
    const share = sharePassport(contact.id);
    const { router } = renderAt('/received/' + share.id + '/' + share.entries[0]!.id, {
      status: 'unlocked',
      profile,
    });

    await screen.findByRole('heading', { level: 1, name: /home|overview/i });
    expect(router.state.location.pathname).toBe('/overview');
    expect(screen.queryByText(/demo recipient/i)).not.toBeInTheDocument();
  }, 15_000);

  it("shows another recipient's reference as generic unavailable", async () => {
    const { contact } = acceptedRecipient('avery@example.com');
    const share = sharePassport(contact.id);
    const { account } = acceptedRecipient('quinn@example.com');
    renderAt('/received/' + share.id + '/' + share.entries[0]!.id, {
      status: 'unlocked',
      profile: account.profile,
      recipientId: account.id,
    });

    expect(
      await screen.findByRole('heading', { name: 'Shared information unavailable' }),
    ).toBeVisible();
    expect(screen.queryByText('Travel passport')).not.toBeInTheDocument();
  }, 15_000);

  it('closes an open record when the recipient locks and restores it only on unlock', async () => {
    const { contact, account } = acceptedRecipient('drew@example.com');
    const share = sharePassport(contact.id);
    const { user } = renderAt('/received/' + share.id + '/' + share.entries[0]!.id, {
      status: 'unlocked',
      profile: account.profile,
      recipientId: account.id,
    });

    expect(await screen.findByRole('heading', { name: 'Travel passport', level: 1 })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Lock' }));
    expect(
      await screen.findByRole('heading', { name: 'Recipient workspace locked' }),
    ).toBeVisible();
    expect(screen.queryByText('Travel passport')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Unlock demo workspace' }));
    expect(await screen.findByRole('heading', { name: 'Shared with me', level: 1 })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Lock' }));
    await user.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { level: 1, name: /sign in/i })).toBeVisible();
    expect(screen.queryByText('Travel passport')).not.toBeInTheDocument();
  }, 15_000);

  it('replaces an open record and removes it from the list when the share expires', async () => {
    const { contact, account } = acceptedRecipient('sky@example.com');
    const share = sharePassport(contact.id, Date.now() + 1_500);
    const { user } = renderAt('/received/' + share.id + '/' + share.entries[0]!.id, {
      status: 'unlocked',
      profile: account.profile,
      recipientId: account.id,
    });

    expect(await screen.findByRole('heading', { name: 'Travel passport', level: 1 })).toBeVisible();
    expect(
      await screen.findByRole(
        'heading',
        { name: 'Shared information unavailable' },
        { timeout: 4_000 },
      ),
    ).toBeVisible();
    await user.click(screen.getByRole('link', { name: 'Back to Shared with me' }));
    expect(
      await screen.findByText('Nothing is currently available to this account.'),
    ).toBeVisible();
    expect(screen.getByText(/expired/)).toBeInTheDocument();
  }, 15_000);
});
