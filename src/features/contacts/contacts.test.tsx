import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { filterParams, readContactsQuery, readFilters, viewParams } from './contact-query';
import { pageMemory } from '@/lib/page-memory';
import {
  orgId,
  funke,
  tunde,
  wholesale,
  viewId,
  withContacts,
  row,
  api,
  open,
  sent,
  addresses,
  pick,
} from '@/test/contacts';

beforeEach(() => pageMemory.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the contacts address', () => {
  it('carries filters and sorting both ways, dropping anything it doesn’t know', () => {
    const filters = {
      status: ['new', 'customer'] as ('new' | 'customer')[],
      owner: 'me' as const,
      tagIds: [wholesale],
      campaign: 'december-sale',
      createdWithinDays: 7,
    };
    expect(readFilters(filterParams(filters))).toEqual(filters);
    const odd = new URLSearchParams('status=new,wrong&owner=me&created=soon&sort=rude&page=0');
    expect(readContactsQuery(odd, '')).toEqual({
      q: '',
      filters: { owner: 'me' },
      deleted: false,
      sort: 'lastActivityAt',
      direction: 'desc',
      page: 1,
      pageSize: 20,
    });
  });

  it('opens a saved view with its own filters and sorting', () => {
    const params = viewParams({
      id: viewId,
      filters: { marketing: 'subscribed' },
      sort: 'name',
      direction: 'asc',
    });
    expect(Object.fromEntries(params)).toEqual({
      marketing: 'subscribed',
      sort: 'name',
      direction: 'asc',
      view: viewId,
    });
  });
});

