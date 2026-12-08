import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '@/app-providers';
import { routes } from '@/routes';
import { sampleVaults } from '@/sample/workspace';
import { resetItemsPlaceholder } from '@/vault/item-service';
import { resetVaultsPlaceholder } from '@/vault/vault-service';

const work = sampleVaults[2];
const STRIPE_VALUE = 'sk_test_SAMPLE0000000000000000';
const DB_PASSWORD = 'sample-Db8$hX2&mP';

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

const workPath = () => {
  if (!work) throw new Error('No Work vault in the sample data');
  return `/vaults/${work.id}`;
};

const heading = (name: RegExp | string) => screen.findByRole('heading', { level: 1, name });

/** The table, for wider screens. jsdom applies no CSS, so the phone cards are in the tree too. */
const table = async () => screen.findByRole('table');

const axeViolations = async () => {
  const results = await axe.run(document.body, { rules: { 'color-contrast': { enabled: false } } });
  return results.violations.map((violation) => `${violation.id}: ${violation.help}`);
};

beforeEach(() => {
  resetVaultsPlaceholder();
  resetItemsPlaceholder();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('vault items', () => {
  it('lists the vault’s items with every secret masked', async () => {
    renderAt(workPath());
    await heading('Work');

    const rows = within(await table()).getAllByRole('row');
    expect(rows).toHaveLength(3); // header + 2 items
    expect(within(await table()).getByRole('link', { name: 'Stripe test key' })).toBeVisible();
    expect(document.body.textContent).not.toContain(STRIPE_VALUE);
    expect(document.body.textContent).not.toContain(DB_PASSWORD);
    expect(screen.getByText(/2 items · shared with 2/i)).toBeInTheDocument();
  });

  it('links to items by ID only, never by name', async () => {
    const { router, user } = renderAt(workPath());
    await user.click(within(await table()).getByRole('link', { name: 'Staging database' }));
    await heading('Staging database');
    expect(router.state.location.pathname).toMatch(/^\/vaults\/[0-9a-f-]+\/items\/[0-9a-f-]+$/);
  });

  it('searches names, keys and tags, but not values', async () => {
    const { user } = renderAt(workPath());
    const search = await screen.findByLabelText('Search this vault');

    await user.type(search, 'payments');
    expect(within(await table()).getAllByRole('row')).toHaveLength(2);
    expect(within(await table()).getByText('Stripe test key')).toBeInTheDocument();

    await user.clear(search);
    await user.type(search, 'STRIPE_SECRET');
    expect(within(await table()).getByText('Stripe test key')).toBeInTheDocument();

    await user.clear(search);
    await user.type(search, 'sk_test');
    expect(screen.getByText(/nothing in work matches “sk_test”/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(within(await table()).getAllByRole('row')).toHaveLength(3);
  });

  it('adds a single value after checking the form', async () => {
    const { user } = renderAt(workPath());
    await heading('Work');
    await user.click(screen.getByRole('button', { name: 'Add item' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add item' });

    await user.click(within(dialog).getByRole('button', { name: 'Add item' }));
    expect(within(dialog).getByText('Give the item a name.')).toBeInTheDocument();
    expect(within(dialog).getByText('Enter a key.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Name')).toHaveFocus();

    await user.type(within(dialog).getByLabelText('Name'), 'Mail API');
    await user.type(within(dialog).getByLabelText('Key'), 'MAIL_API_KEY');
    await user.type(within(dialog).getByLabelText('Value'), 'sample-mail-key');
    await user.type(within(dialog).getByLabelText('Tags'), 'email, staging, Email');
    await user.click(within(dialog).getByRole('button', { name: 'Add item' }));

    expect(await within(await table()).findByText('Mail API')).toBeInTheDocument();
    expect(screen.getByText(/3 items/i)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('sample-mail-key');
  });

  it('adds a group of fields with a generated password', async () => {
    const { user } = renderAt(workPath());
    await heading('Work');
    await user.click(screen.getByRole('button', { name: 'Add item' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add item' });

    await user.click(within(dialog).getByRole('radio', { name: 'Group of fields' }));
    await user.type(within(dialog).getByLabelText('Name'), 'Build server');
    await user.type(within(dialog).getByLabelText('Field 1 Value'), 'deploy');

    await user.click(within(dialog).getByRole('button', { name: 'Generate field 2 value' }));
    await user.click(within(dialog).getByRole('button', { name: 'Fill in a new password' }));
    const generated = within(dialog).getByLabelText('Field 2 Value');
    expect(generated).toHaveAttribute('type', 'password');
    expect((generated as HTMLInputElement).value).toHaveLength(20);
    expect(within(dialog).getByRole('status')).toHaveTextContent(/new password filled in/i);

    await user.click(within(dialog).getByRole('button', { name: 'Add field' }));
    await user.type(within(dialog).getByLabelText('Field 3 Label'), 'Username');
    await user.type(within(dialog).getByLabelText('Field 3 Value'), 'again');
    await user.click(within(dialog).getByRole('button', { name: 'Add item' }));
    expect(within(dialog).getByText('Each field needs its own label.')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Remove field 3' }));
    await user.click(within(dialog).getByRole('button', { name: 'Add item' }));
    expect(await within(await table()).findByText('Build server')).toBeInTheDocument();
  });

  it('deletes an item from the list after confirming', async () => {
    const { user } = renderAt(workPath());
    await user.click(
      within(await table()).getByRole('button', { name: 'More actions for Stripe test key' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));

    const confirm = await screen.findByRole('alertdialog', { name: /delete “stripe test key”/i });
    expect(within(confirm).getByText(/removed from your work vault/i)).toBeInTheDocument();
    await user.click(within(confirm).getByRole('button', { name: 'Delete item' }));

    expect(within(await table()).queryByText('Stripe test key')).not.toBeInTheDocument();
    expect(screen.getByText(/1 item ·/i)).toBeInTheDocument();
  });

  it('has no accessibility violations on the vault page', async () => {
    renderAt(workPath());
    await table();
    expect(await axeViolations()).toEqual([]);
  });
});

describe('item page', () => {
  const openStagingDatabase = async () => {
    const rendered = renderAt(workPath());
    await rendered.user.click(
      within(await table()).getByRole('link', { name: 'Staging database' }),
    );
    await heading('Staging database');
    return rendered;
  };

  it('reveals and copies one field at a time', async () => {
    const { user } = await openStagingDatabase();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();

    expect(screen.getByText('db.staging.example.com')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(DB_PASSWORD);

    await user.click(screen.getByRole('button', { name: 'Show Password' }));
    expect(screen.getByText(DB_PASSWORD)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Copy Host' }));
    expect(writeText).toHaveBeenCalledWith('db.staging.example.com');
    expect(
      screen.getAllByRole('status').some((status) => /host copied/i.test(status.textContent ?? '')),
    ).toBe(true);
    expect(screen.getByText(/cleared from the clipboard after 30 seconds/i)).toBeInTheDocument();
  });

  it('masks again after leaving and coming back', async () => {
    const { user } = await openStagingDatabase();
    await user.click(screen.getByRole('button', { name: 'Show Password' }));
    expect(screen.getByText(DB_PASSWORD)).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Work' }));
    await user.click(within(await table()).getByRole('link', { name: 'Staging database' }));
    await heading('Staging database');
    expect(screen.queryByText(DB_PASSWORD)).not.toBeInTheDocument();
  });

  it('edits the item', async () => {
    const { user } = await openStagingDatabase();
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog', { name: /edit “staging database”/i });

    expect(within(dialog).queryByRole('radio', { name: 'Single value' })).not.toBeInTheDocument();
    const name = within(dialog).getByLabelText('Name');
    await user.clear(name);
    await user.type(name, 'Staging database (EU)');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    expect(await heading('Staging database (EU)')).toBeInTheDocument();
  });

  it('deletes the item and goes back to its vault', async () => {
    const { router, user } = await openStagingDatabase();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const confirm = await screen.findByRole('alertdialog');
    await user.click(within(confirm).getByRole('button', { name: 'Delete item' }));

    await heading('Work');
    expect(router.state.location.pathname).toBe(workPath());
    expect(within(await table()).queryByText('Staging database')).not.toBeInTheDocument();
  });

  it('says so when the item does not exist', async () => {
    renderAt(`${workPath()}/items/00000000-0000-4000-8000-000000000000`);
    expect(await heading('Item not found')).toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    await openStagingDatabase();
    expect(await axeViolations()).toEqual([]);
  });
});
