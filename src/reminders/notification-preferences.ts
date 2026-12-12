import * as React from 'react';

/**
 * Reminder delivery preference for the demo workspace. Background delivery needs the
 * Reminder and Notification Privacy Specification (IMPLEMENTATION-PLAN M05), so this
 * stays in memory and sends nothing. Email stays opt-in: it starts off.
 */
export type ReminderChannel = 'off' | 'email';

export const reminderChannelLabels: Record<ReminderChannel, string> = {
  off: 'Off',
  email: 'On',
};

export const isReminderChannel = (value: string): value is ReminderChannel =>
  Object.hasOwn(reminderChannelLabels, value);

let channel: ReminderChannel = 'off';
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const snapshot = () => channel;

export const setReminderChannel = async (next: ReminderChannel) => {
  channel = next;
  for (const listener of listeners) listener();
  return true;
};

export const useReminderChannel = () => React.useSyncExternalStore(subscribe, snapshot);

export const reminderEmailPreview = {
  subject: 'Nithly reminder',
  message: 'A reminder is due. Open Nithly to review it.',
};

export const simulateReminderEmail = (
  signal: AbortSignal | undefined,
  outcome: 'delivered' | 'failed',
) => (signal?.aborted === false && channel === 'email' ? outcome : 'unavailable');
