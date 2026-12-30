import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rolePermissions, type ConversionReport } from '@/api/contracts/contracts';
import { apiOrigin } from '@/test/api-origin';
import { marketingRoutes } from '@/app/routes';
import { periodProblem } from './report-period';
import { readReportView, reportQueryFor } from './reports';

const orgId = '5ff15230-7d12-4e30-a244-65d89a40ade9';
const mainSite = '0b0e5a8c-4f43-4c55-9d3e-6a1f2d3c4b5a';
const oldSite = '1c1f6b9d-5a54-4d66-8e3f-7b2a3e4d5c6b';
const contactForm = '9a2c5f13-7d6e-4b8a-a1c2-3d4e5f6a7b8c';
const owner = {
  id: orgId,
  name: 'Riverbend Studio',
  role: 'owner',
  permissions: [...rolePermissions.owner],
};
const member = { ...owner, role: 'member', permissions: [...rolePermissions.member] };
const profile = {
  id: '7332d68e-ff50-4182-99c9-cfe7111a07ae',
  email: 'owner@example.com',
  firstName: 'Ada',
  lastName: 'Obi',
  emailVerifiedAt: '2026-12-01T00:00:00.000Z',
  canChangePassword: true,
};
const reportPath = `${apiOrigin}/api/v1/organizations/${orgId}/reports/conversions`;

const report = (overrides: Partial<ConversionReport> = {}): ConversionReport => ({
  timeZone: 'Africa/Lagos',
  from: '2026-12-20',
  to: '2026-12-22',
  interval: 'day',
  total: 4,
  series: [
    { start: '2026-12-20', count: 1 },
    { start: '2026-12-21', count: 0 },
    { start: '2026-12-22', count: 3 },
  ],
  byWebsite: [
    { id: mainSite, name: 'Lagos Shop', archived: false, count: 3 },
    { id: oldSite, name: 'Old Shop', archived: true, count: 1 },
  ],
  otherWebsites: 0,
  byForm: [{ id: contactForm, name: 'Contact us', websiteId: mainSite, archived: false, count: 4 }],
  otherForms: 0,
  bySource: [
    { source: 'hosted', count: 2 },
    { source: 'api', count: 1 },
    { source: 'unknown', count: 1 },
  ],
  websites: [
    { id: mainSite, name: 'Lagos Shop', archived: false },
    { id: oldSite, name: 'Old Shop', archived: true },
  ],
  ...overrides,
});

type Handler = (url: URL, init: RequestInit | undefined) => Response | undefined;

/** The signed-in shell plus one workspace; `handle` answers the feature's requests. */
const api = (workspace: typeof owner, handle: Handler) =>
  vi.fn<typeof globalThis.fetch>(async (input, init) => {
    const url = new URL(String(input));
    const answer = handle(url, init);
    if (answer) return answer;
    switch (`${url.origin}${url.pathname}`) {
      case `${apiOrigin}/api/v1/account/profile`:
        return Response.json(profile);
      case `${apiOrigin}/api/v1/account/workspace-preference`:
        return Response.json({ organizationId: orgId });
      case `${apiOrigin}/api/v1/organizations`:
        return Response.json([workspace]);
      case `${apiOrigin}/api/v1/organizations/${orgId}`:
        return Response.json(workspace);
      case `${apiOrigin}/api/v1/organizations/${orgId}/seats`:
        return Response.json({ limit: 5, occupied: 1, reserved: 0, available: 4 });
      default:
        throw new Error(`Unexpected request ${init?.method ?? 'GET'} ${String(input)}`);
    }
  });

