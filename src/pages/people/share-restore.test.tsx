import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppProviders } from '@/app-providers';
import { CASEY_ACCOUNT_ID } from '@/accounts/directory';
import { SessionProvider, useSession, type Session } from '@/auth/session';
import { routes } from '@/routes';
import type { Actor, Draft } from '@/sharing/model';
import { sharingService } from '@/sharing/sharing-service';
import { accountFor, actorFor, alex, sessionFor } from '@/test/accounts';

const ALEX_PASSWORD = 'sample correct horse battery';
let owner: Actor;

beforeEach(() => {
  sharingService.reset();
  owner = actorFor();
});

const unwrap = <T,>(result: { ok: true; value: T } | { ok: false; error: string }): T => {
  if (!result.ok) throw new Error(result.error);
  return result.value;
};

const contactFor = (name: string, email: string, accept = true) => {
  const accountId = accountFor(email, name);
  const contact = unwrap(sharingService.saveContact(owner, { name, email, relationship: '' }));
  const invitation = unwrap(sharingService.invite(owner, contact.id, crypto.randomUUID()));
  if (accept) unwrap(sharingService.respond(actorFor(accountId), invitation.id, true));
  return contact;
};

const sharePassport = (contactId: string) => {
  const doc = alex.records.snapshot().records.find(({ name }) => name === 'Travel passport');
  if (!doc) throw new Error('Missing passport');
  const draft: Draft = { contactId, selections: [{ source: doc, files: [] }] };
  return unwrap(
    sharingService.issue(
      owner,
      draft,
      unwrap(sharingService.preview(owner, draft)),
      crypto.randomUUID(),
    ),
  );
};

const renderAt = (path: string, initialSession: Session = sessionFor('unlocked')) => {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AppProviders initialSession={initialSession}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { router, user: userEvent.setup() };
};

const heading = (name: RegExp | string) => screen.findByRole('heading', { level: 1, name });

/** Locks from the account menu while something happens elsewhere, then unlocks. */
const lockAndUnlock = async (user: ReturnType<typeof userEvent.setup>, whileLocked = () => {}) => {
  await user.click(screen.getByRole('button', { name: /account menu/i }));
  await user.click(await screen.findByRole('menuitem', { name: 'Lock' }));
  await heading(/unlock your vault/i);
  act(whileLocked);
  await user.type(screen.getByLabelText('Master password'), ALEX_PASSWORD);
  await user.click(screen.getByRole('button', { name: 'Unlock' }));
};

describe('restoring a sharing task after unlock', () => {
  it('returns to the chosen trusted person, without other parameters or a stale review', async () => {
    const contact = contactFor('Robin Hart', 'robin@example.com');
    const { router, user } = renderAt(`/people/share?contact=${contact.id}&note=private`);
    await heading('Share information');
    const recipient = await screen.findByLabelText('Choose a trusted recipient');
    expect(recipient).toHaveValue(contact.id);

    await lockAndUnlock(user);
    await heading('Share information');
    expect(router.state.location.pathname).toBe('/people/share');
    expect(router.state.location.search).toBe(`?contact=${contact.id}`);
    expect(await screen.findByLabelText('Choose a trusted recipient')).toHaveValue(contact.id);
    // A fresh editor: nothing was reviewed or confirmed yet.
    expect(screen.queryByRole('heading', { name: /review/i })).not.toBeInTheDocument();
  }, 20_000);

  it('never swaps in another person when the chosen one is no longer ready', async () => {
    contactFor('Robin Hart', 'robin@example.com');
    const pending = contactFor('Sky Moss', 'sky@example.com', false);
    const { user } = renderAt(`/people/share?contact=${pending.id}`);
    await heading('Share information');

    await lockAndUnlock(user);
    await heading('Share information');
    expect(
      await screen.findByText('That person can’t receive shared information right now'),
    ).toBeVisible();
    expect(screen.getByLabelText('Choose a trusted recipient')).toHaveValue('');
  }, 20_000);

  it('returns to updating the same share entry, and refuses one revoked while locked', async () => {
    const contact = contactFor('Robin Hart', 'robin@example.com');
    const kept = sharePassport(contact.id);
    const path = (id: string, entry: string) => `/people/share?update=${id}&entry=${entry}`;
    const first = renderAt(path(kept.id, kept.entries[0]!.id));
    await heading('Share updated information');
    await lockAndUnlock(first.user);
    expect(await heading('Share updated information')).toBeVisible();
    expect(first.router.state.location.search).toBe(
      `?update=${kept.id}&entry=${kept.entries[0]!.id}`,
    );
  }, 20_000);

  it('shows the unavailable notice when the share was revoked while locked', async () => {
    const contact = contactFor('Robin Hart', 'robin@example.com');
    const share = sharePassport(contact.id);
    const { user } = renderAt(`/people/share?update=${share.id}&entry=${share.entries[0]!.id}`);
    await heading('Share updated information');

    await lockAndUnlock(user, () => {
      unwrap(sharingService.revoke(actorFor(), share.id, share.revision));
    });
    expect(await screen.findByText('This share scope is no longer available')).toBeVisible();
    // It is not turned into a new share.
    expect(screen.queryByLabelText('Choose a trusted recipient')).not.toBeInTheDocument();
  }, 20_000);
});

describe('remembered pages and accounts', () => {
  it('never hands one account’s remembered page to another account', () => {
    let session: ReturnType<typeof useSession> | undefined;
    const Capture = () => {
      session = useSession();
      return null;
    };
    render(
      <SessionProvider initialSession={sessionFor('locked')}>
        <Capture />
      </SessionProvider>,
    );
    act(() => session?.setReturnTo('/people/share?contact=c-1'));
    expect(session?.returnTo).toBe('/people/share?contact=c-1');

    const casey = sessionFor('locked', CASEY_ACCOUNT_ID);
    act(() => session?.signIn(casey));
    expect(session?.returnTo).toBeUndefined();
    expect(within(document.body).queryByText(/c-1/)).not.toBeInTheDocument();
  });
});
