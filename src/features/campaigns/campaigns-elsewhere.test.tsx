// What campaigns add to the rest of the dashboard: access, currency, reports and contacts.
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rolePermissions } from '@/api/contracts/contracts';
import { pageMemory } from '@/lib/page-memory';
import { campaign, campaignId } from '@/test/campaigns';
import { addresses, api, entry, funke, open, orgId, owner, pick, sent } from '@/test/contacts';

beforeEach(() => pageMemory.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const memberId = '4b8e2c1d-7f6a-4e5b-8d9c-0a1b2c3d4e5f';
const seats = { limit: 5, occupied: 2, reserved: 0, available: 3 };
const without = (...removed: string[]) => ({
  ...owner,
  role: 'administrator',
  permissions: rolePermissions.administrator.filter((name) => !removed.includes(name)),
});

describe('campaign access', () => {
  const team = (workspace = owner) =>
    api((path, init) => {
      if (init?.method === 'PUT') {
        return Response.json({ id: memberId, ...(JSON.parse(String(init.body)) as object) });
      }
      switch (path) {
        case '~/seats':
          return Response.json(seats);
        case '~/members/page':
          return Response.json({
            items: [
              {
                id: memberId,
                email: 'bola@example.test',
                name: 'Bola Ade',
                role: 'member',
                joinedAt: null,
                contactAccess: null,
                campaignAccess: null,
              },
            ],
            page: 1,
            pageSize: 20,
            total: 1,
          });
        default:
          return undefined;
      }
    }, workspace);
  const change = async (fetch: ReturnType<typeof team>) => {
    const { user } = open('/team', fetch);
    await user.click(await screen.findByRole('button', { name: /Actions for/ }));
    await user.click(await screen.findByRole('menuitem', { name: 'Change access' }));
    return { user, dialog: within(await screen.findByRole('dialog', { name: 'Change access' })) };
  };

  it('gives one person campaigns, with what the choice needs, and money apart', async () => {
    const fetch = team();
    const { user, dialog } = await change(fetch);
    await user.click(dialog.getByRole('checkbox', { name: /Create and change campaigns/ }));
    expect(dialog.getByRole('checkbox', { name: /View campaigns/ })).toBeChecked();
    expect(dialog.getByRole('checkbox', { name: /View budgets/ })).not.toBeChecked();
    await user.click(dialog.getByRole('button', { name: 'Save access' }));
    await waitFor(() =>
      expect(sent(fetch, `/members/${memberId}/access`, 'PUT')).toEqual([
        {
          role: 'member',
          contactAccess: null,
          campaignAccess: ['campaigns.read', 'campaigns.manage'],
          automationAccess: null,
        },
      ]),
    );
  });

  it('lets nobody give what they lack, or learn of campaigns they can’t see', async () => {
    const { dialog } = await change(
      team(without('campaigns.budget.read', 'campaigns.budget.manage')),
    );
    expect(dialog.getByRole('checkbox', { name: /View budgets/ })).toBeDisabled();
    cleanup();
    const hidden = await change(
      team(without(...rolePermissions.owner.filter((name) => name.startsWith('campaigns.')))),
    );
    expect(hidden.dialog.queryByRole('checkbox', { name: /campaigns/ })).not.toBeInTheDocument();
  });
});

describe('workspace currency', () => {
  it('starts with none chosen, saves one with the time zone kept, and hides on an older server', async () => {
    let answer: Record<string, unknown> = { reportingTimeZone: 'Africa/Lagos', currency: null };
    const fetch = api((path, init) => {
      if (path === '~/seats') return Response.json(seats);
      if (path !== '~/reporting-settings') return undefined;
      if (init?.method === 'PUT') answer = JSON.parse(String(init.body)) as typeof answer;
      return Response.json(answer);
    });
    const { user } = open('/settings/general', fetch);
    expect(await screen.findByText('Not chosen yet')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Choose a currency' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Currency' }));
    await pick(user, 'Currency', 'GHS · Ghanaian Cedi');
    await user.click(dialog.getByRole('button', { name: 'Save currency' }));
    expect(
      await screen.findByText('Currency saved.', undefined, { timeout: 10_000 }),
    ).toBeVisible();
    expect(sent(fetch, '/reporting-settings', 'PUT')).toEqual([
      { reportingTimeZone: 'Africa/Lagos', currency: 'GHS' },
    ]);
    cleanup();
    answer = { reportingTimeZone: 'Africa/Lagos' };
    open('/settings/general', fetch);
    await screen.findByText('Africa/Lagos');
    expect(screen.queryByText('Not chosen yet')).not.toBeInTheDocument();
    // The list holds every currency the platform knows.
  }, 20_000);
});

describe('reports for one campaign', () => {
  const report = {
    timeZone: 'Africa/Lagos',
    from: '2026-12-20',
    to: '2026-12-20',
    interval: 'day',
    total: 4,
    series: [{ start: '2026-12-20', count: 4 }],
    byWebsite: [],
    otherWebsites: 0,
    byForm: [],
    otherForms: 0,
    bySource: [{ source: 'hosted', count: 4 }],
    websites: [],
  };
  const reports = (workspace = owner) =>
    api((path) => {
      if (path === '~/reports/conversions') return Response.json(report);
      if (path.startsWith('~/reports/')) return Response.json({}, { status: 404 });
      return path === `~/campaigns/${campaignId}` ? Response.json(campaign()) : undefined;
    }, workspace);

  it('filters by the campaign, names it, and lets go of it', async () => {
    const fetch = reports();
    const { user, router } = open(`/reports?campaignId=${campaignId}`, fetch);
    expect(await screen.findByRole('link', { name: 'December sale' })).toHaveAttribute(
      'href',
      `/organizations/${orgId}/campaigns/${campaignId}`,
    );
    expect(addresses(fetch)).toContain(`reports/conversions?days=30&campaignId=${campaignId}`);
    await user.click(screen.getByRole('button', { name: 'Show every campaign' }));
    await waitFor(() => expect(router.state.location.search).not.toContain('campaignId'));
  });

  it('asks for nothing about campaigns without access', async () => {
    const fetch = reports(without('campaigns.read'));
    open(`/reports?campaignId=${campaignId}`, fetch);
    await screen.findByText(/Total/i);
    expect(addresses(fetch)).not.toContain(campaignId);
  });
});

describe('a contact’s timeline', () => {
  it('links a response to its campaign when the server gives one', async () => {
    const fetch = api((path) =>
      path === `~/contacts/${funke}/activity`
        ? Response.json({
            items: [entry({ campaign: { id: campaignId, name: 'December sale' } })],
            next: null,
          })
        : undefined,
    );
    open(`/contacts/${funke}`, fetch);
    expect(await screen.findByRole('link', { name: 'December sale' })).toHaveAttribute(
      'href',
      `/organizations/${orgId}/campaigns/${campaignId}`,
    );
  });
});
