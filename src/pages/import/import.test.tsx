import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '@/app-providers';
import { routes } from '@/routes';
import { sampleVaults } from '@/sample/workspace';
import { makeXlsx } from '@/vault/import/test-files';
import { resetItemsPlaceholder } from '@/vault/item-service';
import { resetVaultsPlaceholder } from '@/vault/vault-service';

const work = sampleVaults[2];

/** applyAccept: false lets a test choose any file, as "All files" does in a real file picker. */
const renderAt = (path: string, { applyAccept = true } = {}) => {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const user = userEvent.setup({ applyAccept });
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

/** Synthetic export: one new item, one that matches "Stripe test key", one empty row. */
const CSV = [
  'name,url,username,password,folder',
  'Build server,https://ci.example.com,deploy,sample-build-pass,',
  'Stripe test key,,,sample-other,',
  ',,,,Archive',
].join('\n');

const chooseFile = async (user: ReturnType<typeof userEvent.setup>, file: File) => {
  await user.upload(await screen.findByLabelText('File'), file);
  await user.click(screen.getByRole('button', { name: 'Read file' }));
};

beforeEach(() => {
  resetVaultsPlaceholder();
  resetItemsPlaceholder();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('import', () => {
  it('previews a CSV, reviews a duplicate, then imports after confirmation', async () => {
    const { user } = renderAt('/vaults');
    await heading('Vaults');
    await user.click(screen.getByRole('link', { name: 'Import' }));
    await heading('Import items');

    await user.click(screen.getByRole('radio', { name: 'Work' }));
    await chooseFile(user, new File([CSV], 'export.csv', { type: 'text/csv' }));

    expect(
      await screen.findByText(/1 item ready for work, 1 looks like a duplicate, 1 line skipped/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/row 4: nothing to import/i)).toBeInTheDocument();
    expect(screen.getByText('Looks like “Stripe test key”')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('sample-build-pass');

    await user.click(screen.getByRole('radio', { name: 'Import anyway' }));
    await user.click(screen.getByRole('button', { name: 'Import 2 items into Work' }));

    expect(await screen.findByText('2 items imported into Work')).toBeInTheDocument();
    expect(screen.getByText('Delete the file you imported')).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Open Work' }));
    await heading('Work');
    expect(screen.getByText(/4 items · private vault/i)).toBeInTheDocument();
  });

  it('starts with the vault it was opened from', async () => {
    const { user } = renderAt(`/vaults/${work?.id ?? ''}`);
    await heading('Work');
    await user.click(screen.getByRole('button', { name: 'More actions for the Work vault' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Import into this vault' }));

    await heading('Import items');
    expect(screen.getByRole('radio', { name: 'Work' })).toHaveAttribute('aria-checked', 'true');
  });

  it('imports an Excel file', async () => {
    const { user } = renderAt('/import');
    await heading('Import items');
    const bytes = await makeXlsx([
      ['Title', 'Username', 'Password'],
      ['Router', 'admin', 'sample-router'],
    ]);
    await chooseFile(user, new File([bytes], 'passwords.xlsx'));

    await user.click(await screen.findByRole('button', { name: 'Import 1 item into Personal' }));
    expect(await screen.findByText('1 item imported into Personal')).toBeInTheDocument();
  });

  it('imports a .env file as one item with a name you can change', async () => {
    const { user } = renderAt('/import');
    await heading('Import items');
    await chooseFile(user, new File(['API_KEY=sample-key\nDB_PASSWORD=sample-db\n'], '.env'));

    const name = await screen.findByLabelText('Item name');
    await user.clear(name);
    await user.type(name, 'Staging settings');
    expect(
      within(screen.getByRole('list', { name: 'Items in the file' })).getByText('Staging settings'),
    ).toBeInTheDocument();
    expect(screen.getByText('API_KEY, DB_PASSWORD')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Import 1 item into Personal' }));
    await user.click(await screen.findByRole('link', { name: 'Open Personal' }));
    const table = await screen.findByRole('table');
    expect(within(table).getByRole('link', { name: 'Staging settings' })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('sample-db');
  });

  it('explains why a file is refused, and imports nothing', async () => {
    const { user } = renderAt('/import', { applyAccept: false });
    await heading('Import items');

    await user.click(await screen.findByRole('button', { name: 'Read file' }));
    expect(screen.getByText('Choose a file to import.')).toBeInTheDocument();

    await chooseFile(user, new File(['x'], 'old.xls'));
    expect(await screen.findByText(/save it as .xlsx or csv/i)).toBeInTheDocument();
    expect(screen.getByLabelText('File')).toHaveAttribute('aria-invalid', 'true');

    await chooseFile(user, new File(['a,b\n1,2'], 'data.csv'));
    expect(await screen.findByText(/couldn’t find the columns/i)).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Items in the file' })).not.toBeInTheDocument();
  });

  it('downloads blank templates made in the browser', async () => {
    // jsdom has no object URLs and doesn't follow download links.
    const blobs: Blob[] = [];
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: (blob: Blob) => {
        blobs.push(blob);
        return 'blob:template';
      },
    });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: () => undefined });
    const downloads: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloads.push(this.download);
    });

    const { user } = renderAt('/import');
    await heading('Import items');
    // The heading also renders while vaults load, so wait for the loaded page.
    await user.click(await screen.findByRole('button', { name: 'Excel template' }));
    await user.click(screen.getByRole('button', { name: 'CSV template' }));

    expect(downloads).toEqual(['nithly-import-template.xlsx', 'nithly-import-template.csv']);
    expect(await blobs[1]?.text()).toMatch(/^name,key,value,notes,tags/);
    expect((await screen.findAllByText('Template downloaded')).length).toBeGreaterThan(0);
  });

  it('has no accessibility violations on the preview', async () => {
    const { user } = renderAt('/import');
    await heading('Import items');
    await chooseFile(user, new File([CSV], 'export.csv'));
    await screen.findByRole('list', { name: 'Items in the file' });
    const results = await axe.run(document.body, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations.map((violation) => violation.id)).toEqual([]);
  });
});
