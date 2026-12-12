import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppProviders } from '@/app-providers';
import { calendarDate, displayDate, toRecordRef } from '@/records/model';
import { recordService, resetRecordsPlaceholder } from '@/records/record-service';
import { setReminderChannel } from '@/reminders/notification-preferences';
import { routes } from '@/routes';

const renderAt = (path: string) => {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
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

const vehicleRegistration = () => {
  const record = recordService
    .snapshot()
    .records.find(({ name }) => name === 'Vehicle registration');
  if (!record) throw new Error('Sample record missing');
  return toRecordRef(record);
};

beforeEach(async () => {
  resetRecordsPlaceholder();
  await setReminderChannel('off');
});

describe('reminders', () => {
  it('opens from the sidebar and completes a reminder due today', async () => {
    const today = calendarDate(new Date());
    await recordService.saveReminder(vehicleRegistration(), today, 'Pay the renewal fee');
    const { user } = renderAt('/overview');

    const attention = within(await screen.findByRole('region', { name: 'Needs attention' }));
    expect(
      await attention.findByRole('link', { name: /vehicle registration.*pay the renewal fee/i }),
    ).toBeVisible();

    await user.click(
      within(screen.getByRole('navigation', { name: /main/i })).getByRole('link', {
        name: 'Reminders',
      }),
    );
    const todayGroup = within(await screen.findByRole('region', { name: 'Today' }));
    expect(todayGroup.getByRole('link', { name: 'Vehicle registration' })).toBeVisible();

    await user.click(
      todayGroup.getByRole('button', { name: `Complete reminder for ${displayDate(today)}` }),
    );
    expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument();
    await user.click(screen.getByText('Completed and dismissed'));
    expect(
      within(screen.getByRole('list', { name: 'Reminder history' })).getByText(
        'Vehicle registration',
      ),
    ).toBeVisible();
  });

  it('keeps email reminders off until the person opts in', async () => {
    const { user } = renderAt('/reminders');
    await user.click(await screen.findByRole('link', { name: 'Notification preferences' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Reminder notifications' }),
    ).toBeVisible();
    expect(screen.getByText(/^Off\. Reminders appear only in Nithly/)).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Change' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Email reminders' }));
    expect(dialog.getByText(/never includes record names, dates or notes/)).toBeVisible();
    await user.click(dialog.getByRole('radio', { name: 'On' }));
    await user.click(dialog.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Email reminders on')).toBeVisible();
    expect(screen.getByText(/^Email\. Messages say only that a reminder is due/)).toBeVisible();
  });
});
