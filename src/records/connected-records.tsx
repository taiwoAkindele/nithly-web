import * as React from 'react';
import { useVaultData } from '@/vault/vault-data';
import { reviewPasswords } from '@/vault/password-health';
import { recordCatalog, type RecordKind } from './model';
import { useRecordService } from '@/accounts/workspace-provider';
import type { RecordService } from './record-service';

type ConnectedRecords = {
  data: ReturnType<RecordService['snapshot']>;
  catalog: ReturnType<typeof recordCatalog>;
  ready: boolean;
  failed: boolean;
  passwordFindings: ReturnType<typeof reviewPasswords>;
};

const RecordContext = React.createContext<ConnectedRecords | null>(null);

/** The catalog exists only inside the unlocked shell. Lock unmounts the catalog and search UI. */
export const ConnectedRecordsProvider = ({ children }: { children: React.ReactNode }) => {
  const { vaults, items, failed } = useVaultData();
  const recordService = useRecordService();
  const data = React.useSyncExternalStore(recordService.subscribe, recordService.snapshot);
  const catalog = React.useMemo(
    () => recordCatalog(vaults ?? [], items ?? [], data.records),
    [vaults, items, data.records],
  );
  const passwordFindings = React.useMemo(
    () => reviewPasswords(vaults ?? [], items ?? []),
    [vaults, items],
  );

  return (
    <RecordContext.Provider
      value={{ data, catalog, failed, passwordFindings, ready: !!vaults && !!items }}
    >
      {children}
    </RecordContext.Provider>
  );
};

export const useConnectedRecords = () => {
  const context = React.useContext(RecordContext);
  if (!context) throw new Error('useConnectedRecords needs the unlocked record provider');
  return context;
};

export const useRecordVisit = (
  kind: RecordKind,
  id: string | undefined,
  vaultId: string | undefined,
) => {
  const recordService = useRecordService();
  React.useEffect(() => {
    if (id && vaultId) recordService.visit({ kind, id, vaultId });
  }, [recordService, kind, id, vaultId]);
};
