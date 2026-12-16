import type { AccountId } from '@/accounts/directory';
import type { ShareStatus } from './model';

/**
 * Synthetic safeguards for the in-memory sharing demo. They are not commercial
 * limits, and Step 4 replaces them with server-side quotas. Each counts only
 * what one account owns or issued and that is still in effect, so one account
 * never uses up another's room, and no history is deleted to make space:
 * - contacts: the owner's designations;
 * - invitations: the issuer's pending, unexpired invitations;
 * - shares: the issuer's shares that are active, partial or awaiting
 *   verification (expired, revoked, moved and deleted shares stay as history);
 * - operation receipts: the most recent RECEIPTS_PER_ACCOUNT per account.
 */
export const SHARING_LIMIT = 200;
export const RECEIPTS_PER_ACCOUNT = SHARING_LIMIT * 2;

const inEffect: ReadonlySet<ShareStatus> = new Set(['active', 'partial', 'verification required']);

/** Whether a share still counts against its issuer. */
export const countsAgainstIssuer = (status: ShareStatus) => inEffect.has(status);

/** True when adding one more would pass the limit. */
export const atLimit = <T>(values: Iterable<T>, counts: (value: T) => boolean) => {
  let count = 0;
  for (const value of values) if (counts(value) && ++count >= SHARING_LIMIT) return true;
  return false;
};

/** The receipt to forget before recording a new one for this account, if its room is full. */
export const receiptToEvict = (keys: Iterable<string>, accountId: AccountId) => {
  const prefix = accountId + '/';
  let oldest: string | undefined;
  let count = 0;
  for (const key of keys)
    if (key.startsWith(prefix)) {
      oldest ??= key;
      count += 1;
    }
  return count >= RECEIPTS_PER_ACCOUNT ? oldest : undefined;
};
