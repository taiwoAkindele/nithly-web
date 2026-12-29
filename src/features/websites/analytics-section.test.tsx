import { render as renderInPage, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/toast';
import type { WebsiteAnalytics } from '@/api/contracts/contracts';
import { AnalyticsSection, trackingSnippet } from './analytics-section';

const production = '0b0e5a8c-4f43-4c55-9d3e-6a1f2d3c4b5a';
const development = '9a2c5f13-7d6e-4b8a-a1c2-3d4e5f6a7b8c';
const scriptUrl = 'https://forms.example.test/assets/analytics/v1.js';
const usage = (accepted: number, rejected = {}) => ({
  day: '2026-12-26',
  accepted,
  limit: 100_000,
  rejected: { origin: 0, rate: 0, quota: 0, invalid: 0, bot: 0, disabled: 0, ...rejected },
});

/** The panel posts its switches to the page's action: render it on a route that has one. */
const action = vi.fn(async ({ request }: { request: Request }) => {
  const fields = await request.formData();
  return {
    notice: `saved ${String(fields.get('enabled'))} ${String(fields.get('arrivalContext'))}`,
  };
});
const render = (element: ReactElement) =>
  renderInPage(
    <ToastProvider>
      <RouterProvider
        router={createMemoryRouter([{ path: '/', element, action }], { initialEntries: ['/'] })}
      />
    </ToastProvider>,
  );
const analytics = (overrides: Partial<WebsiteAnalytics> = {}): WebsiteAnalytics => ({
  enabled: true,
  arrivalContext: true,
  settings: { enabled: true, arrivalContext: true },
  problems: [],
  scriptUrl,
  environments: [
    {
      environment: 'production',
      trackingId: production,
      installed: false,
      lastEventAt: null,
      usage: usage(0),
      recent: [],
    },
    {
      environment: 'development',
      trackingId: development,
      installed: false,
      lastEventAt: null,
      usage: usage(0),
      recent: [],
    },
  ],
  ...overrides,
});

describe('the website’s Analytics panel', () => {
  it('gives the tracking code and says nothing has arrived yet', () => {
    render(<AnalyticsSection analytics={analytics()} />);
    const section = screen.getByRole('region', { name: 'Analytics' });
    expect(within(section).getByText('Not seen yet')).toBeVisible();
    // One tag, with no inline code, so a strict Content Security Policy allows it.
    expect(trackingSnippet(production, scriptUrl)).toBe(
      `<script async src="${scriptUrl}" data-tracking-id="${production}"></script>`,
    );
    expect(within(section).getByLabelText('Tracking code')).toHaveTextContent(
      trackingSnippet(production, scriptUrl),
    );
    expect(within(section).getAllByText('No events received recently.')).toHaveLength(1);
    expect(within(section).queryByText(/test tracking/i)).not.toBeInTheDocument();
    expect(within(section).getByText('Connect your consent tool')).toBeVisible();
    expect(within(section).getByText('What this collects')).toBeVisible();
  });

  it('shows events arriving, today’s use and why some were refused', () => {
    render(
      <AnalyticsSection
        analytics={analytics({
          environments: [
            {
              environment: 'production',
              trackingId: production,
              installed: true,
              lastEventAt: '2026-12-26T09:00:00.000Z',
              usage: usage(85_000, { origin: 4 }),
              recent: [
                {
                  at: '2026-12-26T09:00:00.000Z',
                  kind: 'page',
                  path: '/pricing',
                  channel: 'social',
                },
              ],
            },
          ],
        })}
      />,
    );
    expect(screen.getByText('Receiving events')).toBeVisible();
    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === 'P' &&
          element.textContent === '85,000 of 100,000 events today (UTC).',
      ),
    ).toBeVisible();
    expect(screen.getByText('Close to today’s analytics limit')).toBeVisible();
    expect(screen.getByText(/4 events not counted: from an address/)).toBeVisible();
    const recent = screen.getByRole('table', { name: 'Recent events' });
    expect(within(recent).getByRole('row', { name: /\/pricing/ })).toHaveTextContent('Social');
  });

  it('says when the limit is reached, that forms keep working', () => {
    const [first] = analytics().environments;
    render(
      <AnalyticsSection
        analytics={analytics({
          environments: [{ ...first!, installed: true, usage: usage(100_000, { quota: 20 }) }],
        })}
      />,
    );
    expect(screen.getByText('Today’s analytics limit is reached')).toBeVisible();
    expect(
      screen.getByText(/Forms keep working and every response is still received/),
    ).toBeVisible();
  });

  it('says exactly why analytics is off or can’t run, with the setting', () => {
    const { unmount } = render(
      <AnalyticsSection
        analytics={analytics({ enabled: false, scriptUrl: null, problems: ['switched_off'] })}
      />,
    );
    expect(screen.getByText('Analytics is switched off')).toBeVisible();
    expect(screen.getByText('ANALYTICS=off')).toBeVisible();
    expect(screen.queryByLabelText('Tracking code')).not.toBeInTheDocument();
    unmount();

    render(
      <AnalyticsSection
        analytics={analytics({ enabled: false, scriptUrl: null, problems: ['no_public_host'] })}
      />,
    );
    expect(screen.getByText('Analytics can’t run on this deployment')).toBeVisible();
    expect(screen.getByText('PUBLIC_ORIGIN is not set')).toBeVisible();
  });

  it('keeps the tracking code while saying what limits it', () => {
    render(
      <AnalyticsSection
        analytics={analytics({
          arrivalContext: false,
          problems: ['arrival_context_off', 'no_verified_domain'],
        })}
      />,
    );
    expect(screen.getByText('Campaign links aren’t recorded without consent')).toBeVisible();
    expect(screen.getByText('ANALYTICS_ARRIVAL_CONTEXT=off')).toBeVisible();
    expect(screen.getByText('Visits aren’t counted until the domain is verified')).toBeVisible();
    expect(screen.getByLabelText('Tracking code')).toBeInTheDocument();
  });

  it('lets owners switch the website’s analytics and arrival context; others only see them', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<AnalyticsSection analytics={analytics()} canChange />);
    expect(screen.getByText('Count visits on this website')).toBeVisible();
    await user.click(
      screen.getByRole('button', {
        name: 'Turn off: Record campaign links without analytics consent',
      }),
    );
    expect(await screen.findByText('saved true false')).toBeVisible();
    unmount();

    render(
      <AnalyticsSection
        analytics={analytics({
          enabled: false,
          settings: { enabled: false, arrivalContext: true },
          problems: ['website_analytics_off'],
        })}
      />,
    );
    expect(screen.getByText('Visits aren’t counted on this website')).toBeVisible();
    expect(screen.queryByRole('button', { name: /Turn on/ })).not.toBeInTheDocument();
  });
});
