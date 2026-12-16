import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, expect, it } from 'vitest';
import { sampleCredentials } from '@/accounts/directory';
import { AppProviders } from '@/app-providers';
import { routes } from '@/routes';
import { sharingService } from '@/sharing/sharing-service';
import { actorFor, CASEY_ACCOUNT_ID, sessionFor } from '@/test/accounts';

beforeEach(() => sharingService.reset());

it('shares from one account, and the other finds it through unified search until it is revoked', async () => {
  const owner = actorFor();
  const contact = sharingService.saveContact(owner, {
    name: 'Sample Casey',
    email: 'casey@example.com',
    relationship: '',
  });
  if (!contact.ok) throw new Error(contact.error);
  const invitation = sharingService.invite(owner, contact.value.id, 'journey-invitation');
  if (!invitation.ok) throw new Error(invitation.error);
  expect(sharingService.respond(actorFor(CASEY_ACCOUNT_ID), invitation.value.id, true).ok).toBe(
    true,
  );

  const router = createMemoryRouter(routes, {
    initialEntries: ['/people/share?contact=' + contact.value.id],
  });
  render(
    <AppProviders initialSession={sessionFor()}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  const user = userEvent.setup();
  const picker = await screen.findByLabelText('Find eligible records');
  await user.type(picker, 'passport');
  await user.click(screen.getByRole('checkbox', { name: /travel passport/i }));
  await user.clear(picker);
  await user.type(picker, 'hatchback');
  await user.click(screen.getByRole('checkbox', { name: /silver hatchback/i }));
  expect(screen.getByRole('status')).toHaveTextContent('2 selected');
  await user.click(screen.getByRole('button', { name: 'Review sharing' }));
  expect(screen.getByRole('heading', { name: 'Review sharing' })).toHaveFocus();
  expect(screen.getByRole('heading', { name: 'Travel passport' })).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Silver hatchback' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Confirm share' }));
  await screen.findByRole('heading', { name: 'Shared by me' });
  const [outgoing] = sharingService.outgoing(owner);
  if (!outgoing) throw new Error('Missing share');

  // Alex signs out; Casey signs in to Casey's own account on the same device.
  await user.click(screen.getByRole('button', { name: /account menu/i }));
  await user.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
  await screen.findByRole('heading', { level: 1, name: /sign in to nithly/i });
  await user.click(screen.getByRole('button', { name: /sign in with a passkey/i }));
  const prompt = await screen.findByRole('dialog', { name: 'Simulated passkey prompt' });
  await user.click(within(prompt).getByRole('button', { name: /casey rivera/i }));
  await screen.findByRole('heading', { level: 1, name: /unlock your vault/i });
  await user.type(
    screen.getByLabelText('Master password'),
    sampleCredentials[CASEY_ACCOUNT_ID].masterPassword,
  );
  await user.click(screen.getByRole('button', { name: 'Unlock' }));
  await screen.findByRole('heading', { level: 1, name: /life overview/i });

  // One search finds Casey's own records and what Alex shared, in separate groups.
  await user.click(
    screen.getAllByRole('button', { name: /search (all vaults|your records)/i })[0]!,
  );
  const palette = within(await screen.findByRole('dialog', { name: 'Search your records' }));
  await palette.findByText('Search every vault');
  await user.type(palette.getByRole('combobox'), 'passport');
  const shared = await palette.findByRole('group', { name: 'Shared with me' });
  const sharedPassport = within(shared).getByRole('option', { name: /travel passport/i });
  expect(sharedPassport).toHaveTextContent('Document · Identification');
  expect(sharedPassport).not.toHaveTextContent(/alex morgan/i);
  await user.clear(palette.getByRole('combobox'));
  await user.type(palette.getByRole('combobox'), 'licence');
  expect(palette.getByRole('group', { name: 'Personal' })).toBeVisible();
  expect(palette.queryByRole('group', { name: 'Shared with me' })).not.toBeInTheDocument();
  await user.clear(palette.getByRole('combobox'));
  await user.type(palette.getByRole('combobox'), 'passport');
  await palette.findByRole('group', { name: 'Shared with me' });
  await user.keyboard('{Enter}');
  expect(await screen.findByRole('heading', { name: 'Travel passport', level: 1 })).toBeVisible();
  expect(screen.queryByText(/vehicle registration/i)).not.toBeInTheDocument();

  act(() => {
    expect(sharingService.revoke(owner, outgoing.share.id, outgoing.share.revision).ok).toBe(true);
  });
  await screen.findByRole('heading', { name: 'Shared information unavailable' });
  expect(screen.queryByRole('heading', { name: 'Travel passport' })).not.toBeInTheDocument();
  await user.click(
    screen.getAllByRole('button', { name: /search (all vaults|your records)/i })[0]!,
  );
  const after = within(await screen.findByRole('dialog', { name: 'Search your records' }));
  await after.findByText('Search every vault');
  await user.type(after.getByRole('combobox'), 'passport');
  expect(after.queryByRole('option')).not.toBeInTheDocument();
}, 25_000);
