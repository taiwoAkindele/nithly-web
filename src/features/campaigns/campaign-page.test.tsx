import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { amountText, readAmount } from '@/lib/money';
import { periodText } from '@/features/reports/report-period';
import { pageMemory } from '@/lib/page-memory';
import {
  campaign,
  campaignId,
  campaignsServer,
  covers,
  naira,
  nameId,
  options,
  performance,
  results,
  withoutMoney,
} from '@/test/campaigns';
import { addresses, api, formId, open, owner, pick, sent } from '@/test/contacts';

const day = (date: string) => periodText(date, date);

beforeEach(() => pageMemory.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const path = `/campaigns/${campaignId}`;
const detailWith = (overrides: Parameters<typeof campaign>[0]) => (at: string) =>
  at === `~${path}` ? Response.json(campaign(overrides)) : undefined;

describe('a campaign’s overview', () => {
  it('shows results, the rate of visits that converted, and costs apart from each other', async () => {
    const fetch = campaignsServer();
    open(path, fetch);
    await screen.findByRole('heading', { level: 1, name: 'December sale' });
    const region = screen.getByRole('region', { name: 'Results' });
    // 50 of 1,000 visits, never 86 responses over visits.
    expect(region).toHaveTextContent('5%');
    expect(region).toHaveTextContent('50 of 1,000 tracked visits');
    const costs = screen.getByRole('region', { name: 'Costs' });
    expect(costs).toHaveTextContent('581.40');
    expect(costs).toHaveTextContent('1,250.00');
    expect(costs).toHaveTextContent('Lifetime');
    expect(costs).not.toHaveTextContent('Not counted');
    expect(addresses(fetch)).toContain('performance?model=converting&all=true');
  });

  it('never shows nought visits for a link to a form’s own page, where none are counted', async () => {
    const row = {
      id: nameId,
      name: 'Status post',
      channel: 'whatsapp' as const,
      paid: false,
      visits: 0,
      conversions: 12,
      newContacts: 9,
    };
    open(
      path,
      campaignsServer((at) =>
        at === `~${path}/performance`
          ? Response.json(
              performance({
                links: [
                  { ...row, leadsTo: 'form' },
                  { ...row, id: formId, name: 'Shop banner', leadsTo: 'page' },
                ],
              }),
            )
          : undefined,
      ),
    );
    const table = within(await screen.findByRole('table', { name: 'Results by link' }));
    expect(table.getByRole('row', { name: /Status post/ })).toHaveTextContent('Not counted');
    expect(table.getByRole('row', { name: /Shop banner/ })).not.toHaveTextContent('Not counted');
  });

  it('shows no money, budget tab or contacts to people without those permissions', async () => {
    const fetch = campaignsServer(
      (at) =>
        at === `~${path}/performance`
          ? Response.json(performance({ costs: null }))
          : detailWith({ money: null })(at),
      withoutMoney,
    );
    open(`${path}?tab=budget`, fetch);
    await screen.findByRole('region', { name: 'Results' });
    const tabs = within(screen.getByRole('navigation', { name: 'Campaign sections' }));
    expect(tabs.getAllByRole('link').map(({ textContent }) => textContent)).toEqual([
      'Overview',
      'Assets',
      'Tracking links',
      'Settings',
    ]);
    expect(screen.queryByRole('region', { name: 'Costs' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'See them' })).not.toBeInTheDocument();
    expect(addresses(fetch)).not.toMatch(/expenses|contacts/);
  });

  it('says when past people are still being worked out, or can’t be', async () => {
    let ready = false;
    const fetch = campaignsServer((at) =>
      at === `~${path}/performance`
        ? Response.json(
            performance({
              contactsReady: ready,
              results: { ...results, existingContacts: 0, contactsUnknown: 3 },
            }),
          )
        : undefined,
    );
    open(path, fetch);
    await screen.findByText(/still working out which past responses/);
    cleanup();
    ready = true;
    open(path, fetch);
    await screen.findByText(/3 conversions came from people Nithly can’t tell/);
  });

  it('shows goals by the campaign’s own dates, and warns when visits are gone', async () => {
    open(
      path,
      campaignsServer((at) =>
        at === `~${path}/performance`
          ? Response.json(
              performance({
                goals: [
                  {
                    metric: 'visits',
                    target: 1_000,
                    label: '',
                    formIds: [],
                    value: 1_240,
                    from: '2026-12-01',
                    to: null,
                    incomplete: true,
                    availability: { state: 'partial', from: '2026-12-10' },
                  },
                ],
              }),
            )
          : undefined,
      ),
    );
    const goals = await screen.findByRole('region', { name: 'Goals' });
    expect(goals).toHaveTextContent('1,240 of 1,000 · Reached, 124%');
    expect(goals).toHaveTextContent('past your retention period');
    expect(goals).toHaveTextContent(`Counted from ${day('2026-12-10')}.`);
  });

  const showing = (overrides: Parameters<typeof performance>[0]) =>
    open(
      path,
      campaignsServer((at) =>
        at === `~${path}/performance` ? Response.json(performance(overrides)) : undefined,
      ),
    );
  const figure = (region: HTMLElement, label: string) =>
    within(region).getByText(label, { selector: 'dt' }).parentElement!;

  it('compares with the period before in words, rates in points, and leaves out what it can’t', async () => {
    showing({
      previous: {
        from: '2026-11-29',
        to: '2026-11-30',
        soFar: true,
        visits: 1_000,
        conversions: 86,
        newContacts: null,
        conversion: { measured: 1_000, converted: 80 },
      },
    });
    const region = await screen.findByRole('region', { name: 'Results' });
    expect(region).toHaveTextContent(/Changes are against .*Nov.*, up to the same point\./);
    expect(figure(region, 'Visits')).toHaveTextContent('Up 24% from 1,000');
    expect(figure(region, 'Conversions')).toHaveTextContent('No change from 86');
    expect(figure(region, 'New contacts')).not.toHaveTextContent('from');
    expect(figure(region, 'Conversion rate')).toHaveTextContent('Down 3 points from 8%');
  });

  it('never shows visits that weren’t counted as nought', async () => {
    const gone = { state: 'unavailable', from: '2026-12-20' } as const;
    showing({
      results: { ...results, visits: 0, existingContacts: 12, contactsUnknown: 0 },
      conversion: { measured: 0, converted: 0 },
      availability: covers({ visits: gone, rate: gone }),
      goals: [
        {
          metric: 'visits',
          target: 500,
          label: '',
          formIds: [],
          value: 0,
          from: '2026-12-01',
          to: null,
          incomplete: false,
          availability: gone,
        },
      ],
    });
    const region = await screen.findByRole('region', { name: 'Results' });
    for (const label of ['Visits', 'Conversion rate']) {
      expect(figure(region, label)).toHaveTextContent(`Not counted before ${day('2026-12-20')}`);
      expect(figure(region, label)).not.toHaveTextContent(/\b0\b/);
    }
    expect(figure(region, 'Conversions')).toHaveTextContent('86');
    expect(screen.getByRole('region', { name: 'Goals' })).not.toHaveTextContent('0%');
    expect(screen.getByText(/That isn’t the same as no visits/)).toBeVisible();
  });

  it('marks the days nobody was counting, and says when the method changed', async () => {
    const partly = { state: 'partial', from: null } as const;
    showing({
      availability: covers({ visits: partly, conversions: partly }),
      gaps: [{ from: '2026-12-02', to: '2026-12-02' }],
      sharedVisitsFrom: '2026-12-01',
      series: [
        { start: '2026-12-01', visits: 0, conversions: 50, counted: true },
        { start: '2026-12-02', visits: 0, conversions: 36, counted: false },
      ],
    });
    const region = await screen.findByRole('region', { name: 'Results' });
    expect(figure(region, 'Visits')).toHaveTextContent('Not counted the whole time');
    expect(region).toHaveTextContent(
      `Visits weren’t counted for all or part of ${day('2026-12-02')}. That isn’t the same as no visits.`,
    );
    expect(region).toHaveTextContent(`Before ${day('2026-12-01')}, each browser tab counted`);
    const [, counted, uncounted] = within(
      screen.getByRole('table', { name: 'Results by day', hidden: true }),
    ).getAllByRole('row', { hidden: true });
    expect(counted).toHaveTextContent(/ 1.*050$|1.*0.*50$/);
    expect(uncounted).toHaveTextContent('Not counted');
  });

  it('tells responses that can’t be credited from none at all', async () => {
    const never = { state: 'unavailable', from: null } as const;
    showing({
      results: {
        ...{ visits: 0, conversions: 0, newContacts: 0 },
        ...{ existingContacts: 0, contactsUnknown: 0 },
      },
      conversion: { measured: 0, converted: 0 },
      availability: covers({ visits: never, rate: never, conversions: never, newContacts: never }),
    });
    const region = await screen.findByRole('region', { name: 'Results' });
    for (const label of ['Visits', 'Conversions', 'New contacts', 'Existing contacts']) {
      expect(figure(region, label)).toHaveTextContent('Not counted');
      expect(figure(region, label)).not.toHaveTextContent(/\b0\b/);
    }
    expect(screen.getByText(/can’t tell which responses this campaign brought/)).toHaveTextContent(
      'reports show it with “No source”',
    );
  });

  it('says where a rate starts, and works with a server that doesn’t say what it covers', async () => {
    const { availability: _availability, previous: _previous, ...older } = performance();
    void [_availability, _previous];
    showing({ availability: covers({ rate: { state: 'partial', from: '2026-12-02' } }) });
    const region = await screen.findByRole('region', { name: 'Results' });
    expect(figure(region, 'Conversion rate')).toHaveTextContent(
      `50 of 1,000 tracked visitsCounted from ${day('2026-12-02')}`,
    );
    cleanup();
    open(
      path,
      campaignsServer((at) => (at === `~${path}/performance` ? Response.json(older) : undefined)),
    );
    const plain = await screen.findByRole('region', { name: 'Results' });
    expect(figure(plain, 'Visits')).toHaveTextContent('1,240');
    expect(plain).not.toHaveTextContent('Changes are against');
  });

  it('sends people counted to the same people: period, model and kind', async () => {
    const fetch = campaignsServer();
    const { user, router } = open(`${path}?period=90&model=first`, fetch);
    const region = await screen.findByRole('region', { name: 'Results' });
    await user.click(within(region).getAllByRole('link', { name: 'See them' })[0]!);
    await screen.findByRole('table', { name: 'Campaign contacts' });
    expect(sent(fetch, '/contacts/search').at(-1)).toMatchObject({
      campaign: { id: campaignId, model: 'first', days: 90, contact: 'new' },
    });
    await user.click(screen.getByRole('link', { name: 'Open in Contacts' }));
    await screen.findByRole('heading', { level: 1, name: 'Contacts' });
    expect(router.state.location.search).toContain('responded=new');
    expect(sent(fetch, '/contacts/search').at(-1)).toMatchObject({
      campaign: { id: campaignId, model: 'first', days: 90, contact: 'new' },
    });
    expect(await screen.findByText(/New contacts who responded through/)).toHaveTextContent(
      'December sale · the last 90 days · first touch',
    );
  });

  it('asks for both dates before counting a custom period', async () => {
    const fetch = campaignsServer();
    open(`${path}?period=custom`, fetch);
    await screen.findByText('Choose a start and an end date to see that period.');
    expect(addresses(fetch)).not.toContain('performance');
  });
});

describe('campaign contacts in the Contacts list', () => {
  it('leaves the campaign out for someone who can’t see campaigns', async () => {
    const fetch = api(undefined, {
      ...owner,
      permissions: owner.permissions.filter((name) => !name.startsWith('campaigns.')),
    });
    open(`/contacts?campaignId=${campaignId}`, fetch);
    await screen.findByRole('table', { name: 'Contacts' });
    expect(sent(fetch, '/contacts/search')[0]).not.toHaveProperty('campaign');
    expect(screen.queryByText(/responded through/)).not.toBeInTheDocument();
  });
});

describe('an archived campaign', () => {
  it('can be read and restored, and nothing else', async () => {
    const fetch = campaignsServer(
      detailWith({ state: 'archived', archivedAt: '2026-12-20T00:00:00.000Z' }),
    );
    open(`${path}?tab=settings`, fetch);
    await screen.findByText('This campaign is archived');
    expect(screen.getByRole('button', { name: 'Restore campaign' })).toBeEnabled();
    for (const name of ['Edit details', 'Add goals', 'Add older results', 'Start campaign']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });
});

describe('older results', () => {
  it('previews a name before adding it, and explains one that is taken', async () => {
    const seen = {
      results: { visits: 0, conversions: 31, newContacts: 14 },
      firstSeen: '2026-12-03',
      lastSeen: '2026-12-19',
    };
    const fetch = campaignsServer((at, init) => {
      if (at === '~/campaign-names/unclaimed') {
        return Response.json({ items: [{ name: 'dec-sale', ...seen }], more: false });
      }
      if (at === '~/campaign-names/preview') {
        const [given = ''] = (JSON.parse(String(init?.body)) as { names: string[] }).names;
        const taken = given === 'taken';
        return Response.json({
          items: [
            {
              given,
              name: given,
              ...seen,
              problem: taken ? 'claimed' : null,
              claimedBy: taken ? { id: nameId, name: 'Summer sale' } : null,
            },
          ],
        });
      }
      return init?.method === 'POST' ? Response.json(campaign()) : undefined;
    });
    const { user } = open(`${path}?tab=settings`, fetch);
    await user.click(await screen.findByRole('button', { name: 'Add older results' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Add older results' }));
    await user.type(dialog.getByLabelText('Campaign name in the links'), 'taken');
    await user.click(dialog.getByRole('button', { name: 'Check name' }));
    expect(await dialog.findByText('Summer sale already has this name.')).toBeVisible();
    await user.click(dialog.getByRole('button', { name: 'Choose dec-sale' }));
    await waitFor(() =>
      expect(dialog.getByRole('status')).toHaveTextContent('31 conversions, 14 new contacts'),
    );
    expect(sent(fetch, `${path}/names`)).toEqual([]);
    await user.click(await dialog.findByRole('button', { name: 'Add name' }));
    await waitFor(() => expect(sent(fetch, `${path}/names`)).toEqual([{ name: 'dec-sale' }]));
  });
});

describe('budget', () => {
  it('reads and writes amounts exactly in each currency’s smallest unit', () => {
    expect(readAmount('50,000.5', 2)).toBe(5_000_050);
    expect(readAmount('1.10', 2)).toBe(110);
    expect(readAmount('5000', 0)).toBe(5_000);
    expect(readAmount('12.345', 3)).toBe(12_345);
    for (const [text, digits] of [
      ['1.5', 0],
      ['1.234', 2],
      ['-3', 2],
      ['', 2],
      ['ten', 2],
    ] as const) {
      expect(readAmount(text, digits), text).toBeNull();
    }
    expect(amountText(5_000_050, 2)).toBe('50000.50');
  });

  it('asks for a currency once, assuming none, and sends it with the first amount', async () => {
    const empty = { currency: null, budget: null, spent: 0, remaining: null };
    let currency: typeof naira | null = null;
    const fetch = campaignsServer((at, init) => {
      if (at === '~/campaigns/options') return Response.json(options({ currency }));
      if (at === `~${path}/expenses` && init?.method === 'POST') {
        currency = naira;
        return Response.json({ id: nameId }, { status: 201 });
      }
      if (at === `~${path}/expenses`) {
        return Response.json({ items: [], total: 0, page: 1, pageSize: 20, money: empty });
      }
      return detailWith({ money: empty })(at);
    });
    const { user } = open(`${path}?tab=budget`, fetch);
    await user.click(await screen.findByRole('button', { name: 'Record spending' }));
    let dialog = within(await screen.findByRole('dialog', { name: 'Record spending' }));
    await user.type(dialog.getByLabelText('Amount'), '50,000');
    await user.click(dialog.getByRole('button', { name: 'Record spending' }));
    expect(dialog.getByText('Choose the currency first.')).toBeVisible();
    await pick(user, 'Currency', 'NGN · Nigerian Naira');
    await user.click(dialog.getByRole('button', { name: 'Record spending' }));
    await screen.findByText('Spending recorded.');
    expect(sent(fetch, `${path}/expenses`)).toEqual([
      expect.objectContaining({ amount: 5_000_000, currency: 'NGN', channel: null }),
    ]);
    await user.click(await screen.findByRole('button', { name: 'Record spending' }));
    dialog = within(await screen.findByRole('dialog', { name: 'Record spending' }));
    expect(dialog.getByLabelText('Amount (NGN)')).toBeVisible();
    expect(dialog.queryByRole('combobox', { name: 'Currency' })).not.toBeInTheDocument();
    // The list holds every currency the platform knows.
  }, 20_000);

  it('saves a budget against the revision it was read at', async () => {
    const fetch = campaignsServer((_at, init) =>
      init?.method === 'PUT' ? Response.json(campaign()) : undefined,
    );
    const { user } = open(`${path}?tab=budget`, fetch);
    await user.click(await screen.findByRole('button', { name: 'Change budget' }));
    const field = screen.getByLabelText('Budget (NGN)');
    expect(field).toHaveValue('200000.00');
    await user.clear(field);
    await user.type(field, '1.234');
    await user.click(screen.getByRole('button', { name: 'Save budget' }));
    expect(screen.getByText('Enter an amount, such as 5000.00.')).toBeVisible();
    await user.clear(field);
    await user.type(field, '250000');
    await user.click(screen.getByRole('button', { name: 'Save budget' }));
    await waitFor(() =>
      expect(sent(fetch, `${path}/budget`, 'PUT')).toEqual([{ revision: 4, amount: 25_000_000 }]),
    );
  });
});

describe('goals and assets', () => {
  it('saves goals together, each with a whole target', async () => {
    const fetch = campaignsServer((at, init) =>
      init?.method === 'PATCH' ? Response.json(campaign()) : undefined,
    );
    const { user } = open(`${path}?tab=settings`, fetch);
    await user.click(await screen.findByRole('button', { name: 'Add goals' }));
    await user.click(await screen.findByRole('button', { name: 'Save goals' }));
    expect(screen.getByText('Enter a whole number, 1 or more.')).toBeVisible();
    await user.type(screen.getByLabelText('Target'), '200');
    await user.type(screen.getByLabelText('Your name for it (optional)'), 'Orders');
    await user.click(screen.getByRole('button', { name: 'Save goals' }));
    await waitFor(() =>
      expect(sent(fetch, path, 'PATCH')).toEqual([
        {
          revision: 4,
          goals: [{ metric: 'conversions', target: 200, label: 'Orders', formIds: [] }],
        },
      ]),
    );
  });

  it('keeps everything an asset received apart from what the campaign brought', async () => {
    const asset = {
      id: nameId,
      type: 'form',
      label: 'Order form',
      website: null,
      formId,
      archived: false,
      unit: 'conversions',
      all: 240,
      fromCampaign: 86,
      addedAt: '2026-12-01T00:00:00.000Z',
    };
    const fetch = campaignsServer((at, init) => {
      if (init?.method === 'DELETE') return Response.json({ ok: true });
      return at === `~${path}/assets` ? Response.json([asset]) : undefined;
    });
    const { user } = open(`${path}?tab=assets`, fetch);
    const row = await screen.findByRole('row', { name: /Order form/ });
    expect(row).toHaveTextContent('240 conversions');
    expect(row).toHaveTextContent('86 conversions');
    await user.click(within(row).getByRole('button', { name: 'Remove Order form' }));
    await waitFor(() => expect(sent(fetch, `${path}/assets/${nameId}`, 'DELETE')).toHaveLength(1));
  });
});
