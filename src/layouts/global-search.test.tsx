import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppProviders } from '@/app-providers';
import { routes } from '@/routes';
import { sampleVaults } from '@/sample/workspace';
import { type VaultItem } from '@/vault/item-service';
import { recordCatalog, searchRecords } from '@/records/model';
import { MAX_SEARCH_RESULTS, searchStatus } from './global-search';
import { sharingService } from '@/sharing/sharing-service';
import { alex, sessionFor } from '@/test/accounts';

const renderAt = (path: string) => {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const user = userEvent.setup();
  render(
    <AppProviders initialSession={sessionFor()}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { router, user };
};

const heading = (name: RegExp | string) => screen.findByRole('heading', { level: 1, name });

const openSearch = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(
    within(screen.getByRole('banner')).getByRole('button', { name: 'Search your records' }),
  );
  const dialog = await screen.findByRole('dialog', { name: 'Search your records' });
  // Home's heading renders while records load; the palette is ready once its prompt shows.
  await within(dialog).findByText('Search every vault');
  return dialog;
};

beforeEach(() => {});

/** The palette's search field. */
const searchField = (dialog: HTMLElement) =>
  within(dialog).getByRole('combobox', { name: 'Search your records' });

describe('search across vaults', () => {
  it('groups matches by vault and announces how many it found', async () => {
    const { user } = renderAt('/overview');
    await heading('Life Overview');
    const dialog = await openSearch(user);
    expect(within(dialog).getByText('Search every vault')).toBeInTheDocument();
    expect(searchField(dialog)).toHaveFocus();
    expect(
      within(dialog).queryByRole('group', { name: 'Filter by record type' }),
    ).not.toBeInTheDocument();
    expect(
      searchField(dialog).parentElement?.querySelector('[data-slot="search-leading-icon"]'),
    ).not.toBeNull();

    await user.type(searchField(dialog), 'home');

    expect(within(dialog).getByRole('group', { name: 'Personal' })).toBeInTheDocument();
    expect(within(dialog).getByRole('group', { name: 'Family' })).toBeInTheDocument();
    expect(
      within(within(dialog).getByRole('listbox'))
        .getAllByRole('group')
        .map((group) => group.getAttribute('aria-labelledby')),
    ).toHaveLength(2);
    expect(within(dialog).getByRole('option', { name: /home wi-fi/i })).toBeInTheDocument();
    expect(within(dialog).getByRole('option', { name: /alarm code/i })).toBeInTheDocument();
    expect(within(dialog).getByRole('status')).toHaveTextContent(/^2 results$/);
  });

  it('matches keys and field labels, but never values', async () => {
    const { user } = renderAt('/overview');
    await heading('Life Overview');
    const dialog = await openSearch(user);

    await user.type(searchField(dialog), 'stripe_secret');
    expect(within(dialog).getByRole('option', { name: /stripe test key/i })).toBeInTheDocument();

    await user.clear(searchField(dialog));
    await user.type(searchField(dialog), 'sk_test');
    expect(within(dialog).getByText('No results for “sk_test”')).toBeInTheDocument();
    expect(within(dialog).getByRole('status')).toHaveTextContent(/^No results$/);
    expect(dialog.textContent).not.toContain('sk_test_SAMPLE');
  });

  it('moves through results with the arrow keys and opens one with Enter', async () => {
    const { router, user } = renderAt('/overview');
    await heading('Life Overview');
    const dialog = await openSearch(user);
    const field = searchField(dialog);
    await user.type(field, 'home');

    const [first, second] = within(dialog).getAllByRole('option');
    if (!first || !second) throw new Error('Expected two results');
    expect(field).toHaveAttribute('aria-activedescendant', first.id);
    expect(first).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{ArrowDown}');
    expect(field).toHaveAttribute('aria-activedescendant', second.id);
    await user.keyboard('{ArrowDown}');
    expect(field).toHaveAttribute('aria-activedescendant', first.id);
    await user.keyboard('{ArrowUp}');
    expect(field).toHaveAttribute('aria-activedescendant', second.id);

    await user.keyboard('{Enter}');
    await heading('Alarm code');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(router.state.location.pathname).toMatch(/^\/vaults\/[0-9a-f-]+\/items\/[0-9a-f-]+$/);
  });

  it('opens an item on click, closes, and forgets the search', async () => {
    const { router, user } = renderAt('/overview');
    await heading('Life Overview');
    let dialog = await openSearch(user);
    await user.type(searchField(dialog), 'database');
    await user.click(within(dialog).getByRole('option', { name: /staging database/i }));

    await heading('Staging database');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(router.state.location.pathname).not.toMatch(/database/i);
    expect(router.state.location.search).toBe('');

    dialog = await openSearch(user);
    expect(searchField(dialog)).toHaveValue('');
  });

  it('opens with Ctrl+K, and with / unless you are typing in a field', async () => {
    const { user } = renderAt(`/vaults/${sampleVaults[2]?.id ?? ''}`);
    await heading('Work');

    await user.keyboard('{Control>}k{/Control}');
    expect(await screen.findByRole('dialog', { name: 'Search your records' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const vaultSearch = screen.getByLabelText('Search this vault');
    await user.type(vaultSearch, 'a/b');
    expect(vaultSearch).toHaveValue('a/b');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(document.body);
    await user.keyboard('/');
    expect(await screen.findByRole('dialog', { name: 'Search your records' })).toBeInTheDocument();
  });

  it('has no accessibility violations with results showing', async () => {
    const { user } = renderAt('/overview');
    await heading('Life Overview');
    const dialog = await openSearch(user);
    await user.type(searchField(dialog), 'staging');
    const results = await axe.run(document.body, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations.map((violation) => violation.id)).toEqual([]);
  });
});

describe('local record catalog search', () => {
  const vaults = sampleVaults.map((vault) => ({ ...vault }));
  const manyItems: VaultItem[] = Array.from({ length: 5_000 }, (_, index) => ({
    id: `item-${index}`,
    vaultId: vaults[index % vaults.length]?.id ?? '',
    name: `Service ${index}`,
    kind: 'group',
    fields: [
      { id: `f-${index}-1`, label: 'Username', value: `user${index}`, hidden: false },
      { id: `f-${index}-2`, label: 'Password', value: `sample-${index}`, hidden: true },
    ],
    notes: '',
    tags: index % 2 === 0 ? ['even'] : ['odd'],
    updated: 'Today',
  }));

  it('searches 5,000 items well within the 200 ms target (PRD §05)', () => {
    const started = performance.now();
    const { total, shown, groups } = searchRecords(
      recordCatalog(vaults, manyItems, []),
      vaults,
      'service',
      MAX_SEARCH_RESULTS,
    );
    const elapsed = performance.now() - started;

    expect(total).toBe(5_000);
    expect(shown).toBe(MAX_SEARCH_RESULTS);
    expect(groups.flatMap((group) => group.records)).toHaveLength(MAX_SEARCH_RESULTS);
    expect(elapsed).toBeLessThan(200);
  });

  it('keeps the vaults’ order and finds nothing for an empty search', () => {
    const catalog = recordCatalog(vaults, manyItems, []);
    const { groups } = searchRecords(catalog, vaults, 'even', 5_000);
    expect(groups.map((group) => group.vault.name)).toEqual(['Personal', 'Work']);
    expect(searchRecords(catalog, vaults, '   ', 8).total).toBe(0);
  });

  it('ranks exact and partial titles above category and tag matches within each vault', () => {
    const [personal, property] = vaults;
    if (!personal || !property) throw new Error('Missing test vaults');
    const catalog = recordCatalog(
      [personal, property],
      [],
      [
        {
          kind: 'document',
          id: 'meta',
          vaultId: personal.id,
          name: 'Health certificate',
          category: 'Insurance',
        },
        {
          kind: 'asset',
          id: 'partial',
          vaultId: personal.id,
          name: 'Vehicle insurance',
          tags: ['Insurance'],
        },
        {
          kind: 'document',
          id: 'exact',
          vaultId: personal.id,
          name: 'Insurance',
          category: 'Insurance',
        },
        {
          kind: 'asset',
          id: 'other',
          vaultId: property.id,
          name: 'Property policy',
          tags: ['Insurance'],
        },
      ],
    );
    const result = searchRecords(catalog, [personal, property], 'InSuRaNcE', 50);
    expect(
      result.groups.map(({ vault, records }) => [vault.id, records.map(({ ref }) => ref.id)]),
    ).toEqual([
      [personal.id, ['exact', 'partial', 'meta']],
      [property.id, ['other']],
    ]);
    expect(result.total).toBe(4);
  });
});

describe('unified search with Shared with me', () => {
  beforeEach(() => sharingService.reset({ seed: true }));

  it('shows owned and shared matches together, never more than the shared cap', async () => {
    const vaultId = sampleVaults[0]?.id;
    if (!vaultId) throw new Error('Missing sample vault');
    for (let index = 1; index <= MAX_SEARCH_RESULTS + 5; index += 1) {
      await alex.items.saveItem({
        vaultId,
        name: `Licence copy ${index}`,
        kind: 'single',
        fields: [],
        notes: '',
        tags: [],
      });
    }

    const { user } = renderAt('/overview');
    await heading(/^life overview$/i);
    const dialog = await openSearch(user);

    // Owned records fill the cap first, so the shared match is counted but not listed.
    await user.type(searchField(dialog), 'licence');
    expect(await within(dialog).findAllByRole('option')).toHaveLength(MAX_SEARCH_RESULTS);
    expect(
      within(dialog).getByText(
        `Showing ${MAX_SEARCH_RESULTS} of ${MAX_SEARCH_RESULTS + 6} results.`,
        {
          exact: false,
        },
      ),
    ).toBeVisible();
    expect(within(dialog).getByRole('status')).toHaveTextContent(
      `Showing ${MAX_SEARCH_RESULTS} of ${MAX_SEARCH_RESULTS + 6} results`,
    );
    expect(within(dialog).queryByRole('group', { name: 'Shared with me' })).not.toBeInTheDocument();

    // With room to spare, the shared record is listed in its own group.
    await user.clear(searchField(dialog));
    await user.type(searchField(dialog), 'driving');
    const shared = await within(dialog).findByRole('group', { name: 'Shared with me' });
    const option = within(shared).getByRole('option', { name: /driving licence/i });
    expect(option).toHaveTextContent('Document · Identification');
    expect(option).not.toHaveTextContent(/casey/i);
    // Only received matches: counted as results, never as vaults.
    expect(within(dialog).getByRole('status')).toHaveTextContent(/^1 result$/);
    await user.keyboard('{Enter}');
    await heading(/^driving licence$/i);
  }, 20_000);
});

describe('searchStatus', () => {
  it('counts matches and says when the list is capped', () => {
    expect(searchStatus(0, 0)).toBe('No results');
    expect(searchStatus(1, 1)).toBe('1 result');
    expect(searchStatus(24, 24)).toBe('24 results');
    expect(searchStatus(4_999, 50)).toBe(`Showing 50 of ${(4_999).toLocaleString()} results`);
  });
});
