import { ALEX_ACCOUNT_ID, CASEY_ACCOUNT_ID, type AccountId } from '@/accounts/directory';
import { benchDataset } from '@/bench/dataset';
import type { LifeRecord } from '@/records/model';

export const dataset = benchDataset();
export const ownedRecords = dataset.records.map((record, index) =>
  index === 0 ? { ...record, name: `${record.name} joint snapshot` } : record,
);
const caseyVault = { id: 'audit-received', name: 'Audit incoming sources' };
export const receivedSources: LifeRecord[] = Array.from({ length: 5_000 }, (_, index) => ({
  kind: 'document',
  id: `audit-received-${index}`,
  vaultId: caseyVault.id,
  name:
    index === 0
      ? 'Audit revocation beacon'
      : `Audit received policy ${index}${index <= 20 ? ' joint snapshot' : ''}`,
  category: 'Audit document',
}));

/** Build-time fixture provider with no registry or sharing-service dependency. */
export const auditSeed = (accountId: AccountId) => {
  if (accountId === ALEX_ACCOUNT_ID)
    return {
      vaults: dataset.vaults,
      items: dataset.items,
      records: { records: ownedRecords, links: [] },
    };
  if (accountId === CASEY_ACCOUNT_ID)
    return { vaults: [caseyVault], items: [], records: { records: receivedSources, links: [] } };
};
