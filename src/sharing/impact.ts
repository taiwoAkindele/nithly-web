import type { AccountId } from '@/accounts/directory';
import type { RecordRef } from '@/records/model';

/**
 * A small registry that lets the record, attachment and vault mutation
 * boundaries ask about sharing without loading the sharing service itself.
 * Every question is scoped to one account: an account sees only the shares
 * it issued.
 */
export type SharingTarget = Pick<RecordRef, 'id' | 'kind' | 'vaultId'> & {
  versions?: readonly string[];
};
export type SharingImpact = { token: string; shares: readonly { id: string; recipient: string }[] };

type ImpactReader = (accountId: AccountId, targets: readonly SharingTarget[]) => SharingImpact;

let lookup: ImpactReader | undefined;
let attention: ((accountId: AccountId) => boolean) | undefined;
let closeAccount: ((accountId: AccountId) => void) | undefined;

const none: SharingImpact = { token: '', shares: [] };

export const registerSharingImpact = (reader: ImpactReader) => {
  lookup = reader;
  return () => {
    if (lookup === reader) lookup = undefined;
  };
};
export const sharingImpact = (
  accountId: AccountId,
  targets: readonly SharingTarget[],
): SharingImpact => lookup?.(accountId, targets) ?? none;
export const matchesSharingImpact = (
  accountId: AccountId,
  targets: readonly SharingTarget[],
  expected = '',
) => sharingImpact(accountId, targets).token === expected;

export const registerSharingAttention = (read: (accountId: AccountId) => boolean) => {
  attention = read;
};
export const needsSharingAttention = (accountId: AccountId) => attention?.(accountId) ?? false;

export const registerAccountSharingClosure = (close: (accountId: AccountId) => void) => {
  closeAccount = close;
};
/** Ends every share issued by or to the account, and its contacts and invitations. */
export const closeAccountSharing = (accountId: AccountId) => closeAccount?.(accountId);
