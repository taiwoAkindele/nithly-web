import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppProviders } from '@/app-providers';
import { routes } from '@/routes';
import { sampleVaults } from '@/sample/workspace';
import { sharingService } from '@/sharing/sharing-service';
import { sessionFor } from '@/test/accounts';

// Start without the demo's seeded trusted people.
beforeEach(() => sharingService.reset());

const renderUnlockedAt = (path: string) => {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const user = userEvent.setup();
  render(
    <AppProviders initialSession={sessionFor()}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { router, user };
};

const heading = (name: RegExp) => screen.findByRole('heading', { level: 1, name });

// The sidebar's nav is hidden below 1024px by CSS, which jsdom doesn't apply, so it's in the tree.
const sidebarNav = () => {
  const [nav] = screen.getAllByRole('navigation', { name: 'Main' });
  if (!nav) throw new Error('No main navigation');
  return nav;
};

describe('app shell', () => {
  it('lists workspace areas, including Preparation, in the sidebar', async () => {
    renderUnlockedAt('/overview');
    await heading(/^life overview$/i);
    const links = within(sidebarNav())
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(links).toEqual([
      'Home',
      'Passwords',
      'Vaults',
      'Documents',
      'Assets',
      'Reminders',
      'Preparation',
      'People',
    ]);
    expect(within(sidebarNav()).getByRole('link', { name: 'Home' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('opens Account from the account menu', async () => {
    const { router, user } = renderUnlockedAt('/overview');
    await heading(/^life overview$/i);
    await user.click(screen.getByRole('button', { name: /account menu/i }));
    await user.click(await screen.findByRole('menuitem', { name: 'Account' }));
    await heading(/^account$/i);
    expect(router.state.location.pathname).toBe('/account');
    expect(screen.getByRole('radiogroup', { name: 'Theme' })).toBeInTheDocument();
  });

  it('signs out from the account menu', async () => {
    const { router, user } = renderUnlockedAt('/people');
    await heading(/^people$/i);
    await user.click(screen.getByRole('button', { name: /account menu/i }));
    await user.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
    await heading(/sign in to nithly/i);
    expect(router.state.location.pathname).toBe('/signin');
  });

  it('opens a vault by its ID, never its name, and keeps Vaults marked', async () => {
    const { router, user } = renderUnlockedAt('/vaults');
    await heading(/^vaults$/i);
    // The heading also renders while vaults load, so wait for the loaded list.
    await user.click(await screen.findByRole('link', { name: /family/i }));
    await heading(/^family$/i);

    const family = sampleVaults.find((vault) => vault.name === 'Family');
    expect(router.state.location.pathname).toBe(`/vaults/${family?.id}`);
    expect(router.state.location.pathname).not.toMatch(/family/i);
    expect(within(sidebarNav()).getByRole('link', { name: 'Vaults' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('says so when a vault is not found', async () => {
    renderUnlockedAt('/vaults/00000000-0000-4000-8000-000000000000');
    await heading(/vault not found/i);
  });

  it('adds a private contact and creates a pending invitation without vault permissions', async () => {
    const { user } = renderUnlockedAt('/people');
    await heading(/^people$/i);
    await user.click(screen.getByRole('button', { name: 'Add trusted person' }));
    const form = await screen.findByRole('dialog', { name: 'Add trusted person' });
    await user.type(within(form).getByLabelText('Name'), 'Casey Rivera');
    await user.type(within(form).getByLabelText('Email'), 'not-an-email');
    await user.click(within(form).getByRole('button', { name: 'Save contact' }));
    expect(form).toBeVisible();
    await user.clear(within(form).getByLabelText('Email'));
    await user.type(within(form).getByLabelText('Email'), 'casey@example.com');
    await user.click(within(form).getByRole('button', { name: 'Save contact' }));

    const row = (await screen.findByText('Casey Rivera')).closest('li');
    if (!row) throw new Error('Contact row not found');
    expect(within(row).getByText('Contact created')).toBeInTheDocument();
    expect(within(row).queryByRole('link', { name: 'Share information' })).not.toBeInTheDocument();
    await user.click(within(row).getByRole('button', { name: 'Invite' }));
    const dialog = await screen.findByRole('dialog', { name: 'Create demo invitation' });
    expect(within(dialog).getByText(/Casey Rivera · casey@example.com/i)).toBeInTheDocument();
    expect(within(dialog).queryByRole('radio', { name: 'Admin' })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Create demo invitation' }));
    expect(await within(row).findByText(/invitation pending/i)).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: 'Open demo invitation' })).toBeInTheDocument();
    expect(within(row).queryByRole('link', { name: 'Share information' })).not.toBeInTheDocument();
  });

  it.each([
    ['/overview', /^life overview$/i],
    ['/documents', /^documents$/i],
    ['/assets', /^assets$/i],
    ['/vaults', /^vaults$/i],
    [`/vaults/${sampleVaults[0]?.id}`, /^personal$/i],
    ['/people', /^people$/i],
    ['/account', /^account$/i],
  ] as const)('%s has no automatically detectable accessibility violations', async (path, name) => {
    renderUnlockedAt(path);
    await heading(name);
    const results = await axe.run(document.body, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
