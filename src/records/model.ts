import { z } from 'zod';
import type { VaultItem } from '@/vault/item-service';
import type { Vault } from '@/vault/vault-service';

export type RecordKind = 'document' | 'asset' | 'credential';
export type LifeRecordKind = Exclude<RecordKind, 'credential'>;

export type RecordRef = {
  kind: RecordKind;
  id: string;
  vaultId: string;
};

export type RecordDraft = {
  kind: LifeRecordKind;
  name: string;
  vaultId: string;
  category?: string;
  notes?: string;
  location?: string;
  expiresOn?: string;
};

export type LifeRecord = RecordDraft & { id: string };
export type RecordLink = { from: RecordRef; to: RecordRef };
export type Reminder = {
  id: string;
  record: RecordRef;
  dueOn: string;
  note: string;
  completed: boolean;
};

export type RecordSummary = {
  ref: RecordRef;
  name: string;
  vaultName: string;
  detail: string;
  searchText: string;
};

export const recordLabels = {
  document: 'Document',
  asset: 'Asset',
  credential: 'Credential',
} satisfies Record<RecordKind, string>;

export const toRecordRef = ({ kind, id, vaultId }: RecordRef): RecordRef => ({ kind, id, vaultId });

export const credentialRef = ({ id, vaultId }: Pick<VaultItem, 'id' | 'vaultId'>): RecordRef => ({
  kind: 'credential',
  id,
  vaultId,
});

export const recordKey = ({ kind, id, vaultId }: RecordRef) => `${vaultId}/${kind}/${id}`;

export const sameRecord = (left: RecordRef, right: RecordRef) =>
  left.id === right.id && left.kind === right.kind && left.vaultId === right.vaultId;

export const recordPath = ({ kind, vaultId, id }: RecordRef) =>
  kind === 'credential' ? `/vaults/${vaultId}/items/${id}` : `/${kind}s/${id}`;

export const linkIncludes = ({ from, to }: RecordLink, ref: RecordRef) =>
  sameRecord(from, ref) || sameRecord(to, ref);

export const relatedRef = ({ from, to }: RecordLink, ref: RecordRef) =>
  sameRecord(from, ref) ? to : from;

export const calendarDate = (date: Date) => {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const isCalendarDate = (value: string) => z.iso.date().safeParse(value).success;

const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
export const displayDate = (day: string) => dateFormatter.format(new Date(`${day}T00:00:00Z`));

export const matchesQuery = (searchText: string, query: string) =>
  searchText.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());

/** Explicit allowlist. The catalog contains no credential field values, notes, or locations. */
export const recordCatalog = (
  vaults: readonly Vault[],
  items: readonly VaultItem[],
  records: readonly LifeRecord[],
) => {
  const vaultNames = new Map(vaults.map(({ id, name }) => [id, name]));
  const summaries = new Map<string, RecordSummary>();
  const add = (ref: RecordRef, name: string, detail: string, terms: readonly string[]) => {
    const vaultName = vaultNames.get(ref.vaultId);
    if (vaultName === undefined) return;
    summaries.set(recordKey(ref), {
      ref,
      name,
      vaultName,
      detail,
      searchText: [name, ...terms].join('\n'),
    });
  };

  for (const item of items) {
    const labels = item.fields.map(({ label }) => label);
    add(credentialRef(item), item.name, labels.join(', '), [...labels, ...item.tags]);
  }
  for (const record of records) {
    const label = recordLabels[record.kind];
    add(toRecordRef(record), record.name, record.category || label, [label, record.category ?? '']);
  }
  return summaries;
};

export type RecordEvent = {
  record: RecordSummary;
  day: string;
  expiry: boolean;
  reminder?: Reminder;
};

export const searchRecords = (
  catalog: ReadonlyMap<string, RecordSummary>,
  vaults: readonly Vault[],
  query: string,
  limit: number,
  kind?: RecordKind,
) => {
  const byVault = new Map(
    vaults.map((vault) => [vault.id, { vault, records: [] as RecordSummary[] }]),
  );
  let total = 0;
  if (query.trim()) {
    for (const result of catalog.values()) {
      if ((kind && result.ref.kind !== kind) || !matchesQuery(result.searchText, query)) continue;
      const group = byVault.get(result.ref.vaultId);
      if (!group) continue;
      group.records.push(result);
      total += 1;
    }
  }
  let shown = 0;
  const groups = [];
  for (const { vault, records } of byVault.values()) {
    if (shown >= limit) break;
    if (records.length === 0) continue;
    const visible = records.slice(0, limit - shown);
    groups.push({ vault, records: visible });
    shown += visible.length;
  }
  return {
    groups,
    total,
    shown,
    vaultCount: [...byVault.values()].filter(({ records }) => records.length).length,
  };
};

/** A record/date appears once even when an explicitly created reminder coincides with expiry. */
export const recordEvents = (
  records: readonly LifeRecord[],
  reminders: readonly Reminder[],
  catalog: ReadonlyMap<string, RecordSummary>,
) => {
  const events = new Map<string, RecordEvent>();
  for (const record of records) {
    if (!record.expiresOn) continue;
    const summary = catalog.get(recordKey(record));
    if (summary) {
      events.set(`${recordKey(record)}/${record.expiresOn}`, {
        record: summary,
        day: record.expiresOn,
        expiry: true,
      });
    }
  }
  for (const reminder of reminders) {
    if (reminder.completed) continue;
    const summary = catalog.get(recordKey(reminder.record));
    if (!summary) continue;
    const key = `${recordKey(reminder.record)}/${reminder.dueOn}`;
    events.set(key, {
      record: summary,
      day: reminder.dueOn,
      expiry: events.get(key)?.expiry ?? false,
      reminder,
    });
  }
  return [...events.values()].sort(
    (left, right) =>
      left.day.localeCompare(right.day) || left.record.name.localeCompare(right.record.name),
  );
};
