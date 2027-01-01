import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { AttributionReport, TrafficReport } from '@/api/compatible';
import { Acquisition } from './acquisition';
import { periodText } from './report-period';

const day = (date: string) => periodText(date, date);

const period = { timeZone: 'Africa/Lagos', from: '2026-12-20', to: '2026-12-26' };
const traffic = (overrides: Partial<TrafficReport> = {}): TrafficReport => ({
  ...period,
  interval: 'day',
  visitors: 12,
  sessions: 20,
  pageViews: 41,
  // Two of the visits sent three responses between them: the rate counts visits.
  conversion: { measured: 20, converted: 2 },
  availability: {
    visits: { state: 'complete', from: null },
    rate: { state: 'complete', from: null },
  },
  series: [],
  landingPages: [{ path: '/pricing', count: 9 }],
  channels: [
    { channel: 'social', count: 11 },
    { channel: 'direct', count: 9 },
  ],
  sources: [{ source: 'instagram.com', count: 11 }],
  campaigns: [],
  devices: [{ device: 'mobile', count: 15 }],
  websites: [],
  ...overrides,
});
const attribution = (overrides: Partial<AttributionReport> = {}): AttributionReport => ({
  ...period,
  model: 'converting',
  total: 6,
  unattributed: { noSource: 2, notRecorded: 1 },
  channels: [{ channel: 'campaign', count: 3 }],
  sources: [{ source: 'whatsapp', count: 3 }],
  campaigns: [{ campaign: 'december_promo', count: 3, record: null }],
  landingPages: [{ path: '/offer', count: 3 }],
  trackedConversions: 3,
  websites: [],
  ...overrides,
});

const show = (props: Partial<Parameters<typeof Acquisition>[0]> = {}) => {
  const onModel = vi.fn();
  render(
    <MemoryRouter>
      <Acquisition
        traffic={traffic()}
        attribution={attribution()}
        model="converting"
        onModel={onModel}
        campaignPath={(campaignId) => `/organizations/o/campaigns/${campaignId}`}
        websitesPath="/organizations/o/websites"
        {...props}
      />
    </MemoryRouter>,
  );
  return { onModel, user: userEvent.setup() };
};

