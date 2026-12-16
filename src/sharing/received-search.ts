import { recordKey, recordLabels, type RecordSummary } from '@/records/model';
import type { SharingService } from './sharing-service';

export type ReceivedEntry = ReturnType<SharingService['receivedIndex']>[number];

/** The group received results appear under, next to the account's own vaults. */
export const SHARED_GROUP = { id: 'shared-with-me', name: 'Shared with me' } as const;

/**
 * Ranks what others shared with this account like owned records: exact title,
 * then title prefix, then the title containing it, then a category or type match. Callers pass
 * a fresh `receivedIndex`, which has already re-checked revocation and expiry.
 * One pass into four buckets keeps the order of a stable sort without sorting
 * every match. Sender names are never searched or returned.
 */
export const searchReceived = (
  index: readonly ReceivedEntry[],
  query: string,
  rejected: ReadonlySet<string>,
  limit: number,
): { records: RecordSummary[]; total: number } => {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return { records: [], total: 0 };
  const buckets: [RecordSummary[], RecordSummary[], RecordSummary[], RecordSummary[]] = [
    [],
    [],
    [],
    [],
  ];
  for (const entry of index) {
    const ref = { id: entry.id, vaultId: entry.shareId, kind: entry.kind };
    if (rejected.has(recordKey(ref))) continue;
    const searchText = [entry.title, entry.category, recordLabels[entry.kind]]
      .join(' ')
      .toLocaleLowerCase();
    if (!searchText.includes(needle)) continue;
    const title = entry.title.toLocaleLowerCase();
    const rank =
      title === needle ? 0 : title.startsWith(needle) ? 1 : title.includes(needle) ? 2 : 3;
    buckets[rank].push({
      ref,
      name: entry.title,
      presentation: entry.kind,
      category: entry.category,
      received: true,
      tags: [],
      vaultName: SHARED_GROUP.name,
      searchText,
    });
  }
  const matches = buckets.flat();
  return { records: matches.slice(0, Math.max(0, limit)), total: matches.length };
};
