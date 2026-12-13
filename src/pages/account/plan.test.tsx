import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, it, vi } from 'vitest';
import { AppProviders } from '@/app-providers';
import { demoAttachmentLimits } from '@/attachments/model';
import { demoPlans } from '@/billing/catalogue';
import { commercialStore } from '@/billing/commercial-store';
import { routes } from '@/routes';
import { alex, ALEX_ACCOUNT_ID, sessionFor } from '@/test/accounts';

const renderAt = (path: string, status: 'unlocked' | 'locked' = 'unlocked') => {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AppProviders initialSession={sessionFor(status)}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { router, user: userEvent.setup() };
};

it('reviews annual pricing, retries a failed checkout and shows the paid invoice', async () => {
  const { user } = renderAt('/account/plan');
  await screen.findByRole('heading', { level: 1, name: 'Plan and subscription' });
  await user.click(screen.getByRole('button', { name: 'Compare plans' }));
  await user.click(screen.getByRole('radio', { name: 'Annual' }));
  expect(screen.getByText(/costs \$10\.00 USD less/i)).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Review upgrade' }));
  const review = within(screen.getByRole('region', { name: 'Review upgrade' }));
  expect(review.getByText(/\$50\.00 USD per year/)).toBeVisible();
  await user.click(review.getByRole('button', { name: 'Simulate payment failure' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/demo payment failed/i);
  expect(commercialStore.resolve(ALEX_ACCOUNT_ID).plan).toBe('free');
  await user.click(screen.getByRole('button', { name: 'Confirm simulated payment' }));
  expect(await screen.findByText('Processing demo confirmation…')).toHaveAttribute(
    'role',
    'status',
  );
  expect(await screen.findByText('Your demo subscription was updated.')).toBeVisible();
  expect(commercialStore.resolve(ALEX_ACCOUNT_ID).plan).toBe('expanded');
  await user.click(screen.getByRole('button', { name: 'Payment methods and history' }));
  expect(screen.getByText('Upgrade · Failed')).toBeVisible();
  expect(screen.getByText('Upgrade · Paid')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Download demo invoice' })).toBeVisible();
}, 12_000);

it('keeps a quota-blocked draft in the queue through a contextual upgrade and explicit retry', async () => {
  const record = alex.records.snapshot().records.find(({ name }) => name === 'Travel passport');
  if (record?.kind !== 'document') throw new Error('Missing sample document');
  const temporary = new AbortController();
  const scope = alex.attachments.open(temporary.signal);
  vi.useFakeTimers();
  try {
    const transfers = Array.from(
      { length: demoPlans.free.storageBytes / demoAttachmentLimits.fileBytes },
      (_, index) =>
        scope.transfer(
          {
            id: `sample-${index}`,
            file: {
              name: `sample-${index}.pdf`,
              type: 'application/pdf',
              size: demoAttachmentLimits.fileBytes,
              lastModified: 0,
            },
            target: { kind: 'attach', document: record },
          },
          temporary.signal,
          () => undefined,
        ),
    );
    await vi.runAllTimersAsync();
    expect((await Promise.all(transfers)).every((result) => result.ok)).toBe(true);
  } finally {
    temporary.abort();
    vi.useRealTimers();
  }

  const { user } = renderAt('/documents/from-files');
  const files = await screen.findByLabelText('Choose files');
  const upload = new File(['demo'], 'Synthetic draft.txt', { type: 'text/plain' });
  await user.upload(files, upload);
  await user.click(screen.getByRole('button', { name: 'Create 1 document' }));
  await screen.findByText('This upload needs more storage');
  await user.click(await screen.findByRole('button', { name: 'Review plans' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Plan and storage options' }));
  await user.click(dialog.getByRole('button', { name: 'Review upgrade' }));
  await user.click(dialog.getByRole('button', { name: 'Confirm simulated payment' }));
  await dialog.findByText('Demo plan updated. Close this window to retry your upload.');
  await user.click(dialog.getByRole('button', { name: 'Close' }));
  expect(alex.records.snapshot().records.some(({ name }) => name === 'Synthetic draft')).toBe(
    false,
  );
  const retry = screen.getByRole('button', { name: 'Retry Synthetic draft.txt' });
  expect(screen.getByRole('button', { name: 'Review plans' })).toHaveFocus();
  await user.click(retry);
  expect(
    await screen.findByRole('link', { name: 'Open document' }, { timeout: 3_000 }),
  ).toBeVisible();
  expect(alex.records.snapshot().records.some(({ name }) => name === 'Synthetic draft')).toBe(true);
}, 15_000);

it('protects commercial details behind unlock', async () => {
  const { router } = renderAt('/account/plan', 'locked');
  await screen.findByRole('heading', { name: 'Unlock your vault' });
  expect(router.state.location.pathname).toBe('/unlock');
  expect(screen.queryByText('Demo payment method')).not.toBeInTheDocument();
});
