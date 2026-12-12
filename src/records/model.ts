import { z } from 'zod';
import type { VaultItem } from '@/vault/item-service';
import type { Vault } from '@/vault/vault-service';

export type PropertyRecordKind = 'document' | 'asset';
export type RecordKind = PropertyRecordKind | 'credential' | 'instruction' | 'emergency-packet';
export type RecordPresentation = RecordKind | 'password' | 'secure-note';

export type RecordRef = {
  kind: RecordKind;
  id: string;
  vaultId: string;
};

type RecordFields = {
  name: string;
  vaultId: string;
  category?: string;
  tags?: string[];
};

type PropertyFields = RecordFields & {
  organization?: string;
  notes?: string;
};

export type DocumentDraft = PropertyFields & {
  kind: 'document';
  location?: string;
  expiresOn?: string;
  issuedOn?: string;
  referenceNumber?: string;
};

type PropertyDraft = DocumentDraft | (PropertyFields & { kind: 'asset' });
export type DocumentRef = RecordRef & { kind: 'document' };
export type DocumentRecord = DocumentDraft & { id: string };

export type PacketMember = { id: string; ref: RecordRef; unavailable?: true };

type InstructionDraft = RecordFields & {
  kind: 'instruction';
  content: string;
  reviewOn?: string;
};

type PacketDraft = RecordFields & {
  kind: 'emergency-packet';
  purpose: string;
  members: readonly PacketMember[];
};

export type RecordDraft = PropertyDraft | InstructionDraft | PacketDraft;
export type PropertyRecord = PropertyDraft & { id: string };
export type InstructionRecord = InstructionDraft & { id: string };
export type PacketRecord = PacketDraft & { id: string };
export type LifeRecord = PropertyRecord | InstructionRecord | PacketRecord;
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
  presentation: RecordPresentation;
  category: string;
  tags: readonly string[];
  vaultName: string;
  searchText: string;
  draft?: true;
};

export const recordLabels = {
  document: 'Document',
  asset: 'Asset',
  credential: 'Credential',
  password: 'Password',
  'secure-note': 'Secure note',
  instruction: 'Personal instruction',
  'emergency-packet': 'Emergency packet',
} satisfies Record<RecordPresentation, string>;

export const toRecordRef = ({ kind, id, vaultId }: RecordRef): RecordRef => ({ kind, id, vaultId });

export const credentialRef = ({ id, vaultId }: Pick<VaultItem, 'id' | 'vaultId'>): RecordRef => ({
  kind: 'credential',
  id,
  vaultId,
});

export const recordKey = ({ kind, id, vaultId }: RecordRef) => `${vaultId}/${kind}/${id}`;

export const sameRecord = (left: RecordRef, right: RecordRef) =>
  left.id === right.id && left.kind === right.kind && left.vaultId === right.vaultId;

export const instructionsPath = '/preparation/instructions';
export const packetsPath = '/preparation/packets';

export const recordPath = ({ kind, vaultId, id }: RecordRef) => {
  switch (kind) {
    case 'credential':
      return `/vaults/${vaultId}/items/${id}`;
    case 'instruction':
      return `${instructionsPath}/${id}`;
    case 'emergency-packet':
      return `${packetsPath}/${id}`;
    default:
      return `/${kind}s/${id}`;
  }
};

export const canIncludeInPacket = (vaultId: string, ref: RecordRef) =>
  ref.vaultId === vaultId && ref.kind !== 'emergency-packet';

export const canLinkRecords = (from: RecordRef, to: RecordRef) =>
  from.kind !== 'emergency-packet' &&
  to.kind !== 'emergency-packet' &&
  from.vaultId === to.vaultId &&
  !(from.kind === 'instruction' && to.kind === 'instruction') &&
  !sameRecord(from, to);

export const packetIncludes = (packet: LifeRecord, ref: RecordRef): packet is PacketRecord =>
  packet.kind === 'emergency-packet' &&
  packet.members.some((member) => !member.unavailable && sameRecord(member.ref, ref));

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