describe('contacts list', () => {
  it('lists contacts from the side menu', async () => {
    const fetch = api();
    open('/contacts', fetch);
    await screen.findByRole('heading', { level: 1, name: 'Contacts' });
    expect(screen.getByRole('link', { name: 'Contacts' })).toHaveAttribute('aria-current', 'page');
    const table = screen.getByRole('table', { name: 'Contacts' });
    expect(within(table).getByRole('link', { name: 'Funke Adeyemi' })).toHaveAttribute(
      'href',
      `/organizations/${orgId}/contacts/${funke}`,
    );
    expect(within(table).getByText('funke@example.com')).toBeInTheDocument();
    expect(sent(fetch, '/contacts/search')[0]).toMatchObject({ q: '', filters: {}, page: 1 });
  });

  it('is hidden from, and explained to, people without access', async () => {
    const fetch = api(undefined, withContacts());
    open('/contacts', fetch);
    await screen.findByText('You can’t see contacts in this workspace');
    expect(screen.queryByRole('link', { name: 'Contacts' })).not.toBeInTheDocument();
    expect(sent(fetch, '/contacts/search')).toEqual([]);
  });

  it('keeps search text out of every address and forgets it on signing out', async () => {
    const fetch = api((path) =>
      path === '/api/v1/auth/logout' ? new Response(null, { status: 204 }) : undefined,
    );
    const { user, router } = open('/contacts', fetch);
    await user.type(
      await screen.findByRole('searchbox', { name: 'Search name, email, phone…' }),
      'funke@ex{Enter}',
    );
    await waitFor(() =>
      expect(sent(fetch, '/contacts/search').at(-1)).toMatchObject({ q: 'funke@ex' }),
    );
    expect(router.state.location.search).not.toContain('funke');
    expect(addresses(fetch)).not.toContain('funke@');
    expect(pageMemory.read(`contacts-search:${orgId}`)).toBe('funke@ex');
  });

  it('applies filters together and puts them in the address', async () => {
    const fetch = api();
    const { user, router } = open('/contacts', fetch);
    await user.click(await screen.findByRole('button', { name: 'Filters' }));
    await user.click(screen.getByRole('checkbox', { name: 'Qualified' }));
    await user.click(screen.getByRole('checkbox', { name: 'Wholesale' }));
    await pick(user, 'Marketing', 'Subscribed');
    expect(sent(fetch, '/contacts/search')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Show contacts' }));
    await waitFor(() =>
      expect(sent(fetch, '/contacts/search').at(-1)).toMatchObject({
        filters: { status: ['qualified'], tagIds: [wholesale], marketing: 'subscribed' },
      }),
    );
    expect(Object.fromEntries(new URLSearchParams(router.state.location.search))).toEqual({
      status: 'qualified',
      tags: wholesale,
      marketing: 'subscribed',
    });
    expect(await screen.findByRole('button', { name: /Filters.*3.*in use/ })).toBeInTheDocument();
  });

  it('chooses columns and saves them with the view', async () => {
    const fetch = api((path, init) =>
      path === '~/contact-views' && init?.method === 'POST'
        ? Response.json({
            ...(JSON.parse(String(init.body)) as object),
            id: viewId,
            mine: true,
          })
        : undefined,
    );
    const { user, router } = open('/contacts?owner=me', fetch);
    await user.click(await screen.findByRole('button', { name: 'Columns' }));
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Company' }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Owner' }));
    await user.keyboard('{Escape}');
    expect(await screen.findByRole('columnheader', { name: 'Company' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Owner' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Saved views' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Save as a new view' }));
    await user.type(await screen.findByLabelText('Name'), 'Mine');
    await user.click(screen.getByRole('button', { name: 'Save view' }));
    await waitFor(() =>
      expect(sent(fetch, '/contact-views')).toEqual([
        {
          name: 'Mine',
          shared: false,
          filters: { owner: 'me' },
          sort: 'lastActivityAt',
          direction: 'desc',
          columns: ['email', 'company', 'status', 'lastActivityAt'],
        },
      ]),
    );
    await waitFor(() => expect(router.state.location.search).toContain(`view=${viewId}`));
  });

  it('changes several contacts at once and says how many were left alone', async () => {
    const fetch = api((path) => {
      if (path === '~/contacts/search') {
        return Response.json({
          items: [row(), row({ id: tunde, name: 'Tunde Bello', email: 'tunde@example.com' })],
          total: 2,
          more: false,
          page: 1,
          pageSize: 20,
        });
      }
      return path === '~/contacts/bulk' ? Response.json({ changed: 1, skipped: 1 }) : undefined;
    });
    const { user } = open('/contacts', fetch);
    await user.click(await screen.findByRole('checkbox', { name: 'Select all rows on this page' }));
    await user.click(screen.getByRole('button', { name: 'Change selected' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Set status' }));
    await pick(user, 'Status', 'Customer');
    await user.click(screen.getByRole('button', { name: 'Set status' }));
    expect(
      await screen.findByText('Status changed for 1 contact. 1 contact left as they were.'),
    ).toBeInTheDocument();
    expect(sent(fetch, '/contacts/bulk')).toEqual([
      { action: 'status', ids: [funke, tunde], status: 'customer' },
    ]);
  });

  it('offers only what the person may do', async () => {
    open('/contacts', api(undefined, withContacts('contacts.read', 'contacts.export')));
    await screen.findByRole('table', { name: 'Contacts' });
    expect(screen.queryByRole('button', { name: 'Add contact' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Import' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'More contact settings' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export' })).toBeEnabled();
  });

  it('adds a contact once, and points to the one that already has the address', async () => {
    let exists = true;
    const fetch = api((path, init) => {
      if (path !== '~/contacts' || init?.method !== 'POST') return undefined;
      return exists
        ? Response.json(
            {
              code: 'contact_exists',
              message: 'There’s already a contact with this email.',
              requestId: viewId,
              fields: { email: 'There’s already a contact with this email.', contactId: tunde },
            },
            { status: 409 },
          )
        : Response.json({ id: funke }, { status: 201 });
    });
    const { user, router } = open('/contacts', fetch);
    await user.click(await screen.findByRole('button', { name: 'Add contact' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Add contact' }));
    expect(
      within(dialog).getByText('Enter a name, an email or a phone number.'),
    ).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Email'), 'funke@example.com');
    await user.click(within(dialog).getByRole('button', { name: 'Add contact' }));
    expect(await within(dialog).findByRole('link', { name: 'Open that contact' })).toHaveAttribute(
      'href',
      `/organizations/${orgId}/contacts/${tunde}`,
    );
    exists = false;
    await user.click(within(dialog).getByRole('button', { name: 'Add contact' }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/organizations/${orgId}/contacts/${funke}`),
    );
    const [first, second] = sent(fetch, '/contacts') as { operationId: string }[];
    expect(first?.operationId).toBe(second?.operationId);
  });

  it('shows recently deleted contacts with the days left, and restores them', async () => {
    const purgeAt = new Date(Date.now() + 4.5 * 86_400_000).toISOString();
    const fetch = api((path) => {
      if (path === '~/contacts/search') {
        return Response.json({
          items: [row({ purgeAt })],
          total: 1,
          more: false,
          page: 1,
          pageSize: 20,
        });
      }
      return path === '~/contacts/bulk' ? Response.json({ changed: 1, skipped: 0 }) : undefined;
    });
    const { user } = open('/contacts?deleted=1', fetch);
    expect(await screen.findByText('In 5 days')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Actions for Funke Adeyemi' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Restore' }));
    expect(await screen.findByText('1 contact restored.')).toBeInTheDocument();
    expect(sent(fetch, '/contacts/bulk')).toEqual([{ action: 'restore', ids: [funke] }]);
  });

  it('renames and deletes tags', async () => {
    const fetch = api((path, init) => {
      if (path !== `~/contact-tags/${wholesale}`) return undefined;
      return init?.method === 'DELETE'
        ? Response.json({ ok: true })
        : Response.json({ id: wholesale, name: 'Resellers' });
    });
    const { user } = open('/contacts', fetch);
    await user.click(await screen.findByRole('button', { name: 'More contact settings' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Manage tags' }));
    await user.click(await screen.findByRole('button', { name: 'Rename Wholesale' }));
    const name = screen.getByLabelText('New name for Wholesale');
    await user.clear(name);
    await user.type(name, 'Resellers');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Tag renamed.');
    expect(sent(fetch, `/contact-tags/${wholesale}`, 'PATCH')).toEqual([{ name: 'Resellers' }]);
    await user.click(await screen.findByRole('button', { name: 'Delete Wholesale' }));
    await user.click(screen.getByRole('button', { name: 'Delete tag' }));
    await screen.findByText('Tag deleted.');
    expect(sent(fetch, `/contact-tags/${wholesale}`, 'DELETE')).toHaveLength(1);
  });
});
