import * as React from 'react';
import { itemService, type ItemDraft, type ItemResult, type VaultItem } from './item-service';

type ItemsValue = {
  /** Undefined while loading. */
  items: VaultItem[] | undefined;
  failed: boolean;
  save: (draft: ItemDraft) => Promise<ItemResult<VaultItem>>;
  remove: (id: string) => Promise<ItemResult>;
};

const ItemsContext = React.createContext<ItemsValue | null>(null);

/**
 * Holds the unlocked items in memory, and only while the vault is unlocked.
 * It sits inside the unlocked app shell, so locking unmounts it and the items
 * are dropped (SEC §03: decrypted state is ephemeral). Nothing goes into
 * browser storage or a query cache.
 */
export const ItemsProvider = ({ children }: { children: React.ReactNode }) => {
  const [items, setItems] = React.useState<VaultItem[]>();
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    void itemService.listItems().then((result) => {
      if (cancelled) return;
      setFailed(!result.ok);
      if (result.ok) setItems(result.value);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const save = React.useCallback(async (draft: ItemDraft) => {
    const result = await itemService.saveItem(draft);
    if (result.ok) {
      const saved = result.value;
      setItems((current = []) =>
        current.some((item) => item.id === saved.id)
          ? current.map((item) => (item.id === saved.id ? saved : item))
          : [saved, ...current],
      );
    }
    return result;
  }, []);

  const remove = React.useCallback(async (id: string) => {
    const result = await itemService.deleteItem(id);
    if (result.ok) setItems((current = []) => current.filter((item) => item.id !== id));
    return result;
  }, []);

  const value = React.useMemo(
    () => ({ items, failed, save, remove }),
    [items, failed, save, remove],
  );

  return <ItemsContext.Provider value={value}>{children}</ItemsContext.Provider>;
};

export const useItems = (): ItemsValue => {
  const context = React.useContext(ItemsContext);
  if (!context) throw new Error('useItems must be used inside ItemsProvider');
  return context;
};

/** Search on this device across names, keys and field labels, and tags (PRD P-05). Never values. */
export const matchesSearch = (item: VaultItem, query: string): boolean => {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return true;

  const haystack = [item.name, ...item.fields.map((itemField) => itemField.label), ...item.tags];
  return haystack.some((text) => text.toLocaleLowerCase().includes(needle));
};
