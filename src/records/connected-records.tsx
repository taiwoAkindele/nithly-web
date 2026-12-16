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
  projections: Projections;
};

/**
 * Derived views that several pages of this unlocked session share, such as the
 * maintenance view on Home and Reminders. Each name keeps only its latest value
 * and reuses it while every input is the same object, so any change to an
 * input recomputes it. The store belongs to one account's record service and
 * is dropped with it: locking unmounts the provider, and another account gets
 * a new store, so no account's view is ever kept for another.
 */
export type Projections = {
  remember: <T>(name: string, inputs: readonly unknown[], compute: () => T) => T;
};

export const createProjections = (): Projections => {
  const latest = new Map<string, { inputs: readonly unknown[]; value: unknown }>();
  return {
    remember: <T,>(name: string, inputs: readonly unknown[], compute: () => T): T => {
      const cached = latest.get(name);
      if (
        cached &&
        cached.inputs.length === inputs.length &&
        cached.inputs.every((input, index) => Object.is(input, inputs[index]))
      )
        return cached.value as T;
      const value = compute();
      latest.set(name, { inputs, value });
      return value;
    },
  };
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
  // One store per account's record service: a different account never sees this one.
  const [owned, setOwned] = React.useState(() => ({
    recordService,
    projections: createProjections(),
  }));
  if (owned.recordService !== recordService)
    setOwned({ recordService, projections: createProjections() });
  const { projections } = owned;
  const passwordFindings = React.useMemo(
    () => reviewPasswords(vaults ?? [], items ?? []),
    [vaults, items],
  );

  return (
    <RecordContext.Provider
      value={{ data, catalog, failed, passwordFindings, projections, ready: !!vaults && !!items }}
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
