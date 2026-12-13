import * as React from 'react';
import { useWorkspace } from '@/accounts/workspace-provider';
import { matchesQuery } from '@/records/model';
import type { ItemDraft, ItemResult, VaultItem } from './item-service';
import type { Vault, VaultResult } from './vault-service';

type VaultData = {
  /** Undefined while loading. */
  vaults: Vault[] | undefined;
  items: VaultItem[] | undefined;
  failed: boolean;
  createVault: (name: string) => Promise<VaultResult<Vault>>;
  renameVault: (id: string, name: string) => Promise<VaultResult<Vault>>;
  deleteVault: (id: string, confirmedSharing?: string) => Promise<VaultResult>;
  saveItem: (draft: ItemDraft) => Promise<ItemResult<VaultItem>>;
  deleteItem: (id: string) => Promise<ItemResult>;
  moveItem: (id: string, vaultId: string) => Promise<ItemResult<VaultItem>>;
};

const VaultDataContext = React.createContext<VaultData | null>(null);

const replaceIn = <T extends { id: string }>(list: T[] | undefined, next: T): T[] => {
  const current = list ?? [];
  return current.some((entry) => entry.id === next.id)
    ? current.map((entry) => (entry.id === next.id ? next : entry))
    : [...current, next];
};

/**
 * Holds the unlocked vaults and items in memory, and only while the vault is
 * unlocked. It sits inside the unlocked app shell, so locking unmounts it and
 * everything decrypted is dropped (SEC §03). Nothing goes into browser storage
 * or a query cache.
 */
export const VaultDataProvider = ({ children }: { children: React.ReactNode }) => {
  const {
    vaults: vaultService,
    items: itemService,
    records: recordService,
    matchesImpact,
  } = useWorkspace();
  const [vaults, setVaults] = React.useState<Vault[]>();
  const [items, setItems] = React.useState<VaultItem[]>();
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    void Promise.all([vaultService.listVaults(), itemService.listItems()]).then(
      ([vaultResult, itemResult]) => {
        if (cancelled) return;
        if (!vaultResult.ok || !itemResult.ok) {
          setFailed(true);
          return;
        }
        setFailed(false);
        setVaults(vaultResult.value);
        setItems(itemResult.value);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [vaultService, itemService]);

  const createVault = React.useCallback(
    async (name: string) => {
      const result = await vaultService.createVault(name);
      if (result.ok) setVaults((current) => replaceIn(current, result.value));
      return result;
    },
    [vaultService],
  );

  const renameVault = React.useCallback(
    async (id: string, name: string) => {
      const result = await vaultService.renameVault(id, name);
      if (result.ok) setVaults((current) => replaceIn(current, result.value));
      return result;
    },
    [vaultService],
  );

  const deleteVault = React.useCallback(
    async (id: string, confirmedSharing?: string): Promise<VaultResult> => {
      if (
        !matchesImpact(
          recordService.snapshot().records.filter(({ vaultId }) => vaultId === id),
          confirmedSharing,
        )
      )
        return { ok: false, error: 'unavailable' };
      const result = await vaultService.deleteVault(id);
      if (result.ok) {
        recordService.discardVault(id);
        setVaults((current = []) => current.filter((vault) => vault.id !== id));
        setItems((current = []) => current.filter((item) => item.vaultId !== id));
      }
      return result;
    },
    [vaultService, recordService, matchesImpact],
  );

  const saveItem = React.useCallback(
    async (draft: ItemDraft) => {
      if (!vaultService.hasVault(draft.vaultId)) return { ok: false, error: 'not_found' } as const;
      const previousVault = draft.id ? itemService.vaultForItem(draft.id) : undefined;
      const result = await itemService.saveItem(draft);
      if (result.ok) {
        const saved = result.value;
        // A new item goes first in the list, as the service keeps it.
        setItems((current = []) =>
          current.some((item) => item.id === saved.id)
            ? current.map((item) => (item.id === saved.id ? saved : item))
            : [saved, ...current],
        );
        if (previousVault && previousVault !== saved.vaultId) {
          recordService.relocateCredential(saved.id, previousVault, saved.vaultId);
        }
      }
      return result;
    },
    [vaultService, itemService, recordService],
  );

  const deleteItem = React.useCallback(
    async (id: string) => {
      const previousVault = itemService.vaultForItem(id);
      const result = await itemService.deleteItem(id);
      if (result.ok) {
        if (previousVault) recordService.discardCredential(id, previousVault);
        setItems((current = []) => current.filter((item) => item.id !== id));
      }
      return result;
    },
    [itemService, recordService],
  );

  const moveItem = React.useCallback(
    async (id: string, vaultId: string) => {
      if (!vaultService.hasVault(vaultId)) return { ok: false, error: 'not_found' } as const;
      const previousVault = itemService.vaultForItem(id);
      const result = await itemService.moveItem(id, vaultId);
      if (result.ok) {
        setItems((current) => replaceIn(current, result.value));
        if (previousVault && previousVault !== vaultId) {
          recordService.relocateCredential(id, previousVault, vaultId);
        }
      }
      return result;
    },
    [vaultService, itemService, recordService],
  );

  const value = React.useMemo(
    () => ({
      vaults,
      items,
      failed,
      createVault,
      renameVault,
      deleteVault,
      saveItem,
      deleteItem,
      moveItem,
    }),
    [vaults, items, failed, createVault, renameVault, deleteVault, saveItem, deleteItem, moveItem],
  );

  return <VaultDataContext.Provider value={value}>{children}</VaultDataContext.Provider>;
};

export const useVaultData = (): VaultData => {
  const context = React.useContext(VaultDataContext);
  if (!context) throw new Error('useVaultData must be used inside VaultDataProvider');
  return context;
};

/** Search on this device across names, keys and field labels, and tags (PRD P-05). Never values. */
export const matchesSearch = (item: VaultItem, query: string): boolean =>
  matchesQuery(
    [item.name, ...item.fields.map(({ label }) => label), ...item.tags].join('\n'),
    query,
  );

/** Checks a vault name against the rules and the other vaults' names, here in the browser. */
export const vaultNameError = (
  name: string,
  vaults: readonly Vault[],
  maxLength: number,
  ignoreId?: string,
): string | undefined => {
  const trimmed = name.trim();
  if (!trimmed) return 'Give the vault a name.';
  if (trimmed.length > maxLength) return `Use ${maxLength} characters or fewer.`;

  const taken = vaults.some(
    (vault) =>
      vault.id !== ignoreId && vault.name.toLocaleLowerCase() === trimmed.toLocaleLowerCase(),
  );
  return taken ? 'You already have a vault with this name.' : undefined;
};
