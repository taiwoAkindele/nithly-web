import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { supersede, ToastProvider, useToast } from './toast';

type Notify = ReturnType<typeof useToast>;

const renderToasts = (scope = { status: 'unlocked', account: 'acct-a' }) => {
  let notify: Notify | undefined;
  const Capture = () => {
    notify = useToast();
    return null;
  };
  const view = render(
    <ToastProvider scope={scope}>
      <Capture />
    </ToastProvider>,
  );
  const send = (...toasts: Parameters<Notify>[0][]) =>
    act(() => {
      for (const toast of toasts) notify?.(toast);
    });
  return { ...view, send };
};

const shown = () =>
  screen
    .queryAllByRole('status')
    .map((toast) => toast.textContent)
    .filter(Boolean);

describe('notifications', () => {
  it('shows one success at a time, replacing earlier successes', () => {
    const { send } = renderToasts();
    send(
      { title: 'Record saved', variant: 'success' },
      { title: 'Document linked', variant: 'success' },
      { title: 'Import finished', variant: 'info' },
    );
    expect(screen.getAllByText('Import finished').length).toBeGreaterThan(0);
    expect(screen.queryByText('Record saved')).not.toBeInTheDocument();
    expect(screen.queryByText('Document linked')).not.toBeInTheDocument();
    expect(shown().join(' ')).not.toMatch(/saved|linked/);
  });

  it('never closes an error because a newer notification arrived', () => {
    const { send } = renderToasts();
    send(
      { title: 'Upload failed', variant: 'danger' },
      { title: 'Record saved', variant: 'success' },
      { title: 'Share couldn’t be updated', variant: 'danger' },
      { title: 'Document linked', variant: 'success' },
    );
    expect(screen.getAllByText('Upload failed').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Share couldn’t be updated').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Document linked').length).toBeGreaterThan(0);
    expect(screen.queryByText('Record saved')).not.toBeInTheDocument();
  });

  it('keeps the latest closing notifications even when open errors come after them', () => {
    const toasts = [
      ...[1, 2, 3, 4].map((id) => ({
        id,
        title: `Saved ${id}`,
        variant: 'success' as const,
        open: false,
      })),
      ...[5, 6, 7].map((id) => ({
        id,
        title: `Failed ${id}`,
        variant: 'danger' as const,
        open: true,
      })),
    ];
    const next = supersede(toasts, { title: 'Saved again', variant: 'success' });
    expect(next.map(({ id }) => id)).toEqual([2, 3, 4, 5, 6, 7]);
  });

  it('drops every notification when the account changes', () => {
    const { send, rerender } = renderToasts();
    send({ title: 'Upload failed', variant: 'danger' }, { title: 'Saved', variant: 'success' });
    rerender(
      <ToastProvider scope={{ status: 'unlocked', account: 'acct-b' }}>{null}</ToastProvider>,
    );
    expect(screen.queryByText('Upload failed')).not.toBeInTheDocument();
    expect(screen.queryByText('Saved')).not.toBeInTheDocument();
  });
});
