import type { SharingTarget } from '@/sharing/impact';
import type { ItemService } from '@/vault/item-service';
import type { VaultService } from '@/vault/vault-service';
import {
  canIncludeInPacket,
  canLinkRecords,
  isCalendarDate,
  linkIncludes,
  recordKey,
  relatedRef,
  sameRecord,
  toRecordRef,
  type DocumentDraft,
  type DocumentRecord,
  type LifeRecord,
  type PacketMember,
  type RecordDraft,
  type RecordLink,
  type RecordRef,
  type Reminder,
} from './model';

type RecordState = {
  records: readonly LifeRecord[];
  links: readonly RecordLink[];
  reminders: readonly Reminder[];
  pinned: readonly RecordRef[];
  recent: readonly RecordRef[];
};

type RecordError =
  | 'unavailable'
  | 'different_vault'
  | 'invalid'
  | 'duplicate_reminder'
  | 'invalid_member'
  | 'sharing_changed';
type Result<T = undefined> = { ok: true; value: T } | { ok: false; error: RecordError };

export const recordErrorMessages = {
  unavailable: 'This record or vault is no longer available.',
  different_vault: 'Choose a different record from the same vault.',
  invalid: 'Check the name and dates before saving.',
  duplicate_reminder: 'This record already has a reminder for that date.',
  invalid_member: 'Choose available records from this vault. Include each record once.',
  sharing_changed: 'The affected shares changed. Review the current impact and try again.',
} satisfies Record<RecordError, string>;

export type RecordSeed = Pick<RecordState, 'records' | 'links'>;
type RecordDependencies = {
  vaults: Pick<VaultService, 'hasVault'>;
  items: Pick<ItemService, 'vaultForItem'>;
  seed: RecordSeed;
  /** True when the confirmed sharing impact still matches this account's shares. */
  matchesImpact: (targets: readonly SharingTarget[], expected?: string) => boolean;
};

const success = <T>(value: T): Result<T> => ({ ok: true, value });
const failure = (error: RecordError): Result<never> => ({ ok: false, error });

/**
 * One account's connected records, links, reminders, pins and recent visits.
 * Synthetic frontend adapter: state lasts for this page load only. The unlocked
 * provider builds and owns the search projection. No browser persistence or API.
 */
