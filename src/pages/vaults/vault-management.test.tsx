import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppProviders } from '@/app-providers';
import { routes } from '@/routes';
import { sampleVaults } from '@/sample/workspace';
import { resetItemsPlaceholder } from '@/vault/item-service';
import { resetVaultsPlaceholder, vaultService } from '@/vault/vault-service';

const [personal, , work] = sampleVaults;

const vaultPath = (vault: (typeof sampleVaults)[number] | undefined) => {
  if (!vault) throw new Error('Missing sample vault');
  return `/vaults/${vault.id}`;
};

const renderAt = (path: string) => {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const user = userEvent.setup();
  render(
    <AppProviders
      initialSession={{
        status: 'unlocked',
        profile: { name: 'Alex Morgan', email: 'alex@example.com' },
      }}
    >
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { router, user };
};

const heading = (name: RegExp | string) => screen.findByRole('heading', { level: 1, name });

const vaultMenu = async (
  user: ReturnType<typeof userEvent.setup>,
  name: string,
  action: string,
) => {
  await user.click(
    await screen.findByRole('button', { name: `More actions for the ${name} vault` }),
  );
  await user.click(await screen.findByRole('menuitem', { name: action }));
};

beforeEach(() => {
  resetVaultsPlaceholder();
  resetItemsPlaceholder();
});

describe('creating and renaming vaults', () => {
  it('creates a vault after checking its name, then opens it', async () => {
    const { router, user } = renderAt('/vaults');
    await heading('Vaults');
    await user.click(screen.getByRole('button', { name: 'New vault' }));
    const dialog = await screen.findByRole('dialog', { name: 'New vault' });
    const name = within(dialog).getByLabelText('Name');

    await user.click(within(dialog).getByRole('button', { name: 'Create vault' }));
    expect(within(dialog).getByText('Give the vault a name.')).toBeInTheDocument();
    expect(name).toHaveFocus();

    await user.type(name, 'work');
    await user.click(within(dialog).getByRole('button', { name: 'Create vault' }));
    expect(within(dialog).getByText('You already have a vault with this name.')).toBeVisible();

    await user.clear(name);
    await user.type(name, 'x'.repeat(51));
    await user.click(within(dialog).getByRole('button', { name: 'Create vault' }));
    expect(within(dialog).getByText('Use 50 characters or fewer.')).toBeVisible();

    await user.clear(name);
    await user.type(name, 'Side project');
    await user.click(within(dialog).getByRole('button', { name: 'Create vault' }));

    expect(await heading('Side project')).toBeInTheDocument();
    expect(screen.getByText('Nothing in this vault yet')).toBeInTheDocument();
    expect(router.state.location.pathname).toMatch(/^\/vaults\/[0-9a-f-]+$/);
    expect(router.state.location.pathname).not.toMatch(/side/i);
  });

  it('renames a vault, but not to another vault’s name', async () => {
    const { user } = renderAt(vaultPath(work));
    await heading('Work');
    await vaultMenu(user, 'Work', 'Rename vault');
    const dialog = await screen.findByRole('dialog', { name: 'Rename vault' });
    const name = within(dialog).getByLabelText('Name');
    expect(name).toHaveValue('Work');

    await user.clear(name);
    await user.type(name, 'Personal');
    await user.click(within(dialog).getByRole('button', { name: 'Rename vault' }));
    expect(within(dialog).getByText('You already have a vault with this name.')).toBeVisible();

    await user.clear(name);
    await user.type(name, 'Office');
    await user.click(within(dialog).getByRole('button', { name: 'Rename vault' }));
    expect(await heading('Office')).toBeInTheDocument();
  });
});

describe('deleting vaults', () => {
  it('asks for the name of a vault with items, says what goes, then deletes it', async () => {
    const { router, user } = renderAt(vaultPath(work));
    await heading('Work');
    await vaultMenu(user, 'Work', 'Delete vault');

    const confirm = await screen.findByRole('alertdialog', { name: 'Delete “Work”?' });
    expect(within(confirm).getByText(/2 items in it are deleted too/i)).toBeInTheDocument();
    expect(within(confirm).queryByText(/people .* shared with/i)).not.toBeInTheDocument();
    expect(within(confirm).getByText(/backups are deleted within 30 days/i)).toBeInTheDocument();

    await user.type(within(confirm).getByLabelText('Type Work to confirm'), 'work');
    await user.click(within(confirm).getByRole('button', { name: 'Delete vault' }));
    expect(within(confirm).getByText(/exactly as it’s shown/i)).toBeVisible();

    const field = within(confirm).getByLabelText('Type Work to confirm');
    await user.clear(field);
    await user.type(field, 'Work');
    await user.click(within(confirm).getByRole('button', { name: 'Delete vault' }));

    await heading('Vaults');
    expect(router.state.location.pathname).toBe('/vaults');
    expect(screen.queryByRole('link', { name: /^W\s*Work/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Work')).not.toBeInTheDocument();
  });

  it('deletes an empty vault with one click', async () => {
    const created = await vaultService.createVault('Empty');
    if (!created.ok) throw new Error('Could not create the sample vault');
    const { user } = renderAt(`/vaults/${created.value.id}`);
    await heading('Empty');
    await vaultMenu(user, 'Empty', 'Delete vault');

    const confirm = await screen.findByRole('alertdialog', { name: 'Delete “Empty”?' });
    expect(within(confirm).getByText(/no items are deleted/i)).toBeInTheDocument();
    expect(within(confirm).queryByRole('textbox')).not.toBeInTheDocument();
    await user.click(within(confirm).getByRole('button', { name: 'Delete vault' }));
    await heading('Vaults');
  });

  it('never deletes your only vault', async () => {
    for (const vault of sampleVaults.slice(1)) await vaultService.deleteVault(vault.id);
    const { user } = renderAt(vaultPath(personal));
    await heading('Personal');
    await vaultMenu(user, 'Personal', 'Delete vault');

    const notice = await screen.findByRole('alertdialog', {
      name: 'You can’t delete your only vault',
    });
    expect(within(notice).queryByRole('button', { name: 'Delete vault' })).not.toBeInTheDocument();
  });

  it('has no accessibility violations in the delete dialog', async () => {
    const { user } = renderAt(vaultPath(work));
    await heading('Work');
    await vaultMenu(user, 'Work', 'Delete vault');
    await screen.findByRole('alertdialog');
    const results = await axe.run(document.body, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations.map((violation) => violation.id)).toEqual([]);
  });
});

describe('moving items', () => {
  it('moves an item from the list without suggesting vault membership grants', async () => {
    const { user } = renderAt(vaultPath(work));
    const table = await screen.findByRole('table');
    await user.click(
      within(table).getByRole('button', { name: 'More actions for Stripe test key' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Move to another vault' }));

    const dialog = await screen.findByRole('dialog', { name: 'Move “Stripe test key”' });
    expect(within(dialog).queryByRole('radio', { name: 'Work' })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Move item' }));
    expect(within(dialog).getByText('Choose a vault.')).toBeVisible();

    await user.click(within(dialog).getByRole('radio', { name: 'Personal' }));
    expect(within(dialog).queryByText(/only work won’t see it any more/i)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Move item' }));

    expect(await screen.findByText(/1 item · private vault/i)).toBeInTheDocument();
    expect(
      within(screen.getByRole('table')).queryByText('Stripe test key'),
    ).not.toBeInTheDocument();
  });

  it('moves an item from its page and follows it to the new vault', async () => {
    const { router, user } = renderAt(vaultPath(work));
    await user.click(
      within(await screen.findByRole('table')).getByRole('link', { name: 'Staging database' }),
    );
    await heading('Staging database');
    await user.click(screen.getByRole('button', { name: 'Move' }));

    const dialog = await screen.findByRole('dialog', { name: 'Move “Staging database”' });
    await user.click(within(dialog).getByRole('radio', { name: 'Family' }));
    expect(within(dialog).queryByText(/people family is shared with/i)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Move item' }));

    expect(await screen.findByText(/in family/i)).toBeInTheDocument();
    expect(router.state.location.pathname.startsWith(vaultPath(sampleVaults[1]))).toBe(true);
  });
});
