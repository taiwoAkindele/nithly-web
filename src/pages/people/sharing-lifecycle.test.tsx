import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppProviders } from '@/app-providers';
import type { Session } from '@/auth/session';
import { routes } from '@/routes';
import type { Actor, Draft } from '@/sharing/model';
import { sharingService } from '@/sharing/sharing-service';
import { accountFor, actorFor, alex, sessionFor } from '@/test/accounts';

/** Alex shares; each recipient has their own synthetic account. */
let owner: Actor;
const TEST_PASSWORD = 'sample test password';

beforeEach(() => {
  sharingService.reset();
  owner = actorFor();
});

const unwrap = <T,>(result: { ok: true; value: T } | { ok: false; error: string }): T => {
  if (!result.ok) throw new Error(result.error);
  return result.value;
};

const invited = (name: string, email: string) => {
  const accountId = accountFor(email, name);
  const contact = unwrap(
    sharingService.saveContact(owner, { name: 'Private label ' + name, email, relationship: '' }),
  );
  const invitation = unwrap(sharingService.invite(owner, contact.id, crypto.randomUUID()));
  return { contact, invitation, accountId };
};

const acceptedRecipient = (name: string, email: string) => {
  const { contact, invitation, accountId } = invited(name, email);
  unwrap(sharingService.respond(actorFor(accountId), invitation.id, true));
  return { contact, accountId };
};

const sharePassport = (contactId: string, expiresAt?: number) => {
  const doc = alex.records.snapshot().records.find(({ name }) => name === 'Travel passport');
  if (!doc) throw new Error('Missing passport');
  const draft: Draft = {
    contactId,
    selections: [{ source: doc, files: [] }],
    ...(expiresAt ? { expiresAt } : {}),
  };
  const preview = unwrap(sharingService.preview(owner, draft));
  return unwrap(sharingService.issue(owner, draft, preview, crypto.randomUUID()));
};

const renderAt = (path: string, initialSession?: Session) => {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AppProviders {...(initialSession ? { initialSession } : {})}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { router, user: userEvent.setup() };
};

const heading = (name: RegExp | string) => screen.findByRole('heading', { level: 1, name });