export const parseTags = (text: string) => {
  const seen = new Set<string>();
  return text
    .split(',')
    .map((value) => value.trim())
    .filter((tag) => {
      const key = tag.toLocaleLowerCase();
      if (!tag || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
};

/** Only searchable metadata enters the catalog. Bodies, purposes and membership stay in records. */
export const recordCatalog = (
  vaults: readonly Vault[],
  items: readonly VaultItem[],
  records: readonly LifeRecord[],
) => {
  const vaultNames = new Map(vaults.map(({ id, name }) => [id, name]));
  const summaries = new Map<string, RecordSummary>();
  const add = (
    ref: RecordRef,
    name: string,
    presentation: RecordPresentation,
    category: string,
    tags: readonly string[],
    labels: readonly string[] = [],
    draft = false,
  ) => {
    const vaultName = vaultNames.get(ref.vaultId);
    if (vaultName === undefined) return;
    summaries.set(recordKey(ref), {
      ref,
      name,
      presentation,
      category,
      tags,
      vaultName,
      ...(draft ? { draft: true } : {}),
      searchText: [name, category, recordLabels[presentation], ...tags, ...labels]
        .join('\n')
        .toLocaleLowerCase(),
    });
  };

  for (const item of items) {
    const labels = item.fields.map(({ label }) => label);
    const presentation =
      item.template === 'secure-note'
        ? 'secure-note'
        : item.fields.some(({ role }) => role === 'password') ||
            item.template === 'account' ||
            item.template === 'wifi'
          ? 'password'
          : 'credential';
    add(credentialRef(item), item.name, presentation, item.category ?? '', item.tags, labels);
  }
  for (const record of records) {
    add(
      toRecordRef(record),
      record.name,
      record.kind,
      record.category ?? '',
      record.tags ?? [],
      [],
      record.kind === 'instruction' && !record.content.trim(),
    );
  }
  return summaries;
};

export type RecordEvent = {
  record: RecordSummary;
  day: string;
  kind: 'expiry' | 'review' | 'reminder';
  reminder?: Reminder;
};

export const searchRecords = (
  catalog: ReadonlyMap<string, RecordSummary>,
  vaults: readonly Vault[],
  query: string,
  limit: number,
) => {
  const needle = query.trim().toLocaleLowerCase();
  const byVault = new Map(
    vaults.map((vault) => [
      vault.id,
      { vault, ranked: [] as { result: RecordSummary; rank: number }[] },
    ]),
  );
  let total = 0;
  if (needle) {
    for (const result of catalog.values()) {
      if (!result.searchText.includes(needle)) continue;
      const group = byVault.get(result.ref.vaultId);
      if (!group) continue;
      const title = result.name.toLocaleLowerCase();
      const rank =
        title === needle ? 0 : title.startsWith(needle) ? 1 : title.includes(needle) ? 2 : 3;
      group.ranked.push({ result, rank });
      total += 1;
    }
  }
  let shown = 0;
  const groups = [];
  for (const { vault, ranked } of byVault.values()) {
    if (shown >= limit) break;
    if (ranked.length === 0) continue;
    ranked.sort((left, right) => left.rank - right.rank);
    const visible = ranked.slice(0, limit - shown).map(({ result }) => result);
    groups.push({ vault, records: visible });
    shown += visible.length;
  }
  return {
    groups,
    total,
    shown,
    vaultCount: [...byVault.values()].filter(({ ranked }) => ranked.length).length,
  };
};

/** A reminder on the same day as an expiry or review uses the existing event row. */
export const recordEvents = (
  records: readonly LifeRecord[],
  reminders: readonly Reminder[],
  catalog: ReadonlyMap<string, RecordSummary>,
) => {
  const events = new Map<string, RecordEvent>();
  for (const record of records) {
    if (record.kind !== 'instruction' && record.kind !== 'document') continue;
    const day = record.kind === 'instruction' ? record.reviewOn : record.expiresOn;
    if (!day) continue;
    const summary = catalog.get(recordKey(record));
    if (summary) {
      events.set(`${recordKey(record)}/${day}`, {
        record: summary,
        day,
        kind: record.kind === 'instruction' ? 'review' : 'expiry',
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
      kind: events.get(key)?.kind ?? 'reminder',
      reminder,
    });
  }
  return [...events.values()].sort(
    (left, right) =>
      left.day.localeCompare(right.day) || left.record.name.localeCompare(right.record.name),
  );
};