export const createRecordService = ({ vaults, items, seed, matchesImpact }: RecordDependencies) => {
  let state: RecordState = { ...seed, reminders: [], pinned: [], recent: [] };
  const listeners = new Set<() => void>();

  const publish = (next: RecordState) => {
    state = next;
    for (const listener of listeners) listener();
  };

  const hasRecord = (ref: RecordRef) =>
    vaults.hasVault(ref.vaultId) &&
    (ref.kind === 'credential'
      ? items.vaultForItem(ref.id) === ref.vaultId
      : state.records.some((record) => sameRecord(record, ref)));

  const replaceReminder = (previous: Reminder | undefined, next?: Reminder): Result => {
    const source = previous ?? next;
    if (!source || !hasRecord(source.record)) return failure('unavailable');
    if (previous && !state.reminders.includes(previous)) return failure('unavailable');
    if (next && (next.id !== source.id || !sameRecord(next.record, source.record)))
      return failure('invalid');
    const reminders = previous
      ? state.reminders.flatMap((entry) => (entry === previous ? (next ? [next] : []) : [entry]))
      : [...state.reminders, source];
    publish({ ...state, reminders });
    return success(undefined);
  };

  const linkRecords = async (from: RecordRef, targets: readonly RecordRef[]): Promise<Result> => {
    if (!hasRecord(from) || targets.some((target) => !hasRecord(target))) {
      return failure('unavailable');
    }
    if (targets.some((target) => !canLinkRecords(from, target))) return failure('different_vault');

    const linked = new Set(
      state.links
        .filter((link) => linkIncludes(link, from))
        .map((link) => recordKey(relatedRef(link, from))),
    );
    const source = toRecordRef(from);
    const added: RecordLink[] = [];
    for (const target of targets) {
      const key = recordKey(target);
      if (linked.has(key)) continue;
      linked.add(key);
      added.push({ from: source, to: toRecordRef(target) });
    }
    if (added.length) publish({ ...state, links: [...state.links, ...added] });
    return success(undefined);
  };

  const markUnavailable = (
    record: LifeRecord,
    matches: (ref: RecordRef) => boolean,
  ): LifeRecord => {
    if (record.kind !== 'emergency-packet') return record;
    const members = record.members.map((member): PacketMember =>
      !member.unavailable && matches(member.ref) ? { ...member, unavailable: true } : member,
    );
    return members.some((member, index) => member !== record.members[index])
      ? { ...record, members }
      : record;
  };

  const validateMembers = (
    vaultId: string,
    selected: readonly PacketMember[],
    saved: readonly PacketMember[],
  ): Result<PacketMember[]> => {
    const previous = new Map(saved.map((member) => [member.id, member]));
    const refs = new Set<string>();
    const ids = new Set<string>();
    const members: PacketMember[] = [];
    for (const { id, ref } of selected) {
      const key = recordKey(ref);
      if (!canIncludeInPacket(vaultId, ref) || refs.has(key) || ids.has(id)) {
        return failure('invalid_member');
      }
      const existing = previous.get(id);
      if (existing && !sameRecord(existing.ref, ref)) return failure('invalid_member');
      if (!existing && !hasRecord(ref)) return failure('invalid_member');
      refs.add(key);
      ids.add(id);
      // A new selection has its own ID. Saving an old edit preserves any intervening invalidation.
      members.push(existing ?? { id, ref: toRecordRef(ref) });
    }
    return success(members);
  };

  const removeReferences = (remove: (ref: RecordRef) => boolean) => {
    const records = state.records
      .filter((record) => !remove(record))
      .map((record) => markUnavailable(record, remove));
    const links = state.links.filter(({ from, to }) => !remove(from) && !remove(to));
    const reminders = state.reminders.filter(({ record }) => !remove(record));
    const pinned = state.pinned.filter((record) => !remove(record));
    const recent = state.recent.filter((record) => !remove(record));
    if (
      records.length !== state.records.length ||
      records.some((record, index) => record !== state.records[index]) ||
      links.length !== state.links.length ||
      reminders.length !== state.reminders.length ||
      pinned.length !== state.pinned.length ||
      recent.length !== state.recent.length
    ) {
      publish({ records, links, reminders, pinned, recent });
    }
  };

  const relocate = (ref: RecordRef, vaultId: string) => {
    if (ref.vaultId === vaultId) return;
    const moveRef = (entry: RecordRef): RecordRef =>
      sameRecord(entry, ref) ? { ...entry, vaultId } : entry;
    publish({
      records: state.records.map((entry) =>
        sameRecord(entry, ref)
          ? { ...entry, vaultId }
          : markUnavailable(entry, (target) => sameRecord(target, ref)),
      ),
      links: state.links
        .map(({ from, to }) => ({ from: moveRef(from), to: moveRef(to) }))
        .filter(({ from, to }) => from.vaultId === to.vaultId),
      reminders: state.reminders.map((entry) => ({ ...entry, record: moveRef(entry.record) })),
      pinned: state.pinned.map(moveRef),
      recent: state.recent.map(moveRef),
    });
  };

  const validDocumentDates = ({ issuedOn, expiresOn }: DocumentDraft) =>
    (!issuedOn || isCalendarDate(issuedOn)) &&
    (!expiresOn || isCalendarDate(expiresOn)) &&
    (!issuedOn || !expiresOn || issuedOn <= expiresOn);

  return {
    snapshot: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    hasRecord,
    moveRecord: async (
      ref: RecordRef,
      vaultId: string,
      confirmedSharing?: string,
    ): Promise<Result> => {
      if (
        ref.kind === 'credential' ||
        ref.kind === 'emergency-packet' ||
        !hasRecord(ref) ||
        !vaults.hasVault(vaultId)
      ) {
        return failure('unavailable');
      }
      if (ref.vaultId !== vaultId && !matchesImpact([ref], confirmedSharing))
        return failure('sharing_changed');
      relocate(ref, vaultId);
      return success(undefined);
    },
    relocateCredential: (id: string, from: string, to: string) =>
      relocate({ kind: 'credential', id, vaultId: from }, to),
    /** Commit a prepared synthetic attachment before publishing its new parent. */
    createDocumentWithAttachment: (
      draft: DocumentDraft,
      commitAttachment: (document: DocumentRecord) => void,
    ): Result<DocumentRecord> => {
      if (!vaults.hasVault(draft.vaultId)) return failure('unavailable');
      const name = draft.name.trim();
      if (!name || !validDocumentDates(draft)) return failure('invalid');
      const document = { ...draft, id: crypto.randomUUID(), name };
      commitAttachment(document);
      publish({ ...state, records: [document, ...state.records] });
      return success(document);
    },
    saveRecord: async (
      draft: RecordDraft,
      id?: string,
      linkTo?: RecordRef,
    ): Promise<Result<LifeRecord>> => {
      if (!vaults.hasVault(draft.vaultId)) return failure('unavailable');
      const ref = toRecordRef({ ...draft, id: id ?? crypto.randomUUID() });
      const previous = id ? state.records.find((entry) => sameRecord(entry, ref)) : undefined;
      if (id && !previous) return failure('unavailable');
      if (linkTo && !hasRecord(linkTo)) return failure('unavailable');
      if (linkTo && (id || !canLinkRecords(linkTo, ref))) return failure('different_vault');
      const name = draft.name.trim();
      if (
        !name ||
        ((draft.kind === 'instruction' || draft.kind === 'asset') &&
          draft.reviewOn &&
          !isCalendarDate(draft.reviewOn)) ||
        (draft.kind === 'document' && !validDocumentDates(draft))
      )
        return failure('invalid');

      let record: LifeRecord = { ...draft, name, id: ref.id };
      if (record.kind === 'emergency-packet') {
        const result = validateMembers(
          record.vaultId,
          record.members,
          previous?.kind === 'emergency-packet' ? previous.members : [],
        );
        if (!result.ok) return result;
        record = { ...record, members: result.value };
      }
      const records = id
        ? state.records.map((entry) => (sameRecord(entry, record) ? record : entry))
        : [record, ...state.records];
      const links = linkTo ? [...state.links, { from: toRecordRef(linkTo), to: ref }] : state.links;
      publish({ ...state, records, links });
      return success(record);
    },
    deleteRecord: async (ref: RecordRef, confirmedSharing?: string): Promise<Result> => {
      if (ref.kind === 'credential' || !hasRecord(ref)) return failure('unavailable');
      if (!matchesImpact([ref], confirmedSharing)) return failure('sharing_changed');
      removeReferences((candidate) => sameRecord(candidate, ref));
      return success(undefined);
    },
    link: (from: RecordRef, to: RecordRef) => linkRecords(from, [to]),
    linkMany: linkRecords,
    unlink: async (from: RecordRef, to: RecordRef): Promise<Result> => {
      if (!hasRecord(from)) return failure('unavailable');
      const links = state.links.filter(
        (link) => !(linkIncludes(link, from) && linkIncludes(link, to)),
      );
      if (links.length !== state.links.length) publish({ ...state, links });
      return success(undefined);
    },
    replaceReminder,
    saveReminder: async (
      ref: RecordRef,
      dueOn: string,
      note: string,
      id?: string,
    ): Promise<Result> => {
      if (!hasRecord(ref)) return failure('unavailable');
      if (!isCalendarDate(dueOn)) return failure('invalid');
      const previous =
        id && state.reminders.find((entry) => entry.id === id && sameRecord(entry.record, ref));
      if (id && !previous) {
        return failure('unavailable');
      }
      const duplicate = state.reminders.some(
        (entry) =>
          entry.id !== id &&
          !entry.completed &&
          entry.dueOn === dueOn &&
          sameRecord(entry.record, ref),
      );
      if (duplicate) return failure('duplicate_reminder');
      const reminder: Reminder = {
        id: id ?? crypto.randomUUID(),
        record: toRecordRef(ref),
        dueOn,
        note: note.trim(),
        completed: false,
      };
      return replaceReminder(previous || undefined, reminder);
    },
    togglePin: (ref: RecordRef) => {
      if (!hasRecord(ref)) return;
      const others = state.pinned.filter((entry) => !sameRecord(entry, ref));
      publish({
        ...state,
        pinned: others.length === state.pinned.length ? [toRecordRef(ref), ...others] : others,
      });
    },
    visit: (ref: RecordRef) => {
      const [latest] = state.recent;
      if ((latest && sameRecord(latest, ref)) || !hasRecord(ref)) return;
      const others = state.recent.filter((entry) => !sameRecord(entry, ref));
      publish({ ...state, recent: [toRecordRef(ref), ...others].slice(0, 8) });
    },
    discardCredential: (id: string, vaultId: string) =>
      removeReferences(
        (ref) => ref.kind === 'credential' && ref.id === id && ref.vaultId === vaultId,
      ),
    discardVault: (id: string) => removeReferences((ref) => ref.vaultId === id),
  };
};

export type RecordService = ReturnType<typeof createRecordService>;