describe('sharing lifecycle journeys', () => {
  it('keeps the invitation through sign-in and unlock, and grants no records on acceptance', async () => {
    const { invitation } = invited('Jordan Lee', 'jordan@example.com');
    const { router, user } = renderAt('/demo/invitation/' + invitation.id);

    expect(
      await screen.findByText('Alex Morgan invited you to be a trusted person.'),
    ).toBeVisible();
    expect(screen.getByText(/don’t need a subscription/i)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Sign in to respond' }));

    await heading(/sign in to nithly/i);
    await user.click(screen.getByRole('button', { name: /sign in with a passkey/i }));
    const prompt = await screen.findByRole('dialog', { name: 'Simulated passkey prompt' });
    await user.click(within(prompt).getByRole('button', { name: /jordan lee/i }));

    await heading(/unlock your vault/i);
    await user.type(screen.getByLabelText('Master password'), TEST_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Unlock' }));

    // Back on the invitation, as the account it was sent to.
    await user.click(await screen.findByRole('button', { name: 'Accept invitation' }));
    expect(await heading('Shared with me')).toBeVisible();
    expect(router.state.location.pathname).toBe('/people/shared-with-me');
    expect(screen.getByText(/nothing has been shared with you yet/i)).toBeVisible();
    expect(sharingService.landing(invitation.id)?.status).toBe('accepted');
    // The invitee's own workspace and navigation, not a separate recipient shell.
    expect(screen.getAllByRole('navigation', { name: 'Main' }).length).toBeGreaterThan(0);
    // Accepting added nothing to the invitee's own trusted people.
    expect(sharingService.listContacts(actorFor(accountFor('jordan@example.com')))).toEqual([]);
  }, 20_000);

  it('keeps the invitation through creating a free account, then lets the new account accept', async () => {
    const email = 'morgan@example.com';
    const contact = unwrap(
      sharingService.saveContact(owner, { name: 'Morgan Diaz', email, relationship: '' }),
    );
    const invitation = unwrap(sharingService.invite(owner, contact.id, crypto.randomUUID()));
    const { router, user } = renderAt('/demo/invitation/' + invitation.id);

    await user.click(await screen.findByRole('button', { name: 'Create a free account' }));
    await heading(/create your nithly account/i);
    await user.type(screen.getByLabelText('Your name'), 'Morgan Diaz');
    await user.type(screen.getByLabelText('Email'), email);
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    await heading(/check your email/i);
    const inbox = screen.getByText(/demo inbox/i).closest('div');
    const code = inbox?.textContent?.match(/\d{6}/)?.[0] ?? '';
    await user.type(screen.getByLabelText('Code'), code);
    await user.click(screen.getByRole('button', { name: 'Verify email' }));

    await heading(/create a passkey/i);
    await user.click(screen.getByRole('button', { name: 'Create passkey' }));
    await heading(/choose your master password/i);
    await user.type(screen.getByLabelText('Master password'), TEST_PASSWORD);
    await user.type(screen.getByLabelText('Type it again'), TEST_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    await heading(/save your recovery kit/i);
    const recoveryKey = screen.getByText(/^SMPL(-[A-Z0-9]{4}){7}$/).textContent ?? '';
    await user.click(screen.getByRole('button', { name: 'I’ve saved it' }));
    await heading(/check your recovery kit/i);
    await user.type(screen.getByLabelText('Last group'), recoveryKey.split('-').at(-1) ?? '');
    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    await heading(/you’re all set/i);
    await user.click(screen.getByRole('button', { name: 'Open Nithly' }));

    // Back on the invitation, not Home. No subscription was asked for.
    await user.click(await screen.findByRole('button', { name: 'Accept invitation' }));
    expect(await heading('Shared with me')).toBeVisible();
    expect(router.state.location.pathname).toBe('/people/shared-with-me');
    expect(sharingService.landing(invitation.id)?.status).toBe('accepted');
  }, 25_000);

  it('refuses the wrong account and returns to the same public invitation after sign-out', async () => {
    const { invitation } = invited('Riley Park', 'riley@example.com');
    const path = '/demo/invitation/' + invitation.id;
    const { router, user } = renderAt(path, sessionFor());

    expect(
      await screen.findByText('This invitation can’t be used with this account'),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Accept invitation' })).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/riley/i);

    await user.click(screen.getByRole('button', { name: 'Sign out and use another account' }));
    const signIn = await screen.findByRole('button', { name: 'Sign in to respond' });
    expect(router.state.location.pathname).toBe(path);
    expect(screen.getByRole('button', { name: 'Create a free account' })).toBeVisible();
    expect(document.body.textContent).not.toMatch(/riley/i);

    await user.click(signIn);
    await heading(/sign in to nithly/i);
    await user.click(screen.getByRole('button', { name: 'Sign in with a passkey' }));
    const prompt = await screen.findByRole('dialog', { name: 'Simulated passkey prompt' });
    await user.click(within(prompt).getByRole('button', { name: /riley park/i }));
    await heading(/unlock your vault/i);
    await user.type(screen.getByLabelText('Master password'), TEST_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Unlock' }));
    const accept = await screen.findByRole('button', { name: 'Accept invitation' });
    expect(router.state.location.pathname).toBe(path);
    await user.click(accept);
    await heading('Shared with me');
    expect(sharingService.landing(invitation.id)?.status).toBe('accepted');
  }, 15_000);

  it('sends old recipient links to the new place, and shows ungranted records as unavailable', async () => {
    const { contact } = acceptedRecipient('Morgan Hale', 'morgan@example.com');
    const share = sharePassport(contact.id);
    const { router } = renderAt('/received/' + share.id + '/' + share.entries[0]!.id, sessionFor());

    expect(await heading('Shared information unavailable')).toBeVisible();
    expect(router.state.location.pathname).toBe(
      '/people/shared-with-me/' + share.id + '/' + share.entries[0]!.id,
    );
    expect(screen.queryByText('Travel passport')).not.toBeInTheDocument();
  }, 15_000);

  it("shows another recipient's reference as generic unavailable", async () => {
    const { contact } = acceptedRecipient('Avery Stone', 'avery@example.com');
    const share = sharePassport(contact.id);
    const { accountId } = acceptedRecipient('Quinn Day', 'quinn@example.com');
    renderAt(
      '/people/shared-with-me/' + share.id + '/' + share.entries[0]!.id,
      sessionFor('unlocked', accountId),
    );

    expect(await heading('Shared information unavailable')).toBeVisible();
    expect(screen.queryByText('Travel passport')).not.toBeInTheDocument();
  }, 15_000);

  it('closes an open record when the recipient locks and returns to it after unlock', async () => {
    const { contact, accountId } = acceptedRecipient('Drew Vale', 'drew@example.com');
    const share = sharePassport(contact.id);
    const path = '/people/shared-with-me/' + share.id + '/' + share.entries[0]!.id;
    const { router, user } = renderAt(path, sessionFor('unlocked', accountId));

    expect(await heading('Travel passport')).toBeVisible();
    await user.click(screen.getByRole('button', { name: /account menu/i }));
    await user.click(await screen.findByRole('menuitem', { name: 'Lock' }));
    await heading(/unlock your vault/i);
    expect(screen.queryByText('Travel passport')).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Master password'), TEST_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Unlock' }));
    expect(await heading('Travel passport')).toBeVisible();
    expect(router.state.location.pathname).toBe(path);

    await user.click(screen.getByRole('button', { name: /account menu/i }));
    await user.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
    expect(await heading(/sign in/i)).toBeVisible();
    expect(screen.queryByText('Travel passport')).not.toBeInTheDocument();
  }, 20_000);

  it('replaces an open record and removes it from the list when the share expires', async () => {
    const { contact, accountId } = acceptedRecipient('Sky Hart', 'sky@example.com');
    const share = sharePassport(contact.id, Date.now() + 1_500);
    const { user } = renderAt(
      '/people/shared-with-me/' + share.id + '/' + share.entries[0]!.id,
      sessionFor('unlocked', accountId),
    );

    expect(await heading('Travel passport')).toBeVisible();
    expect(
      await screen.findByRole(
        'heading',
        { name: 'Shared information unavailable' },
        { timeout: 4_000 },
      ),
    ).toBeVisible();
    await user.click(screen.getByRole('link', { name: 'Back to Shared with me' }));
    expect(await screen.findByText(/nothing has been shared with you yet/i)).toBeVisible();
    expect(screen.getByText(/expired/)).toBeInTheDocument();
    await act(async () => undefined);
  }, 15_000);
});
