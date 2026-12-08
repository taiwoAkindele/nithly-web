export const CLIPBOARD_CLEAR_SECONDS = 30;

let clearTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Copies one value on a user action, then empties the clipboard after
 * CLIPBOARD_CLEAR_SECONDS. Clearing is best effort (SEC §05): the browser may
 * refuse when the page is not focused, and clipboard history keeps its copy.
 */
export const copyThenClear = async (value: string): Promise<void> => {
  await navigator.clipboard.writeText(value);

  if (clearTimer !== undefined) clearTimeout(clearTimer);
  clearTimer = setTimeout(() => {
    clearTimer = undefined;
    void navigator.clipboard?.writeText('').catch(() => undefined);
  }, CLIPBOARD_CLEAR_SECONDS * 1000);
};
