import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SecretField } from './secret-field';

const VALUE = 'sample-Tq7#vLm2!pR';

describe('SecretField', () => {
  it('is masked by default and never puts the value in the page', () => {
    const { container } = render(<SecretField label="Email password" value={VALUE} />);
    expect(container.textContent).not.toContain(VALUE);
    expect(screen.getByLabelText('Email password, hidden')).toBeInTheDocument();
  });

  it('reveals only on user action, and hides again', async () => {
    const user = userEvent.setup();
    render(<SecretField label="Email password" value={VALUE} />);
    await user.click(screen.getByRole('button', { name: 'Show Email password' }));
    expect(screen.getByText(VALUE)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Hide Email password' }));
    expect(screen.queryByText(VALUE)).not.toBeInTheDocument();
  });

  it('re-masks when the tab is hidden', async () => {
    const user = userEvent.setup();
    render(<SecretField label="Email password" value={VALUE} />);
    await user.click(screen.getByRole('button', { name: 'Show Email password' }));
    const spy = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(screen.queryByText(VALUE)).not.toBeInTheDocument();
    spy.mockRestore();
  });

  it('copies on request and announces it without the value', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    const { container } = render(<SecretField label="Email password" value={VALUE} />);
    await user.click(screen.getByRole('button', { name: 'Copy Email password' }));
    expect(writeText).toHaveBeenCalledWith(VALUE);
    expect(screen.getByRole('status')).toHaveTextContent('Email password copied');
    expect(container.textContent).not.toContain(VALUE);
  });
});
