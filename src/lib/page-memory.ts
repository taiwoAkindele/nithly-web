/**
 * What a page remembers while the dashboard stays open, such as search text, which can be a
 * person's name or address. It lives in memory only, never in the address or browser storage, and
 * is forgotten on signing out.
 */
const kept = new Map<string, string>();

export const pageMemory = {
  read: (key: string) => kept.get(key) ?? '',
  write: (key: string, value: string) => {
    if (value) kept.set(key, value);
    else kept.delete(key);
  },
  clear: () => kept.clear(),
};
