import * as React from 'react';
import { useAccountService } from '@/account/use-account-service';
import { directory, type ReminderChannel } from '@/accounts/directory';
import { useSignedIn } from '@/auth/session';

/**
 * Reminder delivery preference, one per account, kept with the account's settings.
 * Background delivery needs the Reminder and Notification Privacy Specification
 * (IMPLEMENTATION-PLAN M05), so this stays in memory and sends nothing. Email stays
 * opt-in: it starts off.
 */
export type { ReminderChannel } from '@/accounts/directory';

export const reminderChannelLabels: Record<ReminderChannel, string> = {
  off: 'Off',
  email: 'On',
};

export const isReminderChannel = (value: string): value is ReminderChannel =>
  Object.hasOwn(reminderChannelLabels, value);

/** The signed-in account's reminder channel. */
export const useReminderChannel = (): ReminderChannel => {
  const { accountId } = useSignedIn();
  return React.useSyncExternalStore(
    directory.subscribe,
    () => directory.settings(accountId)?.reminderChannel ?? 'off',
  );
};

/** Saves the signed-in account's reminder channel. Resolves whether it was saved. */
export const useSetReminderChannel = () => {
  const accountService = useAccountService();
  return React.useCallback(
    async (next: ReminderChannel) => (await accountService.setReminderChannel(next)).ok,
    [accountService],
  );
};

export const reminderEmailPreview = {
  subject: 'Nithly reminder',
  message: 'A reminder is due. Open Nithly to review it.',
};

export const simulateReminderEmail = (
  signal: AbortSignal | undefined,
  channel: ReminderChannel,
  outcome: 'delivered' | 'failed',
) => (signal?.aborted === false && channel === 'email' ? outcome : 'unavailable');