const open = (path: string, fetch: typeof globalThis.fetch) => {
  vi.stubGlobal('fetch', fetch);
  const router = createMemoryRouter(marketingRoutes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return { user: userEvent.setup(), router };
};

/** The report queries sent, in order. */
const reads = (fetch: ReturnType<typeof api>) =>
  fetch.mock.calls
    .map(([input]) => new URL(String(input)))
    .filter((url) => `${url.origin}${url.pathname}` === reportPath)
    .map((url) => Object.fromEntries(url.searchParams));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('report filters', () => {
  it('read the address, falling back to the last 30 days', () => {
    const view = (search: string) => readReportView(new URLSearchParams(search));
    expect(reportQueryFor(view(''))).toEqual({ days: 30 });
    expect(reportQueryFor(view('period=7&websiteId=nonsense'))).toEqual({ days: 7 });
    expect(reportQueryFor(view(`period=365&websiteId=${mainSite}`))).toEqual({
      days: 365,
      websiteId: mainSite,
    });
    expect(reportQueryFor(view('period=custom&from=2026-12-01&to=2026-12-07'))).toEqual({
      from: '2026-12-01',
      to: '2026-12-07',
    });
    // Custom dates come only with the custom period, and only both together.
    expect(reportQueryFor(view('from=2026-12-01&to=2026-12-07'))).toEqual({ days: 30 });
    expect(reportQueryFor(view('period=custom&from=2026-12-01'))).toEqual({});
  });

  it('explain what is wrong with custom dates', () => {
    expect(periodProblem('', '2026-12-01')).toBe('Choose a start and an end date.');
    expect(periodProblem('2026-12-07', '2026-12-01')).toBe(
      'The end date is before the start date.',
    );
    expect(periodProblem('2026-01-01', '2027-01-01')).toBeNull();
    expect(periodProblem('2026-01-01', '2027-01-02')).toBe('Choose a period of at most a year.');
  });
});

describe('reports page', () => {
  it('shows the total, the trend as a chart and a table, and the breakdowns', async () => {
    const fetch = api(member, (url) =>
      url.pathname.endsWith('/reports/conversions') ? Response.json(report()) : undefined,
    );
    open(`/organizations/${orgId}/reports`, fetch);
    await screen.findByRole('heading', { level: 1, name: 'Reports' });
    expect(screen.getByRole('link', { name: 'Reports' })).toHaveAttribute('aria-current', 'page');
    expect(reads(fetch)).toEqual([{ days: '30' }]);
    expect(screen.getByText('4 conversions')).toBeVisible();
    expect(
      screen.getByText(/Days run midnight to midnight in the Africa\/Lagos time zone/),
    ).toBeVisible();
    // Members can't change the time zone.
    expect(screen.queryByRole('link', { name: 'Change time zone' })).not.toBeInTheDocument();

    const days = screen.getByRole('table', { name: 'Day', hidden: true });
    expect(
      within(days)
        .getAllByRole('row', { hidden: true })
        .slice(1)
        .map((row) => row.textContent),
    ).toEqual([
      // Labels follow the reader's locale; the counts stay beside them.
      expect.stringMatching(/20\D*1$/u),
      expect.stringMatching(/21\D*0$/u),
      expect.stringMatching(/22\D*3$/u),
    ]);
    const forms = screen.getByRole('table', { name: 'Form' });
    expect(within(forms).getByRole('link', { name: 'Contact us' })).toHaveAttribute(
      'href',
      `/organizations/${orgId}/forms/${contactForm}`,
    );
    expect(within(forms).getByText('Lagos Shop')).toBeVisible();
    const websites = screen.getByRole('table', { name: 'Website' });
    expect(within(websites).getByRole('row', { name: /Old Shop/ })).toHaveTextContent('Archived');
    const sources = screen.getByRole('table', { name: 'Entry point' });
    expect(
      within(sources)
        .getAllByRole('row')
        .slice(1)
        .map((row) => row.textContent),
    ).toEqual(['Hosted page2', 'API1', 'Not recorded1']);
  });

  it('keeps its filters in the address and asks the server again', async () => {
    const fetch = api(owner, (url) =>
      url.pathname.endsWith('/reports/conversions') ? Response.json(report()) : undefined,
    );
    const { user, router } = open(`/organizations/${orgId}/reports`, fetch);
    await screen.findByText('4 conversions');
    expect(screen.getByRole('link', { name: 'Change time zone' })).toHaveAttribute(
      'href',
      `/organizations/${orgId}/settings/general`,
    );

    await user.click(screen.getByRole('combobox', { name: 'Period' }));
    await user.click(await screen.findByRole('option', { name: 'Last 7 days' }));
    await vi.waitFor(() => expect(reads(fetch).at(-1)).toEqual({ days: '7' }));
    expect(router.state.location.search).toBe('?period=7');

    await user.click(screen.getByRole('combobox', { name: 'Filter by website' }));
    await user.click(await screen.findByRole('option', { name: 'Old Shop (archived)' }));
    await vi.waitFor(() => expect(reads(fetch).at(-1)).toEqual({ days: '7', websiteId: oldSite }));

    await user.click(screen.getByRole('combobox', { name: 'Period' }));
    await user.click(await screen.findByRole('option', { name: 'Custom period' }));
    await screen.findByText('Choose a start and an end date to see that period.');
    const custom = screen.getByRole('form', { name: 'Custom period' });
    const [from, to] = within(custom).getAllByLabelText(/From|To/);
    await user.type(from!, '2026-12-07');
    await user.type(to!, '2026-12-01');
    await user.click(within(custom).getByRole('button', { name: 'Show period' }));
    expect(await within(custom).findByText('The end date is before the start date.')).toBeVisible();
    await user.clear(to!);
    await user.type(to!, '2026-12-14');
    await user.click(within(custom).getByRole('button', { name: 'Show period' }));
    await vi.waitFor(() =>
      expect(reads(fetch).at(-1)).toEqual({
        from: '2026-12-07',
        to: '2026-12-14',
        websiteId: oldSite,
      }),
    );
  });

  it('says what to do when nothing was counted, and offers a retry when the report fails', async () => {
    let failing = false;
    const fetch = api(owner, (url) => {
      if (!url.pathname.endsWith('/reports/conversions')) return undefined;
      if (failing) {
        return Response.json(
          { code: 'unavailable', message: 'Reports are unavailable right now.', requestId: 'r' },
          { status: 503 },
        );
      }
      return Response.json(
        report({
          total: 0,
          series: [{ start: '2026-12-20', count: 0 }],
          byWebsite: [],
          byForm: [],
          bySource: [],
          websites: [],
        }),
      );
    });
    open(`/organizations/${orgId}/reports`, fetch);
    expect(await screen.findByText('No conversions yet')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Go to websites' })).toHaveAttribute(
      'href',
      `/organizations/${orgId}/websites`,
    );
    cleanup();

    failing = true;
    const { user } = open(`/organizations/${orgId}/reports`, fetch);
    expect(await screen.findByRole('alert')).toBeVisible();
    failing = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No conversions yet')).toBeVisible();
  });
});

describe('reports elsewhere', () => {
  it('Home shows the last 30 days and links to Reports, and opens without them', async () => {
    let available = true;
    const fetch = api(member, (url) => {
      if (url.pathname.endsWith('/reports/conversions')) {
        if (!available) throw new TypeError('Network error');
        return Response.json(report({ total: 12 }));
      }
      if (url.pathname.endsWith('/websites')) {
        return Response.json({
          items: [],
          total: 0,
          page: 1,
          pageSize: 20,
          usage: { limit: 10, active: 0, available: 10 },
        });
      }
      return undefined;
    });
    open(`/organizations/${orgId}`, fetch);
    const section = await screen.findByRole('region', { name: 'Conversions' });
    expect(section).toHaveTextContent('12 in the last 30 days');
    expect(within(section).getByRole('link', { name: 'View reports' })).toHaveAttribute(
      'href',
      `/organizations/${orgId}/reports`,
    );
    expect(reads(fetch)).toEqual([{ days: '30' }]);
    cleanup();

    available = false;
    open(`/organizations/${orgId}`, fetch);
    await screen.findByRole('heading', { level: 1, name: 'Riverbend Studio' });
    expect(screen.queryByRole('region', { name: 'Conversions' })).not.toBeInTheDocument();
  });

  it('lets owners change the reporting time zone in General; members only read it', async () => {
    let timeZone = 'Africa/Lagos';
    const settingsPath = `/api/v1/organizations/${orgId}/reporting-settings`;
    const workspace = { ...owner };
    const fetch = api(workspace, (url, init) => {
      if (url.pathname !== settingsPath) return undefined;
      if (init?.method === 'PUT') {
        timeZone = (JSON.parse(String(init.body)) as { reportingTimeZone: string })
          .reportingTimeZone;
      }
      return Response.json({ reportingTimeZone: timeZone });
    });
    const { user } = open(`/organizations/${orgId}/settings/general`, fetch);
    await screen.findByRole('heading', { name: 'General' });
    expect(screen.getByText('Africa/Lagos')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Change' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reporting time zone' });
    await user.click(within(dialog).getByRole('combobox', { name: 'Time zone' }));
    await user.click(await screen.findByRole('option', { name: 'Africa/Accra' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save time zone' }));
    // The list holds every time zone, so this step is slow while other test files run.
    expect(
      await screen.findByText('Reporting time zone saved.', undefined, { timeout: 10_000 }),
    ).toBeVisible();
    expect(timeZone).toBe('Africa/Accra');
    expect(await screen.findByText('Africa/Accra')).toBeVisible();
    cleanup();

    Object.assign(workspace, member);
    open(`/organizations/${orgId}/settings/general`, fetch);
    await screen.findByRole('heading', { name: 'General' });
    expect(screen.getByText('Africa/Accra')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Change' })).not.toBeInTheDocument();
    // The time zone list holds every zone the platform knows (over 400 options).
  }, 15_000);
});
