import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AppProviders } from '@/app-providers';
import { routes } from '@/routes';
import { sessionFor } from '@/test/accounts';

const renderOverview = () => {
  const router = createMemoryRouter(routes, { initialEntries: ['/overview'] });
  const user = userEvent.setup();
  render(
    <AppProviders initialSession={sessionFor()}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { router, user };
};

describe('overview', () => {
  it('prioritizes retrieval and capture without placeholder statistics', async () => {
    renderOverview();
    await screen.findByRole('heading', { level: 1, name: 'Life Overview' });

    // One name for search: the prominent field on Home and the compact header icon.
    expect(
      within(screen.getByRole('main')).getByRole('button', { name: 'Search your records' }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('banner')).getByRole('button', { name: 'Search your records' }),
    ).toBeInTheDocument();
    // Both reminder previews share one link to Reminders.
    expect(await screen.findAllByRole('link', { name: 'All reminders' })).toHaveLength(1);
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