describe('traffic and attribution', () => {
  it('shows consented traffic and where conversions came from, saying what is counted', () => {
    show();
    const trafficSection = screen.getByRole('region', { name: 'Traffic' });
    expect(trafficSection).toHaveTextContent('12 visitors · 20 visits · 41 page views');
    expect(trafficSection).toHaveTextContent(
      'Only visitors who accepted analytics on your website are counted.',
    );
    expect(
      within(screen.getByRole('table', { name: 'Visits by channel' })).getByRole('row', {
        name: /Social/,
      }),
    ).toHaveTextContent('11');

    const origins = screen.getByRole('region', { name: 'Where conversions came from' });
    expect(origins).toHaveTextContent('3 conversions have a source.');
    expect(origins).toHaveTextContent(
      '2 show “No source”: Nithly can’t tell where they came from. That isn’t the same as coming direct.',
    );
    expect(origins).toHaveTextContent('1 was counted before sources were kept.');
    // Different visits that converted, over visits measured: 2 of 20, never 3 responses.
    expect(origins).toHaveTextContent('10% of tracked visits converted.');
    expect(
      within(screen.getByRole('table', { name: 'Conversions by campaign' })).getByRole('row', {
        name: /december_promo/,
      }),
    ).toHaveTextContent('3');
  });

  it('names a campaign’s record where the server gives one, and only the raw name otherwise', () => {
    const record = { id: 'c1', name: 'December sale' };
    show({
      attribution: attribution({
        campaigns: [
          { campaign: 'december_promo', count: 3, record },
          { campaign: 'old-links', count: 1, record: null },
        ],
      }),
    });
    const table = screen.getByRole('table', { name: 'Conversions by campaign' });
    expect(within(table).getByRole('link', { name: 'December sale' })).toHaveAttribute(
      'href',
      '/organizations/o/campaigns/c1',
    );
    expect(within(table).getByRole('row', { name: /old-links/ })).toBeVisible();
    expect(within(table).getAllByRole('link')).toHaveLength(1);
  });

  it('says where the rate starts, and hides it on an older server', () => {
    show({
      traffic: traffic({
        conversion: { measured: 10, converted: 1 },
        availability: {
          visits: { state: 'complete', from: null },
          rate: { state: 'partial', from: '2026-12-23' },
        },
      }),
    });
    expect(screen.getByText(`Counted from ${day('2026-12-23')}.`, { exact: false })).toBeVisible();
    const { conversion: _conversion, availability: _availability, ...older } = traffic();
    void [_conversion, _availability];
    show({ traffic: older });
    expect(screen.getAllByText(/of tracked visits converted/)).toHaveLength(1);
  });

  it('says from when the tabs of a browser share a visit, where a period has both', () => {
    show({ traffic: traffic({ sharedVisitsFrom: '2026-12-24' }) });
    const note = `Before ${day('2026-12-24')}, each browser tab counted as a visit of its own, so earlier numbers can’t be compared with later ones.`;
    expect(screen.getByText(note, { exact: false })).toBeVisible();
    show({ traffic: traffic({ sharedVisitsFrom: null }) });
    expect(screen.getAllByText(/each browser tab counted/)).toHaveLength(1);
  });

  it('says when visits weren’t counted, and never calls that no visits', () => {
    const gap = { from: '2026-12-21', to: '2026-12-23' };
    const gapText =
      `Visits weren’t counted for all or part of ${periodText(gap.from, gap.to)}.`.replace(
        /\s/gu,
        ' ',
      );
    show({
      traffic: traffic({
        gaps: [gap],
        availability: {
          visits: { state: 'partial', from: null },
          rate: { state: 'complete', from: null },
        },
      }),
    });
    const section = screen.getByRole('region', { name: 'Traffic' });
    expect(section).toHaveTextContent('Not counted the whole time.');
    expect(section).toHaveTextContent(gapText);
    cleanup();

    // The whole period: there is no number to show, and the reason is.
    show({
      traffic: traffic({
        sessions: 0,
        gaps: [gap],
        conversion: { measured: 0, converted: 0 },
        availability: {
          visits: { state: 'unavailable', from: null },
          rate: { state: 'unavailable', from: null },
        },
      }),
    });
    const none = screen.getByRole('region', { name: 'Traffic' });
    expect(none).toHaveTextContent('Visits weren’t counted in this period.');
    expect(none).toHaveTextContent(gapText);
    expect(none).not.toHaveTextContent('No visits counted');
    expect(screen.queryByText(/of tracked visits converted/)).toBeNull();
    cleanup();

    // Many of them: the latest, and how many came before.
    const many = ['01', '05', '10', '15', '20'].map((of) => ({
      from: `2026-12-${of}`,
      to: `2026-12-${of}`,
    }));
    show({ traffic: traffic({ gaps: many }) });
    expect(screen.getByText(/and 2 more times before/)).toHaveTextContent(day('2026-12-10'));
  });

  it('says when visits may be missing, apart from when they are, and changes no number', () => {
    const unsure = { from: '2026-12-22', to: '2026-12-22' };
    show({ traffic: traffic({ possibleGaps: [unsure] }) });
    const section = screen.getByRole('region', { name: 'Traffic' });
    expect(section).toHaveTextContent(
      `Some visits may be missing on ${day('2026-12-22')}: too many messages came from a few addresses`,
    );
    expect(section).not.toHaveTextContent(/weren’t counted|Not counted/);
    expect(section).toHaveTextContent('20 visits');
    cleanup();

    show({
      traffic: traffic({
        gaps: [{ from: '2026-12-21', to: '2026-12-21' }],
        possibleGaps: [unsure],
      }),
    });
    const both = screen.getByRole('region', { name: 'Traffic' });
    expect(both).toHaveTextContent(`all or part of ${day('2026-12-21')}. That isn’t the same`);
    expect(both).toHaveTextContent(`may be missing on ${day('2026-12-22')}`);
  });

  it('doesn’t call visits without a known source direct', () => {
    show({ traffic: traffic({ sources: [] }) });
    expect(screen.getByText('No website or link said where these visits came from.')).toBeVisible();
  });

  it('says that conversions may have no source because visits weren’t counted', () => {
    show({
      attribution: attribution({ gaps: [{ from: '2026-12-03', to: '2026-12-04' }] }),
    });
    const sources = screen.getByRole('region', { name: 'Where conversions came from' });
    expect(sources).toHaveTextContent(/weren’t counted for all or part of .*may have no source/);
  });

  it('switches the attribution model', async () => {
    const { onModel, user } = show();
    await user.click(screen.getByRole('combobox', { name: 'Attribution model' }));
    await user.click(await screen.findByRole('option', { name: 'First touch' }));
    expect(onModel).toHaveBeenCalledWith('first');
  });

  it('tells visits that weren’t counted from no visits', () => {
    show({
      traffic: traffic({
        conversion: { measured: 0, converted: 0 },
        availability: {
          visits: { state: 'unavailable', from: '2026-12-28' },
          rate: { state: 'unavailable', from: '2026-12-28' },
        },
        visitors: 0,
        sessions: 0,
        pageViews: 0,
        landingPages: [],
        channels: [],
      }),
    });
    expect(
      screen.getByText(
        `Visits weren’t counted in this period. Not counted before ${day('2026-12-28')}.`,
        { exact: false },
      ),
    ).toBeVisible();
    expect(screen.queryByText(/No visits counted in this period/)).not.toBeInTheDocument();
  });

  it('leaves traffic out where no visit was ever recorded', () => {
    const unavailable = { state: 'unavailable', from: null } as const;
    show({
      traffic: traffic({
        conversion: { measured: 0, converted: 0 },
        availability: { visits: unavailable, rate: unavailable },
        visitors: 0,
        sessions: 0,
        pageViews: 0,
        landingPages: [],
        channels: [],
      }),
    });
    expect(screen.queryByRole('region', { name: 'Traffic' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Where conversions came from' })).toBeVisible();
  });

  it('explains empty traffic and conversions without a source', () => {
    show({
      traffic: traffic({
        conversion: { measured: 0, converted: 0 },
        visitors: 0,
        sessions: 0,
        pageViews: 0,
        landingPages: [],
        channels: [],
      }),
      attribution: attribution({
        channels: [],
        sources: [],
        campaigns: [],
        landingPages: [],
        trackedConversions: 0,
        unattributed: { noSource: 0, notRecorded: 0 },
      }),
    });
    expect(screen.getByText(/No visits counted in this period/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Find the tracking code' })).toHaveAttribute(
      'href',
      '/organizations/o/websites',
    );
    expect(screen.getByText('No conversions with a source in this period.')).toBeVisible();
    expect(screen.queryByText(/of tracked visits converted/)).not.toBeInTheDocument();
  });

  it('shows responses that can’t be credited as No source, never as direct', () => {
    show({
      attribution: attribution({
        total: 5,
        channels: [],
        sources: [],
        campaigns: [],
        landingPages: [],
        trackedConversions: 0,
        unattributed: { noSource: 5, notRecorded: 0 },
      }),
    });
    const table = screen.getByRole('table', { name: 'Conversions by channel' });
    expect(within(table).getByRole('row', { name: /No source/ })).toHaveTextContent('5');
    expect(table).not.toHaveTextContent(/direct/i);
  });
});
