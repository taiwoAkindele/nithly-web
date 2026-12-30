import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pageMemory } from '@/lib/page-memory';
import {
  campaign,
  campaignId,
  campaignRow,
  campaignsServer,
  link,
  linkId,
  pageOf,
  websiteId,
  withoutMoney,
} from '@/test/campaigns';
import { addresses, formId, open, orgId, pick, sent, withContacts } from '@/test/contacts';
import { readCampaignQuery } from './campaign-route';

beforeEach(() => pageMemory.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const post =
  (path: string, answer: (body: unknown) => Response) =>
  (at: string, init: RequestInit | undefined) =>
    at === path && init?.method === 'POST' ? answer(JSON.parse(String(init.body))) : undefined;

describe('campaigns list', () => {
  it('reads its filters from the address and drops what it doesn’t know', () => {
    expect(
      readCampaignQuery(
        new URLSearchParams('state=draft&owner=me&from=2026-12-01&to=soon&sort=rude&page=0'),
      ),
    ).toEqual({
      q: '',
      state: 'draft',
      owner: 'me',
      from: '2026-12-01',
      sort: 'createdAt',
      direction: 'desc',
      page: 1,
      pageSize: 20,
    });
  });

  it('lists campaigns from the side menu, with their results and chosen columns', async () => {
    const { user } = open('/campaigns', campaignsServer());
    await screen.findByRole('heading', { level: 1, name: 'Campaigns' });
    expect(screen.getByRole('link', { name: 'Campaigns' })).toHaveAttribute('aria-current', 'page');
    const row = within(screen.getByRole('table', { name: 'Campaigns' })).getByRole('row', {
      name: /December sale/,
    });
    expect(row).toHaveTextContent('Active');
    expect(row).toHaveTextContent('1,240');
    expect(row).not.toHaveTextContent('200,000.00');
    await user.click(screen.getByRole('button', { name: 'Columns' }));
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Budget' }));
    expect(screen.getByRole('row', { name: /December sale/ })).toHaveTextContent('200,000.00');
  });

  it('is hidden from, and explained to, people without access', async () => {
    const fetch = campaignsServer(undefined, withContacts('contacts.read'));
    open('/campaigns', fetch);
    await screen.findByText('You can’t see campaigns in this workspace');
    expect(screen.queryByRole('link', { name: 'Campaigns' })).not.toBeInTheDocument();
    expect(sent(fetch, '/campaigns', 'GET')).toEqual([]);
  });

  it('offers no money columns to people who can’t see budgets', async () => {
    const { user } = open(
      '/campaigns',
      campaignsServer(
        (path) => (path === '~/campaigns' ? pageOf([campaignRow({ money: null })]) : undefined),
        withoutMoney,
      ),
    );
    await user.click(await screen.findByRole('button', { name: 'Columns' }));
    await screen.findByRole('menuitemcheckbox', { name: 'Visits' });
    for (const name of ['Budget', 'Spent', 'Remaining']) {
      expect(screen.queryByRole('menuitemcheckbox', { name })).not.toBeInTheDocument();
    }
  });

  it('creates a campaign once its dates make sense, and opens it', async () => {
    const fetch = campaignsServer(
      post('~/campaigns', () => Response.json({ id: campaignId }, { status: 201 })),
    );
    const { user, router } = open('/campaigns', fetch);
    await user.click(await screen.findByRole('button', { name: 'Create campaign' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Create a campaign' }));
    await user.click(dialog.getByRole('button', { name: 'Create campaign' }));
    expect(dialog.getByText('Enter a name.')).toBeVisible();
    await user.type(dialog.getByLabelText('Name'), 'December sale');
    await user.type(dialog.getByLabelText('Start date (optional)'), '2026-12-31');
    await user.type(dialog.getByLabelText('End date (optional)'), '2026-12-01');
    await user.click(dialog.getByRole('button', { name: 'Create campaign' }));
    expect(dialog.getByText('The end date is before the start date.')).toBeVisible();
    expect(sent(fetch, '/campaigns')).toEqual([]);
    await user.clear(dialog.getByLabelText('End date (optional)'));
    await user.click(dialog.getByRole('button', { name: 'Create campaign' }));
    await waitFor(() => expect(router.state.location.pathname).toContain(campaignId));
    expect(sent(fetch, '/campaigns')).toEqual([
      expect.objectContaining({
        name: 'December sale',
        startsOn: '2026-12-31',
        endsOn: null,
        operationId: expect.any(String) as string,
      }),
    ]);
  });

  it('starts drafts, confirms ending, and only restores what is archived', async () => {
    const rows = [
      campaignRow({ id: linkId, name: 'New idea', state: 'draft' }),
      campaignRow(),
      campaignRow({ id: formId, name: 'Old one', state: 'archived' }),
    ];
    const fetch = campaignsServer((path, init) => {
      if (init?.method === 'POST') return Response.json(campaign());
      return path === '~/campaigns' ? pageOf(rows) : undefined;
    });
    const { user } = open('/campaigns', fetch);
    await user.click(await screen.findByRole('button', { name: 'Actions for New idea' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Start' }));
    await screen.findByText('Campaign started.');
    await user.click(await screen.findByRole('button', { name: 'Actions for December sale' }));
    await user.click(await screen.findByRole('menuitem', { name: 'End' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'End December sale?' });
    expect(sent(fetch, `/campaigns/${campaignId}/end`)).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: 'End campaign' }));
    await waitFor(() => expect(sent(fetch, `/campaigns/${campaignId}/end`)).toEqual([{}]));
    await user.click(await screen.findByRole('button', { name: 'Actions for Old one' }));
    expect((await screen.findAllByRole('menuitem')).map(({ textContent }) => textContent)).toEqual([
      'Open',
      'Restore',
    ]);
  });
});

describe('tracking links', () => {
  it('lists every link, and doesn’t show nought where visits aren’t counted', async () => {
    open('/campaigns?tab=links', campaignsServer());
    const row = await screen.findByRole('row', { name: /Status post/ });
    expect(row).toHaveTextContent('Not counted');
    expect(within(row).getByRole('link', { name: 'December sale' })).toHaveAttribute(
      'href',
      `/organizations/${orgId}/campaigns/${campaignId}`,
    );
  });

  it('creates a link with the channel’s tags, then shares it with a QR code made here', async () => {
    const fetch = campaignsServer((path, init) =>
      path === '~/campaign-links' && init?.method === 'POST'
        ? Response.json((({ results: _results, ...rest }) => (void _results, rest))(link()), {
            status: 201,
          })
        : undefined,
    );
    const { user } = open(`/campaigns/${campaignId}?tab=links`, fetch);
    await user.click(await screen.findByRole('button', { name: 'Create link' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Create a tracking link' }));
    await user.type(dialog.getByLabelText('Name'), 'Status post');
    await pick(user, 'Where you’ll share it', 'Instagram');
    await user.click(dialog.getByRole('checkbox', { name: 'This is a paid advert' }));
    await user.click(dialog.getByRole('button', { name: 'Create link' }));
    await screen.findByRole('dialog', { name: 'Your link is ready' });
    expect(sent(fetch, '/campaign-links')).toEqual([
      expect.objectContaining({
        campaignId,
        name: 'Status post',
        channel: 'instagram',
        paid: true,
        destination: { type: 'form', formId },
        tags: { source: 'instagram', medium: 'paid_social', content: null, term: null },
      }),
    ]);
    expect(await screen.findByRole('img', { name: 'QR code for Status post' })).toBeVisible();
    expect(addresses(fetch)).not.toMatch(/qr/i);
  });

  it('shows the server’s reason beside the tag it refused, opening the tags', async () => {
    const message = 'Use letters, digits, dashes and dots, without contact details or long codes.';
    const { user } = open(
      `/campaigns/${campaignId}?tab=links`,
      campaignsServer(
        post('~/campaign-links', () =>
          Response.json(
            {
              code: 'validation_failed',
              message,
              requestId: websiteId,
              fields: { 'tags.source': message },
            },
            { status: 422 },
          ),
        ),
      ),
    );
    await user.click(await screen.findByRole('button', { name: 'Create link' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Create a tracking link' }));
    await user.type(dialog.getByLabelText('Name'), 'Flyer');
    await user.click(dialog.getByRole('button', { name: 'Create link' }));
    await waitFor(() => expect(dialog.getByLabelText('Source')).toBeInvalid());
    expect(dialog.getByLabelText('Source')).toBeVisible();
  });
});
