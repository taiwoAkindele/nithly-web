import * as React from 'react';
import { itemService, type ItemDraft, type ItemResult, type VaultItem } from './item-service';
import { vaultService, type Vault, type VaultResult } from './vault-service';

type VaultData = {
  /** Undefined while loading. */
  vaults: Vault[] | undefined;
  items: VaultItem[] | undefined;
  failed: boolean;
  createVault: (name: string) => Promise<VaultResult<Vault>>;
  renameVault: (id: string, name: string) => Promise<VaultResult<Vault>>;
  deleteVault: (id: string) => Promise<VaultResult>;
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
  }, []);

  const createVault = React.useCallback(async (name: string) => {
    const result = await vaultService.createVault(name);
    if (result.ok) setVaults((current) => replaceIn(current, result.value));
    return result;
  }, []);

  const renameVault = React.useCallback(async (id: string, name: string) => {
    const result = await vaultService.renameVault(id, name);
    if (result.ok) setVaults((current) => replaceIn(current, result.value));
    return result;
  }, []);

  const deleteVault = React.useCallback(async (id: string) => {
    const result = await vaultService.deleteVault(id);
    if (result.ok) {
      setVaults((current = []) => current.filter((vault) => vault.id !== id));
      setItems((current = []) => current.filter((item) => item.vaultId !== id));
    }
    return result;
  }, []);

  const saveItem = React.useCallback(async (draft: ItemDraft) => {
    const result = await itemService.saveItem(draft);
    if (result.ok) {
      const saved = result.value;
      // A new item goes first in the list, as the service keeps it.
      setItems((current = []) =>
        current.some((item) => item.id === saved.id)
          ? current.map((item) => (item.id === saved.id ? saved : item))
          : [saved, ...current],
      );
    }
    return result;
  }, []);

  const deleteItem = React.useCallback(async (id: string) => {
    const result = await itemService.deleteItem(id);
    if (result.ok) setItems((current = []) => current.filter((item) => item.id !== id));
    return result;
  }, []);

  const moveItem = React.useCallback(async (id: string, vaultId: string) => {
    const result = await itemService.moveItem(id, vaultId);
    if (result.ok) setItems((current) => replaceIn(current, result.value));
    return result;
  }, []);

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
export const matchesSearch = (item: VaultItem, query: string): boolean => {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return true;

  const haystack = [item.name, ...item.fields.map((itemField) => itemField.label), ...item.tags];
  return haystack.some((text) => text.toLocaleLowerCase().includes(needle));
};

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

export type SearchGroup = { vault: Vault; items: VaultItem[] };

/**
 * Searches every vault on this device and groups the matches by vault, in the
 * vaults' order. Shows at most `limit` items; `total` counts all matches.
 */
export const searchAllVaults = (
  vaults: readonly Vault[],
  items: readonly VaultItem[],
  query: string,
  limit: number,
): { groups: SearchGroup[]; total: number; shown: number } => {
  if (!query.trim()) return { groups: [], total: 0, shown: 0 };

  const matches = items.filter((item) => matchesSearch(item, query));
  let remaining = limit;
  const groups: SearchGroup[] = [];

  for (const vault of vaults) {
    if (remaining === 0) break;
    const inVault = matches.filter((item) => item.vaultId === vault.id).slice(0, remaining);
    if (inVault.length === 0) continue;
    groups.push({ vault, items: inVault });
    remaining -= inVault.length;
  }

  return { groups, total: matches.length, shown: limit - remaining };
};
