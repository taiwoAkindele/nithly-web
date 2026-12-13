import type { RecordRef } from '@/records/model';

export type SharingTarget = Pick<RecordRef, 'id' | 'kind' | 'vaultId'> & {
  versions?: readonly string[];
};
export type SharingImpact = { token: string; shares: readonly { id: string; recipient: string }[] };

let lookup: ((targets: readonly SharingTarget[]) => SharingImpact) | undefined;
let attention: (() => boolean) | undefined;
let closeOwnerSharing: (() => void) | undefined;
export const registerSharingImpact = (reader: typeof lookup) => {
  lookup = reader;
  return () => {
    if (lookup === reader) lookup = undefined;
  };
};
export const sharingImpact = (targets: readonly SharingTarget[]): SharingImpact =>
  lookup?.(targets) ?? { token: '', shares: [] };
export const matchesSharingImpact = (targets: readonly SharingTarget[], expected = '') =>
  sharingImpact(targets).token === expected;

export const registerSharingAttention = (read: () => boolean) => {
  attention = read;
};
export const needsSharingAttention = () => attention?.() ?? false;

export const registerOwnerSharingClosure = (close: () => void) => {
  closeOwnerSharing = close;
};
export const withdrawOwnerSharing = () => closeOwnerSharing?.();
