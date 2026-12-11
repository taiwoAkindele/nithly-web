import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppProviders } from '@/app-providers';
import { resetRecordsPlaceholder } from '@/records/record-service';
import { routes } from '@/routes';

const renderOverview = () => {
  const router = createMemoryRouter(routes, { initialEntries: ['/overview'] });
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

beforeEach(resetRecordsPlaceholder);

describe('overview', () => {
  it('prioritizes retrieval and capture without placeholder statistics', async () => {
    renderOverview();
    await screen.findByRole('heading', { level: 1, name: 'Life Overview' });

    expect(screen.getByRole('button', { name: 'Search your records' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add document' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add asset' })).toBeInTheDocument();
    expect(screen.queryByText(/weak passwords/i)).not.toBeInTheDocument();
  });

  it('separates expired documents and future dates and opens the source record', async () => {
    const { user } = renderOverview();
    const attention = within(await screen.findByRole('region', { name: 'Needs attention' }));
    const upcoming = within(screen.getByRole('region', { name: 'Upcoming' }));
    expect(
      await attention.findByRole('link', { name: /travel passport.*expired/i }),
    ).toBeInTheDocument();
    expect(upcoming.queryByRole('link', { name: /travel passport/i })).not.toBeInTheDocument();
    await user.click(upcoming.getByRole('link', { name: /vehicle registration.*expires/i }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Vehicle registration' }),
    ).toBeInTheDocument();
  });
});
