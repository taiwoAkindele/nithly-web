import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetAccountPlaceholder } from '@/account/account-service';
import { AppProviders } from '@/app-providers';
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

beforeEach(resetAccountPlaceholder);

describe('overview', () => {
  it('has one New vault action and no quick actions', async () => {
    renderOverview();
    await screen.findByRole('heading', { level: 1, name: /^overview$/i });

    expect(screen.getAllByRole('link', { name: /new vault/i })).toHaveLength(1);
    expect(screen.queryByRole('heading', { name: /quick actions/i })).not.toBeInTheDocument();
  });

  it('invites people from the People card', async () => {
    const { router, user } = renderOverview();
    const title = await screen.findByRole('heading', { level: 2, name: 'People' });
    const card = title.closest('[data-slot="card"]');
    if (!(card instanceof HTMLElement)) throw new Error('People card not found');

    expect(within(card).getByText('3 people, 1 invite pending.')).toBeInTheDocument();
    await user.click(within(card).getByRole('link', { name: /invite someone/i }));
    expect(router.state.location.pathname).toBe('/people');
  });
});
