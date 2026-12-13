import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, it } from 'vitest';
import { AppProviders } from '@/app-providers';
import { useSession } from '@/auth/session';
import { routes } from '@/routes';
import { ownerId } from '@/sharing/model';
import { sharingService } from '@/sharing/sharing-service';

it('retains selections across searches and removes revoked recipient details and search results', async () => {
  const profile = { name: 'Demo owner', email: 'alex@example.com' };
  const owner = { id: ownerId, profile, signal: new AbortController().signal };
  const contact = sharingService.saveContact(owner, {
    name: 'Sample Casey',
    email: 'casey@example.com',
    relationship: '',
  });
  if (!contact.ok) throw new Error(contact.error);
  const invitation = sharingService.invite(owner, contact.value.id, 'journey-invitation');
  const account = sharingService.demoAccount('casey@example.com');
  if (!invitation.ok || !account) throw new Error('Missing synthetic invitation');
  expect(
    sharingService.respond(
      { ...account, signal: new AbortController().signal },
      invitation.value.id,
      true,
    ).ok,
  ).toBe(true);
  const router = createMemoryRouter(routes, {
    initialEntries: ['/people/share?contact=' + contact.value.id],
  });
  let signInRecipient: ReturnType<typeof useSession>['signInDemoRecipient'] | undefined;
  const Harness = () => {
    signInRecipient = useSession().signInDemoRecipient;
    return <RouterProvider router={router} />;
  };
  render(
    <AppProviders initialSession={{ status: 'unlocked', profile }}>
      <Harness />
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
  act(() => {
    signInRecipient?.(account.id, account.profile);
  });
  await screen.findByRole('heading', { name: 'Shared with me' });
  expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Search shared information' }));
  const palette = within(await screen.findByRole('dialog', { name: 'Search shared information' }));
  await user.type(palette.getByRole('combobox'), 'passport');
  expect(palette.getByRole('group', { name: 'Shared with me' })).toBeVisible();
  await user.keyboard('{Enter}');
  expect(await screen.findByRole('heading', { name: 'Travel passport', level: 1 })).toBeVisible();
  expect(screen.queryByText(/vehicle registration/i)).not.toBeInTheDocument();
  act(() => {
    expect(sharingService.revoke(owner, outgoing.share.id, outgoing.share.revision).ok).toBe(true);
  });
  await screen.findByRole('heading', { name: 'Shared information unavailable' });
  expect(screen.queryByRole('heading', { name: 'Travel passport' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Search shared information' }));
  const after = within(await screen.findByRole('dialog', { name: 'Search shared information' }));
  await user.type(after.getByRole('combobox'), 'passport');
  expect(after.queryByRole('option')).not.toBeInTheDocument();
}, 15_000);
