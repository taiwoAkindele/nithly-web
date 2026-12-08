import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLIPBOARD_CLEAR_SECONDS, copyThenClear } from './clipboard';

/** jsdom has no clipboard of its own. */
const stubClipboard = () => {
  const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue();
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  return writeText;
};

afterEach(() => {
  vi.useRealTimers();
});

describe('copyThenClear', () => {
  it('copies the value, then empties the clipboard after the set time', async () => {
    vi.useFakeTimers();
    const writeText = stubClipboard();

    await copyThenClear('sample-value');
    expect(writeText).toHaveBeenLastCalledWith('sample-value');

    await vi.advanceTimersByTimeAsync(CLIPBOARD_CLEAR_SECONDS * 1000 - 1);
    expect(writeText).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(writeText).toHaveBeenLastCalledWith('');
  });

  it('restarts the wait when something else is copied', async () => {
    vi.useFakeTimers();
    const writeText = stubClipboard();

    await copyThenClear('first');
    await vi.advanceTimersByTimeAsync(20_000);
    await copyThenClear('second');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(writeText).toHaveBeenLastCalledWith('second');

    await vi.advanceTimersByTimeAsync(10_000);
    expect(writeText).toHaveBeenLastCalledWith('');
  });
});
